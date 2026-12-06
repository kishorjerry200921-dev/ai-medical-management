from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path
from rest_framework.routers import DefaultRouter
from accounts.views import AdminAccountViewSet

from clinic.views import (
    AdminDashboardView,
    AdminActivityView,
    AdminBackupView,
    AdminSettingsView,
    AIRecommendationRecordViewSet,
    AppointmentViewSet,
    AppointmentReportView,
    ContactMessageCreateView,
    CsrfCookieView,
    DoctorReportView,
    DoctorPerformanceReportView,
    DoctorViewSet,
    MedicationScheduleViewSet,
    MedicineViewSet,
    MedicineOrderViewSet,
    MedicineReportView,
    PaymentMethodViewSet,
    MedicalHistoryView,
    MedicationLogViewSet,
    OrderReportView,
    PaymentReportView,
    PaymentTransactionViewSet,
    MedicalDocumentViewSet,
    PatientViewSet,
    PatientReviewViewSet,
    PatientReportView,
    PrescriptionViewSet,
    SpecializationViewSet,
    SupportTicketViewSet,
    SupplierViewSet,
    SystemNotificationViewSet,
)

router = DefaultRouter()
router.register("doctors", DoctorViewSet)
router.register("suppliers", SupplierViewSet, basename="supplier")
router.register("appointments", AppointmentViewSet)
router.register("patients", PatientViewSet, basename="patient")
router.register("medicines", MedicineViewSet)
router.register("medicine-orders", MedicineOrderViewSet, basename="medicine-order")
router.register("payment-methods", PaymentMethodViewSet, basename="payment-method")
router.register("payments", PaymentTransactionViewSet, basename="payment")
router.register("ai-recommendations", AIRecommendationRecordViewSet, basename="ai-recommendation")
router.register("medication-schedules", MedicationScheduleViewSet, basename="medication-schedule")
router.register("medication-logs", MedicationLogViewSet, basename="medication-log")
router.register("prescriptions", PrescriptionViewSet, basename="prescription")
router.register("notifications", SystemNotificationViewSet, basename="notification")
router.register("specializations", SpecializationViewSet, basename="specialization")
router.register("medical-documents", MedicalDocumentViewSet, basename="medical-document")
router.register("support-tickets", SupportTicketViewSet, basename="support-ticket")
router.register("reviews", PatientReviewViewSet, basename="review")
router.register("admin/accounts", AdminAccountViewSet, basename="admin-account")

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/auth/", include("accounts.urls")),
    path("api/csrf/", CsrfCookieView.as_view(), name="csrf-cookie"),
    path("api/contact/", ContactMessageCreateView.as_view(), name="contact-message"),
    path("api/medical-history/", MedicalHistoryView.as_view(), name="medical-history"),
    path("api/admin/dashboard/", AdminDashboardView.as_view(), name="admin-dashboard"),
    path("api/admin/settings/", AdminSettingsView.as_view(), name="admin-settings"),
    path("api/admin/activity/", AdminActivityView.as_view(), name="admin-activity"),
    path("api/admin/backup/", AdminBackupView.as_view(), name="admin-backup"),
    path("api/admin/reports/patients.csv", PatientReportView.as_view(), name="patient-report"),
    path("api/admin/reports/doctors.csv", DoctorReportView.as_view(), name="doctor-report"),
    path("api/admin/reports/doctor-performance.csv", DoctorPerformanceReportView.as_view(), name="doctor-performance-report"),
    path("api/admin/reports/appointments.csv", AppointmentReportView.as_view(), name="appointment-report"),
    path("api/admin/reports/medicines.csv", MedicineReportView.as_view(), name="medicine-report"),
    path("api/admin/reports/orders.csv", OrderReportView.as_view(), name="order-report"),
    path("api/admin/reports/payments.csv", PaymentReportView.as_view(), name="payment-report"),
    path("api/", include(router.urls)),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
