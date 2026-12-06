import csv
import base64
import hashlib
import hmac
import json
from datetime import date
from decimal import Decimal
from io import BytesIO, StringIO
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from django.contrib.auth import get_user_model
from django.conf import settings
from django.core.management import call_command
from django.db import transaction
from django.db.models import Count, F, Q, Sum
from django.http import FileResponse, HttpResponse
from django.middleware.csrf import get_token
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import ensure_csrf_cookie
from rest_framework import decorators, generics, response, status, viewsets
from rest_framework.exceptions import PermissionDenied
from rest_framework.filters import OrderingFilter, SearchFilter
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, IsAdminUser, IsAuthenticated
from rest_framework.throttling import AnonRateThrottle
from rest_framework.views import APIView

from .models import (
    AIRecommendationRecord,
    Appointment,
    ContactMessage,
    Doctor,
    MedicalDocument,
    MedicineOrder,
    PatientReview,
    PaymentMethod,
    PaymentTransaction,
    MedicationLog,
    MedicationSchedule,
    Medicine,
    NotificationReceipt,
    Prescription,
    Specialization,
    SupportTicket,
    Supplier,
    SystemActivity,
    SystemNotification,
    WebsiteSetting,
)
from .serializers import (
    AIRecommendationRecordSerializer,
    AdminAppointmentSerializer,
    AppointmentSerializer,
    ContactMessageSerializer,
    DoctorSerializer,
    MedicineOrderSerializer,
    MedicationLogSerializer,
    MedicationScheduleSerializer,
    MedicineSerializer,
    MedicalDocumentSerializer,
    PaymentMethodSerializer,
    PaymentTransactionSerializer,
    PatientReviewSerializer,
    PatientSerializer,
    PrescriptionSerializer,
    SpecializationSerializer,
    SupportTicketSerializer,
    SupplierSerializer,
    SystemNotificationSerializer,
    WebsiteSettingSerializer,
)

User = get_user_model()
ACTIVE_APPOINTMENT_STATUSES = (Appointment.Status.PENDING, Appointment.Status.CONFIRMED)
RAZORPAY_API_URL = "https://api.razorpay.com/v1"


def razorpay_request(path, method="GET", payload=None):
    credentials = f"{settings.RAZORPAY_KEY_ID}:{settings.RAZORPAY_KEY_SECRET}".encode()
    authorization = base64.b64encode(credentials).decode("ascii")
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    request = Request(
        f"{RAZORPAY_API_URL}{path}",
        data=data,
        headers={
            "Authorization": f"Basic {authorization}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
        method=method,
    )
    try:
        with urlopen(request, timeout=15) as result:
            return json.loads(result.read().decode("utf-8"))
    except HTTPError as error:
        details = error.read().decode("utf-8", errors="replace")
        raise ValueError(f"Payment provider request failed ({error.code}): {details}") from error
    except TimeoutError as error:
        raise ValueError("The payment provider request timed out.") from error
    except URLError as error:
        raise ValueError(f"Could not reach the payment provider: {error.reason}") from error
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise ValueError("The payment provider returned an invalid response.") from error


def record_activity(actor, action, summary):
    SystemActivity.objects.create(actor=actor, action=action, summary=summary)


def notify_patient(patient, title, message):
    SystemNotification.objects.create(
        recipient=patient,
        title=title,
        message=message,
        category=SystemNotification.Category.APPOINTMENT,
        sent_at=timezone.now(),
    )


class CsrfCookieView(APIView):
    permission_classes = (AllowAny,)
    authentication_classes = ()

    @method_decorator(ensure_csrf_cookie)
    def get(self, request):
        return response.Response({"csrfToken": get_token(request)})


class DoctorViewSet(viewsets.ModelViewSet):
    queryset = Doctor.objects.all()
    serializer_class = DoctorSerializer
    parser_classes = (JSONParser, FormParser, MultiPartParser)
    filter_backends = (SearchFilter, OrderingFilter)
    search_fields = ("name", "specialization", "qualifications")
    ordering_fields = ("name", "specialization", "experience_years", "consultation_fee")

    def get_permissions(self):
        permission = AllowAny if self.action in ("list", "retrieve") else IsAdminUser
        return (permission(),)

    def get_queryset(self):
        queryset = Doctor.objects.all()
        if not self.request.user.is_staff:
            queryset = queryset.filter(is_available=True, is_approved=True)
        specialization = self.request.query_params.get("specialization")
        if specialization:
            queryset = queryset.filter(specialization__iexact=specialization)
        return queryset

    def perform_create(self, serializer):
        doctor = serializer.save()
        record_activity(self.request.user, "doctor.created", f"Added doctor {doctor.name}.")

    def perform_update(self, serializer):
        doctor = serializer.save()
        record_activity(self.request.user, "doctor.updated", f"Updated doctor {doctor.name}.")

    def perform_destroy(self, instance):
        name = instance.name
        instance.delete()
        record_activity(self.request.user, "doctor.deleted", f"Deleted doctor {name}.")

    @decorators.action(detail=True, methods=("post",), permission_classes=(IsAdminUser,))
    def approve(self, request, pk=None):
        doctor = self.get_object()
        doctor.is_approved = True
        doctor.save(update_fields=("is_approved", "updated_at"))
        record_activity(request.user, "doctor.approved", f"Approved doctor profile {doctor.name}.")
        return response.Response(self.get_serializer(doctor).data)

    @decorators.action(detail=True, methods=("post",), permission_classes=(IsAdminUser,))
    def reject(self, request, pk=None):
        doctor = self.get_object()
        doctor.is_approved = False
        doctor.is_available = False
        doctor.save(update_fields=("is_approved", "is_available", "updated_at"))
        record_activity(request.user, "doctor.rejected", f"Rejected doctor profile {doctor.name}.")
        return response.Response(self.get_serializer(doctor).data)

    def destroy(self, request, *args, **kwargs):
        doctor = self.get_object()
        if doctor.appointments.exists() or doctor.prescriptions.exists():
            return response.Response(
                {"detail": "This doctor has medical history. Mark the doctor unavailable instead of deleting the record."},
                status=status.HTTP_409_CONFLICT,
            )
        return super().destroy(request, *args, **kwargs)


class PatientViewSet(viewsets.ModelViewSet):
    serializer_class = PatientSerializer
    permission_classes = (IsAdminUser,)
    http_method_names = ("get", "post", "put", "patch", "delete", "head", "options")
    filter_backends = (SearchFilter, OrderingFilter)
    search_fields = ("id", "first_name", "last_name", "email", "username", "phone_number")
    ordering_fields = ("date_joined", "last_name", "email")

    def get_queryset(self):
        return (
            User.objects.filter(role=User.Role.PATIENT, is_staff=False)
            .annotate(appointment_count=Count("appointments", distinct=True))
            .order_by("last_name", "first_name")
        )

    def perform_update(self, serializer):
        patient = serializer.save()
        record_activity(self.request.user, "patient.updated", f"Updated patient {patient.email}.")

    def perform_create(self, serializer):
        patient = serializer.save()
        record_activity(self.request.user, "patient.created", f"Created patient account {patient.email}.")

    @decorators.action(detail=True, methods=("get",), permission_classes=(IsAdminUser,))
    def history(self, request, pk=None):
        patient = self.get_object()
        appointments = Appointment.objects.filter(patient=patient).select_related("doctor")
        prescriptions = Prescription.objects.filter(patient=patient).select_related("doctor").prefetch_related("items")
        orders = MedicineOrder.objects.filter(patient=patient).prefetch_related("items", "items__medicine")
        medication_logs = MedicationLog.objects.filter(
            patient=patient,
        ).select_related("schedule", "schedule__medicine")
        return response.Response(
            {
                "patient": PatientSerializer(patient).data,
                "appointments": AppointmentSerializer(appointments, many=True, context={"request": request}).data,
                "prescriptions": PrescriptionSerializer(prescriptions, many=True, context={"request": request}).data,
                "orders": MedicineOrderSerializer(orders, many=True, context={"request": request}).data,
                "medication_logs": MedicationLogSerializer(
                    medication_logs,
                    many=True,
                    context={"request": request},
                ).data,
            }
        )

    def destroy(self, request, *args, **kwargs):
        patient = self.get_object()
        if (
            patient.appointments.exists()
            or patient.medication_schedules.exists()
            or patient.prescriptions.exists()
            or patient.medicine_orders.exists()
            or patient.ai_recommendation_records.exists()
        ):
            return response.Response(
                {"detail": "This patient has medical history. Deactivate the account instead of deleting it."},
                status=status.HTTP_409_CONFLICT,
            )
        return super().destroy(request, *args, **kwargs)

    def perform_destroy(self, instance):
        email = instance.email
        instance.delete()
        record_activity(self.request.user, "patient.deleted", f"Deleted patient {email}.")


class AppointmentViewSet(viewsets.ModelViewSet):
    queryset = Appointment.objects.select_related("patient", "doctor").all()
    filter_backends = (SearchFilter, OrderingFilter)
    search_fields = ("patient__first_name", "patient__last_name", "patient__email", "doctor__name")
    ordering_fields = ("appointment_date", "appointment_time", "status", "created_at")
    http_method_names = ("get", "post", "put", "patch", "head", "options")

    def get_permissions(self):
        if self.action in ("approve", "reject", "complete"):
            return (IsAdminUser(),)
        return (IsAuthenticated(),)

    def get_serializer_class(self):
        if self.request.user.is_staff:
            return AdminAppointmentSerializer
        return AppointmentSerializer

    def get_queryset(self):
        queryset = super().get_queryset()
        if not self.request.user.is_staff:
            queryset = queryset.filter(patient=self.request.user)
        status_filter = self.request.query_params.get("status")
        if status_filter:
            queryset = queryset.filter(status=status_filter)
        return queryset

    def perform_create(self, serializer):
        if self.request.user.is_staff:
            appointment = serializer.save()
        else:
            appointment = serializer.save(patient=self.request.user, status=Appointment.Status.PENDING)
        record_activity(
            self.request.user,
            "appointment.created",
            f"Appointment requested with {appointment.doctor.name}.",
        )

    def perform_update(self, serializer):
        appointment = serializer.save()
        record_activity(
            self.request.user,
            "appointment.updated",
            f"Updated appointment #{appointment.pk} with status {appointment.status}.",
        )

    @decorators.action(detail=True, methods=("post",), permission_classes=(IsAdminUser,))
    def approve(self, request, pk=None):
        appointment = self.get_object()
        if appointment.status not in (Appointment.Status.PENDING, Appointment.Status.CONFIRMED):
            return response.Response(
                {"detail": "Only pending appointments can be approved."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        appointment.status = Appointment.Status.CONFIRMED
        appointment.save(update_fields=("status", "updated_at"))
        notify_patient(
            appointment.patient,
            "Appointment confirmed",
            f"Your appointment with {appointment.doctor.name} is confirmed.",
        )
        record_activity(request.user, "appointment.approved", f"Confirmed appointment #{appointment.pk}.")
        return response.Response(self.get_serializer(appointment).data)

    @decorators.action(detail=True, methods=("post",), permission_classes=(IsAdminUser,))
    def reject(self, request, pk=None):
        appointment = self.get_object()
        if appointment.status != Appointment.Status.PENDING:
            return response.Response(
                {"detail": "Only pending appointments can be rejected."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        appointment.status = Appointment.Status.REJECTED
        appointment.save(update_fields=("status", "updated_at"))
        notify_patient(
            appointment.patient,
            "Appointment request declined",
            f"Your appointment request with {appointment.doctor.name} was declined.",
        )
        record_activity(request.user, "appointment.rejected", f"Rejected appointment #{appointment.pk}.")
        return response.Response(self.get_serializer(appointment).data)

    @decorators.action(detail=True, methods=("post",))
    def cancel(self, request, pk=None):
        appointment = self.get_object()
        if appointment.status not in ACTIVE_APPOINTMENT_STATUSES:
            return response.Response(
                {"detail": "This appointment is no longer active."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        appointment.status = Appointment.Status.CANCELLED
        appointment.save(update_fields=("status", "updated_at"))
        notify_patient(
            appointment.patient,
            "Appointment cancelled",
            f"Your appointment with {appointment.doctor.name} has been cancelled.",
        )
        record_activity(request.user, "appointment.cancelled", f"Cancelled appointment #{appointment.pk}.")
        return response.Response(self.get_serializer(appointment).data)

    @decorators.action(detail=True, methods=("post",))
    def reschedule(self, request, pk=None):
        appointment = self.get_object()
        if appointment.status not in ACTIVE_APPOINTMENT_STATUSES:
            return response.Response(
                {"detail": "Only active appointments can be rescheduled."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        serializer = self.get_serializer(appointment, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        appointment = serializer.save()
        notify_patient(
            appointment.patient,
            "Appointment rescheduled",
            f"Your appointment with {appointment.doctor.name} has a new date or time.",
        )
        record_activity(request.user, "appointment.rescheduled", f"Rescheduled appointment #{appointment.pk}.")
        return response.Response(serializer.data)

    @decorators.action(detail=True, methods=("post",), permission_classes=(IsAdminUser,))
    def complete(self, request, pk=None):
        appointment = self.get_object()
        if appointment.status not in ACTIVE_APPOINTMENT_STATUSES:
            return response.Response(
                {"detail": "Only active appointments can be completed."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        appointment.status = Appointment.Status.COMPLETED
        appointment.save(update_fields=("status", "updated_at"))
        record_activity(request.user, "appointment.completed", f"Completed appointment #{appointment.pk}.")
        return response.Response(self.get_serializer(appointment).data)


class MedicineViewSet(viewsets.ModelViewSet):
    queryset = Medicine.objects.all()
    serializer_class = MedicineSerializer
    filter_backends = (SearchFilter, OrderingFilter)
    search_fields = ("name", "generic_name", "category", "strength")
    ordering_fields = ("name", "category", "stock_quantity")

    def get_permissions(self):
        if self.action in ("list", "retrieve"):
            return (AllowAny(),)
        return (IsAuthenticated(),)

    def get_queryset(self):
        queryset = Medicine.objects.all()
        if self.request.user.is_staff:
            return queryset
        if self.action in ("update", "partial_update", "destroy"):
            return queryset.filter(owner=self.request.user)
        if self.request.user.is_authenticated:
            queryset = queryset.filter(
                Q(owner__isnull=True)
                | Q(owner=self.request.user)
            )
        else:
            queryset = queryset.filter(owner__isnull=True)
        return queryset

    def perform_create(self, serializer):
        medicine = serializer.save(owner=None if self.request.user.is_staff else self.request.user)
        record_activity(self.request.user, "medicine.created", f"Added catalogue medicine {medicine.name}.")
        if medicine.owner_id is None and medicine.is_available and medicine.stock_quantity <= medicine.low_stock_threshold:
            record_activity(self.request.user, "medicine.low_stock", f"Low stock alert for {medicine.name}.")

    def perform_update(self, serializer):
        was_low = (
            serializer.instance.owner_id is None
            and serializer.instance.is_available
            and serializer.instance.stock_quantity <= serializer.instance.low_stock_threshold
        )
        medicine = serializer.save()
        if medicine.owner_id is None:
            record_activity(self.request.user, "medicine.updated", f"Updated catalogue medicine {medicine.name}.")
        else:
            record_activity(self.request.user, "medicine.updated", f"Updated personal medicine {medicine.name}.")
        is_low = (
            medicine.owner_id is None
            and medicine.is_available
            and medicine.stock_quantity <= medicine.low_stock_threshold
        )
        if is_low and not was_low:
            record_activity(self.request.user, "medicine.low_stock", f"Low stock alert for {medicine.name}.")

    def destroy(self, request, *args, **kwargs):
        medicine = self.get_object()
        if medicine.schedules.exists() or medicine.order_items.exists():
            return response.Response(
                {"detail": "This medicine has linked schedules or order history. Mark it unavailable instead of deleting it."},
                status=status.HTTP_409_CONFLICT,
            )
        return super().destroy(request, *args, **kwargs)

    def perform_destroy(self, instance):
        name = instance.name
        is_personal = instance.owner_id is not None
        instance.delete()
        record_activity(
            self.request.user,
            "medicine.deleted",
            f"Deleted {'personal' if is_personal else 'catalogue'} medicine {name}.",
        )


class SupplierViewSet(viewsets.ModelViewSet):
    queryset = Supplier.objects.all()
    serializer_class = SupplierSerializer
    permission_classes = (IsAdminUser,)
    filter_backends = (SearchFilter, OrderingFilter)
    search_fields = ("name", "contact_name", "email", "phone_number")
    ordering_fields = ("name", "created_at")

    def perform_create(self, serializer):
        supplier = serializer.save()
        record_activity(self.request.user, "supplier.created", f"Added pharmacy supplier {supplier.name}.")

    def perform_update(self, serializer):
        supplier = serializer.save()
        record_activity(self.request.user, "supplier.updated", f"Updated pharmacy supplier {supplier.name}.")
        if supplier.is_approved:
            record_activity(self.request.user, "supplier.approved", f"Approved pharmacy supplier {supplier.name}.")

    @decorators.action(detail=True, methods=("post",), permission_classes=(IsAdminUser,))
    def approve(self, request, pk=None):
        supplier = self.get_object()
        supplier.is_approved = True
        supplier.is_verified = True
        supplier.save(update_fields=("is_approved", "is_verified", "updated_at"))
        record_activity(request.user, "supplier.approved", f"Approved pharmacy supplier {supplier.name}.")
        return response.Response(self.get_serializer(supplier).data)

    @decorators.action(detail=True, methods=("post",), permission_classes=(IsAdminUser,))
    def reject(self, request, pk=None):
        supplier = self.get_object()
        supplier.is_approved = False
        supplier.is_active = False
        supplier.save(update_fields=("is_approved", "is_active", "updated_at"))
        record_activity(request.user, "supplier.rejected", f"Rejected pharmacy supplier {supplier.name}.")
        return response.Response(self.get_serializer(supplier).data)


class SpecializationViewSet(viewsets.ModelViewSet):
    queryset = Specialization.objects.all()
    serializer_class = SpecializationSerializer
    parser_classes = (JSONParser, FormParser, MultiPartParser)
    filter_backends = (SearchFilter, OrderingFilter)
    search_fields = ("name", "description")
    ordering_fields = ("name", "created_at")

    def get_permissions(self):
        if self.action in ("list", "retrieve"):
            return (AllowAny(),)
        return (IsAdminUser(),)

    def get_queryset(self):
        queryset = super().get_queryset()
        if not self.request.user.is_staff:
            queryset = queryset.filter(is_active=True)
        return queryset

    def perform_create(self, serializer):
        specialization = serializer.save()
        record_activity(self.request.user, "specialization.created", f"Added specialization {specialization.name}.")

    def perform_update(self, serializer):
        specialization = serializer.save()
        record_activity(self.request.user, "specialization.updated", f"Updated specialization {specialization.name}.")

    def perform_destroy(self, instance):
        name = instance.name
        instance.delete()
        record_activity(self.request.user, "specialization.deleted", f"Deleted specialization {name}.")


class MedicalDocumentViewSet(viewsets.ModelViewSet):
    queryset = MedicalDocument.objects.select_related("patient", "uploaded_by").all()
    serializer_class = MedicalDocumentSerializer
    parser_classes = (JSONParser, FormParser, MultiPartParser)
    permission_classes = (IsAuthenticated,)
    filter_backends = (SearchFilter, OrderingFilter)
    search_fields = ("title", "document_type", "patient__email")
    ordering_fields = ("created_at", "title")

    def get_queryset(self):
        queryset = super().get_queryset()
        return queryset if self.request.user.is_staff else queryset.filter(patient=self.request.user)

    def perform_create(self, serializer):
        document = serializer.save()
        record_activity(self.request.user, "medical_document.created", f"Uploaded medical document {document.title}.")

    def perform_update(self, serializer):
        document = serializer.save()
        record_activity(self.request.user, "medical_document.updated", f"Updated medical document {document.title}.")


class SupportTicketViewSet(viewsets.ModelViewSet):
    queryset = SupportTicket.objects.select_related("patient", "assigned_to").all()
    serializer_class = SupportTicketSerializer
    filter_backends = (SearchFilter, OrderingFilter)
    search_fields = ("subject", "category", "message", "patient__email")
    ordering_fields = ("created_at", "status")

    def get_permissions(self):
        return (IsAuthenticated(),)

    def get_queryset(self):
        queryset = super().get_queryset()
        return queryset if self.request.user.is_staff else queryset.filter(patient=self.request.user)

    def perform_create(self, serializer):
        ticket = serializer.save(patient=None if self.request.user.is_staff else self.request.user)
        record_activity(self.request.user, "support_ticket.created", f"Created support ticket #{ticket.pk}.")

    def perform_update(self, serializer):
        ticket = serializer.save()
        record_activity(self.request.user, "support_ticket.updated", f"Updated support ticket #{ticket.pk}.")


class PatientReviewViewSet(viewsets.ModelViewSet):
    queryset = PatientReview.objects.select_related("patient", "doctor").all()
    serializer_class = PatientReviewSerializer
    filter_backends = (SearchFilter, OrderingFilter)
    search_fields = ("comment", "doctor__name", "patient__email")
    ordering_fields = ("created_at", "rating")

    def get_permissions(self):
        if self.action in ("list", "retrieve"):
            return (AllowAny(),)
        return (IsAuthenticated(),)

    def get_queryset(self):
        queryset = super().get_queryset()
        if not self.request.user.is_staff:
            queryset = queryset.filter(is_reported=False)
        return queryset

    def perform_create(self, serializer):
        review = serializer.save(patient=self.request.user)
        record_activity(self.request.user, "review.created", f"Submitted a rating for {review.doctor.name}.")

    def perform_update(self, serializer):
        review = serializer.save()
        record_activity(self.request.user, "review.updated", f"Updated review #{review.pk}.")


class MedicationScheduleViewSet(viewsets.ModelViewSet):
    serializer_class = MedicationScheduleSerializer
    permission_classes = (IsAuthenticated,)
    filter_backends = (SearchFilter, OrderingFilter)
    search_fields = ("medicine__name", "frequency", "dosage")
    ordering_fields = ("start_date", "end_date", "created_at")

    def get_queryset(self):
        queryset = MedicationSchedule.objects.select_related("patient", "medicine")
        if self.request.user.is_staff:
            return queryset
        return queryset.filter(patient=self.request.user)

    def perform_create(self, serializer):
        if self.request.user.is_staff:
            raise PermissionDenied("Administrators cannot create a patient's personal medication schedule.")
        schedule = serializer.save(patient=self.request.user)
        record_activity(
            self.request.user,
            "medication.created",
            f"Added a medication schedule for {schedule.medicine.name}.",
        )

    def perform_update(self, serializer):
        if self.request.user.is_staff:
            raise PermissionDenied("Only the patient can edit their personal medication schedule.")
        schedule = serializer.save()
        record_activity(
            self.request.user,
            "medication.updated",
            f"Updated a medication schedule for {schedule.medicine.name}.",
        )

    def perform_destroy(self, instance):
        if self.request.user.is_staff:
            raise PermissionDenied("Only the patient can delete their personal medication schedule.")
        instance.delete()


class MedicationLogViewSet(viewsets.ModelViewSet):
    serializer_class = MedicationLogSerializer
    permission_classes = (IsAuthenticated,)
    http_method_names = ("get", "post", "head", "options")
    filter_backends = (OrderingFilter,)
    ordering_fields = ("scheduled_date", "reminder_time", "status")

    def get_queryset(self):
        queryset = MedicationLog.objects.select_related(
            "patient",
            "schedule",
            "schedule__medicine",
        )
        if self.request.user.is_staff:
            return queryset
        return queryset.filter(patient=self.request.user)

    def perform_create(self, serializer):
        if self.request.user.is_staff:
            raise PermissionDenied("Medication dose history belongs to the patient.")
        log = serializer.save(patient=self.request.user)
        record_activity(
            self.request.user,
            "medication.reminder_logged",
            f"Logged a reminder for {log.schedule.medicine.name}.",
        )

    @decorators.action(detail=True, methods=("post",))
    def complete(self, request, pk=None):
        log = self.get_object()
        if log.status != MedicationLog.Status.PENDING:
            return response.Response(
                {"detail": "This medicine reminder has already been completed or skipped."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        log.status = MedicationLog.Status.COMPLETED
        log.completed_at = timezone.now()
        log.save(update_fields=("status", "completed_at"))
        record_activity(
            request.user,
            "medication.completed",
            f"Marked {log.schedule.medicine.name} as taken.",
        )
        return response.Response(self.get_serializer(log).data)

    @decorators.action(detail=True, methods=("post",))
    def skip(self, request, pk=None):
        log = self.get_object()
        if log.status != MedicationLog.Status.PENDING:
            return response.Response(
                {"detail": "This medicine reminder has already been completed or skipped."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        log.status = MedicationLog.Status.SKIPPED
        log.save(update_fields=("status",))
        record_activity(
            request.user,
            "medication.skipped",
            f"Skipped the {log.schedule.medicine.name} reminder.",
        )
        return response.Response(self.get_serializer(log).data)


class PrescriptionViewSet(viewsets.ModelViewSet):
    serializer_class = PrescriptionSerializer
    filter_backends = (SearchFilter, OrderingFilter)
    search_fields = ("diagnosis", "doctor__name", "items__medicine_name")
    ordering_fields = ("prescribed_on", "created_at")

    def get_permissions(self):
        if self.action in ("list", "retrieve", "pdf"):
            return (IsAuthenticated(),)
        return (IsAdminUser(),)

    def get_queryset(self):
        queryset = Prescription.objects.select_related("patient", "doctor").prefetch_related("items")
        if not self.request.user.is_staff:
            queryset = queryset.filter(patient=self.request.user)
        return queryset.distinct()

    def perform_create(self, serializer):
        prescription = serializer.save()
        record_activity(
            self.request.user,
            "prescription.created",
            f"Created prescription #{prescription.pk} for {prescription.patient.email}.",
        )

    def perform_update(self, serializer):
        prescription = serializer.save()
        record_activity(
            self.request.user,
            "prescription.updated",
            f"Updated prescription #{prescription.pk}.",
        )

    @decorators.action(detail=True, methods=("get",))
    def pdf(self, request, pk=None):
        prescription = self.get_object()
        from reportlab.lib import colors
        from reportlab.lib.enums import TA_CENTER
        from reportlab.lib.pagesizes import letter
        from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
        from reportlab.lib.units import inch
        from reportlab.platypus import (
            Paragraph,
            SimpleDocTemplate,
            Spacer,
            Table,
            TableStyle,
        )
        from xml.sax.saxutils import escape

        buffer = BytesIO()
        document = SimpleDocTemplate(
            buffer,
            pagesize=letter,
            rightMargin=0.7 * inch,
            leftMargin=0.7 * inch,
            topMargin=0.65 * inch,
            bottomMargin=0.65 * inch,
            title=f"Prescription {prescription.pk}",
        )
        styles = getSampleStyleSheet()
        styles.add(ParagraphStyle(name="CareflowTitle", parent=styles["Title"], alignment=TA_CENTER, textColor=colors.HexColor("#236f68")))
        body = styles["BodyText"]
        story = [
            Paragraph("Careflow · Digital prescription", styles["CareflowTitle"]),
            Spacer(1, 18),
            Paragraph(f"<b>Patient:</b> {escape(prescription.patient.get_full_name() or prescription.patient.email)}", body),
            Paragraph(f"<b>Doctor:</b> {escape(prescription.doctor.name if prescription.doctor else 'Not specified')}", body),
            Paragraph(f"<b>Date:</b> {prescription.prescribed_on.isoformat()}", body),
        ]
        if prescription.diagnosis:
            story.append(Paragraph(f"<b>Diagnosis:</b> {escape(prescription.diagnosis)}", body))
        story.append(Spacer(1, 14))
        table_rows = [["Medicine", "Dosage", "Frequency", "Duration", "Instructions"]]
        for item in prescription.items.all():
            table_rows.append(
                [
                    Paragraph(escape(item.medicine_name), body),
                    Paragraph(escape(item.dosage), body),
                    Paragraph(escape(item.frequency), body),
                    Paragraph(escape(item.duration or "—"), body),
                    Paragraph(escape(item.instructions or "—"), body),
                ]
            )
        column_widths = [width * inch for width in (1.35, 1.0, 1.05, 0.9, 2.0)]
        table = Table(table_rows, repeatRows=1, colWidths=column_widths)
        table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#eaf3f0")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#24463f")),
                    ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#dce7e3")),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("LEFTPADDING", (0, 0), (-1, -1), 6),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                    ("TOPPADDING", (0, 0), (-1, -1), 8),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
                ]
            )
        )
        story.append(table)
        if prescription.notes:
            story.extend((Spacer(1, 14), Paragraph(f"<b>Doctor's notes:</b> {escape(prescription.notes)}", body)))
        document.build(story)
        buffer.seek(0)
        return FileResponse(
            buffer,
            as_attachment=True,
            filename=f"careflow-prescription-{prescription.pk}.pdf",
            content_type="application/pdf",
        )


class MedicineOrderViewSet(viewsets.ModelViewSet):
    queryset = MedicineOrder.objects.select_related("patient").prefetch_related(
        "items",
        "items__medicine",
        "payments",
        "payments__method",
    )
    serializer_class = MedicineOrderSerializer
    filter_backends = (SearchFilter, OrderingFilter)
    search_fields = ("patient__email", "patient__first_name", "patient__last_name", "tracking_number")
    ordering_fields = ("created_at", "status", "total_amount")
    http_method_names = ("get", "post", "head", "options")

    def get_permissions(self):
        if self.action in ("list", "retrieve", "create", "cancel"):
            return (IsAuthenticated(),)
        return (IsAdminUser(),)

    def get_queryset(self):
        queryset = super().get_queryset()
        return queryset if self.request.user.is_staff else queryset.filter(patient=self.request.user)

    def perform_create(self, serializer):
        with transaction.atomic():
            order = serializer.save()
            method = serializer.validated_data["selected_payment_method"]
            PaymentTransaction.objects.create(
                order=order,
                amount=order.total_amount,
                method=method,
                payment_method=method.name,
            )
            for item in order.items.select_related("medicine"):
                medicine = item.medicine
                if (
                    medicine.owner_id is None
                    and medicine.is_available
                    and medicine.stock_quantity <= medicine.low_stock_threshold
                ):
                    record_activity(
                        self.request.user,
                        "medicine.low_stock",
                        f"Low stock alert for {medicine.name} after order #{order.pk}.",
                    )
            record_activity(self.request.user, "order.created", f"Created medicine order #{order.pk}.")

    def _set_order_status(self, order, next_status, allowed_statuses, action_name):
        with transaction.atomic():
            order = MedicineOrder.objects.select_for_update().get(pk=order.pk)
            if order.status not in allowed_statuses:
                return response.Response(
                    {"detail": f"An order with status '{order.status}' cannot be {action_name}."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            order.status = next_status
            order.save(update_fields=("status", "updated_at"))
            record_activity(
                self.request.user,
                f"order.{next_status}",
                f"Order #{order.pk} status updated to {next_status}.",
            )
        return response.Response(self.get_serializer(order).data)

    def _release_stock(self, order):
        for item in order.items.select_related("medicine"):
            medicine = Medicine.objects.select_for_update().get(pk=item.medicine_id)
            medicine.stock_quantity += item.quantity
            medicine.save(update_fields=("stock_quantity", "updated_at"))

    def _void_pending_payments(self, order):
        for payment in order.payments.filter(status=PaymentTransaction.Status.PENDING):
            payment.status = PaymentTransaction.Status.VOIDED
            payment.notes = "\n".join(filter(None, (payment.notes, "Voided because the order was cancelled before payment.")))
            payment.save(update_fields=("status", "notes", "updated_at"))

    @decorators.action(detail=True, methods=("post",), permission_classes=(IsAdminUser,))
    def approve(self, request, pk=None):
        order = self.get_object()
        return self._set_order_status(
            order, MedicineOrder.Status.APPROVED, (MedicineOrder.Status.PENDING,), "approved"
        )

    @decorators.action(detail=True, methods=("post",), permission_classes=(IsAdminUser,))
    def reject(self, request, pk=None):
        order = self.get_object()
        with transaction.atomic():
            order = MedicineOrder.objects.select_for_update().get(pk=order.pk)
            if order.status != MedicineOrder.Status.PENDING:
                return response.Response(
                    {"detail": "Only pending orders can be rejected."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if order.payments.filter(status=PaymentTransaction.Status.PAID).exists():
                return response.Response(
                    {"detail": "Record a refund before rejecting an order that has a paid transaction."},
                    status=status.HTTP_409_CONFLICT,
                )
            self._release_stock(order)
            self._void_pending_payments(order)
            return self._set_order_status(
                order, MedicineOrder.Status.REJECTED, (MedicineOrder.Status.PENDING,), "rejected"
            )

    @decorators.action(detail=True, methods=("post",), permission_classes=(IsAdminUser,))
    def process(self, request, pk=None):
        order = self.get_object()
        return self._set_order_status(
            order, MedicineOrder.Status.PROCESSING, (MedicineOrder.Status.APPROVED,), "processed"
        )

    @decorators.action(detail=True, methods=("post",), permission_classes=(IsAdminUser,))
    def ship(self, request, pk=None):
        order = self.get_object()
        tracking_number = str(request.data.get("tracking_number") or "").strip()
        if not tracking_number:
            return response.Response(
                {"tracking_number": ["Enter a tracking number before marking an order as shipped."]},
                status=status.HTTP_400_BAD_REQUEST,
            )
        with transaction.atomic():
            order = MedicineOrder.objects.select_for_update().get(pk=order.pk)
            if order.status != MedicineOrder.Status.PROCESSING:
                return response.Response(
                    {"detail": "Only processing orders can be shipped."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            order.tracking_number = tracking_number
            order.status = MedicineOrder.Status.SHIPPED
            order.save(update_fields=("tracking_number", "status", "updated_at"))
            record_activity(request.user, "order.shipped", f"Shipped order #{order.pk}.")
        return response.Response(self.get_serializer(order).data)

    @decorators.action(detail=True, methods=("post",))
    def deliver(self, request, pk=None):
        order = self.get_object()
        return self._set_order_status(
            order,
            MedicineOrder.Status.DELIVERED,
            (MedicineOrder.Status.OUT_FOR_DELIVERY,),
            "delivered",
        )

    @decorators.action(
        detail=True,
        methods=("post",),
        permission_classes=(IsAdminUser,),
        url_path="out-for-delivery",
    )
    def out_for_delivery(self, request, pk=None):
        order = self.get_object()
        return self._set_order_status(
            order,
            MedicineOrder.Status.OUT_FOR_DELIVERY,
            (MedicineOrder.Status.SHIPPED,),
            "marked out for delivery",
        )

    @decorators.action(detail=True, methods=("post",))
    def cancel(self, request, pk=None):
        order = self.get_object()
        with transaction.atomic():
            order = MedicineOrder.objects.select_for_update().get(pk=order.pk)
            if order.status not in (
                MedicineOrder.Status.PENDING,
                MedicineOrder.Status.APPROVED,
                MedicineOrder.Status.PROCESSING,
            ):
                return response.Response(
                    {"detail": "This order can no longer be cancelled."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if order.payments.filter(status=PaymentTransaction.Status.PAID).exists():
                return response.Response(
                    {"detail": "Record a refund before cancelling an order with a paid transaction."},
                    status=status.HTTP_409_CONFLICT,
                )
            self._release_stock(order)
            self._void_pending_payments(order)
            order.status = MedicineOrder.Status.CANCELLED
            order.save(update_fields=("status", "updated_at"))
            record_activity(request.user, "order.cancelled", f"Cancelled order #{order.pk}.")
        return response.Response(self.get_serializer(order).data)


class PaymentMethodViewSet(viewsets.ModelViewSet):
    serializer_class = PaymentMethodSerializer
    queryset = PaymentMethod.objects.all()
    http_method_names = ("get", "post", "put", "patch", "delete", "head", "options")
    filter_backends = (SearchFilter, OrderingFilter)
    search_fields = ("name", "description", "code", "provider")
    ordering_fields = ("name", "created_at", "is_enabled")

    def get_permissions(self):
        if self.action in ("list", "retrieve"):
            return (AllowAny(),)
        return (IsAdminUser(),)

    def get_queryset(self):
        queryset = super().get_queryset()
        if self.request.user.is_staff:
            return queryset
        return queryset.filter(is_enabled=True)


class PaymentTransactionViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = PaymentTransaction.objects.select_related(
        "order",
        "order__patient",
        "method",
    ).all()
    serializer_class = PaymentTransactionSerializer
    filter_backends = (SearchFilter, OrderingFilter)
    search_fields = (
        "order__patient__email",
        "provider_reference",
        "gateway_payment_id",
        "order__id",
    )
    ordering_fields = ("created_at", "amount", "status", "paid_at")

    def get_permissions(self):
        if self.action == "confirm_cash":
            return (IsAdminUser(),)
        return (IsAuthenticated(),)

    def get_queryset(self):
        queryset = super().get_queryset()
        return queryset if self.request.user.is_staff else queryset.filter(order__patient=self.request.user)

    @decorators.action(detail=True, methods=("post",))
    def initiate(self, request, pk=None):
        payment = self.get_object()
        if payment.order.patient_id != request.user.pk:
            raise PermissionDenied("You can only initiate payment for your own order.")
        if (
            not payment.method_id
            or payment.method.provider != PaymentMethod.Provider.RAZORPAY
        ):
            return response.Response(
                {"detail": "This payment method does not use online checkout."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not settings.RAZORPAY_KEY_ID or not settings.RAZORPAY_KEY_SECRET:
            return response.Response(
                {"detail": "Online payment is not configured on this server yet."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        if payment.status != PaymentTransaction.Status.PENDING:
            return response.Response(
                {"detail": "This payment is no longer pending."},
                status=status.HTTP_409_CONFLICT,
            )
        if payment.order.status in (MedicineOrder.Status.CANCELLED, MedicineOrder.Status.REJECTED):
            return response.Response(
                {"detail": "Payment cannot be initiated for a cancelled or rejected order."},
                status=status.HTTP_409_CONFLICT,
            )
        with transaction.atomic():
            payment = PaymentTransaction.objects.select_for_update().get(pk=payment.pk)
            if payment.status != PaymentTransaction.Status.PENDING:
                return response.Response(
                    {"detail": "This payment is no longer pending."},
                    status=status.HTTP_409_CONFLICT,
                )
            if not payment.gateway_order_id:
                payload = {
                    "amount": int(payment.amount * 100),
                    "currency": "INR",
                    "receipt": f"medicine-order-{payment.order_id}",
                    "notes": {"payment_transaction_id": str(payment.pk)},
                }
                try:
                    provider_order = razorpay_request("/orders", method="POST", payload=payload)
                except ValueError as error:
                    return response.Response(
                        {"detail": str(error)},
                        status=status.HTTP_502_BAD_GATEWAY,
                    )
                gateway_order_id = provider_order.get("id")
                if (
                    not gateway_order_id
                    or provider_order.get("amount") != payload["amount"]
                    or provider_order.get("currency") != "INR"
                ):
                    return response.Response(
                        {"detail": "The payment provider returned an invalid order."},
                        status=status.HTTP_502_BAD_GATEWAY,
                    )
                payment.gateway_order_id = gateway_order_id
                payment.save(update_fields=("gateway_order_id", "updated_at"))
        return response.Response(
            {
                "key_id": settings.RAZORPAY_KEY_ID,
                "gateway_order_id": payment.gateway_order_id,
                "amount": int(payment.amount * 100),
                "currency": "INR",
                "payment_id": payment.pk,
                "method": payment.method.checkout_method,
            }
        )

    @decorators.action(detail=True, methods=("post",))
    def verify(self, request, pk=None):
        payment = self.get_object()
        if payment.order.patient_id != request.user.pk:
            raise PermissionDenied("You can only verify payment for your own order.")
        if not payment.gateway_order_id:
            return response.Response(
                {"detail": "Initiate payment before verifying it."},
                status=status.HTTP_409_CONFLICT,
            )
        gateway_order_id = str(request.data.get("razorpay_order_id", ""))
        gateway_payment_id = str(request.data.get("razorpay_payment_id", ""))
        signature = str(request.data.get("razorpay_signature", ""))
        expected_signature = hmac.new(
            settings.RAZORPAY_KEY_SECRET.encode(),
            f"{gateway_order_id}|{gateway_payment_id}".encode(),
            hashlib.sha256,
        ).hexdigest()
        if (
            not settings.RAZORPAY_KEY_ID
            or not settings.RAZORPAY_KEY_SECRET
            or gateway_order_id != payment.gateway_order_id
            or not gateway_payment_id
            or not hmac.compare_digest(signature, expected_signature)
        ):
            return response.Response(
                {"detail": "Payment signature verification failed."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if (
            payment.status == PaymentTransaction.Status.PAID
            and payment.gateway_payment_id == gateway_payment_id
        ):
            return response.Response(self.get_serializer(payment).data)
        try:
            provider_payment = razorpay_request(f"/payments/{gateway_payment_id}")
        except ValueError as error:
            return response.Response(
                {"detail": str(error)},
                status=status.HTTP_502_BAD_GATEWAY,
            )
        if (
            provider_payment.get("id") != gateway_payment_id
            or provider_payment.get("order_id") != payment.gateway_order_id
            or provider_payment.get("amount") != int(payment.amount * 100)
            or provider_payment.get("currency") != "INR"
            or provider_payment.get("status") != "captured"
        ):
            return response.Response(
                {"detail": "The provider has not confirmed a captured payment for this order."},
                status=status.HTTP_409_CONFLICT,
            )
        with transaction.atomic():
            payment = PaymentTransaction.objects.select_for_update().get(pk=payment.pk)
            if (
                payment.status == PaymentTransaction.Status.PAID
                and payment.gateway_payment_id == gateway_payment_id
            ):
                return response.Response(self.get_serializer(payment).data)
            if payment.status != PaymentTransaction.Status.PENDING:
                return response.Response(
                    {"detail": "This payment is no longer pending."},
                    status=status.HTTP_409_CONFLICT,
                )
            if PaymentTransaction.objects.filter(
                gateway_payment_id=gateway_payment_id,
            ).exclude(pk=payment.pk).exists():
                return response.Response(
                    {"detail": "This provider transaction has already been recorded."},
                    status=status.HTTP_409_CONFLICT,
                )
            payment.status = PaymentTransaction.Status.PAID
            payment.gateway_payment_id = gateway_payment_id
            payment.provider_reference = gateway_payment_id
            payment.paid_at = timezone.now()
            payment.save(
                update_fields=(
                    "status",
                    "gateway_payment_id",
                    "provider_reference",
                    "paid_at",
                    "updated_at",
                )
            )
        record_activity(
            request.user,
            "payment.verified",
            f"Verified payment #{payment.pk} for order #{payment.order_id}.",
        )
        return response.Response(self.get_serializer(payment).data)

    @decorators.action(
        detail=True,
        methods=("post",),
        permission_classes=(IsAdminUser,),
        url_path="confirm-cash",
    )
    def confirm_cash(self, request, pk=None):
        payment = self.get_object()
        if (
            not payment.method_id
            or payment.method.provider != PaymentMethod.Provider.CASH_ON_DELIVERY
        ):
            return response.Response(
                {"detail": "Only cash-on-delivery payments can be confirmed here."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if payment.order.status != MedicineOrder.Status.DELIVERED:
            return response.Response(
                {"detail": "Confirm cash collection only after the order is delivered."},
                status=status.HTTP_409_CONFLICT,
            )
        if payment.status != PaymentTransaction.Status.PENDING:
            return response.Response(
                {"detail": "This payment is no longer pending."},
                status=status.HTTP_409_CONFLICT,
            )
        with transaction.atomic():
            payment = PaymentTransaction.objects.select_for_update().get(pk=payment.pk)
            if payment.status != PaymentTransaction.Status.PENDING:
                return response.Response(
                    {"detail": "This payment is no longer pending."},
                    status=status.HTTP_409_CONFLICT,
                )
            payment.status = PaymentTransaction.Status.PAID
            payment.paid_at = timezone.now()
            payment.save(update_fields=("status", "paid_at", "updated_at"))
        record_activity(
            request.user,
            "payment.cash_collected",
            f"Confirmed cash collection for order #{payment.order_id}.",
        )
        return response.Response(self.get_serializer(payment).data)


class AIRecommendationRecordViewSet(viewsets.ModelViewSet):
    queryset = AIRecommendationRecord.objects.select_related("patient", "reviewed_by").all()
    serializer_class = AIRecommendationRecordSerializer
    permission_classes = (IsAdminUser,)
    filter_backends = (SearchFilter, OrderingFilter)
    search_fields = ("patient__email", "assessment_summary", "suggested_specialty", "source_label")
    ordering_fields = ("created_at", "risk_level", "review_status")
    http_method_names = ("get", "post", "head", "options")

    def perform_create(self, serializer):
        record = serializer.save()
        record_activity(
            self.request.user,
            "ai_recommendation.logged",
            f"Logged an informational recommendation record #{record.pk} for clinical review.",
        )

    @decorators.action(detail=True, methods=("post",))
    def review(self, request, pk=None):
        record = self.get_object()
        review_status = request.data.get("review_status")
        if review_status not in (
            AIRecommendationRecord.ReviewStatus.APPROVED,
            AIRecommendationRecord.ReviewStatus.REJECTED,
        ):
            return response.Response(
                {"review_status": ["Choose approved or rejected after clinical review."]},
                status=status.HTTP_400_BAD_REQUEST,
            )
        record.review_status = review_status
        record.reviewed_by = request.user
        record.review_note = str(request.data.get("review_note", "")).strip()
        record.reviewed_at = timezone.now()
        record.save(update_fields=("review_status", "reviewed_by", "review_note", "reviewed_at"))
        record_activity(
            request.user,
            "ai_recommendation.reviewed",
            f"Reviewed informational recommendation #{record.pk} as {review_status}.",
        )
        return response.Response(self.get_serializer(record).data)


class SystemNotificationViewSet(viewsets.ModelViewSet):
    serializer_class = SystemNotificationSerializer
    permission_classes = (IsAuthenticated,)

    def get_queryset(self):
        queryset = SystemNotification.objects.select_related("recipient")
        if self.request.user.is_staff:
            return queryset
        return queryset.filter(
            (Q(recipient=self.request.user) | Q(recipient__isnull=True)),
            sent_at__isnull=False,
        )

    def get_permissions(self):
        if self.action in ("list", "retrieve", "mark_read"):
            return (IsAuthenticated(),)
        return (IsAdminUser(),)

    def perform_create(self, serializer):
        notification = serializer.save(
            sent_at=timezone.now()
            if not serializer.validated_data.get("scheduled_for")
            or serializer.validated_data["scheduled_for"] <= timezone.now()
            else None
        )
        record_activity(
            self.request.user,
            "notification.created",
            f"Created notification: {notification.title}.",
        )

    @decorators.action(detail=True, methods=("post",), permission_classes=(IsAuthenticated,))
    def mark_read(self, request, pk=None):
        notification = self.get_object()
        if notification.recipient_id is None:
            NotificationReceipt.objects.update_or_create(
                notification=notification,
                user=request.user,
                defaults={"read_at": timezone.now()},
            )
        elif notification.recipient_id == request.user.pk:
            notification.read_at = timezone.now()
            notification.save(update_fields=("read_at",))
        else:
            raise PermissionDenied("You cannot update this notification.")
        return response.Response({"detail": "Notification marked as read."})

    @decorators.action(detail=True, methods=("post",), permission_classes=(IsAdminUser,))
    def send(self, request, pk=None):
        notification = self.get_object()
        notification.sent_at = timezone.now()
        notification.save(update_fields=("sent_at",))
        record_activity(request.user, "notification.sent", f"Sent notification: {notification.title}.")
        return response.Response(self.get_serializer(notification).data)


class AdminSettingsView(APIView):
    permission_classes = (IsAdminUser,)

    def get(self, request):
        setting = WebsiteSetting.objects.first()
        if setting is None:
            setting = WebsiteSetting.objects.create()
        return response.Response(WebsiteSettingSerializer(setting, context={"request": request}).data)

    def patch(self, request):
        setting = WebsiteSetting.objects.first() or WebsiteSetting.objects.create()
        serializer = WebsiteSettingSerializer(setting, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        setting = serializer.save()
        record_activity(request.user, "settings.updated", "Updated website and administration settings.")
        return response.Response(serializer.data)


class AdminActivityView(generics.ListAPIView):
    permission_classes = (IsAdminUser,)

    def get(self, request):
        activities = SystemActivity.objects.select_related("actor")[:100]
        return response.Response([
            {
                "id": activity.pk,
                "actor": activity.actor.get_full_name() or activity.actor.email if activity.actor else None,
                "action": activity.action,
                "summary": activity.summary,
                "occurred_at": activity.occurred_at,
            }
            for activity in activities
        ])


class AdminBackupView(APIView):
    permission_classes = (IsAdminUser,)

    def get(self, request):
        output = StringIO()
        call_command(
            "dumpdata",
            "accounts",
            "clinic",
            format="json",
            indent=2,
            stdout=output,
        )
        backup = HttpResponse(output.getvalue(), content_type="application/json")
        backup["Content-Disposition"] = 'attachment; filename="careflow-backup.json"'
        record_activity(request.user, "database.backup", "Downloaded an application database backup.")
        return backup


class AdminDashboardView(APIView):
    permission_classes = (IsAdminUser,)

    def get(self, request):
        today = timezone.localdate()
        appointments = Appointment.objects.all()
        orders = MedicineOrder.objects.all()
        payments = PaymentTransaction.objects.all()
        patients = User.objects.filter(role=User.Role.PATIENT, is_staff=False)
        month_rows = []
        for offset in range(5, -1, -1):
            month_index = today.month - offset
            year = today.year
            while month_index <= 0:
                month_index += 12
                year -= 1
            monthly = appointments.filter(
                appointment_date__year=year,
                appointment_date__month=month_index,
            )
            patient_count = patients.filter(date_joined__year=year, date_joined__month=month_index).count()
            revenue = payments.filter(
                updated_at__year=year,
                updated_at__month=month_index,
                status=PaymentTransaction.Status.PAID,
            ).aggregate(total=Sum("amount"))["total"] or Decimal("0.00")
            month_rows.append(
                {
                    "month": date(year, month_index, 1).strftime("%b"),
                    "total": monthly.count(),
                    "completed": monthly.filter(status=Appointment.Status.COMPLETED).count(),
                    "cancelled": monthly.filter(status=Appointment.Status.CANCELLED).count(),
                    "patients_registered": patient_count,
                    "revenue": revenue,
                }
            )

        recent_activity = SystemActivity.objects.select_related("actor")[:10]
        recent_notifications = SystemNotification.objects.select_related("recipient").order_by("-created_at")[:8]
        return response.Response(
            {
                "totals": {
                    "patients": patients.count(),
                    "doctors": Doctor.objects.count(),
                    "doctors_pending_approval": Doctor.objects.filter(is_approved=False).count(),
                    "appointments": appointments.count(),
                    "today_appointments": appointments.filter(appointment_date=today).count(),
                    "pending_appointments": appointments.filter(status=Appointment.Status.PENDING).count(),
                    "completed_appointments": appointments.filter(status=Appointment.Status.COMPLETED).count(),
                    "cancelled_appointments": appointments.filter(status=Appointment.Status.CANCELLED).count(),
                    "medicine_orders": orders.count(),
                    "pending_orders": orders.filter(status=MedicineOrder.Status.PENDING).count(),
                    "total_revenue": payments.filter(status=PaymentTransaction.Status.PAID).aggregate(
                        total=Sum("amount")
                    )["total"] or Decimal("0.00"),
                    "pending_payments": payments.filter(status=PaymentTransaction.Status.PENDING).count(),
                    "low_stock_medicines": Medicine.objects.filter(
                        owner__isnull=True,
                        is_available=True,
                        stock_quantity__lte=F("low_stock_threshold"),
                    ).count(),
                    "pending_ai_reviews": AIRecommendationRecord.objects.filter(
                        review_status=AIRecommendationRecord.ReviewStatus.PENDING,
                    ).count(),
                },
                "monthly_appointments": month_rows,
                "monthly_patient_registrations": [
                    {"month": row["month"], "total": row["patients_registered"]} for row in month_rows
                ],
                "monthly_revenue": [{"month": row["month"], "total": row["revenue"]} for row in month_rows],
                "recent_activity": [
                    {
                        "id": activity.pk,
                        "action": activity.action,
                        "summary": activity.summary,
                        "actor": activity.actor.get_full_name() if activity.actor else None,
                        "occurred_at": activity.occurred_at,
                    }
                    for activity in recent_activity
                ],
                "recent_notifications": [
                    {
                        "id": notification.pk,
                        "title": notification.title,
                        "message": notification.message,
                        "category": notification.category,
                        "sent_at": notification.sent_at,
                        "scheduled_for": notification.scheduled_for,
                        "recipient": notification.recipient.email if notification.recipient else None,
                    }
                    for notification in recent_notifications
                ],
            }
        )


def csv_response(filename, headers, rows):
    http_response = HttpResponse(content_type="text/csv; charset=utf-8")
    http_response["Content-Disposition"] = f'attachment; filename="{filename}"'
    writer = csv.writer(http_response)
    writer.writerow(headers)
    for row in rows:
        safe_row = []
        for value in row:
            cell = "" if value is None else str(value)
            if cell.startswith(("=", "+", "-", "@")):
                cell = "'" + cell
            safe_row.append(cell)
        writer.writerow(safe_row)
    return http_response


class PatientReportView(APIView):
    permission_classes = (IsAdminUser,)

    def get(self, request):
        patients = User.objects.filter(role=User.Role.PATIENT, is_staff=False).order_by("id")
        rows = patients.values_list(
            "id", "email", "first_name", "last_name", "phone_number", "is_active", "date_joined"
        )
        return csv_response(
            "careflow-patients.csv",
            ("id", "email", "first_name", "last_name", "phone", "active", "registered_at"),
            rows,
        )


class DoctorReportView(APIView):
    permission_classes = (IsAdminUser,)

    def get(self, request):
        rows = Doctor.objects.order_by("id").values_list(
            "id", "name", "email", "specialization", "experience_years", "is_available"
        )
        return csv_response(
            "careflow-doctors.csv",
            ("id", "name", "email", "specialization", "experience_years", "available"),
            rows,
        )


class AppointmentReportView(APIView):
    permission_classes = (IsAdminUser,)

    def get(self, request):
        rows = Appointment.objects.select_related("patient", "doctor").order_by("id").values_list(
            "id",
            "patient__email",
            "doctor__name",
            "appointment_date",
            "appointment_time",
            "status",
            "reason",
        )
        return csv_response(
            "careflow-appointments.csv",
            ("id", "patient_email", "doctor", "date", "time", "status", "reason"),
            rows,
        )


class MedicineReportView(APIView):
    permission_classes = (IsAdminUser,)

    def get(self, request):
        rows = Medicine.objects.filter(owner__isnull=True).order_by("id").values_list(
            "id",
            "name",
            "generic_name",
            "category",
            "price",
            "stock_quantity",
            "low_stock_threshold",
            "expiry_date",
            "is_available",
            "supplier__name",
        )
        return csv_response(
            "careflow-medicines.csv",
            (
                "id",
                "name",
                "generic_name",
                "category",
                "price",
                "stock_quantity",
                "low_stock_threshold",
                "expiry_date",
                "available",
                "supplier",
            ),
            rows,
        )


class OrderReportView(APIView):
    permission_classes = (IsAdminUser,)

    def get(self, request):
        rows = MedicineOrder.objects.select_related("patient").order_by("id").values_list(
            "id",
            "patient__email",
            "status",
            "total_amount",
            "tracking_number",
            "created_at",
        )
        return csv_response(
            "careflow-orders.csv",
            ("id", "patient_email", "status", "total_amount", "tracking_number", "created_at"),
            rows,
        )


class PaymentReportView(APIView):
    permission_classes = (IsAdminUser,)

    def get(self, request):
        rows = PaymentTransaction.objects.select_related("order", "order__patient").order_by("id").values_list(
            "id",
            "order_id",
            "order__patient__email",
            "amount",
            "payment_method",
            "status",
            "provider_reference",
            "created_at",
        )
        return csv_response(
            "careflow-payments.csv",
            ("id", "order_id", "patient_email", "amount", "payment_method", "status", "reference", "created_at"),
            rows,
        )


class DoctorPerformanceReportView(APIView):
    permission_classes = (IsAdminUser,)

    def get(self, request):
        rows = Doctor.objects.annotate(
            appointment_count=Count("appointments"),
            completed_count=Count("appointments", filter=Q(appointments__status=Appointment.Status.COMPLETED)),
        ).order_by("id").values_list(
            "id",
            "name",
            "specialization",
            "experience_years",
            "consultation_fee",
            "appointment_count",
            "completed_count",
            "is_approved",
            "is_available",
        )
        return csv_response(
            "careflow-doctor-performance.csv",
            (
                "id",
                "name",
                "specialization",
                "experience_years",
                "consultation_fee",
                "appointments",
                "completed_appointments",
                "approved",
                "available",
            ),
            rows,
        )


class MedicalHistoryView(APIView):
    permission_classes = (IsAuthenticated,)

    def get(self, request):
        patient = request.user
        appointments = Appointment.objects.filter(patient=patient).select_related("doctor")
        prescriptions = Prescription.objects.filter(patient=patient).select_related("doctor").prefetch_related("items")
        medication_logs = MedicationLog.objects.filter(patient=patient).select_related(
            "schedule",
            "schedule__medicine",
        )
        return response.Response(
            {
                "appointments": AppointmentSerializer(appointments, many=True, context={"request": request}).data,
                "prescriptions": PrescriptionSerializer(prescriptions, many=True, context={"request": request}).data,
                "medication_logs": MedicationLogSerializer(
                    medication_logs,
                    many=True,
                    context={"request": request},
                ).data,
            }
        )


class ContactMessageCreateView(generics.CreateAPIView):
    queryset = ContactMessage.objects.all()
    serializer_class = ContactMessageSerializer
    permission_classes = (AllowAny,)
    authentication_classes = ()
    parser_classes = (JSONParser,)
    throttle_classes = (AnonRateThrottle,)

    def perform_create(self, serializer):
        message = serializer.save()
        record_activity(
            None,
            "contact.received",
            f"Received a support message about {message.subject}.",
        )
