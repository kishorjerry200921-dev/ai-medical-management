# Careflow frontend

React and Vite patient portal for the Careflow Django API.

## Run locally on Windows

1. Start the Django API by following [`../Backend/README.md`](../Backend/README.md).
2. Copy `.env.example` to `.env` if the API is not at `http://127.0.0.1:8001`, and set `VITE_API_BASE_URL`.
3. Install packages and start the frontend:

   ```powershell
   npm install
   npm run dev
   ```

Open the patient portal at [http://127.0.0.1:2009/frontend](http://127.0.0.1:2009/frontend). The staff console is at [http://127.0.0.1:2009/admin](http://127.0.0.1:2009/admin). The development server uses port 2009; the Django CORS and CSRF trusted-origin settings include this frontend origin by default.

## Patient features

The portal includes registration and sign-in, a searchable doctor directory and profiles, appointment booking and rescheduling, the patient dashboard, personal medicine schedules and reminders, prescription PDF download/printing, medical history, notifications, profile editing and image upload, password changes, an about page, and a support contact form. Patient records are loaded from the API and are not stored as demo data in the browser.

The frontend also includes screens for the medicine catalog, direct medicine orders, order tracking, prescription upload, payment history, and feedback. The public medicine catalog refreshes when opened, on tab focus, and periodically while it is visible. Staff can optionally upload medicine images for display in the catalog. Customers can select enabled payment methods during checkout. Online checkout uses the provider-hosted Razorpay form and requires server-side `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` configuration in the backend; card data is never sent to or stored by this frontend. Cash on delivery remains available independently. My Orders shows order IDs, medicines, payment/order status, tracking numbers, a six-stage delivery timeline, eligible cancellation, and invoice downloads; status refreshes while the page is open. The AI chat page is a preview only; AI responses are not enabled, so it cannot provide medical advice.

Browser notifications require explicit permission and a supported browser. Appointment and support notifications are in-app records; email or SMS delivery is not configured by default.

## Administrator console

The staff-only frontend console uses the Django staff session for dashboard analytics, patient/profile/history management, doctor approvals, appointment booking and scheduling, medicine and supplier management, order fulfillment, payment-method management, payment details, clinician review of manually logged recommendation records, prescriptions, notifications, profile settings, and CSV reports. Staff cannot manually mark an online transaction paid; payment confirmation comes from backend verification. Cash collection can be confirmed only after an order is delivered. The admin AI Assistant page is a setup preview only; no AI provider is connected.
