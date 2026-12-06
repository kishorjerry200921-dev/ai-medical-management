from django.contrib.auth import get_user_model, password_validation
from django.contrib.auth.tokens import default_token_generator
from django.core.exceptions import ValidationError as DjangoValidationError
from django.utils.http import urlsafe_base64_decode
from rest_framework import serializers

User = get_user_model()


class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=8, style={"input_type": "password"})
    confirm_password = serializers.CharField(write_only=True, style={"input_type": "password"})

    class Meta:
        model = User
        fields = (
            "id",
            "username",
            "email",
            "password",
            "confirm_password",
            "first_name",
            "last_name",
            "phone_number",
            "age",
            "gender",
            "address",
            "date_of_birth",
            "blood_type",
        )
        extra_kwargs = {
            "username": {"required": True},
            "email": {"required": True},
        }

    def validate_email(self, value):
        if User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError("An account with this email already exists.")
        return value.lower()

    def validate_password(self, value):
        password_validation.validate_password(value)
        return value

    def validate_age(self, value):
        if value is not None and not 0 <= value <= 130:
            raise serializers.ValidationError("Enter an age between 0 and 130.")
        return value

    def validate(self, attrs):
        if attrs["password"] != attrs["confirm_password"]:
            raise serializers.ValidationError({"confirm_password": "The passwords do not match."})
        return attrs

    def create(self, validated_data):
        password = validated_data.pop("password")
        validated_data.pop("confirm_password")
        email = validated_data["email"]
        validated_data["username"] = validated_data["username"].strip()
        validated_data["role"] = User.Role.PATIENT
        return User.objects.create_user(password=password, **validated_data)


class UserProfileSerializer(serializers.ModelSerializer):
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
        )
        read_only_fields = ("id", "username", "role", "is_active", "date_joined")


class ChangePasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True, min_length=8)

    def validate_new_password(self, value):
        password_validation.validate_password(value, user=self.context["request"].user)
        return value


class PasswordResetRequestSerializer(serializers.Serializer):
    identity = serializers.CharField(max_length=254, trim_whitespace=True)


class PasswordResetConfirmSerializer(serializers.Serializer):
    uid = serializers.CharField()
    token = serializers.CharField()
    new_username = serializers.CharField(
        max_length=150,
        min_length=3,
        trim_whitespace=True,
        validators=User._meta.get_field("username").validators,
    )
    new_password = serializers.CharField(write_only=True, min_length=8)
    confirm_password = serializers.CharField(write_only=True, min_length=8)

    def validate(self, attrs):
        invalid_link = serializers.ValidationError({
            "detail": "This password reset link is invalid or has expired."
        })
        try:
            user_id = urlsafe_base64_decode(attrs["uid"]).decode()
            user = User.objects.get(pk=user_id, is_active=True)
        except (UnicodeDecodeError, ValueError, TypeError, OverflowError, User.DoesNotExist) as exc:
            raise invalid_link from exc

        if not default_token_generator.check_token(user, attrs["token"]):
            raise invalid_link
        if attrs["confirm_password"] != attrs["new_password"]:
            raise serializers.ValidationError({"confirm_password": "The passwords do not match."})
        if User.objects.filter(username__iexact=attrs["new_username"]).exclude(pk=user.pk).exists():
            raise serializers.ValidationError({"new_username": "That username is already in use."})
        user.username = attrs["new_username"]
        try:
            password_validation.validate_password(attrs["new_password"], user=user)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"new_password": exc.messages}) from exc
        attrs["user"] = user
        return attrs


class LoginSerializer(serializers.Serializer):
    identity = serializers.CharField(max_length=254)
    password = serializers.CharField(write_only=True)
    remember_me = serializers.BooleanField(required=False, default=False)


class AdminAccountSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, required=False, allow_blank=True, min_length=8)

    class Meta:
        model = User
        fields = (
            "id",
            "username",
            "email",
            "first_name",
            "last_name",
            "role",
            "is_active",
            "is_staff",
            "date_joined",
            "password",
        )
        read_only_fields = ("id", "date_joined")

    def validate_role(self, value):
        if value not in (User.Role.ADMIN, User.Role.SUB_ADMIN):
            raise serializers.ValidationError("Choose an administrator or sub-administrator role.")
        return value

    def validate_password(self, value):
        if value:
            password_validation.validate_password(value)
        return value

    def create(self, validated_data):
        password = validated_data.pop("password", None) or None
        if not password:
            raise serializers.ValidationError({"password": "A password is required for a new administrator."})
        validated_data["is_staff"] = True
        validated_data["is_superuser"] = validated_data["role"] == User.Role.ADMIN
        return User.objects.create_user(password=password, **validated_data)

    def update(self, instance, validated_data):
        password = validated_data.pop("password", None)
        if "role" in validated_data:
            instance.is_staff = True
            instance.is_superuser = validated_data["role"] == User.Role.ADMIN
        if password:
            instance.set_password(password)
        return super().update(instance, validated_data)
