from urllib.parse import parse_qs, urlparse

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core import mail
from django.test import TestCase
from rest_framework.test import APIClient

User = get_user_model()


class AuthenticationApiTests(TestCase):
    def setUp(self):
        cache.clear()

    def request_password_reset(self, identity):
        return self.client.post(
            "/api/auth/password-reset/",
            {"identity": identity},
            content_type="application/json",
        )

    def test_registration_creates_patient_with_hashed_password(self):
        response = self.client.post(
            "/api/auth/register/",
            {
                "username": "newpatient",
                "email": "new.patient@example.com",
                "password": "W!nter-River-4092",
                "confirm_password": "W!nter-River-4092",
                "first_name": "New",
                "last_name": "Patient",
                "phone_number": "555-0100",
                "age": 31,
                "gender": "female",
                "address": "14 Garden Street",
            },
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 201)
        user = User.objects.get(email="new.patient@example.com")
        self.assertEqual(user.role, User.Role.PATIENT)
        self.assertEqual(user.username, "newpatient")
        self.assertEqual(user.address, "14 Garden Street")
        self.assertTrue(user.check_password("W!nter-River-4092"))
        self.assertNotEqual(user.password, "W!nter-River-4092")

    def test_registration_rejects_duplicate_email(self):
        User.objects.create_user(
            username="existing@example.com",
            email="existing@example.com",
            password="W!nter-River-4092",
        )

        response = self.client.post(
            "/api/auth/register/",
            {
                "username": "newname",
                "email": "existing@example.com",
                "password": "W!nter-River-4092",
                "confirm_password": "W!nter-River-4092",
            },
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("email", response.data)

    def test_login_requires_csrf_cookie(self):
        user = User.objects.create_user(
            username="login@example.com",
            email="login@example.com",
            password="W!nter-River-4092",
        )
        client = APIClient(enforce_csrf_checks=True)
        client.get("/api/csrf/")
        csrf_token = client.cookies["csrftoken"].value

        response = client.post(
            "/api/auth/login/",
            {"identity": user.email, "password": "W!nter-River-4092"},
            format="json",
            HTTP_X_CSRFTOKEN=csrf_token,
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["id"], user.id)
        self.assertIn("sessionid", client.cookies)

    def test_login_accepts_username_and_remember_me(self):
        user = User.objects.create_user(
            username="patient-name",
            email="patient-name@example.com",
            password="W!nter-River-4092",
        )

        response = self.client.post(
            "/api/auth/login/",
            {"identity": "patient-name", "password": "W!nter-River-4092", "remember_me": True},
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["id"], user.id)
        self.assertEqual(self.client.session.get_expiry_age(), 60 * 60 * 24 * 14)

    def test_admin_login_rejects_patient_account(self):
        User.objects.create_user(
            username="patient@example.com",
            email="patient@example.com",
            password="W!nter-River-4092",
        )

        response = self.client.post(
            "/api/auth/admin-login/",
            {"identity": "patient@example.com", "password": "W!nter-River-4092"},
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 403)

    def test_admin_login_opens_staff_session(self):
        admin = User.objects.create_superuser(
            username="admin@example.com",
            email="admin@example.com",
            password="W!nter-River-4092",
        )

        response = self.client.post(
            "/api/auth/admin-login/",
            {"identity": admin.username, "password": "W!nter-River-4092"},
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.client.get("/api/auth/me/").status_code, 200)

    def test_logout_ends_the_authenticated_session(self):
        user = User.objects.create_user(
            username="logout@example.com",
            email="logout@example.com",
            password="W!nter-River-4092",
        )
        self.client.force_login(user)

        response = self.client.post("/api/auth/logout/")

        self.assertEqual(response.status_code, 204)
        current_user = self.client.get("/api/auth/me/")
        self.assertEqual(current_user.status_code, 200)
        self.assertIsNone(current_user.json())

    def test_current_user_returns_empty_state_for_anonymous_sessions(self):
        response = self.client.get("/api/auth/me/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.content, b"null")
        self.assertIsNone(response.json())

    def test_password_change_checks_current_password(self):
        user = User.objects.create_user(
            username="password@example.com",
            email="password@example.com",
            password="W!nter-River-4092",
        )
        self.client.force_login(user)

        response = self.client.post(
            "/api/auth/change-password/",
            {"current_password": "incorrect", "new_password": "Cl0ud-Summer-9421"},
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 400)
        user.refresh_from_db()
        self.assertTrue(user.check_password("W!nter-River-4092"))

        updated_response = self.client.post(
            "/api/auth/change-password/",
            {
                "current_password": "W!nter-River-4092",
                "new_password": "Cl0ud-Summer-9421",
            },
            content_type="application/json",
        )

        self.assertEqual(updated_response.status_code, 200)
        user.refresh_from_db()
        self.assertTrue(user.check_password("Cl0ud-Summer-9421"))
        self.assertEqual(self.client.get("/api/auth/me/").status_code, 200)

    def test_password_reset_request_is_generic_and_emails_existing_account(self):
        User.objects.create_user(
            username="reset-patient",
            email="reset.patient@example.com",
            password="W!nter-River-4092",
        )

        existing_response = self.request_password_reset("reset-patient")
        self.assertEqual(existing_response.status_code, 200)
        self.assertEqual(
            existing_response.data,
            {"detail": "If an account matches that information, a password reset link has been sent to its registered email."},
        )
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn("reset_password=1", mail.outbox[0].body)
        self.assertIn("token=", mail.outbox[0].body)

        missing_response = self.request_password_reset("missing-patient")
        self.assertEqual(missing_response.status_code, 200)
        self.assertEqual(missing_response.data, existing_response.data)
        self.assertEqual(len(mail.outbox), 1)

    def test_password_reset_changes_username_and_password_once(self):
        user = User.objects.create_user(
            username="reset-patient",
            email="reset.patient@example.com",
            password="W!nter-River-4092",
        )
        self.request_password_reset(user.email)
        reset_url = next(
            line for line in mail.outbox[0].body.splitlines()
            if line.startswith("http")
        )
        params = parse_qs(urlparse(reset_url).query)
        payload = {
            "uid": params["uid"][0],
            "token": params["token"][0],
            "new_username": "careflow_patient",
            "new_password": "N3w-Secure-Pass-8852",
            "confirm_password": "N3w-Secure-Pass-8852",
        }

        response = self.client.post(
            "/api/auth/password-reset/confirm/",
            payload,
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 200)
        user.refresh_from_db()
        self.assertEqual(user.username, "careflow_patient")
        self.assertTrue(user.check_password("N3w-Secure-Pass-8852"))

        replay_response = self.client.post(
            "/api/auth/password-reset/confirm/",
            payload,
            content_type="application/json",
        )
        self.assertEqual(replay_response.status_code, 400)

    def test_password_reset_rejects_username_conflict_and_mismatched_confirmation(self):
        user = User.objects.create_user(
            username="reset-patient",
            email="reset.patient@example.com",
            password="W!nter-River-4092",
        )
        User.objects.create_user(
            username="taken-name",
            email="taken@example.com",
            password="W!nter-River-4092",
        )
        self.request_password_reset(user.email)
        reset_url = next(
            line for line in mail.outbox[0].body.splitlines()
            if line.startswith("http")
        )
        params = parse_qs(urlparse(reset_url).query)
        payload = {
            "uid": params["uid"][0],
            "token": params["token"][0],
            "new_username": "taken-name",
            "new_password": "N3w-Secure-Pass-8852",
            "confirm_password": "N3w-Secure-Pass-8852",
        }

        response = self.client.post(
            "/api/auth/password-reset/confirm/",
            payload,
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("new_username", response.data)

        payload.update({
            "new_username": "available-name",
            "confirm_password": "Different-Pass-8852",
        })
        mismatch_response = self.client.post(
            "/api/auth/password-reset/confirm/",
            payload,
            content_type="application/json",
        )
        self.assertEqual(mismatch_response.status_code, 400)
        self.assertIn("confirm_password", mismatch_response.data)

    def test_password_reset_enforces_password_validators(self):
        user = User.objects.create_user(
            username="reset-patient",
            email="reset.patient@example.com",
            password="W!nter-River-4092",
        )
        self.request_password_reset(user.email)
        reset_url = next(
            line for line in mail.outbox[0].body.splitlines()
            if line.startswith("http")
        )
        params = parse_qs(urlparse(reset_url).query)

        response = self.client.post(
            "/api/auth/password-reset/confirm/",
            {
                "uid": params["uid"][0],
                "token": params["token"][0],
                "new_username": "new-reset-name",
                "new_password": "password",
                "confirm_password": "password",
            },
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn("new_password", response.data)

    def test_patient_can_update_profile_details(self):
        user = User.objects.create_user(
            username="profile@example.com",
            email="profile@example.com",
            password="W!nter-River-4092",
        )
        self.client.force_login(user)

        response = self.client.patch(
            "/api/auth/me/",
            {
                "first_name": "Taylor",
                "last_name": "Patient",
                "phone_number": "555-0123",
                "age": 34,
                "gender": "prefer_not_to_say",
                "address": "18 Garden Street",
            },
            content_type="application/json",
        )

        self.assertEqual(response.status_code, 200)
        user.refresh_from_db()
        self.assertEqual(user.get_full_name(), "Taylor Patient")
        self.assertEqual(user.age, 34)
        self.assertEqual(user.address, "18 Garden Street")
