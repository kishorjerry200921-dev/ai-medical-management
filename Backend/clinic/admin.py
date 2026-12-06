from django.contrib import admin

from .models import (
    AIRecommendationRecord,
    Appointment,
    ContactMessage,
    Doctor,
    MedicineOrder,
    MedicineOrderItem,
    PaymentTransaction,
    MedicationLog,
    MedicationSchedule,
    Medicine,
    MedicalDocument,
    NotificationReceipt,
    PatientReview,
    PaymentMethod,
    Prescription,
    PrescriptionItem,
    Supplier,
    Specialization,
    SupportTicket,
    SystemActivity,
    SystemNotification,
    WebsiteSetting,
)


@admin.register(Doctor)
class DoctorAdmin(admin.ModelAdmin):
    list_display = ("name", "specialization", "experience_years", "consultation_fee", "is_approved", "is_available")
    list_filter = ("specialization", "is_approved", "is_available")
    search_fields = ("name", "email", "specialization", "qualifications")
    readonly_fields = ("created_at", "updated_at")


@admin.register(Appointment)
class AppointmentAdmin(admin.ModelAdmin):
    list_display = ("patient", "doctor", "appointment_date", "appointment_time", "status", "created_at")
    list_filter = ("status", "appointment_date", "doctor__specialization")
    search_fields = ("patient__username", "patient__email", "doctor__name")
    autocomplete_fields = ("patient", "doctor")
    readonly_fields = ("created_at", "updated_at")


@admin.register(Medicine)
class MedicineAdmin(admin.ModelAdmin):
    list_display = (
        "name",
        "owner",
        "generic_name",
        "category",
        "strength",
        "price",
        "stock_quantity",
        "expiry_date",
        "is_available",
    )
    list_filter = ("category", "is_available")
    search_fields = ("name", "generic_name", "strength", "owner__email")
    autocomplete_fields = ("owner",)


@admin.register(Supplier)
class SupplierAdmin(admin.ModelAdmin):
    list_display = ("name", "contact_name", "email", "phone_number", "is_active", "is_verified", "is_approved")
    list_filter = ("is_active", "is_verified", "is_approved")
    search_fields = ("name", "contact_name", "email", "phone_number")


class MedicineOrderItemInline(admin.TabularInline):
    model = MedicineOrderItem
    extra = 0
    readonly_fields = ("medicine", "quantity", "unit_price")


@admin.register(MedicineOrder)
class MedicineOrderAdmin(admin.ModelAdmin):
    list_display = ("id", "patient", "status", "total_amount", "tracking_number", "created_at")
    list_filter = ("status", "created_at")
    search_fields = ("patient__email", "tracking_number")
    autocomplete_fields = ("patient",)
    readonly_fields = ("total_amount", "created_at", "updated_at")
    inlines = (MedicineOrderItemInline,)


@admin.register(PaymentTransaction)
class PaymentTransactionAdmin(admin.ModelAdmin):
    list_display = ("id", "order", "amount", "method", "status", "gateway_payment_id", "paid_at")
    list_filter = ("status", "method", "created_at")
    search_fields = ("order__patient__email", "provider_reference", "gateway_payment_id")
    readonly_fields = (
        "order",
        "amount",
        "payment_method",
        "method",
        "provider_reference",
        "gateway_order_id",
        "gateway_payment_id",
        "paid_at",
        "status",
        "notes",
        "created_at",
        "updated_at",
    )

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(PaymentMethod)
class PaymentMethodAdmin(admin.ModelAdmin):
    list_display = ("name", "code", "provider", "checkout_method", "is_enabled", "updated_at")
    list_filter = ("provider", "checkout_method", "is_enabled")
    search_fields = ("name", "code", "description")
    readonly_fields = ("created_at", "updated_at")


@admin.register(AIRecommendationRecord)
class AIRecommendationRecordAdmin(admin.ModelAdmin):
    list_display = ("id", "patient", "risk_level", "suggested_specialty", "review_status", "created_at")
    list_filter = ("risk_level", "review_status", "created_at")
    search_fields = ("patient__email", "assessment_summary", "suggested_specialty")
    autocomplete_fields = ("patient", "reviewed_by")
    readonly_fields = ("clinical_disclaimer", "created_at")


@admin.register(MedicationSchedule)
class MedicationScheduleAdmin(admin.ModelAdmin):
    list_display = ("patient", "medicine", "dosage", "frequency", "start_date", "end_date", "is_active")
    list_filter = ("is_active", "start_date", "medicine__category")
    search_fields = ("patient__username", "patient__email", "medicine__name")
    autocomplete_fields = ("patient", "medicine")


@admin.register(MedicationLog)
class MedicationLogAdmin(admin.ModelAdmin):
    list_display = ("patient", "schedule", "scheduled_date", "reminder_time", "status", "completed_at")
    list_filter = ("status", "scheduled_date")
    search_fields = ("patient__email", "schedule__medicine__name")
    autocomplete_fields = ("patient", "schedule")


class PrescriptionItemInline(admin.TabularInline):
    model = PrescriptionItem
    extra = 1


@admin.register(Prescription)
class PrescriptionAdmin(admin.ModelAdmin):
    list_display = ("patient", "doctor", "diagnosis", "prescribed_on")
    list_filter = ("prescribed_on", "doctor")
    search_fields = ("patient__username", "patient__email", "doctor__name", "diagnosis")
    inlines = (PrescriptionItemInline,)
    autocomplete_fields = ("patient", "doctor", "appointment")


@admin.register(SystemNotification)
class SystemNotificationAdmin(admin.ModelAdmin):
    list_display = ("title", "category", "recipient", "scheduled_for", "sent_at", "created_at")
    list_filter = ("category", "sent_at", "scheduled_for")
    search_fields = ("title", "message", "recipient__email")
    autocomplete_fields = ("recipient",)


@admin.register(NotificationReceipt)
class NotificationReceiptAdmin(admin.ModelAdmin):
    list_display = ("notification", "user", "read_at")
    list_filter = ("read_at",)
    search_fields = ("notification__title", "user__email")


@admin.register(SystemActivity)
class SystemActivityAdmin(admin.ModelAdmin):
    list_display = ("occurred_at", "actor", "action", "summary")
    list_filter = ("action", "occurred_at")
    search_fields = ("summary", "actor__email")
    readonly_fields = ("occurred_at",)


@admin.register(ContactMessage)
class ContactMessageAdmin(admin.ModelAdmin):
    list_display = ("name", "email", "subject", "is_resolved", "created_at")
    list_filter = ("is_resolved", "created_at")
    search_fields = ("name", "email", "subject", "message")
    readonly_fields = ("created_at",)


@admin.register(Specialization)
class SpecializationAdmin(admin.ModelAdmin):
    list_display = ("name", "is_active", "created_at")
    list_filter = ("is_active",)
    search_fields = ("name", "description")
    readonly_fields = ("created_at", "updated_at")


@admin.register(MedicalDocument)
class MedicalDocumentAdmin(admin.ModelAdmin):
    list_display = ("title", "patient", "document_type", "consented", "created_at")
    list_filter = ("document_type", "consented", "created_at")
    search_fields = ("title", "patient__email")
    readonly_fields = ("consented_at", "created_at", "updated_at")


@admin.register(SupportTicket)
class SupportTicketAdmin(admin.ModelAdmin):
    list_display = ("subject", "patient", "category", "status", "assigned_to", "created_at")
    list_filter = ("status", "category", "created_at")
    search_fields = ("subject", "message", "patient__email")


@admin.register(PatientReview)
class PatientReviewAdmin(admin.ModelAdmin):
    list_display = ("doctor", "patient", "rating", "is_reported", "created_at")
    list_filter = ("rating", "is_reported", "created_at")
    search_fields = ("doctor__name", "patient__email", "comment")


@admin.register(WebsiteSetting)
class WebsiteSettingAdmin(admin.ModelAdmin):
    list_display = ("site_name", "support_email", "maintenance_mode", "payment_gateway_enabled", "updated_at")
