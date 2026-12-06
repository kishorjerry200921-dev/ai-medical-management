from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from .models import User


@admin.register(User)
class CareflowUserAdmin(UserAdmin):
    list_display = ("username", "email", "first_name", "last_name", "role", "is_active", "is_staff")
    list_filter = ("role", "is_active", "is_staff", "date_joined")
    search_fields = ("username", "email", "first_name", "last_name", "phone_number")
    fieldsets = UserAdmin.fieldsets + (
        ("Careflow profile", {"fields": ("role", "phone_number", "age", "gender", "address", "profile_image", "date_of_birth", "blood_type")}),
    )
    add_fieldsets = UserAdmin.add_fieldsets + (
        ("Careflow profile", {"fields": ("email", "role", "phone_number", "age", "gender", "address")}),
    )
