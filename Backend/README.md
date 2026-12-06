# Careflow backend

Django REST API and Django admin for the Careflow patient portal. MySQL is the configured database. The API uses Django password hashing and server-side sessions; it does not store passwords in plain text.

## Requirements

- Python 3.12
- MySQL 8.0+ or MariaDB 10.5+ (including supported XAMPP releases)

## Setup on Windows

1. Start MySQL/MariaDB in the XAMPP Control Panel, then create the database and an application user in phpMyAdmin's SQL tab or the MySQL command line:

   ```sql
   CREATE DATABASE IF NOT EXISTS medical_management_system CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   CREATE USER IF NOT EXISTS 'careflow_user'@'localhost' IDENTIFIED BY 'choose-a-strong-password';
   GRANT ALL PRIVILEGES ON medical_management_system.* TO 'careflow_user'@'localhost';
   ```

   The database name can also be used with XAMPP's default local `root` account, but a dedicated application user is preferable. Do not use the root account in production.
   Django 5.2 requires MariaDB 10.5 or later. Some older XAMPP releases bundle MariaDB 10.4, which can create the database but cannot run the migrations.
2. Copy `.env.example` to `.env` and set a unique `DJANGO_SECRET_KEY`, the database credentials, and `DB_NAME=medical_management_system`.
3. Create a virtual environment and install dependencies:

   ```powershell
   python -m venv .venv
   .\.venv\Scripts\python.exe -m pip install -r requirements.txt
   ```

4. Create the Django application tables and an administrator:

   ```powershell
   .\.venv\Scripts\python.exe manage.py migrate
   .\.venv\Scripts\python.exe manage.py createsuperuser
   ```

5. Start the API and admin site:

   ```powershell
   .\.venv\Scripts\python.exe manage.py runserver 127.0.0.1:8001
   ```

   The Django admin is at `http://127.0.0.1:8001/admin/`; API endpoints are under `/api/`.

### Local development without MySQL

For local development only, `config.sqlite_settings` uses a persistent SQLite database at `Backend/careflow.sqlite3`. This does not change the default MySQL configuration:

```powershell
.\.venv\Scripts\python.exe manage.py migrate --settings=config.sqlite_settings
.\.venv\Scripts\python.exe manage.py runserver 127.0.0.1:8001 --settings=config.sqlite_settings
```

Use the normal `config.settings` profile for MySQL deployments.

The database is created separately from Django migrations. `manage.py migrate` creates the tables for the current Django models, including Django authentication tables; it does not create exactly the 20 proposed table names because the existing backend uses a different model layout (for example, patients and administrators share the `accounts_user` table).

## Main API routes

- `POST /api/auth/register/`, `POST /api/auth/login/`, `POST /api/auth/admin-login/`, `POST /api/auth/logout/`
- `POST /api/auth/password-reset/` requests a one-time email link; `POST /api/auth/password-reset/confirm/` validates the link and changes the username and password
- `GET/PATCH /api/auth/me/`, `POST /api/auth/change-password/`
- `GET /api/doctors/`; staff can create, edit, and remove doctors
- `GET/POST /api/appointments/`; appointment actions are `approve`, `reject`, `cancel`, `reschedule`, and `complete`
- `GET/POST /api/medicines/`; staff manage the shared catalogue and patients manage their private medicine records
- Staff manage pharmacy suppliers at `/api/suppliers/`; medicines include optional product images, catalog prices, stock thresholds, expiry dates, and supplier links
- `GET/POST /api/medicine-orders/`; patients can place and view their own orders, and staff can manage all orders. Actions include `approve`, `reject`, `process`, `ship`, `out-for-delivery`, `deliver`, and `cancel`. Orders accept an enabled `payment_method_id`
- `GET /api/payment-methods/` lists enabled checkout methods; staff can create, edit, enable/disable, and delete methods
- `GET /api/payments/` lists payment details for the signed-in patient or staff; online payments use `initiate` and `verify` actions, while staff can `confirm-cash` only after order delivery. Generic payment creation/status editing is disabled
- Staff manage manually supplied recommendation review records at `/api/ai-recommendations/`; `review` records a clinician decision. No AI inference service is connected
- Staff can view `/api/patients/{id}/history/` for appointments, prescriptions, medicine orders, and medication logs
- `GET/POST /api/medication-schedules/`; patients manage their own medicine schedules
- `GET/POST /api/medication-logs/`; patients record completed or skipped doses
- `GET/POST /api/prescriptions/`; patients can view only their prescriptions, staff can manage all; each prescription has a `pdf` download action
- `GET/POST /api/notifications/`; staff can send in-app notices and announcements
- `GET /api/medical-history/`; returns the signed-in patient's appointments, prescriptions, and medication logs
- `POST /api/contact/`; validates and stores support messages
- `GET /api/admin/dashboard/`; staff-only patient/doctor/appointment/order/payment/inventory analytics, monthly appointment/patient/revenue series, and recent activity/notifications
- `GET /api/admin/reports/{patients,doctors,doctor-performance,appointments,medicines,orders,payments}.csv`; staff-only report exports

For session-based requests from the React app, first request `GET /api/csrf/` and send the returned CSRF cookie back as `X-CSRFToken` on unsafe requests. Configure the React origin in the CORS and CSRF environment settings.

Password reset requests always return the same response whether an account exists or not, and are throttled. In local development, Django's console email backend prints reset links in the backend terminal. Production must configure `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `EMAIL_USE_TLS`, and `DEFAULT_FROM_EMAIL` in `.env`, set `EMAIL_BACKEND=django.core.mail.backends.smtp.EmailBackend`, and set `FRONTEND_BASE_URL` to the public frontend origin. Reset links use Django's expiring, single-use token generator.

The admin API and login endpoint require a Django staff account. Create one with `createsuperuser`; do not grant staff privileges to patient accounts.

Scheduled in-app notifications are published by running `manage.py send_scheduled_notifications` periodically (for example, with Windows Task Scheduler). This project stores and exposes notifications through the API; external email/SMS delivery requires a separately configured provider.

Patient medicine records are private to their owner. Shared catalogue medicines are read-only to patients; each patient's medication schedules and dose logs remain access-controlled.

Medicine orders reserve catalog stock and create pending payment records. The migration seeds UPI Payment, Google Pay, PhonePe, Paytm, Credit Card, Debit Card, Net Banking, and Cash on Delivery. Configure `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` in the backend `.env` and enable automatic capture in the Razorpay account to use hosted online checkout; keep both values server-side and never put the secret in frontend variables. Online payment status is set to paid only after signature validation and a server-to-server check confirms the expected order, amount, INR currency, and captured provider status. Without those credentials online methods remain unavailable to checkout; this application does not simulate successful payments. Card numbers and CVV are never stored. COD can be confirmed as paid by staff only after delivery. Refund processing requires a separate verified provider workflow and is not exposed as a manual status edit.

Recommendation records carry a non-diagnostic disclaimer and require human clinical review. Email/SMS, AI-generated guidance, backup/restore, and external pharmacy integrations require separate services.
