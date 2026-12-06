from django.contrib.auth.models import AbstractUser, UserManager
from django.db import models
from django.core.validators import MaxValueValidator, MinValueValidator


class CareflowUserManager(UserManager):
    def create_superuser(self, username, email=None, password=None, **extra_fields):
        extra_fields.setdefault("role", "admin")
        return super().create_superuser(username, email, password, **extra_fields)


class User(AbstractUser):
    class Role(models.TextChoices):
        PATIENT = "patient", "Patient"
        ADMIN = "admin", "Administrator"
        SUB_ADMIN = "sub_admin", "Sub-administrator"

    email = models.EmailField(unique=True)
    role = models.CharField(max_length=16, choices=Role.choices, default=Role.PATIENT)
    phone_number = models.CharField(max_length=32, blank=True)
    age = models.PositiveSmallIntegerField(
        null=True,
        blank=True,
        validators=(MinValueValidator(0), MaxValueValidator(130)),
    )
    gender = models.CharField(
        max_length=20,
        blank=True,
        choices=(
            ("female", "Female"),
            ("male", "Male"),
            ("non_binary", "Non-binary"),
            ("prefer_not_to_say", "Prefer not to say"),
        ),
    )
    address = models.TextField(blank=True)
    profile_image = models.ImageField(upload_to="profiles/", blank=True, null=True)
    date_of_birth = models.DateField(null=True, blank=True)
    blood_type = models.CharField(max_length=3, blank=True)

    objects = CareflowUserManager()

    def __str__(self):
        return self.get_full_name() or self.email or self.username
