from django.contrib.auth import authenticate, login, logout, update_session_auth_hash
from django.contrib.auth import get_user_model
from django.contrib.auth.tokens import default_token_generator
from django.conf import settings
from django.core.mail import send_mail
from django.db.models import Q
from django.http import JsonResponse
from django.utils.decorators import method_decorator
from django.utils.encoding import force_bytes
from django.utils.http import urlsafe_base64_encode
from django.views.decorators.csrf import csrf_protect
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework import status
from rest_framework import viewsets
from rest_framework.permissions import AllowAny, IsAdminUser, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from rest_framework.views import APIView

from .serializers import (
    AdminAccountSerializer,
    ChangePasswordSerializer,
    LoginSerializer,
    PasswordResetConfirmSerializer,
    PasswordResetRequestSerializer,
    RegisterSerializer,
    UserProfileSerializer,
)

User = get_user_model()


def record_auth_activity(user, action, summary):
    from clinic.models import SystemActivity

    SystemActivity.objects.create(actor=user, action=action, summary=summary)


class RegisterView(APIView):
    permission_classes = (AllowAny,)
    authentication_classes = ()

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        record_auth_activity(user, "patient.registered", f"Registered patient account {user.email}.")
        return Response(UserProfileSerializer(user).data, status=status.HTTP_201_CREATED)


@method_decorator(csrf_protect, name="dispatch")
class LoginView(APIView):
    permission_classes = (AllowAny,)
    authentication_classes = ()

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        identity = serializer.validated_data["identity"].strip()
        account = User.objects.filter(
            Q(email__iexact=identity) | Q(username__iexact=identity)
        ).first()
        user = authenticate(
            request,
            username=account.username if account else identity,
            password=serializer.validated_data["password"],
        )
        if user is None:
            return Response(
                {"detail": "The email or password is incorrect."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        login(request, user)
        request.session.set_expiry(
            60 * 60 * 24 * 14 if serializer.validated_data["remember_me"] else 0
        )
        if user.is_staff:
            record_auth_activity(user, "admin.login", f"Administrator {user.email} signed in.")
        return Response(UserProfileSerializer(user).data)


@method_decorator(csrf_protect, name="dispatch")
class AdminLoginView(LoginView):
    def post(self, request):
        response = super().post(request)
        if response.status_code != status.HTTP_200_OK:
            return response
        if not request.user.is_staff:
            logout(request)
            return Response(
                {"detail": "This login is for administrator accounts."},
                status=status.HTTP_403_FORBIDDEN,
            )
        return response


class LogoutView(APIView):
    permission_classes = (IsAuthenticated,)

    def post(self, request):
        user = request.user
        logout(request)
        if user.is_staff:
            record_auth_activity(user, "admin.logout", f"Administrator {user.email} signed out.")
        return Response(status=status.HTTP_204_NO_CONTENT)


class CurrentUserView(APIView):
    parser_classes = (JSONParser, FormParser, MultiPartParser)

    def get_permissions(self):
        permission = AllowAny if self.request.method == "GET" else IsAuthenticated
        return (permission(),)

    def get(self, request):
        if not request.user.is_authenticated:
            return JsonResponse(None, safe=False)
        return Response(UserProfileSerializer(request.user).data)

    def patch(self, request):
        serializer = UserProfileSerializer(
            request.user,
            data=request.data,
            partial=True,
        )
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class ChangePasswordView(APIView):
    permission_classes = (IsAuthenticated,)

    def post(self, request):
        serializer = ChangePasswordSerializer(
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        if not request.user.check_password(serializer.validated_data["current_password"]):
            return Response(
                {"current_password": ["Current password is incorrect."]},
                status=status.HTTP_400_BAD_REQUEST,
            )
        request.user.set_password(serializer.validated_data["new_password"])
        request.user.save(update_fields=["password"])
        update_session_auth_hash(request, request.user)
        if request.user.is_staff:
            record_auth_activity(
                request.user,
                "admin.password_changed",
                f"Administrator {request.user.email} changed the account password.",
            )
        return Response({"detail": "Password changed successfully."})


@method_decorator(csrf_protect, name="dispatch")
class PasswordResetRequestView(APIView):
    permission_classes = (AllowAny,)
    authentication_classes = ()
    throttle_classes = (AnonRateThrottle,)

    def post(self, request):
        serializer = PasswordResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        identity = serializer.validated_data["identity"]
        account = User.objects.filter(
            email__iexact=identity,
            is_active=True,
        ).exclude(email="").first()
        if account is None:
            account = User.objects.filter(
                username__iexact=identity,
                is_active=True,
            ).exclude(email="").first()

        if account:
            uid = urlsafe_base64_encode(force_bytes(account.pk))
            token = default_token_generator.make_token(account)
            reset_url = (
                f"{settings.FRONTEND_BASE_URL}/?reset_password=1"
                f"&uid={uid}&token={token}"
            )
            send_mail(
                subject="Reset your Careflow password",
                message=(
                    f"Hello {account.first_name or account.username},\n\n"
                    "Use the secure link below to reset your Careflow password. "
                    "The link expires and can only be used once.\n\n"
                    f"{reset_url}\n\n"
                    "If you did not request this, you can ignore this email."
                ),
                from_email=settings.DEFAULT_FROM_EMAIL,
                recipient_list=[account.email],
                fail_silently=False,
            )

        return Response({
            "detail": "If an account matches that information, a password reset link has been sent to its registered email."
        })


@method_decorator(csrf_protect, name="dispatch")
class PasswordResetConfirmView(APIView):
    permission_classes = (AllowAny,)
    authentication_classes = ()
    throttle_classes = (AnonRateThrottle,)

    def post(self, request):
        serializer = PasswordResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.validated_data["user"]
        user.username = serializer.validated_data["new_username"]
        user.set_password(serializer.validated_data["new_password"])
        user.save(update_fields=["username", "password"])
        record_auth_activity(user, "account.password_reset", "An account password was reset.")
        return Response({"detail": "Password reset successfully. You can now sign in."})


class AdminAccountViewSet(viewsets.ModelViewSet):
    serializer_class = AdminAccountSerializer
    permission_classes = (IsAdminUser,)
    http_method_names = ("get", "post", "patch", "delete", "head", "options")

    def get_queryset(self):
        return User.objects.filter(is_staff=True).exclude(pk=self.request.user.pk)

    def perform_create(self, serializer):
        account = serializer.save()
        record_auth_activity(self.request.user, "admin.account_created", f"Created administrator account {account.email}.")

    def perform_update(self, serializer):
        account = serializer.save()
        record_auth_activity(self.request.user, "admin.account_updated", f"Updated administrator account {account.email}.")

    def perform_destroy(self, instance):
        email = instance.email
        instance.is_active = False
        instance.is_staff = False
        instance.save(update_fields=("is_active", "is_staff"))
        record_auth_activity(self.request.user, "admin.account_deactivated", f"Deactivated administrator account {email}.")
