import base64
import hashlib
import hmac
import tempfile
from datetime import timedelta
from decimal import Decimal
from io import StringIO

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.test import override_settings
from unittest.mock import patch
from django.utils import timezone
from django.test import TestCase
from rest_framework.test import APIClient

from .models import (
    AIRecommendationRecord,
    Appointment,
    ContactMessage,
    Doctor,
    MedicineOrder,
    PaymentTransaction,
    Medicine,
    PaymentMethod,
    MedicationLog,
    MedicationSchedule,
    Prescription,
    PrescriptionItem,
    SystemNotification,
)

User = get_user_model()


class AppointmentApiTests(TestCase):
    def setUp(self):
        self.patient = User.objects.create_user(
            username="patient@example.com",
            email="patient@example.com",
            password="W!nter-River-4092",
        )
        self.other_patient = User.objects.create_user(
            username="other@example.com",
            email="other@example.com",
            password="W!nter-River-4092",
        )
        self.admin = User.objects.create_superuser(
            username="admin@example.com",
            email="admin@example.com",
            password="W!nter-River-4092",
        )
        self.client = APIClient()
        self.doctor = Doctor.objects.create(
            name="Dr. Test Warren",
            specialization="Cardiology",
        )
        self.client.force_authenticate(self.patient)

    def test_csrf_endpoint_returns_token_for_cross_origin_clients(self):
        response = APIClient().get("/api/csrf/")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["csrfToken"])
        self.assertIn("csrftoken", response.cookies)

    def create_appointment(self, patient=None, appointment_time="10:00:00"):
        return Appointment.objects.create(
            patient=patient or self.patient,
            doctor=self.doctor,
            appointment_date=timezone.localdate() + timedelta(days=2),
            appointment_time=appointment_time,
        )

    def test_patient_can_only_list_own_appointments(self):
        own = self.create_appointment()
        self.create_appointment(patient=self.other_patient, appointment_time="11:00:00")

        response = self.client.get("/api/appointments/")

        self.assertEqual(response.status_code, 200)
        returned_ids = {row["id"] for row in response.data["results"]}
        self.assertEqual(returned_ids, {own.id})

    def test_patient_cancels_without_deleting_history(self):
        appointment = self.create_appointment()

        response = self.client.post(f"/api/appointments/{appointment.pk}/cancel/")

        self.assertEqual(response.status_code, 200)
        appointment.refresh_from_db()
        self.assertEqual(appointment.status, Appointment.Status.CANCELLED)
        self.assertTrue(Appointment.objects.filter(pk=appointment.pk).exists())

    def test_patient_can_reschedule_and_is_notified(self):
        appointment = self.create_appointment()
        new_date = (timezone.localdate() + timedelta(days=3)).isoformat()

        response = self.client.post(
            f"/api/appointments/{appointment.pk}/reschedule/",
            {"appointment_date": new_date, "appointment_time": "14:30:00"},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        appointment.refresh_from_db()
        self.assertEqual(appointment.appointment_date.isoformat(), new_date)
        self.assertEqual(appointment.appointment_time.strftime("%H:%M"), "14:30")
        self.assertEqual(self.patient.notifications.count(), 1)

    def test_admin_approves_and_notifies_patient(self):
        appointment = self.create_appointment()
        self.client.force_authenticate(self.admin)

        response = self.client.post(f"/api/appointments/{appointment.pk}/approve/")

        self.assertEqual(response.status_code, 200)
        appointment.refresh_from_db()
        self.assertEqual(appointment.status, Appointment.Status.CONFIRMED)
        self.assertEqual(self.patient.notifications.count(), 1)

    def test_patient_cannot_approve_appointment(self):
        appointment = self.create_appointment()

        response = self.client.post(f"/api/appointments/{appointment.pk}/approve/")

        self.assertEqual(response.status_code, 403)

    def test_duplicate_doctor_time_slot_is_rejected(self):
        self.create_appointment()
        requested_date = (timezone.localdate() + timedelta(days=2)).isoformat()

        response = self.client.post(
            "/api/appointments/",
            {
                "doctor": self.doctor.pk,
                "appointment_date": requested_date,
                "appointment_time": "10:00:00",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("appointment_time", response.data)

    def test_booking_must_match_configured_doctor_availability(self):
        self.doctor.available_days = ["Mon"]
        self.doctor.available_hours = ["09:00"]
        self.doctor.save(update_fields=("available_days", "available_hours"))
        appointment_date = timezone.localdate() + timedelta(days=2)
        while appointment_date.strftime("%a") != "Mon":
            appointment_date += timedelta(days=1)

        unavailable_slot = self.client.post(
            "/api/appointments/",
            {
                "doctor": self.doctor.pk,
                "appointment_date": appointment_date.isoformat(),
                "appointment_time": "10:00",
            },
            format="json",
        )
        self.assertEqual(unavailable_slot.status_code, 400)
        self.assertIn("appointment_time", unavailable_slot.data)


class MedicineCatalogApiTests(TestCase):
    def setUp(self):
        self.admin = User.objects.create_superuser(
            username="catalog-admin@example.com",
            email="catalog-admin@example.com",
            password="W!nter-River-4092",
        )
        self.client = APIClient()

    def test_staff_created_medicine_is_visible_in_public_catalog(self):
        self.client.force_authenticate(self.admin)
        created = self.client.post(
            "/api/medicines/",
            {
                "name": "Admin catalog medicine",
                "generic_name": "Catalog ingredient",
                "category": Medicine.Category.TABLET,
                "strength": "10 mg",
                "description": "Catalog description",
                "price": "12.50",
                "stock_quantity": 6,
                "is_available": True,
            },
            format="json",
        )

        self.assertEqual(created.status_code, 201)
        medicine = Medicine.objects.get(pk=created.data["id"])
        self.assertIsNone(medicine.owner_id)

        self.client.force_authenticate(user=None)
        catalog = self.client.get("/api/medicines/")
        catalog_ids = {row["id"] for row in catalog.data["results"]}
        self.assertIn(medicine.pk, catalog_ids)
        self.assertEqual(catalog.data["results"][0]["description"], "Catalog description")

    def test_public_catalog_paginates_all_shared_records(self):
        Medicine.objects.bulk_create([
            Medicine(name=f"Catalog item {index:02d}", is_available=index % 2 == 0)
            for index in range(21)
        ])

        first_page = self.client.get("/api/medicines/")
        second_page = self.client.get("/api/medicines/?page=2")

        self.assertEqual(first_page.data["count"], 21)
        self.assertIsNotNone(first_page.data["next"])
        self.assertEqual(len(first_page.data["results"]) + len(second_page.data["results"]), 21)
        self.assertIn(False, [row["is_available"] for row in first_page.data["results"]])

    def test_staff_can_upload_image_for_public_catalog_medicine(self):
        image_bytes = base64.b64decode("R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=")
        with tempfile.TemporaryDirectory() as media_root:
            with override_settings(MEDIA_ROOT=media_root):
                self.client.force_authenticate(self.admin)
                created = self.client.post(
                    "/api/medicines/",
                    {
                        "name": "Medicine with image",
                        "image": SimpleUploadedFile(
                            "medicine.gif",
                            image_bytes,
                            content_type="image/gif",
                        ),
                    },
                    format="multipart",
                )

                self.assertEqual(created.status_code, 201)
                self.assertIn("/media/medicines/", created.data["image"])
                self.client.force_authenticate(user=None)
                catalog = self.client.get("/api/medicines/")
                self.assertEqual(catalog.data["results"][0]["image"], created.data["image"])


class MedicationScheduleApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.patient = User.objects.create_user(
            username="meds@example.com",
            email="meds@example.com",
            password="W!nter-River-4092",
        )
        self.medicine = Medicine.objects.create(name="Vitamin D3", category=Medicine.Category.CAPSULE)
        self.client.force_authenticate(self.patient)

    def test_patient_can_create_and_view_own_schedule(self):
        start = timezone.localdate()
        response = self.client.post(
            "/api/medication-schedules/",
            {
                "medicine": self.medicine.pk,
                "dosage": "1 capsule",
                "frequency": "Once daily",
                "reminder_times": ["08:00", "20:00"],
                "start_date": start.isoformat(),
                "end_date": (start + timedelta(days=30)).isoformat(),
            },
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["patient"], self.patient.pk)
        self.assertEqual(response.data["medicine_name"], "Vitamin D3")

    def test_invalid_date_range_is_rejected(self):
        start = timezone.localdate()
        response = self.client.post(
            "/api/medication-schedules/",
            {
                "medicine": self.medicine.pk,
                "dosage": "1 capsule",
                "frequency": "Once daily",
                "reminder_times": ["08:00"],
                "start_date": start.isoformat(),
                "end_date": (start - timedelta(days=1)).isoformat(),
            },
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("end_date", response.data)

    def test_duplicate_reminder_times_are_rejected(self):
        start = timezone.localdate()
        response = self.client.post(
            "/api/medication-schedules/",
            {
                "medicine": self.medicine.pk,
                "dosage": "1 capsule",
                "frequency": "Twice daily",
                "reminder_times": ["08:00", "08:00"],
                "start_date": start.isoformat(),
            },
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("reminder_times", response.data)

    def test_patient_can_create_and_only_see_their_personal_medicines(self):
        response = self.client.post(
            "/api/medicines/",
            {
                "name": "Personal Vitamin",
                "category": Medicine.Category.CAPSULE,
                "strength": "1000 IU",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        personal_medicine = Medicine.objects.get(pk=response.data["id"])
        self.assertEqual(personal_medicine.owner, self.patient)

        other_patient = User.objects.create_user(
            username="other-meds@example.com",
            email="other-meds@example.com",
            password="W!nter-River-4092",
        )
        self.client.force_authenticate(other_patient)
        list_response = self.client.get("/api/medicines/")
        returned_ids = {row["id"] for row in list_response.data["results"]}
        self.assertNotIn(personal_medicine.pk, returned_ids)

    def test_patient_cannot_schedule_another_patients_personal_medicine(self):
        other_patient = User.objects.create_user(
            username="medicine-owner@example.com",
            email="medicine-owner@example.com",
            password="W!nter-River-4092",
        )
        private_medicine = Medicine.objects.create(name="Private medicine", owner=other_patient)
        today = timezone.localdate()
        response = self.client.post(
            "/api/medication-schedules/",
            {
                "medicine": private_medicine.pk,
                "dosage": "1 tablet",
                "frequency": "Once daily",
                "reminder_times": ["08:00"],
                "start_date": today.isoformat(),
            },
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("medicine", response.data)


class MedicationLogApiTests(TestCase):
    def setUp(self):
        self.patient = User.objects.create_user(
            username="log@example.com",
            email="log@example.com",
            password="W!nter-River-4092",
        )
        self.other_patient = User.objects.create_user(
            username="other-log@example.com",
            email="other-log@example.com",
            password="W!nter-River-4092",
        )
        medicine = Medicine.objects.create(name="Log Vitamin")
        self.schedule = MedicationSchedule.objects.create(
            patient=self.patient,
            medicine=medicine,
            dosage="1 tablet",
            frequency="Once daily",
            reminder_times=["08:00"],
            start_date=timezone.localdate(),
        )
        self.client = APIClient()
        self.client.force_authenticate(self.patient)

    def test_patient_can_complete_only_their_own_medication_log(self):
        response = self.client.post(
            "/api/medication-logs/",
            {
                "schedule": self.schedule.pk,
                "scheduled_date": timezone.localdate().isoformat(),
                "reminder_time": "08:00",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        log_id = response.data["id"]

        completion = self.client.post(f"/api/medication-logs/{log_id}/complete/")
        self.assertEqual(completion.status_code, 200)
        self.assertEqual(completion.data["status"], MedicationLog.Status.COMPLETED)

        self.client.force_authenticate(self.other_patient)
        inaccessible = self.client.post(f"/api/medication-logs/{log_id}/complete/")
        self.assertEqual(inaccessible.status_code, 404)

    def test_invalid_reminder_time_is_rejected(self):
        response = self.client.post(
            "/api/medication-logs/",
            {
                "schedule": self.schedule.pk,
                "scheduled_date": timezone.localdate().isoformat(),
                "reminder_time": "09:00",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("reminder_time", response.data)


class ContactMessageApiTests(TestCase):
    def test_contact_message_is_validated_and_saved(self):
        response = self.client.post(
            "/api/contact/",
            {
                "name": "Taylor Patient",
                "email": "taylor@example.com",
                "subject": "Appointment question",
                "message": "I need help with an upcoming appointment.",
            },
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 201)
        self.assertTrue(ContactMessage.objects.filter(email="taylor@example.com").exists())

    def test_contact_message_rejects_invalid_email(self):
        response = self.client.post(
            "/api/contact/",
            {"name": "Taylor", "email": "not-an-email", "subject": "Help", "message": "Please contact me."},
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("email", response.data)


class PrescriptionPdfApiTests(TestCase):
    def test_patient_can_download_only_their_own_prescription_pdf(self):
        patient = User.objects.create_user(
            username="rx@example.com",
            email="rx@example.com",
            password="W!nter-River-4092",
        )
        other_patient = User.objects.create_user(
            username="other-rx@example.com",
            email="other-rx@example.com",
            password="W!nter-River-4092",
        )
        prescription = Prescription.objects.create(
            patient=patient,
            prescribed_on=timezone.localdate(),
            diagnosis="Seasonal allergy",
        )
        PrescriptionItem.objects.create(
            prescription=prescription,
            medicine_name="Example tablet",
            dosage="1 tablet",
            frequency="Once daily",
            duration="5 days",
        )
        client = APIClient()
        client.force_authenticate(patient)

        response = client.get(f"/api/prescriptions/{prescription.pk}/pdf/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Content-Type"], "application/pdf")

        client.force_authenticate(other_patient)
        denied = client.get(f"/api/prescriptions/{prescription.pk}/pdf/")
        self.assertEqual(denied.status_code, 404)


class NotificationApiTests(TestCase):
    def test_patient_can_read_broadcast_notification_without_marking_it_read_for_everyone(self):
        patient = User.objects.create_user(
            username="notice@example.com",
            email="notice@example.com",
            password="W!nter-River-4092",
        )
        notification = SystemNotification.objects.create(
            title="Clinic hours",
            message="The clinic will open at 9 AM.",
            category=SystemNotification.Category.ANNOUNCEMENT,
            sent_at=timezone.now(),
        )
        client = APIClient()
        client.force_authenticate(patient)

        list_response = client.get("/api/notifications/")
        self.assertEqual(list_response.status_code, 200)
        self.assertFalse(list_response.data["results"][0]["is_read"])

        read_response = client.post(f"/api/notifications/{notification.pk}/mark_read/")
        self.assertEqual(read_response.status_code, 200)
        list_after_read = client.get("/api/notifications/")
        self.assertTrue(list_after_read.data["results"][0]["is_read"])
        notification.refresh_from_db()
        self.assertIsNone(notification.read_at)

    def test_scheduled_notifications_publish_only_when_due(self):
        now = timezone.now()
        due = SystemNotification.objects.create(
            title="Due",
            message="This notice is due.",
            scheduled_for=now - timedelta(minutes=1),
        )
        future = SystemNotification.objects.create(
            title="Future",
            message="This notice is not due.",
            scheduled_for=now + timedelta(days=1),
        )

        call_command("send_scheduled_notifications", stdout=StringIO())

        due.refresh_from_db()
        future.refresh_from_db()
        self.assertIsNotNone(due.sent_at)
        self.assertIsNone(future.sent_at)


class AdminDashboardApiTests(TestCase):
    def test_admin_dashboard_requires_staff_and_reports_counts(self):
        self.client = APIClient()
        admin = User.objects.create_superuser(
            username="reports@example.com",
            email="reports@example.com",
            password="W!nter-River-4092",
        )
        patient = User.objects.create_user(
            username="report-patient@example.com",
            email="report-patient@example.com",
            password="W!nter-River-4092",
        )
        doctor = Doctor.objects.create(name="Dr. Report", specialization="Neurology")
        Appointment.objects.create(
            patient=patient,
            doctor=doctor,
            appointment_date=timezone.localdate(),
            appointment_time="09:00:00",
            status=Appointment.Status.PENDING,
        )

        anonymous_response = self.client.get("/api/admin/dashboard/")
        self.assertEqual(anonymous_response.status_code, 403)

        self.client.force_authenticate(admin)
        response = self.client.get("/api/admin/dashboard/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["totals"]["patients"], 1)
        self.assertEqual(response.data["totals"]["doctors"], 1)
        self.assertEqual(response.data["totals"]["pending_appointments"], 1)
        self.assertEqual(len(response.data["monthly_appointments"]), 6)

    def test_staff_can_search_and_deactivate_patients(self):
        admin = User.objects.create_superuser(
            username="patient-admin@example.com",
            email="patient-admin@example.com",
            password="W!nter-River-4092",
        )
        patient = User.objects.create_user(
            username="searched@example.com",
            email="searched@example.com",
            password="W!nter-River-4092",
        )
        self.client = APIClient()
        self.client.force_authenticate(admin)

        response = self.client.get(f"/api/patients/?search={patient.pk}")

        self.assertEqual(response.status_code, 200)
        self.assertEqual([row["id"] for row in response.data["results"]], [patient.pk])
        update_response = self.client.patch(
            f"/api/patients/{patient.pk}/",
            {"is_active": False},
            format="json",
        )

        self.assertEqual(update_response.status_code, 200)
        patient.refresh_from_db()
        self.assertFalse(patient.is_active)

    def test_patient_report_is_csv_and_admin_only(self):
        self.client = APIClient()

        denied = self.client.get("/api/admin/reports/patients.csv")
        self.assertEqual(denied.status_code, 403)

        admin = User.objects.create_superuser(
            username="csv-admin@example.com",
            email="csv-admin@example.com",
            password="W!nter-River-4092",
        )
        self.client.force_authenticate(admin)
        response = self.client.get("/api/admin/reports/patients.csv")

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response["Content-Type"].startswith("text/csv"))


class AdminOperationsApiTests(TestCase):
    def setUp(self):
        self.admin = User.objects.create_superuser(
            username="operations-admin@example.com",
            email="operations-admin@example.com",
            password="W!nter-River-4092",
        )
        self.patient = User.objects.create_user(
            username="operations-patient@example.com",
            email="operations-patient@example.com",
            password="W!nter-River-4092",
        )
        self.client = APIClient()

    def create_medicine(self, **overrides):
        values = {
            "name": "Clinic supply",
            "price": "7.50",
            "stock_quantity": 8,
            "low_stock_threshold": 2,
            "is_available": True,
        }
        values.update(overrides)
        return Medicine.objects.create(**values)

    def test_staff_can_create_patient_and_view_clinical_history(self):
        self.client.force_authenticate(self.admin)
        created = self.client.post(
            "/api/patients/",
            {
                "username": "new-patient@example.com",
                "email": "new-patient@example.com",
                "first_name": "New",
                "last_name": "Patient",
                "password": "W!nter-River-4092",
            },
            format="json",
        )

        self.assertEqual(created.status_code, 201)
        patient = User.objects.get(pk=created.data["id"])
        self.assertTrue(patient.check_password("W!nter-River-4092"))

        history = self.client.get(f"/api/patients/{patient.pk}/history/")
        self.assertEqual(history.status_code, 200)
        self.assertEqual(history.data["patient"]["email"], patient.email)
        self.assertEqual(history.data["orders"], [])

    def test_order_creation_reserves_stock_and_rejection_restores_it_once(self):
        medicine = self.create_medicine()
        self.client.force_authenticate(self.patient)
        created = self.client.post(
            "/api/medicine-orders/",
            {
                "delivery_address": "10 Clinic Road",
                "contact_phone": "555-0100",
                "items": [{"medicine": medicine.pk, "quantity": 3}],
            },
            format="json",
        )

        self.assertEqual(created.status_code, 201)
        order = MedicineOrder.objects.get(pk=created.data["id"])
        medicine.refresh_from_db()
        self.assertEqual(medicine.stock_quantity, 5)
        self.assertEqual(order.total_amount, Decimal("22.50"))
        self.assertEqual(order.payments.count(), 1)
        self.assertEqual(order.payments.get().status, PaymentTransaction.Status.PENDING)
        self.assertEqual(order.payments.get().method.code, "cash_on_delivery")

        self.client.force_authenticate(self.admin)
        rejected = self.client.post(f"/api/medicine-orders/{order.pk}/reject/")
        self.assertEqual(rejected.status_code, 200)
        medicine.refresh_from_db()
        self.assertEqual(medicine.stock_quantity, 8)

        repeated = self.client.post(f"/api/medicine-orders/{order.pk}/reject/")
        self.assertEqual(repeated.status_code, 400)
        medicine.refresh_from_db()
        self.assertEqual(medicine.stock_quantity, 8)

    def test_unavailable_or_expired_order_does_not_change_stock(self):
        medicine = self.create_medicine(expiry_date=timezone.localdate())
        first_medicine = self.create_medicine(name="Valid item first")
        self.client.force_authenticate(self.patient)
        response = self.client.post(
            "/api/medicine-orders/",
            {
                "delivery_address": "10 Clinic Road",
                "contact_phone": "555-0100",
                "items": [
                    {"medicine": first_medicine.pk, "quantity": 1},
                    {"medicine": medicine.pk, "quantity": 1},
                ],
            },
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(MedicineOrder.objects.count(), 0)
        medicine.refresh_from_db()
        self.assertEqual(medicine.stock_quantity, 8)
        first_medicine.refresh_from_db()
        self.assertEqual(first_medicine.stock_quantity, 8)

    def test_order_quantity_must_be_positive(self):
        medicine = self.create_medicine()
        self.client.force_authenticate(self.patient)
        response = self.client.post(
            "/api/medicine-orders/",
            {
                "delivery_address": "10 Clinic Road",
                "contact_phone": "555-0100",
                "items": [{"medicine": medicine.pk, "quantity": 0}],
            },
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(MedicineOrder.objects.count(), 0)

    def test_patients_only_see_their_own_orders_and_payment_records(self):
        other_patient = User.objects.create_user(
            username="other-operations-patient@example.com",
            email="other-operations-patient@example.com",
            password="W!nter-River-4092",
        )
        own_order = MedicineOrder.objects.create(
            patient=self.patient,
            delivery_address="10 Clinic Road",
            contact_phone="555-0100",
        )
        other_order = MedicineOrder.objects.create(
            patient=other_patient,
            delivery_address="11 Clinic Road",
            contact_phone="555-0101",
        )
        own_payment = PaymentTransaction.objects.create(order=own_order, amount="0.00")
        PaymentTransaction.objects.create(order=other_order, amount="0.00")
        self.client.force_authenticate(self.patient)

        orders = self.client.get("/api/medicine-orders/")
        payments = self.client.get("/api/payments/")

        self.assertEqual(orders.status_code, 200)
        self.assertEqual({row["id"] for row in orders.data["results"]}, {own_order.pk})
        self.assertEqual(payments.status_code, 200)
        self.assertEqual({row["id"] for row in payments.data["results"]}, {own_payment.pk})

    def test_staff_cannot_manually_change_payment_status(self):
        medicine = self.create_medicine()
        self.client.force_authenticate(self.patient)
        created = self.client.post(
            "/api/medicine-orders/",
            {
                "delivery_address": "10 Clinic Road",
                "contact_phone": "555-0100",
                "items": [{"medicine": medicine.pk, "quantity": 2}],
            },
            format="json",
        )
        order = MedicineOrder.objects.get(pk=created.data["id"])
        payment = order.payments.get()
        self.client.force_authenticate(self.admin)

        paid = self.client.patch(
            f"/api/payments/{payment.pk}/",
            {"status": "paid"},
            format="json",
        )
        self.assertEqual(paid.status_code, 405)
        created_payment = self.client.post(
            "/api/payments/",
            {"order": order.pk, "amount": "15.00", "status": "paid"},
            format="json",
        )
        self.assertEqual(created_payment.status_code, 405)
        payment.refresh_from_db()
        self.assertEqual(payment.status, PaymentTransaction.Status.PENDING)

    def test_enabled_payment_methods_are_public_and_crud_is_staff_only(self):
        cod = PaymentMethod.objects.get(code="cash_on_delivery")
        disabled = PaymentMethod.objects.create(
            code="disabled-test",
            name="Disabled test method",
            provider=PaymentMethod.Provider.RAZORPAY,
            checkout_method=PaymentMethod.CheckoutMethod.UPI,
            is_enabled=False,
        )
        self.client.force_authenticate(None)
        public_methods = self.client.get("/api/payment-methods/")
        self.assertEqual(public_methods.status_code, 200)
        ids = {row["id"] for row in public_methods.data["results"]}
        self.assertIn(cod.pk, ids)
        self.assertNotIn(disabled.pk, ids)
        denied = self.client.post(
            "/api/payment-methods/",
            {
                "code": "patient-created",
                "name": "Patient created",
                "provider": "cash_on_delivery",
            },
            format="json",
        )
        self.assertIn(denied.status_code, (401, 403))

        self.client.force_authenticate(self.admin)
        created = self.client.post(
            "/api/payment-methods/",
            {
                "code": "admin-added",
                "name": "Admin added method",
                "description": "Managed by staff.",
                "provider": "cash_on_delivery",
                "checkout_method": "",
                "is_enabled": True,
            },
            format="json",
        )
        self.assertEqual(created.status_code, 201)
        updated = self.client.patch(
            f"/api/payment-methods/{created.data['id']}/",
            {"is_enabled": False},
            format="json",
        )
        self.assertEqual(updated.status_code, 200)
        self.assertFalse(updated.data["is_enabled"])
        deleted = self.client.delete(f"/api/payment-methods/{created.data['id']}/")
        self.assertEqual(deleted.status_code, 204)

    @override_settings(RAZORPAY_KEY_ID="rzp_test_id", RAZORPAY_KEY_SECRET="test-secret")
    def test_razorpay_payment_is_marked_paid_only_after_provider_capture(self):
        medicine = self.create_medicine()
        method = PaymentMethod.objects.get(code="upi")
        self.client.force_authenticate(self.patient)
        created = self.client.post(
            "/api/medicine-orders/",
            {
                "delivery_address": "10 Clinic Road",
                "contact_phone": "555-0100",
                "payment_method_id": method.pk,
                "items": [{"medicine": medicine.pk, "quantity": 2}],
            },
            format="json",
        )
        self.assertEqual(created.status_code, 201)
        payment_id = created.data["payment"]["id"]
        gateway_order_id = "order_test_42"
        gateway_payment_id = "pay_test_42"
        signature = hmac.new(
            b"test-secret",
            f"{gateway_order_id}|{gateway_payment_id}".encode(),
            hashlib.sha256,
        ).hexdigest()

        with patch("clinic.views.razorpay_request") as provider_request:
            provider_request.side_effect = [
                {"id": gateway_order_id, "amount": 1500, "currency": "INR"},
                {
                    "id": gateway_payment_id,
                    "order_id": gateway_order_id,
                    "amount": 1500,
                    "currency": "INR",
                    "status": "authorized",
                },
                {
                    "id": gateway_payment_id,
                    "order_id": gateway_order_id,
                    "amount": 1500,
                    "currency": "INR",
                    "status": "captured",
                },
            ]
            initiated = self.client.post(f"/api/payments/{payment_id}/initiate/", {}, format="json")
            self.assertEqual(initiated.status_code, 200)
            self.assertEqual(initiated.data["gateway_order_id"], gateway_order_id)
            verification_data = {
                "razorpay_order_id": gateway_order_id,
                "razorpay_payment_id": gateway_payment_id,
                "razorpay_signature": signature,
            }
            not_captured = self.client.post(
                f"/api/payments/{payment_id}/verify/",
                verification_data,
                format="json",
            )
            self.assertEqual(not_captured.status_code, 409)
            payment = PaymentTransaction.objects.get(pk=payment_id)
            self.assertEqual(payment.status, PaymentTransaction.Status.PENDING)

            verified = self.client.post(
                f"/api/payments/{payment_id}/verify/",
                verification_data,
                format="json",
            )
            self.assertEqual(verified.status_code, 200)
            self.assertEqual(verified.data["status"], PaymentTransaction.Status.PAID)
            self.assertEqual(verified.data["transaction_id"], gateway_payment_id)
            payment.refresh_from_db()
            self.assertIsNotNone(payment.paid_at)
            duplicate = self.client.post(
                f"/api/payments/{payment_id}/verify/",
                verification_data,
                format="json",
            )
            self.assertEqual(duplicate.status_code, 200)
            self.assertEqual(provider_request.call_count, 3)

    @override_settings(RAZORPAY_KEY_ID="rzp_test_id", RAZORPAY_KEY_SECRET="test-secret")
    def test_invalid_payment_signature_never_queries_or_confirms_provider_payment(self):
        medicine = self.create_medicine()
        method = PaymentMethod.objects.get(code="upi")
        self.client.force_authenticate(self.patient)
        created = self.client.post(
            "/api/medicine-orders/",
            {
                "delivery_address": "10 Clinic Road",
                "contact_phone": "555-0100",
                "payment_method_id": method.pk,
                "items": [{"medicine": medicine.pk, "quantity": 1}],
            },
            format="json",
        )
        payment_id = created.data["payment"]["id"]
        with patch("clinic.views.razorpay_request", return_value={
            "id": "order_test_invalid",
            "amount": 750,
            "currency": "INR",
        }):
            self.client.post(f"/api/payments/{payment_id}/initiate/", {}, format="json")
        with patch("clinic.views.razorpay_request") as provider_request:
            invalid = self.client.post(
                f"/api/payments/{payment_id}/verify/",
                {
                    "razorpay_order_id": "order_test_invalid",
                    "razorpay_payment_id": "pay_test_invalid",
                    "razorpay_signature": "not-a-valid-signature",
                },
                format="json",
            )
        self.assertEqual(invalid.status_code, 400)
        provider_request.assert_not_called()
        payment = PaymentTransaction.objects.get(pk=payment_id)
        self.assertEqual(payment.status, PaymentTransaction.Status.PENDING)

    def test_cash_collection_confirmation_requires_delivered_order(self):
        medicine = self.create_medicine()
        self.client.force_authenticate(self.patient)
        created = self.client.post(
            "/api/medicine-orders/",
            {
                "delivery_address": "10 Clinic Road",
                "contact_phone": "555-0100",
                "items": [{"medicine": medicine.pk, "quantity": 1}],
            },
            format="json",
        )
        payment_id = created.data["payment"]["id"]
        self.client.force_authenticate(self.admin)
        premature = self.client.post(f"/api/payments/{payment_id}/confirm-cash/", {}, format="json")
        self.assertEqual(premature.status_code, 409)
        order = MedicineOrder.objects.get(pk=created.data["id"])
        order.status = MedicineOrder.Status.DELIVERED
        order.save(update_fields=("status",))
        confirmed = self.client.post(f"/api/payments/{payment_id}/confirm-cash/", {}, format="json")
        self.assertEqual(confirmed.status_code, 200)
        self.assertEqual(confirmed.data["status"], PaymentTransaction.Status.PAID)
        self.assertIsNotNone(confirmed.data["payment_date"])

    def test_cancelling_unpaid_order_voids_its_pending_payment(self):
        medicine = self.create_medicine()
        self.client.force_authenticate(self.patient)
        created = self.client.post(
            "/api/medicine-orders/",
            {
                "delivery_address": "10 Clinic Road",
                "contact_phone": "555-0100",
                "items": [{"medicine": medicine.pk, "quantity": 1}],
            },
            format="json",
        )
        order = MedicineOrder.objects.get(pk=created.data["id"])

        cancelled = self.client.post(f"/api/medicine-orders/{order.pk}/cancel/")

        self.assertEqual(cancelled.status_code, 200)
        payment = order.payments.get()
        payment.refresh_from_db()
        self.assertEqual(payment.status, PaymentTransaction.Status.VOIDED)

    def test_order_tracking_advances_through_out_for_delivery_before_delivery(self):
        order = MedicineOrder.objects.create(
            patient=self.patient,
            delivery_address="10 Clinic Road",
            contact_phone="555-0100",
        )
        self.client.force_authenticate(self.admin)

        approved = self.client.post(f"/api/medicine-orders/{order.pk}/approve/")
        processed = self.client.post(f"/api/medicine-orders/{order.pk}/process/")
        shipped = self.client.post(
            f"/api/medicine-orders/{order.pk}/ship/",
            {"tracking_number": "TRACK-123"},
            format="json",
        )
        cannot_deliver_early = self.client.post(f"/api/medicine-orders/{order.pk}/deliver/")
        out_for_delivery = self.client.post(
            f"/api/medicine-orders/{order.pk}/out-for-delivery/"
        )
        delivered = self.client.post(f"/api/medicine-orders/{order.pk}/deliver/")

        self.assertEqual(approved.data["status"], MedicineOrder.Status.APPROVED)
        self.assertEqual(processed.data["status"], MedicineOrder.Status.PROCESSING)
        self.assertEqual(shipped.data["status"], MedicineOrder.Status.SHIPPED)
        self.assertEqual(cannot_deliver_early.status_code, 400)
        self.assertEqual(out_for_delivery.data["status"], MedicineOrder.Status.OUT_FOR_DELIVERY)
        self.assertEqual(delivered.data["status"], MedicineOrder.Status.DELIVERED)

    def test_recommendations_require_staff_and_record_clinical_review(self):
        payload = {
            "patient": self.patient.pk,
            "assessment_summary": "Reported symptoms recorded for review.",
            "informational_guidance": "Consider contacting a qualified clinician.",
            "suggested_specialty": "Primary care",
            "risk_level": "low",
        }
        denied = self.client.post("/api/ai-recommendations/", payload, format="json")
        self.assertEqual(denied.status_code, 403)

        self.client.force_authenticate(self.admin)
        created = self.client.post("/api/ai-recommendations/", payload, format="json")
        self.assertEqual(created.status_code, 201)
        record = AIRecommendationRecord.objects.get(pk=created.data["id"])
        self.assertIn("not a diagnosis", record.clinical_disclaimer.lower())

        reviewed = self.client.post(
            f"/api/ai-recommendations/{record.pk}/review/",
            {"review_status": "approved", "review_note": "Reviewed by clinician."},
            format="json",
        )
        self.assertEqual(reviewed.status_code, 200)
        record.refresh_from_db()
        self.assertEqual(record.review_status, AIRecommendationRecord.ReviewStatus.APPROVED)
        self.assertEqual(record.reviewed_by, self.admin)

    def test_dashboard_exposes_order_inventory_revenue_and_registration_metrics(self):
        medicine = self.create_medicine(stock_quantity=1, low_stock_threshold=2)
        order = MedicineOrder.objects.create(
            patient=self.patient,
            delivery_address="10 Clinic Road",
            contact_phone="555-0100",
            total_amount="15.00",
        )
        PaymentTransaction.objects.create(order=order, amount="15.00", status=PaymentTransaction.Status.PAID)
        self.client.force_authenticate(self.admin)

        response = self.client.get("/api/admin/dashboard/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["totals"]["medicine_orders"], 1)
        self.assertEqual(response.data["totals"]["low_stock_medicines"], 1)
        self.assertEqual(response.data["totals"]["total_revenue"], Decimal("15.00"))
        self.assertIn("monthly_patient_registrations", response.data)
        self.assertIn("recent_notifications", response.data)
