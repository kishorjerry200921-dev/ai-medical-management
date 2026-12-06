from django.contrib.auth import get_user_model
from django.contrib.auth import password_validation
from django.conf import settings
from django.db import transaction
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import ValidationError

from .models import (
    AIRecommendationRecord,
    Appointment,
    Doctor,
    ContactMessage,
    MedicineOrder,
    MedicineOrderItem,
    MedicationLog,
    MedicationSchedule,
    Medicine,
    PaymentMethod,
    PaymentTransaction,
    Prescription,
    PrescriptionItem,
    MedicalDocument,
    PatientReview,
    Specialization,
    SupportTicket,
    Supplier,
    SystemNotification,
    WebsiteSetting,
)

User = get_user_model()


class PaymentMethodSerializer(serializers.ModelSerializer):
    checkout_available = serializers.SerializerMethodField()

    class Meta:
        model = PaymentMethod
        fields = (
            "id",
            "code",
            "name",
            "description",
            "provider",
            "checkout_method",
            "is_enabled",
            "checkout_available",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "created_at", "updated_at", "checkout_available")

    def get_checkout_available(self, method):
        if not method.is_enabled:
            return False
        if method.provider == PaymentMethod.Provider.CASH_ON_DELIVERY:
            return True
        return bool(settings.RAZORPAY_KEY_ID and settings.RAZORPAY_KEY_SECRET)

    def validate(self, attrs):
        provider = attrs.get("provider", getattr(self.instance, "provider", None))
        checkout_method = attrs.get(
            "checkout_method",
            getattr(self.instance, "checkout_method", ""),
        )
        if provider == PaymentMethod.Provider.RAZORPAY and not checkout_method:
            raise serializers.ValidationError(
                {"checkout_method": "Select the payment type handled by Razorpay."}
            )
        if provider == PaymentMethod.Provider.CASH_ON_DELIVERY and checkout_method:
            raise serializers.ValidationError(
                {"checkout_method": "Cash on delivery does not use an online checkout type."}
            )
        return attrs


class DoctorSerializer(serializers.ModelSerializer):
    class Meta:
        model = Doctor
        fields = "__all__"
        read_only_fields = ("created_at", "updated_at")


class PatientSerializer(serializers.ModelSerializer):
    appointment_count = serializers.IntegerField(read_only=True)
    password = serializers.CharField(write_only=True, required=True, min_length=8)

    class Meta:
        model = User
        fields = (
            "id",
            "username",
            "email",
            "first_name",
            "last_name",
            "phone_number",
            "age",
            "gender",
            "address",
            "profile_image",
            "date_of_birth",
            "blood_type",
            "role",
            "is_active",
            "date_joined",
            "appointment_count",
            "password",
        )
        read_only_fields = ("id", "role", "date_joined")

    def validate_password(self, value):
        password_validation.validate_password(value)
        return value

    def create(self, validated_data):
        password = validated_data.pop("password")
        validated_data["role"] = User.Role.PATIENT
        return User.objects.create_user(password=password, **validated_data)

    def update(self, instance, validated_data):
        validated_data.pop("password", None)
        return super().update(instance, validated_data)


class AppointmentSerializer(serializers.ModelSerializer):
    doctor_name = serializers.CharField(source="doctor.name", read_only=True)
    specialization = serializers.CharField(source="doctor.specialization", read_only=True)

    class Meta:
        model = Appointment
        fields = (
            "id",
            "patient",
            "doctor",
            "doctor_name",
            "specialization",
            "appointment_date",
            "appointment_time",
            "status",
            "reason",
            "notes",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "patient", "status", "created_at", "updated_at")

    def validate(self, attrs):
        doctor = attrs.get("doctor", getattr(self.instance, "doctor", None))
        date = attrs.get("appointment_date", getattr(self.instance, "appointment_date", None))
        time = attrs.get("appointment_time", getattr(self.instance, "appointment_time", None))
        slot_changed = (
            self.instance is None
            or "doctor" in attrs
            or "appointment_date" in attrs
            or "appointment_time" in attrs
        )
        if slot_changed and date and date < timezone.localdate():
            raise serializers.ValidationError({"appointment_date": "Appointments cannot be booked in the past."})
        if (
            slot_changed
            and date == timezone.localdate()
            and time
            and time <= timezone.localtime().time().replace(second=0, microsecond=0)
        ):
            raise serializers.ValidationError({"appointment_time": "Choose a future time for today's appointment."})
        if slot_changed and doctor and not doctor.is_available:
            raise serializers.ValidationError({"doctor": "This doctor is not currently accepting appointments."})
        if slot_changed and doctor and date and doctor.available_days:
            configured_days = {str(day).strip().lower() for day in doctor.available_days}
            appointment_day = date.strftime("%A").lower()
            abbreviated_day = date.strftime("%a").lower()
            if appointment_day not in configured_days and abbreviated_day not in configured_days:
                raise serializers.ValidationError({"appointment_date": "This doctor is not available on the selected day."})
        if slot_changed and doctor and time and doctor.available_hours:
            configured_times = {str(value).strip()[:5] for value in doctor.available_hours}
            if time.strftime("%H:%M") not in configured_times:
                raise serializers.ValidationError({"appointment_time": "Choose one of this doctor's available time slots."})
        if slot_changed:
            conflict = Appointment.objects.filter(
                doctor=doctor,
                appointment_date=date,
                appointment_time=time,
                status__in=(Appointment.Status.PENDING, Appointment.Status.CONFIRMED),
            )
            if self.instance:
                conflict = conflict.exclude(pk=self.instance.pk)
            if doctor and date and time and conflict.exists():
                raise serializers.ValidationError({"appointment_time": "This time slot is already booked."})
        return attrs


class AdminAppointmentSerializer(AppointmentSerializer):
    patient = serializers.PrimaryKeyRelatedField(queryset=User.objects.all())
    status = serializers.ChoiceField(choices=Appointment.Status.choices, required=False)


class MedicineSerializer(serializers.ModelSerializer):
    supplier_name = serializers.CharField(source="supplier.name", read_only=True, allow_null=True)

    class Meta:
        model = Medicine
        fields = "__all__"
        read_only_fields = ("owner", "created_at", "updated_at")

    def validate_price(self, value):
        if value is not None and value < 0:
            raise serializers.ValidationError("Price cannot be negative.")
        return value


class SupplierSerializer(serializers.ModelSerializer):
    class Meta:
        model = Supplier
        fields = "__all__"
        read_only_fields = ("id", "created_at", "updated_at")


class MedicineOrderItemSerializer(serializers.ModelSerializer):
    medicine_name = serializers.CharField(source="medicine.name", read_only=True)
    medicine_category = serializers.CharField(source="medicine.category", read_only=True)

    class Meta:
        model = MedicineOrderItem
        fields = ("id", "medicine", "medicine_name", "medicine_category", "quantity", "unit_price")
        read_only_fields = ("id", "unit_price")

    def validate_quantity(self, quantity):
        if quantity < 1:
            raise serializers.ValidationError("Order at least one unit.")
        return quantity


class MedicineOrderSerializer(serializers.ModelSerializer):
    patient_name = serializers.CharField(source="patient.get_full_name", read_only=True)
    patient_email = serializers.EmailField(source="patient.email", read_only=True)
    payment = serializers.SerializerMethodField()
    payment_method_id = serializers.PrimaryKeyRelatedField(
        source="selected_payment_method",
        queryset=PaymentMethod.objects.filter(is_enabled=True),
        write_only=True,
        required=False,
    )
    items = MedicineOrderItemSerializer(many=True)
    patient = serializers.PrimaryKeyRelatedField(
        queryset=User.objects.filter(role=User.Role.PATIENT, is_staff=False),
        required=False,
    )

    class Meta:
        model = MedicineOrder
        fields = (
            "id",
            "patient",
            "patient_name",
            "patient_email",
            "delivery_address",
            "contact_phone",
            "status",
            "total_amount",
            "tracking_number",
            "items",
            "payment",
            "payment_method_id",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "status", "total_amount", "tracking_number", "created_at", "updated_at")

    def validate(self, attrs):
        request = self.context.get("request")
        if request and not request.user.is_staff:
            attrs["patient"] = request.user
        elif not attrs.get("patient"):
            raise serializers.ValidationError({"patient": "Select a patient for this order."})
        method = attrs.get("selected_payment_method")
        if method is None:
            method = PaymentMethod.objects.filter(
                code="cash_on_delivery",
                is_enabled=True,
            ).first()
            if method is None:
                raise serializers.ValidationError(
                    {"payment_method_id": "Choose an enabled payment method."}
                )
            attrs["selected_payment_method"] = method
        if (
            method.provider == PaymentMethod.Provider.RAZORPAY
            and not (settings.RAZORPAY_KEY_ID and settings.RAZORPAY_KEY_SECRET)
        ):
            raise serializers.ValidationError(
                {"payment_method_id": "Online payment is not configured on this server yet."}
            )
        items = attrs.get("items", [])
        if not items:
            raise serializers.ValidationError({"items": "Add at least one medicine to the order."})
        medicine_ids = [item["medicine"].id for item in items]
        if len(medicine_ids) != len(set(medicine_ids)):
            raise serializers.ValidationError({"items": "Each medicine may only appear once per order."})
        return attrs

    def create(self, validated_data):
        validated_data = dict(validated_data)
        item_data = validated_data.pop("items")
        validated_data.pop("selected_payment_method")
        total_amount = 0
        with transaction.atomic():
            order = MedicineOrder.objects.create(**validated_data)
            for item in item_data:
                medicine = Medicine.objects.select_for_update().get(pk=item["medicine"].pk)
                quantity = item["quantity"]
                if medicine.owner_id is not None or not medicine.is_available:
                    raise ValidationError({"items": f"{medicine.name} is not available for sale."})
                if medicine.price is None:
                    raise ValidationError({"items": f"A price has not been configured for {medicine.name}."})
                if medicine.expiry_date and medicine.expiry_date <= timezone.localdate():
                    raise ValidationError({"items": f"{medicine.name} is expired and cannot be ordered."})
                if medicine.stock_quantity < quantity:
                    raise ValidationError({"items": f"Insufficient stock for {medicine.name}."})
                medicine.stock_quantity -= quantity
                medicine.save(update_fields=("stock_quantity", "updated_at"))
                unit_price = medicine.price
                total_amount += unit_price * quantity
                MedicineOrderItem.objects.create(
                    order=order,
                    medicine=medicine,
                    quantity=quantity,
                    unit_price=unit_price,
                )
            order.total_amount = total_amount
            order.save(update_fields=("total_amount", "updated_at"))
        return order

    def get_payment(self, order):
        payment = next(iter(order.payments.all()), None)
        if payment is None:
            return None
        return PaymentTransactionSerializer(payment, context=self.context).data


class PaymentTransactionSerializer(serializers.ModelSerializer):
    patient_name = serializers.CharField(source="order.patient.get_full_name", read_only=True)
    order_status = serializers.CharField(source="order.status", read_only=True)
    payment_method_id = serializers.IntegerField(source="method_id", read_only=True, allow_null=True)
    payment_method_name = serializers.SerializerMethodField()
    payment_method_provider = serializers.SerializerMethodField()
    checkout_method = serializers.CharField(source="method.checkout_method", read_only=True, allow_null=True)
    checkout_available = serializers.SerializerMethodField()
    transaction_id = serializers.SerializerMethodField()
    payment_date = serializers.DateTimeField(source="paid_at", read_only=True, allow_null=True)

    class Meta:
        model = PaymentTransaction
        fields = (
            "id",
            "order",
            "order_status",
            "patient_name",
            "amount",
            "payment_method_id",
            "payment_method",
            "payment_method_name",
            "payment_method_provider",
            "checkout_method",
            "checkout_available",
            "provider_reference",
            "transaction_id",
            "status",
            "notes",
            "payment_date",
            "created_at",
            "updated_at",
        )
        read_only_fields = fields

    def get_payment_method_name(self, payment):
        return payment.method.name if payment.method_id else payment.payment_method or "Not specified"

    def get_payment_method_provider(self, payment):
        return payment.method.provider if payment.method_id else ""

    def get_checkout_available(self, payment):
        if not payment.method_id or not payment.method.is_enabled:
            return False
        if payment.method.provider == PaymentMethod.Provider.CASH_ON_DELIVERY:
            return True
        return bool(settings.RAZORPAY_KEY_ID and settings.RAZORPAY_KEY_SECRET)

    def get_transaction_id(self, payment):
        return payment.gateway_payment_id or payment.provider_reference


class AIRecommendationRecordSerializer(serializers.ModelSerializer):
    patient_name = serializers.CharField(source="patient.get_full_name", read_only=True)
    reviewed_by_name = serializers.CharField(source="reviewed_by.get_full_name", read_only=True, allow_null=True)

    class Meta:
        model = AIRecommendationRecord
        fields = "__all__"
        read_only_fields = (
            "id",
            "clinical_disclaimer",
            "review_status",
            "reviewed_by",
            "review_note",
            "reviewed_at",
            "created_at",
        )


class MedicationScheduleSerializer(serializers.ModelSerializer):
    medicine_name = serializers.CharField(source="medicine.name", read_only=True)
    patient = serializers.PrimaryKeyRelatedField(read_only=True)

    class Meta:
        model = MedicationSchedule
        fields = (
            "id",
            "patient",
            "medicine",
            "medicine_name",
            "dosage",
            "frequency",
            "reminder_times",
            "start_date",
            "end_date",
            "instructions",
            "is_active",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("id", "patient", "created_at", "updated_at")

    def validate_medicine(self, medicine):
        user = self.context["request"].user
        if user.is_staff:
            return medicine
        if medicine.owner_id is not None and medicine.owner_id != user.pk:
            raise serializers.ValidationError("You cannot use another patient's personal medicine record.")
        if medicine.owner_id is None and not medicine.is_available:
            raise serializers.ValidationError("This medicine is not currently available.")
        return medicine

    def validate(self, attrs):
        start = attrs.get("start_date", getattr(self.instance, "start_date", None))
        end = attrs.get("end_date", getattr(self.instance, "end_date", None))
        if start and end and end < start:
            raise serializers.ValidationError({"end_date": "The end date must be on or after the start date."})
        return attrs

    def validate_reminder_times(self, values):
        if not isinstance(values, list) or not values:
            raise serializers.ValidationError("Add at least one reminder time.")
        if any(not isinstance(value, str) for value in values):
            raise serializers.ValidationError("Use 24-hour times in HH:MM format.")
        if len(values) != len(set(values)):
            raise serializers.ValidationError("Reminder times must be unique.")
        for value in values:
            if len(value) != 5 or value[2] != ":":
                raise serializers.ValidationError("Use 24-hour times in HH:MM format.")
            try:
                hour, minute = (int(part) for part in value.split(":"))
            except ValueError as exc:
                raise serializers.ValidationError("Use 24-hour times in HH:MM format.") from exc
            if hour > 23 or minute > 59:
                raise serializers.ValidationError("Reminder times must be valid 24-hour times.")
        return values


class MedicationLogSerializer(serializers.ModelSerializer):
    medicine_name = serializers.CharField(source="schedule.medicine.name", read_only=True)
    dosage = serializers.CharField(source="schedule.dosage", read_only=True)
    patient = serializers.PrimaryKeyRelatedField(read_only=True)

    class Meta:
        model = MedicationLog
        fields = (
            "id",
            "patient",
            "schedule",
            "medicine_name",
            "dosage",
            "scheduled_date",
            "reminder_time",
            "status",
            "completed_at",
            "created_at",
        )
        read_only_fields = ("id", "patient", "status", "completed_at", "created_at")

    def validate(self, attrs):
        schedule = attrs.get("schedule", getattr(self.instance, "schedule", None))
        scheduled_date = attrs.get("scheduled_date", getattr(self.instance, "scheduled_date", None))
        reminder_time = attrs.get("reminder_time", getattr(self.instance, "reminder_time", None))
        user = self.context["request"].user
        if not user.is_staff and schedule and schedule.patient_id != user.pk:
            raise serializers.ValidationError({"schedule": "You can only log your own medication schedule."})
        if schedule and reminder_time and reminder_time.strftime("%H:%M") not in schedule.reminder_times:
            raise serializers.ValidationError({"reminder_time": "This time is not in the medication schedule."})
        if schedule and scheduled_date:
            if scheduled_date < schedule.start_date:
                raise serializers.ValidationError({"scheduled_date": "The schedule has not started yet."})
            if schedule.end_date and scheduled_date > schedule.end_date:
                raise serializers.ValidationError({"scheduled_date": "The medication schedule has ended."})
        return attrs


class PrescriptionItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = PrescriptionItem
        exclude = ("prescription",)


class PrescriptionSerializer(serializers.ModelSerializer):
    items = PrescriptionItemSerializer(many=True)
    patient_name = serializers.CharField(source="patient.get_full_name", read_only=True)
    doctor_name = serializers.CharField(source="doctor.name", read_only=True, allow_null=True)

    class Meta:
        model = Prescription
        fields = (
            "id",
            "patient",
            "patient_name",
            "doctor",
            "doctor_name",
            "appointment",
            "diagnosis",
            "notes",
            "prescribed_on",
            "items",
            "created_at",
        )
        read_only_fields = ("id", "created_at")

    def create(self, validated_data):
        items = validated_data.pop("items")
        prescription = Prescription.objects.create(**validated_data)
        PrescriptionItem.objects.bulk_create(
            [PrescriptionItem(prescription=prescription, **item) for item in items]
        )
        return prescription

    def update(self, instance, validated_data):
        items = validated_data.pop("items", None)
        for field, value in validated_data.items():
            setattr(instance, field, value)
        instance.save()
        if items is not None:
            instance.items.all().delete()
            PrescriptionItem.objects.bulk_create(
                [PrescriptionItem(prescription=instance, **item) for item in items]
            )
        return instance


class SystemNotificationSerializer(serializers.ModelSerializer):
    is_read = serializers.SerializerMethodField()

    class Meta:
        model = SystemNotification
        fields = (
            "id",
            "recipient",
            "title",
            "message",
            "category",
            "scheduled_for",
            "sent_at",
            "read_at",
            "is_read",
            "created_at",
        )
        read_only_fields = ("id", "sent_at", "read_at", "is_read", "created_at")

    def get_is_read(self, notification):
        if notification.recipient_id is not None:
            return notification.read_at is not None
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return False
        return notification.receipts.filter(
            user=request.user,
            read_at__isnull=False,
        ).exists()


class ContactMessageSerializer(serializers.ModelSerializer):
    class Meta:
        model = ContactMessage
        fields = ("id", "name", "email", "subject", "message", "created_at")
        read_only_fields = ("id", "created_at")


class SpecializationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Specialization
        fields = "__all__"
        read_only_fields = ("id", "created_at", "updated_at")


class MedicalDocumentSerializer(serializers.ModelSerializer):
    patient_name = serializers.CharField(source="patient.get_full_name", read_only=True)
    file_url = serializers.SerializerMethodField()

    class Meta:
        model = MedicalDocument
        fields = "__all__"
        read_only_fields = ("id", "uploaded_by", "consented_at", "created_at", "updated_at")

    def get_file_url(self, document):
        request = self.context.get("request")
        if not document.file:
            return None
        return request.build_absolute_uri(document.file.url) if request else document.file.url

    def create(self, validated_data):
        request = self.context["request"]
        if not request.user.is_staff:
            validated_data["patient"] = request.user
        validated_data["uploaded_by"] = request.user
        if validated_data.get("consented"):
            validated_data["consented_at"] = timezone.now()
        return super().create(validated_data)


class SupportTicketSerializer(serializers.ModelSerializer):
    patient_name = serializers.CharField(source="patient.get_full_name", read_only=True)
    assigned_to_name = serializers.CharField(source="assigned_to.get_full_name", read_only=True, allow_null=True)

    class Meta:
        model = SupportTicket
        fields = "__all__"
        read_only_fields = ("id", "patient", "assigned_to", "created_at", "updated_at")


class PatientReviewSerializer(serializers.ModelSerializer):
    patient_name = serializers.CharField(source="patient.get_full_name", read_only=True)
    doctor_name = serializers.CharField(source="doctor.name", read_only=True)

    class Meta:
        model = PatientReview
        fields = "__all__"
        read_only_fields = ("id", "patient", "created_at", "updated_at")


class WebsiteSettingSerializer(serializers.ModelSerializer):
    class Meta:
        model = WebsiteSetting
        fields = "__all__"
        read_only_fields = ("id", "updated_at")
