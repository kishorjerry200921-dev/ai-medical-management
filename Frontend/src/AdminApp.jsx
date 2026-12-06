import React, { useCallback, useEffect, useState } from "react";
import { api, apiUrl, rowsFrom } from "./api.js";

const sections = [
  { id: "overview", label: "Dashboard overview", mark: "OV" },
  { id: "patients", label: "Patient management", mark: "PT" },
  { id: "doctors", label: "Doctor management", mark: "DR" },
  { id: "appointments", label: "Appointment management", mark: "AP" },
  { id: "medicines", label: "Medicine & pharmacy", mark: "RX" },
  { id: "orders", label: "Orders & payments", mark: "OR" },
  { id: "assistant", label: "AI Assistant", mark: "AI" },
  { id: "ai", label: "AI recommendations", mark: "AI" },
  { id: "records", label: "Reports & prescriptions", mark: "RP" },
  { id: "settings", label: "Profile & settings", mark: "ST" },
];

const resourcePaths = {
  patients: "/api/patients/",
  doctors: "/api/doctors/",
  appointments: "/api/appointments/",
  medicines: "/api/medicines/",
  prescriptions: "/api/prescriptions/",
  orders: "/api/medicine-orders/",
  payments: "/api/payments/",
  paymentMethods: "/api/payment-methods/",
  ai: "/api/ai-recommendations/",
  suppliers: "/api/suppliers/",
};

const getErrorMessage = (error) => error instanceof Error ? error.message : "Something went wrong. Please try again.";
const patientName = (patient) => [patient.first_name, patient.last_name].filter(Boolean).join(" ") || patient.username;
const doctorName = (doctor) => doctor?.name || "Doctor";
const formatDate = (value) => value ? new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString() : "—";
const formatDateTime = (value) => value ? new Date(value).toLocaleString() : "—";

function AdminApp() {
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [page, setPage] = useState("overview");
  const [dashboard, setDashboard] = useState(null);
  const [resources, setResources] = useState({});
  const [resourcePages, setResourcePages] = useState({});
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [modal, setModal] = useState("");
  const [editing, setEditing] = useState(null);
  const [patientHistory, setPatientHistory] = useState(null);

  useEffect(() => {
    document.title = "Careflow Admin Console";
  }, []);

  const verifyAdmin = useCallback(async (account) => {
    const data = await api.get("/api/admin/dashboard/");
    setUser(account);
    setDashboard(data);
  }, []);

  useEffect(() => {
    let active = true;
    api.get("/api/auth/me/")
      .then(async (account) => {
        if (account) await verifyAdmin(account);
      })
      .catch((authError) => {
        if (active && !/credentials|authentication/i.test(getErrorMessage(authError))) {
          setError(getErrorMessage(authError));
        }
      })
      .finally(() => {
        if (active) setAuthReady(true);
      });
    return () => { active = false; };
  }, [verifyAdmin]);

  const loadDashboard = useCallback(async () => {
    setDashboard(await api.get("/api/admin/dashboard/"));
  }, []);

  const loadResource = useCallback(async (key, query = search, pageNumber = 1) => {
    const params = new URLSearchParams();
    if (query.trim()) params.set("search", query.trim());
    if (pageNumber > 1) params.set("page", String(pageNumber));
    const suffix = params.toString();
    const response = await api.get(`${resourcePaths[key]}${suffix ? `?${suffix}` : ""}`);
    const rows = rowsFrom(response);
    setResources((current) => ({ ...current, [key]: rows }));
    setResourcePages((current) => ({
      ...current,
      [key]: {
        count: response?.count ?? rows.length,
        page: pageNumber,
        hasNext: Boolean(response?.next),
        hasPrevious: Boolean(response?.previous),
      },
    }));
  }, [search]);

  const openSection = async (id, pageNumber = 1, query = search) => {
    setPage(id);
    setSearch(query);
    setError("");
    setNotice("");
    if (id === "overview") {
      await run(() => loadDashboard());
    } else if (id === "records") {
      await run(() => loadResource("prescriptions", query, pageNumber));
    } else if (id === "orders") {
      await run(() => Promise.all([
        loadResource("orders", query, pageNumber),
        loadResource("payments", query, pageNumber),
        loadResource("paymentMethods", "", 1),
        loadResource("medicines", "", 1),
      ]));
    } else if (id === "ai") {
      await run(() => loadResource("ai", query, pageNumber));
    } else if (id === "appointments") {
      await run(() => Promise.all([
        loadResource("appointments", query, pageNumber),
        loadResource("patients", "", 1),
        loadResource("doctors", "", 1),
      ]));
    } else if (resourcePaths[id]) {
      await run(() => loadResource(id, query, pageNumber));
      if (id === "medicines") await run(() => loadResource("suppliers", "", 1));
    }
  };

  const run = async (action, successMessage = "") => {
    setError("");
    setNotice("");
    setLoading(true);
    try {
      const result = await action();
      if (successMessage) setNotice(successMessage);
      return result;
    } catch (actionError) {
      setError(getErrorMessage(actionError));
      return undefined;
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (event) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setError("");
    setLoading(true);
    try {
      const account = await api.post("/api/auth/admin-login/", {
        identity: values.identity,
        password: values.password,
        remember_me: true,
      });
      await verifyAdmin(account);
      setNotice("Administrator sign-in successful.");
    } catch (loginError) {
      setError(getErrorMessage(loginError));
    } finally {
      setLoading(false);
      setAuthReady(true);
    }
  };

  const logout = async () => {
    const result = await run(() => api.post("/api/auth/logout/", {}), "You have signed out.");
    if (result !== undefined) {
      setUser(null);
      setDashboard(null);
      setResources({});
    }
  };

  const saveDoctor = async (values) => {
    const result = await run(async () => editing
      ? api.patch(`/api/doctors/${editing.id}/`, values)
      : api.post("/api/doctors/", values), editing ? "Doctor details updated." : "Doctor added.");
    if (result) {
      setModal("");
      setEditing(null);
      await loadResource("doctors");
    }
  };

  const savePatient = async (values) => {
    const result = await run(async () => editing
      ? api.patch(`/api/patients/${editing.id}/`, values)
      : api.post("/api/patients/", values), editing ? "Patient profile updated." : "Patient account created.");
    if (result) {
      setModal("");
      setEditing(null);
      await loadResource("patients");
    }
  };

  const saveAppointment = async (values) => {
    const result = await run(() => api.post("/api/appointments/", values), "Appointment booked for the selected patient.");
    if (result) {
      setModal("");
      setEditing(null);
      await Promise.all([loadResource("appointments"), loadDashboard()]);
    }
  };

  const createDoctorForAppointment = async (values) => {
    return run(async () => {
      const doctor = await api.post("/api/doctors/", values);
      await loadResource("doctors", "", 1);
      return doctor;
    }, "Doctor added. You can now book the appointment.");
  };

  const rescheduleAppointment = async (appointment, values) => {
    const result = await run(
      () => api.post(`/api/appointments/${appointment.id}/reschedule/`, values),
      "Appointment rescheduled and patient notified.",
    );
    if (result) {
      setModal("");
      setEditing(null);
      await loadResource("appointments");
    }
  };

  const openPatientHistory = async (patient) => {
    const result = await run(() => api.get(`/api/patients/${patient.id}/history/`));
    if (result) setPatientHistory(result);
  };

  const saveMedicine = async (values) => {
    const result = await run(async () => editing
      ? values instanceof FormData
        ? api.upload(`/api/medicines/${editing.id}/`, values)
        : api.patch(`/api/medicines/${editing.id}/`, values)
      : values instanceof FormData
        ? api.upload("/api/medicines/", values, "POST")
        : api.post("/api/medicines/", values), editing ? "Medicine updated." : "Medicine added to the catalog.");
    if (result) {
      setModal("");
      setEditing(null);
      await loadResource("medicines");
    }
  };

  const saveSupplier = async (values) => {
    const result = await run(async () => editing
      ? api.patch(`/api/suppliers/${editing.id}/`, values)
      : api.post("/api/suppliers/", values), editing ? "Supplier updated." : "Supplier added.");
    if (result) {
      setModal("");
      setEditing(null);
      await loadResource("suppliers", "", 1);
    }
  };

  const saveOrder = async (values) => {
    const result = await run(() => api.post("/api/medicine-orders/", values), "Medicine order created.");
    if (result) {
      setModal("");
      await Promise.all([loadResource("orders"), loadResource("payments"), loadDashboard()]);
    }
  };

  const updateDoctorApproval = async (doctor, action) => {
    const result = await run(
      () => api.post(`/api/doctors/${doctor.id}/${action}/`, {}),
      action === "approve" ? "Doctor profile approved." : "Doctor profile rejected.",
    );
    if (result) {
      await loadResource("doctors");
      await loadDashboard();
    }
  };

  const updateOrderStatus = async (order, action) => {
    const body = action === "ship" ? { tracking_number: window.prompt("Enter the shipment tracking number:") || "" } : {};
    if (action === "ship" && !body.tracking_number.trim()) return;
    const result = await run(
      () => api.post(`/api/medicine-orders/${order.id}/${action}/`, body),
      `Order #${order.id} updated.`,
    );
    if (result) {
      await loadResource("orders");
      await loadResource("payments");
      await loadDashboard();
    }
  };

  const confirmCashCollection = async (payment) => {
    const result = await run(() => api.post(`/api/payments/${payment.id}/confirm-cash/`, {}), `Cash collection confirmed for order #${payment.order}.`);
    if (result) {
      await loadResource("payments");
      await loadDashboard();
    }
  };

  const savePaymentMethod = async (values) => {
    const result = await run(
      () => editing
        ? api.patch(`/api/payment-methods/${editing.id}/`, values)
        : api.post("/api/payment-methods/", values),
      editing ? "Payment method updated." : "Payment method added.",
    );
    if (result) {
      setModal("");
      setEditing(null);
      await loadResource("paymentMethods", "", 1);
    }
  };

  const deletePaymentMethod = async (method) => {
    if (!window.confirm(`Delete "${method.name}"? Existing payment records will be preserved.`)) return;
    const result = await run(
      () => api.delete(`/api/payment-methods/${method.id}/`),
      "Payment method deleted.",
    );
    if (result !== undefined) await loadResource("paymentMethods", "", 1);
  };

  const togglePaymentMethod = async (method) => {
    const result = await run(
      () => api.patch(`/api/payment-methods/${method.id}/`, { is_enabled: !method.is_enabled }),
      `Payment method ${method.is_enabled ? "disabled" : "enabled"}.`,
    );
    if (result) await loadResource("paymentMethods", "", 1);
  };

  const saveRecommendation = async (values) => {
    const result = await run(
      () => api.post("/api/ai-recommendations/", values),
      "Recommendation record logged for clinical review.",
    );
    if (result) {
      setModal("");
      await loadResource("ai");
      await loadDashboard();
    }
  };

  const reviewRecommendation = async (recommendation, reviewStatus) => {
    const reviewNote = window.prompt("Add an optional clinical review note:") || "";
    const result = await run(
      () => api.post(`/api/ai-recommendations/${recommendation.id}/review/`, {
        review_status: reviewStatus,
        review_note: reviewNote,
      }),
      `Recommendation #${recommendation.id} reviewed.`,
    );
    if (result) {
      await loadResource("ai");
      await loadDashboard();
    }
  };

  const updatePatientStatus = async (patient) => {
    const result = await run(
      () => api.patch(`/api/patients/${patient.id}/`, { is_active: !patient.is_active }),
      patient.is_active ? "Patient account deactivated." : "Patient account activated.",
    );
    if (result) await loadResource("patients");
  };

  const changeAppointmentStatus = async (appointment, action, success) => {
    const result = await run(() => api.post(`/api/appointments/${appointment.id}/${action}/`, {}), success);
    if (result) {
      await loadResource("appointments");
      await loadDashboard();
    }
  };

  const deleteMedicine = async (medicine) => {
    const result = await run(() => api.delete(`/api/medicines/${medicine.id}/`), "Medicine removed from the catalog.");
    if (result !== undefined) await loadResource("medicines");
  };

  const savePrescription = async (event) => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const body = {
      patient: Number(fields.patient),
      doctor: fields.doctor ? Number(fields.doctor) : null,
      diagnosis: fields.diagnosis,
      notes: fields.notes,
      prescribed_on: fields.prescribed_on,
      items: [{
        medicine_name: fields.medicine_name,
        dosage: fields.dosage,
        frequency: fields.frequency,
        duration: fields.duration,
        instructions: fields.instructions,
      }],
    };
    const result = await run(() => api.post("/api/prescriptions/", body), "Prescription created.");
    if (result) {
      setModal("");
      await loadResource("prescriptions");
    }
  };

  if (!authReady) {
    return <main className="admin-loading" data-theme="dark"><span className="admin-spinner" /> Checking administrator session…</main>;
  }

  if (!user) {
    return <AdminLogin onSubmit={handleLogin} error={error} loading={loading} />;
  }

  const currentSection = sections.find((item) => item.id === page) || sections[0];
  const resourceKey = page === "records" ? "prescriptions" : page;
  const rows = resources[resourceKey] || [];
  const pagination = resourcePages[resourceKey] || { count: rows.length, page: 1, hasNext: false, hasPrevious: false };

  return <div className="admin-shell" data-theme="dark">
    <aside className="admin-sidebar">
      <a className="admin-brand" href="/admin"><span className="admin-brand-mark">+</span><span>careflow<span>.</span><small>ADMIN CONSOLE</small></span></a>
      <div className="admin-account"><span className="admin-avatar">{(user.first_name?.[0] || user.username?.[0] || "A").toUpperCase()}</span><div><strong>{user.first_name || user.username}</strong><small>Administrator</small></div></div>
      <nav className="admin-nav" aria-label="Administrator sections">
        <span className="admin-nav-label">WORKSPACE</span>
        {sections.map((section) => <button key={section.id} className={`admin-nav-item ${page === section.id ? "active" : ""}`} onClick={() => openSection(section.id)}><span className="admin-nav-mark">{section.mark}</span><span>{section.label}</span></button>)}
      </nav>
      <div className="admin-sidebar-bottom"><a href={apiUrl("/admin/")} className="admin-back-link">Open Django backend admin</a><button className="admin-logout" onClick={logout}>Sign out</button></div>
    </aside>
    <main className="admin-main">
      <header className="admin-topbar">
        <div className="admin-topbar-title"><span className="admin-breadcrumb">CARE FLOW / ADMIN</span><strong>{currentSection.label}</strong></div>
        {page !== "assistant" && <form className="admin-header-search" onSubmit={(event) => {
          event.preventDefault();
          const target = resourcePaths[page] || page === "records" ? page : "patients";
          openSection(target, 1, search);
        }}><span aria-hidden="true">⌕</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={page === "overview" ? "Search patient records..." : "Search this section..."} aria-label="Search admin records" /><kbd>Enter</kbd></form>}
        <div className="admin-topbar-right"><span className="admin-live-dot" /><span className="admin-api-label">Live API</span><button className="admin-topbar-icon" onClick={() => openSection("settings")} aria-label="Admin settings">⚙</button><button className="admin-topbar-profile" onClick={() => openSection("settings")} aria-label={`Administrator profile ${user.username}`}><span>{(user.first_name?.[0] || user.username?.[0] || "A").toUpperCase()}</span><strong>{user.first_name || user.username}<small>Administrator</small></strong><i>⌄</i></button></div>
      </header>
      <div className="admin-content">
        {error && <div className="admin-alert admin-alert-error" role="alert">{error}<button onClick={() => setError("")} aria-label="Dismiss error">×</button></div>}
        {notice && <div className="admin-alert admin-alert-success" role="status">{notice}<button onClick={() => setNotice("")} aria-label="Dismiss notice">×</button></div>}
        {loading && <div className="admin-loading-line" />}
        {page === "overview" && <AdminOverview dashboard={dashboard} onRefresh={() => run(loadDashboard)} onNavigate={openSection} onDownloadReport={async () => {
          const blob = await run(() => api.blob("/api/admin/reports/appointments.csv"));
          if (blob) saveBlob(blob, "careflow-appointments.csv");
        }} />}
        {page === "patients" && <PatientManagement patients={rows} count={pagination.count} search={search} setSearch={setSearch} onSearch={() => openSection("patients", 1, search)} page={pagination.page} hasNext={pagination.hasNext} hasPrevious={pagination.hasPrevious} onPage={(next) => openSection("patients", next)} onToggle={updatePatientStatus} onAdd={() => { setEditing(null); setModal("patient"); }} onEdit={(patient) => { setEditing(patient); setModal("patient"); }} onHistory={openPatientHistory} />}
        {page === "doctors" && <DoctorManagement doctors={rows} count={pagination.count} search={search} setSearch={setSearch} onSearch={() => openSection("doctors", 1, search)} page={pagination.page} hasNext={pagination.hasNext} hasPrevious={pagination.hasPrevious} onPage={(next) => openSection("doctors", next)} onAdd={() => { setEditing(null); setModal("doctor"); }} onEdit={(doctor) => { setEditing(doctor); setModal("doctor"); }} onApproval={updateDoctorApproval} />}
        {page === "appointments" && <AppointmentManagement appointments={rows} count={pagination.count} search={search} setSearch={setSearch} onSearch={() => openSection("appointments", 1, search)} page={pagination.page} hasNext={pagination.hasNext} hasPrevious={pagination.hasPrevious} onPage={(next) => openSection("appointments", next)} onAction={changeAppointmentStatus} onBook={() => setModal("appointment")} onReschedule={(appointment) => { setEditing(appointment); setModal("reschedule"); }} />}
        {page === "medicines" && <MedicineManagement medicines={rows} suppliers={resources.suppliers || []} count={pagination.count} search={search} setSearch={setSearch} onSearch={() => openSection("medicines", 1, search)} page={pagination.page} hasNext={pagination.hasNext} hasPrevious={pagination.hasPrevious} onPage={(next) => openSection("medicines", next)} onAdd={() => { setEditing(null); setModal("medicine"); }} onEdit={(medicine) => { setEditing(medicine); setModal("medicine"); }} onDelete={deleteMedicine} onAddSupplier={() => { setEditing(null); setModal("supplier"); }} onEditSupplier={(supplier) => { setEditing(supplier); setModal("supplier"); }} />}
        {page === "orders" && <OrderManagement orders={resources.orders || []} payments={resources.payments || []} paymentMethods={resources.paymentMethods || []} count={resourcePages.orders?.count ?? 0} search={search} setSearch={setSearch} onSearch={() => openSection("orders", 1, search)} page={resourcePages.orders?.page ?? 1} hasNext={resourcePages.orders?.hasNext ?? false} hasPrevious={resourcePages.orders?.hasPrevious ?? false} onPage={(next) => openSection("orders", next)} onAction={updateOrderStatus} onConfirmCash={confirmCashCollection} onCreate={() => setModal("order")} onAddPaymentMethod={() => { setEditing(null); setModal("payment-method"); }} onEditPaymentMethod={(method) => { setEditing(method); setModal("payment-method"); }} onTogglePaymentMethod={togglePaymentMethod} onDeletePaymentMethod={deletePaymentMethod} />}
        {page === "assistant" && <AdminAIAssistant onOpenRecommendations={() => openSection("ai")} />}
        {page === "ai" && <RecommendationManagement recommendations={rows} count={pagination.count} search={search} setSearch={setSearch} onSearch={() => openSection("ai", 1, search)} page={pagination.page} hasNext={pagination.hasNext} hasPrevious={pagination.hasPrevious} onPage={(next) => openSection("ai", next)} onAdd={() => setModal("recommendation")} onReview={reviewRecommendation} />}
        {page === "records" && <ReportsAndPrescriptions prescriptions={rows} count={pagination.count} search={search} setSearch={setSearch} onSearch={() => openSection("records", 1, search)} page={pagination.page} hasNext={pagination.hasNext} hasPrevious={pagination.hasPrevious} onPage={(next) => openSection("records", next)} onCreate={() => setModal("prescription")} onDownload={async (prescription) => {
          const blob = await run(() => api.blob(`/api/prescriptions/${prescription.id}/pdf/`));
          if (blob) saveBlob(blob, `careflow-prescription-${prescription.id}.pdf`);
        }} onReport={async (name, filename) => {
          const blob = await run(() => api.blob(`/api/admin/reports/${name}.csv`));
          if (blob) saveBlob(blob, filename);
        }} />}
        {page === "settings" && <AdminSettings user={user} onSave={async (values) => {
          const result = await run(() => api.patch("/api/auth/me/", values), "Administrator profile updated.");
          if (result) setUser(result);
          return Boolean(result);
        }} />}
      </div>
      <footer className="admin-footer"><span>Careflow administration</span><span>Management actions are protected by staff permissions.</span></footer>
    </main>
    {modal === "doctor" && <AdminModal title={editing ? "Edit doctor" : "Add doctor"} onClose={() => setModal("")}><DoctorForm doctor={editing} onSubmit={saveDoctor} /></AdminModal>}
    {modal === "patient" && <AdminModal title={editing ? "Edit patient" : "Create patient"} onClose={() => setModal("")}><PatientForm patient={editing} onSubmit={savePatient} /></AdminModal>}
    {modal === "appointment" && <AdminModal title="Book appointment for patient" onClose={() => setModal("")}><AppointmentForm patients={resources.patients || []} doctors={resources.doctors || []} onSubmit={saveAppointment} onCreateDoctor={createDoctorForAppointment} /></AdminModal>}
    {modal === "reschedule" && <AdminModal title={`Reschedule appointment #${editing?.id}`} onClose={() => setModal("")}><AppointmentRescheduleForm appointment={editing} onSubmit={(values) => rescheduleAppointment(editing, values)} /></AdminModal>}
    {modal === "medicine" && <AdminModal title={editing ? "Edit medicine" : "Add medicine"} onClose={() => setModal("")}><MedicineForm medicine={editing} suppliers={resources.suppliers || []} onSubmit={saveMedicine} /></AdminModal>}
    {modal === "supplier" && <AdminModal title={editing ? "Edit supplier" : "Add supplier"} onClose={() => setModal("")}><SupplierForm supplier={editing} onSubmit={saveSupplier} /></AdminModal>}
    {modal === "order" && <AdminModal title="Create medicine order" onClose={() => setModal("")}><OrderForm medicines={resources.medicines || []} paymentMethods={resources.paymentMethods || []} onSubmit={saveOrder} /></AdminModal>}
    {modal === "payment-method" && <AdminModal title={editing ? "Edit payment method" : "Add payment method"} onClose={() => { setModal(""); setEditing(null); }}><PaymentMethodForm method={editing} onSubmit={savePaymentMethod} /></AdminModal>}
    {modal === "recommendation" && <AdminModal title="Log recommendation for review" onClose={() => setModal("")}><RecommendationForm onSubmit={saveRecommendation} /></AdminModal>}
    {modal === "prescription" && <AdminModal title="Create prescription" onClose={() => setModal("")}><PrescriptionForm onSubmit={savePrescription} /></AdminModal>}
    {patientHistory && <AdminModal title={`Patient history · ${patientName(patientHistory.patient)}`} onClose={() => setPatientHistory(null)}><PatientHistory history={patientHistory} /></AdminModal>}
  </div>;
}

function AdminLogin({ onSubmit, error, loading }) {
  return <main className="admin-login-page" data-theme="dark"><form className="admin-login-card" onSubmit={onSubmit}><a className="admin-brand admin-login-brand" href={apiUrl("/admin/")}><span className="admin-brand-mark">+</span><span>careflow<span>.</span><small>DJANGO BACKEND ADMIN</small></span></a><span className="admin-login-kicker">STAFF ACCESS</span><h1>Administrator sign in</h1><p>Sign in with an authorized staff account to manage the Careflow service.</p>{error && <div className="admin-alert admin-alert-error" role="alert">{error}</div>}<label className="admin-field"><span>Username or email</span><input name="identity" autoComplete="username" required /></label><label className="admin-field"><span>Password</span><input name="password" type="password" autoComplete="current-password" required /></label><button className="admin-primary-button" disabled={loading}>{loading ? "Signing in…" : "Sign in to admin"}</button></form></main>;
}

function AdminOverview({ dashboard, onRefresh, onNavigate, onDownloadReport }) {
  if (!dashboard) return <div className="admin-panel admin-empty">Dashboard analytics are not available yet. Try refreshing.</div>;
  const totals = dashboard.totals || {};
  const months = dashboard.monthly_appointments || [];
  const chartLeft = 38;
  const chartRight = 620;
  const chartTop = 18;
  const chartBottom = 205;
  const maxMonthly = Math.max(1, ...months.flatMap((item) => [item.total, item.patients_registered || 0]));
  const points = months.map((item, index) => {
    const x = months.length > 1 ? chartLeft + index * ((chartRight - chartLeft) / (months.length - 1)) : (chartLeft + chartRight) / 2;
    const y = chartBottom - (item.total / maxMonthly) * (chartBottom - chartTop);
    return { ...item, x, y };
  });
  const patientPoints = months.map((item, index) => {
    const x = months.length > 1 ? chartLeft + index * ((chartRight - chartLeft) / (months.length - 1)) : (chartLeft + chartRight) / 2;
    const y = chartBottom - ((item.patients_registered || 0) / maxMonthly) * (chartBottom - chartTop);
    return { ...item, x, y };
  });
  const linePoints = points.map((point) => `${point.x},${point.y}`).join(" ");
  const patientLinePoints = patientPoints.map((point) => `${point.x},${point.y}`).join(" ");
  const areaPath = points.length ? `M ${points[0].x},${chartBottom} L ${linePoints} L ${points[points.length - 1].x},${chartBottom} Z` : "";
  const totalAppointments = totals.appointments || 0;
  const statusData = [
    { label: "Pending", value: totals.pending_appointments || 0, color: "#4b82f1" },
    { label: "Completed", value: totals.completed_appointments || 0, color: "#23bf91" },
    { label: "Cancelled", value: totals.cancelled_appointments || 0, color: "#8a60e8" },
    { label: "Other", value: Math.max(0, totalAppointments - (totals.pending_appointments || 0) - (totals.completed_appointments || 0) - (totals.cancelled_appointments || 0)), color: "#f4b51b" },
  ];
  let ringPosition = 0;
  const ringStops = statusData.map((item) => {
    const start = ringPosition;
    ringPosition += totalAppointments ? (item.value / totalAppointments) * 360 : 0;
    return `${item.color} ${start}deg ${ringPosition}deg`;
  }).join(", ");
  return <>
    <div className="admin-page-heading"><div><span className="admin-eyebrow">CAREFLOW / LIVE OVERVIEW</span><h1>Clinic analytics</h1><p>Appointments, patient activity, and service health at a glance.</p></div><button className="admin-secondary-button" onClick={onRefresh}>↻ Refresh data</button></div>
    <div className="admin-overview-grid">
      <section className="admin-panel admin-chart-panel"><div className="admin-panel-heading"><div><h2>Patient activity</h2><p>Appointments and new patients · last six months</p></div><button className="admin-chart-menu" type="button" onClick={onRefresh} aria-label="Refresh chart">•••</button></div><div className="admin-chart-legend"><span><i className="legend-appointments" /> Visits</span><span><i className="legend-patients" /> New patients</span></div><div className="admin-chart admin-line-chart"><svg viewBox="0 0 650 250" role="img" aria-label="Monthly appointments and new patients for the last six months" preserveAspectRatio="none"><defs><linearGradient id="admin-chart-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#168cff" stopOpacity=".32" /><stop offset="100%" stopColor="#168cff" stopOpacity="0" /></linearGradient></defs>{[0, 1, 2, 3].map((step) => { const y = chartTop + step * ((chartBottom - chartTop) / 3); return <g key={step}><line x1={chartLeft} x2={chartRight} y1={y} y2={y} className="admin-chart-gridline" /><text x="2" y={y + 3} className="admin-chart-axis">{Math.round(maxMonthly * (1 - step / 3))}</text></g>; })}{areaPath && <path d={areaPath} fill="url(#admin-chart-fill)" />}{linePoints && <polyline points={linePoints} className="admin-chart-line" />}{patientLinePoints && <polyline points={patientLinePoints} className="admin-chart-line admin-chart-line-secondary" />}{points.map((point) => <g key={`${point.month}-${point.x}`}><circle cx={point.x} cy={point.y} r="3" className="admin-chart-point" /><text x={point.x} y="232" textAnchor="middle" className="admin-chart-month-label">{point.month}</text></g>)}</svg></div></section>
      <section className="admin-panel admin-status-panel admin-orders-panel"><div className="admin-panel-heading"><div><h2>Appointment volume</h2><p>Monthly bookings</p></div><button className="admin-chart-menu" type="button" onClick={() => onNavigate("appointments")} aria-label="View appointments">•••</button></div><div className="admin-volume-chart" role="img" aria-label="Monthly appointment volume">{months.map((item) => <div className="admin-volume-column" key={item.month}><span className="admin-volume-bar" style={{ height: `${Math.max(4, (item.total / maxMonthly) * 100)}%` }} title={`${item.total} appointments`} /><small>{item.month.slice(0, 3)}</small></div>)}</div></section>
    </div>
    <div className="admin-dashboard-lower">
      <section className="admin-panel admin-status-panel"><div className="admin-panel-heading"><div><h2>Appointment status</h2><p>Status breakdown</p></div><span className="admin-status-total">{totalAppointments} total</span></div><div className="admin-donut-layout"><div className="admin-donut" role="img" aria-label={`${totalAppointments} appointments by status`} style={{ background: totalAppointments ? `conic-gradient(${ringStops})` : "#e9eef2" }}><span>{totalAppointments}<small>visits</small></span></div><div className="admin-donut-legend">{statusData.map((item) => <div key={item.label}><i style={{ background: item.color }} /><span>{item.label}</span><strong>{item.value}</strong></div>)}</div></div><button className="admin-download-report" onClick={onDownloadReport}>↓ Download appointment report</button></section>
      <section className="admin-panel admin-metrics-panel"><div className="admin-panel-heading"><div><h2>Care overview</h2><p>Key service metrics</p></div></div><div className="admin-compact-grid" aria-label="Operational metrics">
        <CompactMetric label="Patients" value={totals.patients} mark="PT" tone="blue" onClick={() => onNavigate("patients")} />
        <CompactMetric label="Doctors" value={totals.doctors} mark="DR" tone="violet" onClick={() => onNavigate("doctors")} />
        <CompactMetric label="Today's visits" value={totals.today_appointments} mark="TD" tone="blue" onClick={() => onNavigate("appointments")} />
        <CompactMetric label="Pending visits" value={totals.pending_appointments} mark="!" tone="orange" onClick={() => onNavigate("appointments")} />
        <CompactMetric label="Medicine orders" value={totals.medicine_orders} mark="RX" tone="green" onClick={() => onNavigate("orders")} />
        <CompactMetric label="Low-stock items" value={totals.low_stock_medicines} mark="LS" tone="violet" onClick={() => onNavigate("medicines")} />
      </div></section>
    </div>
    <section className="admin-panel admin-analytics-table"><div className="admin-panel-heading"><div><h2>Patient registration & revenue analytics</h2><p>Registration counts and paid ledger entries · last six months</p></div></div><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Month</th><th>Appointments</th><th>New patients</th><th>Recorded revenue</th></tr></thead><tbody>{months.map((item) => <tr key={item.month}><td><strong>{item.month}</strong></td><td>{item.total}</td><td>{item.patients_registered || 0}</td><td>{item.revenue ?? 0}</td></tr>)}</tbody></table></div></section>
    <div className="admin-lower-grid"><section className="admin-panel admin-activity-panel"><div className="admin-panel-heading"><div><h2>Recent activity</h2><p>Latest changes and events</p></div><span className="admin-safe-badge">Live</span></div><div className="admin-activity-list">{(dashboard.recent_activity || []).map((item) => <article className="admin-activity-row" key={item.id}><span className="admin-activity-dot" /><div><strong>{item.summary}</strong><small>{item.actor || "System"} · {formatDateTime(item.occurred_at)}</small></div></article>)}{!dashboard.recent_activity?.length && <p className="admin-muted">No activity recorded yet.</p>}</div></section><section className="admin-panel admin-quick-panel"><span className="admin-eyebrow">QUICK ACCESS</span><h2>Manage your workspace</h2><p>{totals.completed_appointments || 0} completed appointments · {totals.cancelled_appointments || 0} cancelled</p><div className="admin-quick-links"><button onClick={() => onNavigate("patients")}>Patients <span>→</span></button><button onClick={() => onNavigate("doctors")}>Doctors <span>→</span></button><button onClick={() => onNavigate("records")}>Reports & prescriptions <span>→</span></button></div><h3 className="admin-notification-heading">Recent notifications</h3><div className="admin-notification-list">{(dashboard.recent_notifications || []).slice(0, 4).map((item) => <article key={item.id}><strong>{item.title}</strong><small>{item.category} · {formatDateTime(item.sent_at || item.scheduled_for || "")}</small></article>)}{!dashboard.recent_notifications?.length && <p className="admin-muted">No notifications yet.</p>}</div><div className="admin-insight-foot"><span className="admin-live-dot" /> Metrics are served live from the API</div></section></div>
  </>;
}

function CompactMetric({ label, value, mark, tone, onClick }) {
  return <button className="admin-compact-metric" onClick={onClick}>
    <span className={`admin-compact-mark tone-${tone}`}>{mark}</span>
    <span className="admin-compact-copy"><small>{label}</small><strong>{value ?? "—"}</strong></span>
    <span className="admin-compact-arrow" aria-hidden="true">→</span>
  </button>;
}

function ListHeading({ eyebrow, title, description, count, onAdd, addLabel }) {
  return <div className="admin-page-heading"><div><span className="admin-eyebrow">{eyebrow}</span><h1>{title}</h1><p>{description}{Number.isFinite(count) ? ` · ${count} records` : ""}</p></div>{onAdd && <button className="admin-primary-button admin-heading-button" onClick={onAdd}>＋ {addLabel}</button>}</div>;
}

function AdminSearch({ value, onChange, onSubmit, placeholder = "Search records" }) {
  return <form className="admin-search-form" onSubmit={(event) => { event.preventDefault(); onSubmit(); }}><input value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} aria-label={placeholder} /><button className="admin-secondary-button" type="submit">Search</button></form>;
}

function Pagination({ page, hasNext, hasPrevious, onPage }) {
  return <div className="admin-pagination"><span>Page {page}</span><div><button className="admin-secondary-button" disabled={!hasPrevious} onClick={() => onPage(page - 1)}>Previous</button><button className="admin-secondary-button" disabled={!hasNext} onClick={() => onPage(page + 1)}>Next</button></div></div>;
}

function PatientManagement({ patients, count, search, setSearch, onSearch, page, hasNext, hasPrevious, onPage, onToggle, onAdd, onEdit, onHistory }) {
  return <><ListHeading eyebrow="PATIENTS" title="Patient management" description="Review patient profiles, medical history, and account access." count={count} onAdd={onAdd} addLabel="Add patient" /><AdminSearch value={search} onChange={setSearch} onSubmit={onSearch} placeholder="Search name, email or phone" /><div className="admin-panel admin-table-wrap"><table className="admin-table"><thead><tr><th>Patient</th><th>Contact</th><th>Appointments</th><th>Joined</th><th>Status</th><th>Actions</th></tr></thead><tbody>{patients.map((patient) => <tr key={patient.id}><td><strong>{patientName(patient)}</strong><small>#{patient.id} · {patient.username}</small></td><td>{patient.email}<small>{patient.phone_number || "No phone listed"}</small></td><td>{patient.appointment_count ?? "—"}</td><td>{formatDate(patient.date_joined)}</td><td><span className={`admin-status ${patient.is_active ? "is-active" : "is-inactive"}`}>{patient.is_active ? "Active" : "Inactive"}</span></td><td><div className="admin-inline-actions"><button className="admin-row-action" onClick={() => onHistory(patient)}>History</button><button className="admin-row-action" onClick={() => onEdit(patient)}>Edit</button><button className="admin-row-action" onClick={() => onToggle(patient)}>{patient.is_active ? "Deactivate" : "Activate"}</button></div></td></tr>)}</tbody></table>{!patients.length && <div className="admin-empty">No patient records found.</div>}</div><Pagination page={page} hasNext={hasNext} hasPrevious={hasPrevious} onPage={onPage} /></>;
}

function DoctorManagement({ doctors, count, search, setSearch, onSearch, page, hasNext, hasPrevious, onPage, onAdd, onEdit, onApproval }) {
  return <><ListHeading eyebrow="CARE TEAM" title="Doctor management" description="Maintain profiles, approvals, specialties, and availability." count={count} onAdd={onAdd} addLabel="Add doctor" /><AdminSearch value={search} onChange={setSearch} onSubmit={onSearch} placeholder="Search doctors or specialties" /><div className="admin-doctor-grid">{doctors.map((doctor) => <article className="admin-panel admin-doctor-card" key={doctor.id}><div className="admin-doctor-card-head"><span className="admin-doctor-avatar">{doctor.name?.slice(0, 1) || "D"}</span><span className={`admin-status ${doctor.is_approved ? "is-active" : "is-inactive"}`}>{doctor.is_approved ? "Approved" : "Needs approval"}</span></div><h2>{doctor.name}</h2><p>{doctor.specialization}</p><div className="admin-doctor-details"><span>Doctor ID #{doctor.id}</span><span>{doctor.qualifications || "Qualification not listed"}</span><span>{doctor.experience_years} years experience</span><span>Consultation fee: {doctor.consultation_fee}</span><span>{doctor.is_available ? "Accepting appointments" : "Not accepting appointments"}</span></div><div className="admin-inline-actions"><button className="admin-secondary-button" onClick={() => onEdit(doctor)}>Edit profile</button>{!doctor.is_approved && <button className="admin-row-action" onClick={() => onApproval(doctor, "approve")}>Approve</button>}{doctor.is_approved && <button className="admin-row-action danger" onClick={() => onApproval(doctor, "reject")}>Reject</button>}</div></article>)}{!doctors.length && <div className="admin-panel admin-empty">No doctor records found.</div>}</div><Pagination page={page} hasNext={hasNext} hasPrevious={hasPrevious} onPage={onPage} /></>;
}

function AppointmentManagement({ appointments, count, search, setSearch, onSearch, page, hasNext, hasPrevious, onPage, onAction, onBook, onReschedule }) {
  return <><ListHeading eyebrow="SCHEDULING" title="Appointment management" description="Book, reschedule, and manage appointment requests." count={count} onAdd={onBook} addLabel="Book appointment" /><AdminSearch value={search} onChange={setSearch} onSubmit={onSearch} placeholder="Search patient or doctor" /><div className="admin-panel admin-table-wrap"><table className="admin-table"><thead><tr><th>Patient</th><th>Doctor</th><th>Date & time</th><th>Reason</th><th>Status</th><th>Actions</th></tr></thead><tbody>{appointments.map((item) => <tr key={item.id}><td><strong>{item.patient_name || `Patient #${item.patient}`}</strong><small>{item.patient_email || ""}</small></td><td>{item.doctor_name}<small>{item.specialization}</small></td><td>{formatDate(item.appointment_date)}<small>{item.appointment_time}</small></td><td>{item.reason || "—"}</td><td><span className={`admin-status status-${item.status}`}>{item.status}</span></td><td><div className="admin-inline-actions">{item.status === "pending" && <><button className="admin-row-action" onClick={() => onAction(item, "approve", "Appointment confirmed.")}>Approve</button><button className="admin-row-action danger" onClick={() => onAction(item, "reject", "Appointment request declined.")}>Reject</button></>}{item.status === "confirmed" && <button className="admin-row-action" onClick={() => onAction(item, "complete", "Appointment marked complete.")}>Complete</button>}{["pending", "confirmed"].includes(item.status) && <><button className="admin-row-action" onClick={() => onReschedule(item)}>Reschedule</button><button className="admin-row-action danger" onClick={() => onAction(item, "cancel", "Appointment cancelled.")}>Cancel</button></>}</div></td></tr>)}</tbody></table>{!appointments.length && <div className="admin-empty">No appointment records found.</div>}</div><Pagination page={page} hasNext={hasNext} hasPrevious={hasPrevious} onPage={onPage} /></>;
}

function MedicineManagement({ medicines, suppliers, count, search, setSearch, onSearch, page, hasNext, hasPrevious, onPage, onAdd, onEdit, onDelete, onAddSupplier, onEditSupplier }) {
  return <><ListHeading eyebrow="PHARMACY" title="Medicine & pharmacy management" description="Manage shared catalog, pricing, supplier links, expiry, and low stock." count={count} onAdd={onAdd} addLabel="Add medicine" /><AdminSearch value={search} onChange={setSearch} onSubmit={onSearch} placeholder="Search medicine catalog" /><div className="admin-panel admin-table-wrap"><table className="admin-table"><thead><tr><th>Medicine</th><th>Type / strength</th><th>Price</th><th>Stock</th><th>Expiry / supplier</th><th>Availability</th><th>Actions</th></tr></thead><tbody>{medicines.map((item) => <tr key={item.id}><td><strong>{item.name}</strong><small>{item.generic_name || "Generic name not listed"}</small></td><td>{item.category}<small>{item.strength || "Strength not listed"}</small></td><td>{item.price == null ? "Not priced" : item.price}</td><td>{item.stock_quantity}<small>{item.stock_quantity <= item.low_stock_threshold ? "Low stock" : `Threshold ${item.low_stock_threshold}`}</small></td><td>{item.expiry_date ? formatDate(item.expiry_date) : "No expiry date"}<small>{item.supplier_name || "No supplier linked"}</small></td><td><span className={`admin-status ${item.is_available ? "is-active" : "is-inactive"}`}>{item.is_available ? "Available" : "Unavailable"}</span></td><td><div className="admin-inline-actions"><button className="admin-row-action" onClick={() => onEdit(item)}>Edit</button><button className="admin-row-action danger" onClick={() => onDelete(item)}>Remove</button></div></td></tr>)}</tbody></table>{!medicines.length && <div className="admin-empty">No shared catalog medicines found.</div>}</div><Pagination page={page} hasNext={hasNext} hasPrevious={hasPrevious} onPage={onPage} /><section className="admin-panel admin-table-wrap admin-supplier-panel"><div className="admin-panel-heading"><div><h2>Suppliers</h2><p>{suppliers.length} supplier records loaded</p></div><button className="admin-secondary-button" onClick={onAddSupplier}>＋ Add supplier</button></div><table className="admin-table"><thead><tr><th>Supplier</th><th>Contact</th><th>Email</th><th>Phone</th><th>Status</th><th>Action</th></tr></thead><tbody>{suppliers.map((supplier) => <tr key={supplier.id}><td><strong>{supplier.name}</strong></td><td>{supplier.contact_name || "—"}</td><td>{supplier.email || "—"}</td><td>{supplier.phone_number || "—"}</td><td><span className={`admin-status ${supplier.is_active ? "is-active" : "is-inactive"}`}>{supplier.is_active ? "Active" : "Inactive"}</span></td><td><button className="admin-row-action" onClick={() => onEditSupplier(supplier)}>Edit</button></td></tr>)}</tbody></table>{!suppliers.length && <div className="admin-empty">No suppliers configured.</div>}</section></>;
}

function OrderManagement({ orders, payments, paymentMethods, count, search, setSearch, onSearch, page, hasNext, hasPrevious, onPage, onAction, onConfirmCash, onCreate, onAddPaymentMethod, onEditPaymentMethod, onTogglePaymentMethod, onDeletePaymentMethod }) {
  return <>
    <ListHeading eyebrow="COMMERCE OPERATIONS" title="Medicine orders & payments" description="Review order fulfillment, payment status, and transaction details." count={count} onAdd={onCreate} addLabel="Create order" />
    <AdminSearch value={search} onChange={setSearch} onSubmit={onSearch} placeholder="Search patient, tracking number or order" />
    <section className="admin-panel admin-table-wrap">
      <table className="admin-table">
        <thead><tr><th>Order</th><th>Customer / delivery</th><th>Items</th><th>Total</th><th>Tracking</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{orders.map((order) => <tr key={order.id}>
          <td><strong>#{order.id}</strong><small>{formatDateTime(order.created_at)}</small></td>
          <td>{order.patient_name || order.patient_email || `Patient #${order.patient}`}<small>{order.contact_phone}</small></td>
          <td>{order.items?.map((item) => `${item.medicine_name} × ${item.quantity}`).join(", ") || "—"}</td>
          <td>{order.total_amount}</td><td>{order.tracking_number || "—"}</td>
          <td><span className={`admin-status status-${order.status}`}>{order.status}</span></td>
          <td><div className="admin-inline-actions">
            {order.status === "pending" && <><button className="admin-row-action" onClick={() => onAction(order, "approve")}>Approve</button><button className="admin-row-action danger" onClick={() => onAction(order, "reject")}>Reject</button></>}
            {order.status === "approved" && <button className="admin-row-action" onClick={() => onAction(order, "process")}>Process</button>}
            {order.status === "processing" && <button className="admin-row-action" onClick={() => onAction(order, "ship")}>Ship</button>}
            {order.status === "shipped" && <button className="admin-row-action" onClick={() => onAction(order, "out-for-delivery")}>Out for delivery</button>}
            {order.status === "out_for_delivery" && <button className="admin-row-action" onClick={() => onAction(order, "deliver")}>Delivered</button>}
            {["pending", "approved", "processing"].includes(order.status) && <button className="admin-row-action danger" onClick={() => onAction(order, "cancel")}>Cancel</button>}
          </div></td>
        </tr>)}</tbody>
      </table>
      {!orders.length && <div className="admin-empty">No medicine orders found.</div>}
    </section>
    <Pagination page={page} hasNext={hasNext} hasPrevious={hasPrevious} onPage={onPage} />
    <section className="admin-panel admin-table-wrap admin-payments-panel">
      <div className="admin-panel-heading"><div><h2>Payment records</h2><p>Payment status is verified by the provider; cash is confirmed only after delivery.</p></div></div>
      <table className="admin-table">
        <thead><tr><th>Payment / order</th><th>Customer</th><th>Selected method</th><th>Transaction ID</th><th>Total</th><th>Payment status</th><th>Payment date</th><th>Actions</th></tr></thead>
        <tbody>{payments.map((payment) => <tr key={payment.id}>
          <td>#{payment.id}<small>Order #{payment.order}</small></td>
          <td>{payment.patient_name || "—"}</td>
          <td>{payment.payment_method_name || payment.payment_method || "Not specified"}</td>
          <td>{payment.transaction_id || payment.provider_reference || "—"}</td>
          <td>{payment.amount}</td>
          <td><span className={`admin-status status-${payment.status}`}>{payment.status}</span></td>
          <td>{payment.payment_date ? formatDateTime(payment.payment_date) : "—"}</td>
          <td>{payment.status === "pending" && payment.payment_method_provider === "cash_on_delivery" && payment.order_status === "delivered"
            ? <button className="admin-row-action" onClick={() => onConfirmCash(payment)}>Confirm cash collected</button>
            : "—"}</td>
        </tr>)}</tbody>
      </table>
      {!payments.length && <div className="admin-empty">No payment records found.</div>}
    </section>
    <section className="admin-panel admin-table-wrap admin-payments-panel">
      <div className="admin-panel-heading"><div><h2>Payment methods</h2><p>Manage checkout options shown to customers.</p></div><button className="admin-secondary-button" onClick={onAddPaymentMethod}>＋ Add payment method</button></div>
      <table className="admin-table">
        <thead><tr><th>Method</th><th>Code / provider</th><th>Description</th><th>Checkout</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>{paymentMethods.map((method) => <tr key={method.id}>
          <td><strong>{method.name}</strong></td><td>{method.code}<small>{method.provider}</small></td>
          <td>{method.description || "—"}</td><td>{method.checkout_method || "Cash on delivery"}</td>
          <td><span className={`admin-status ${method.is_enabled ? "is-active" : "is-inactive"}`}>{method.is_enabled ? "Active" : "Inactive"}</span></td>
          <td><div className="admin-inline-actions"><button className="admin-row-action" onClick={() => onEditPaymentMethod(method)}>Edit</button><button className="admin-row-action" onClick={() => onTogglePaymentMethod(method)}>{method.is_enabled ? "Disable" : "Enable"}</button><button className="admin-row-action danger" onClick={() => onDeletePaymentMethod(method)}>Delete</button></div></td>
        </tr>)}</tbody>
      </table>
      {!paymentMethods.length && <div className="admin-empty">No payment methods configured.</div>}
    </section>
  </>;
}

function AdminAIAssistant({ onOpenRecommendations }) {
  return <>
    <div className="admin-page-heading admin-assistant-heading">
      <div><span className="admin-eyebrow">AI WORKSPACE</span><h1>AI Assistant</h1><p>Administrative assistant workspace for Careflow.</p></div>
      <span className="admin-assistant-status">AI service not connected</span>
    </div>
    <div className="admin-assistant-grid">
      <section className="admin-panel admin-assistant-chat" aria-label="AI assistant">
        <div className="admin-assistant-chat-header">
          <span className="admin-assistant-avatar">AI</span>
          <div><strong>Careflow AI assistant</strong><small>Preview · Offline</small></div>
          <span className="admin-assistant-offline">Not connected</span>
        </div>
        <div className="admin-ai-disclaimer" role="status">No AI provider or inference service is configured. This page does not process prompts, access patient records, or generate clinical recommendations.</div>
        <div className="admin-assistant-welcome">
          <span className="admin-assistant-welcome-mark">AI</span>
          <div><h2>Assistant setup required</h2><p>Connect an approved AI service on the server before administrators can use assistant features. Until then, recommendation records remain manually entered and require clinical review.</p></div>
        </div>
        <form className="admin-assistant-compose" onSubmit={(event) => event.preventDefault()}>
          <label className="admin-assistant-prompt"><span className="sr-only">Message the AI assistant</span><textarea rows="3" disabled placeholder="AI assistant is unavailable until a provider is configured." /></label>
          <button className="admin-primary-button" type="submit" disabled>Send prompt</button>
        </form>
        <p className="admin-assistant-footnote">Do not enter patient information here.</p>
      </section>
      <aside className="admin-panel admin-assistant-info">
        <span className="admin-assistant-info-icon">i</span>
        <h2>Clinical review workflow</h2>
        <p>Recommendation records are entered manually and reviewed by qualified clinicians. They are informational only and are not diagnoses or prescriptions.</p>
        <button className="admin-secondary-button" type="button" onClick={onOpenRecommendations}>Open AI recommendations</button>
      </aside>
    </div>
  </>;
}

function RecommendationManagement({ recommendations, count, search, setSearch, onSearch, page, hasNext, hasPrevious, onPage, onAdd, onReview }) {
  return <><ListHeading eyebrow="CLINICAL OVERSIGHT" title="AI recommendation review" description="Review informational records only. These are not diagnoses or prescriptions; clinical decisions remain with qualified healthcare professionals." count={count} onAdd={onAdd} addLabel="Log recommendation" /><div className="admin-integration-note admin-ai-disclaimer">No AI provider or symptom inference service is connected. This console stores and reviews provided recommendation records; it does not generate medical advice.</div><AdminSearch value={search} onChange={setSearch} onSubmit={onSearch} placeholder="Search patient, summary or specialty" /><section className="admin-panel admin-table-wrap"><table className="admin-table"><thead><tr><th>Patient</th><th>Assessment summary</th><th>Guidance / specialty</th><th>Risk</th><th>Review status</th><th>Created</th><th>Action</th></tr></thead><tbody>{recommendations.map((item) => <tr key={item.id}><td>{item.patient_name || `Patient #${item.patient}`}</td><td>{item.assessment_summary}</td><td>{item.informational_guidance}<small>{item.suggested_specialty || "No specialty suggested"}</small></td><td><span className={`admin-status status-${item.risk_level}`}>{item.risk_level}</span></td><td><span className={`admin-status status-${item.review_status}`}>{item.review_status}</span>{item.review_note && <small>{item.review_note}</small>}</td><td>{formatDateTime(item.created_at)}</td><td>{item.review_status === "pending" && <div className="admin-inline-actions"><button className="admin-row-action" onClick={() => onReview(item, "approved")}>Review / approve</button><button className="admin-row-action danger" onClick={() => onReview(item, "rejected")}>Reject</button></div>}</td></tr>)}</tbody></table>{!recommendations.length && <div className="admin-empty">No recommendation records have been logged.</div>}</section><Pagination page={page} hasNext={hasNext} hasPrevious={hasPrevious} onPage={onPage} /></>;
}

function PatientHistory({ history }) {
  return <div className="admin-history"><section><h3>Profile</h3><p>{patientName(history.patient)} · {history.patient.email}</p><p>{history.patient.phone_number || "No phone"} · {history.patient.blood_type || "Blood type not recorded"}</p></section><section><h3>Appointments ({history.appointments?.length || 0})</h3>{history.appointments?.map((item) => <p key={item.id}>#{item.id} · {formatDate(item.appointment_date)} {item.appointment_time} · {doctorName({ name: item.doctor_name })} · {item.status}</p>)}{!history.appointments?.length && <p>No appointments recorded.</p>}</section><section><h3>Prescriptions ({history.prescriptions?.length || 0})</h3>{history.prescriptions?.map((item) => <p key={item.id}>#{item.id} · {item.diagnosis || "Prescription"} · {formatDate(item.prescribed_on)} · {item.items?.length || 0} items</p>)}{!history.prescriptions?.length && <p>No prescriptions recorded.</p>}</section><section><h3>Medicine orders ({history.orders?.length || 0})</h3>{history.orders?.map((order) => <p key={order.id}>#{order.id} · {order.status} · {order.total_amount} · {order.items?.map((item) => `${item.medicine_name} × ${item.quantity}`).join(", ")}</p>)}{!history.orders?.length && <p>No medicine orders recorded.</p>}</section><section><h3>Medication logs ({history.medication_logs?.length || 0})</h3>{history.medication_logs?.slice(0, 20).map((item) => <p key={item.id}>{item.medicine_name} · {formatDate(item.scheduled_date)} {item.reminder_time} · {item.status}</p>)}{!history.medication_logs?.length && <p>No medication logs recorded.</p>}</section></div>;
}

function ReportsAndPrescriptions({ prescriptions, count, search, setSearch, onSearch, page, hasNext, hasPrevious, onPage, onCreate, onDownload, onReport }) {
  const reports = [
    ["patients", "careflow-patients.csv", "Patient report", "Patient contact and registration status"],
    ["doctors", "careflow-doctors.csv", "Doctor report", "Specialty and availability records"],
    ["doctor-performance", "careflow-doctor-performance.csv", "Doctor performance", "Appointment and completion metrics"],
    ["appointments", "careflow-appointments.csv", "Appointment report", "Appointment history and statuses"],
    ["medicines", "careflow-medicines.csv", "Medicine inventory", "Price, expiry, supplier, and stock levels"],
    ["orders", "careflow-orders.csv", "Order report", "Order fulfillment and tracking history"],
    ["payments", "careflow-payments.csv", "Payment report", "Payment ledger status and references"],
  ];
  return <><ListHeading eyebrow="CLINICAL RECORDS" title="Reports & prescriptions" description="Export operational reports and review issued prescriptions." count={count} onAdd={onCreate} addLabel="Create prescription" /><div className="admin-report-grid">{reports.map(([name, filename, title, description]) => <button key={name} className="admin-report-card" onClick={() => onReport(name, filename)}><span>CSV</span><strong>{title}</strong><small>{description}</small></button>)}</div><AdminSearch value={search} onChange={setSearch} onSubmit={onSearch} placeholder="Search prescriptions" /><div className="admin-panel admin-table-wrap"><table className="admin-table"><thead><tr><th>Prescription</th><th>Patient</th><th>Doctor</th><th>Prescribed on</th><th>Items</th><th>PDF</th></tr></thead><tbody>{prescriptions.map((item) => <tr key={item.id}><td><strong>{item.diagnosis || `Prescription #${item.id}`}</strong><small>#{item.id}</small></td><td>{item.patient_name || `Patient #${item.patient}`}</td><td>{item.doctor_name || "Care team"}</td><td>{formatDate(item.prescribed_on)}</td><td>{item.items?.length || 0}</td><td><button className="admin-row-action" onClick={() => onDownload(item)}>Download</button></td></tr>)}</tbody></table>{!prescriptions.length && <div className="admin-empty">No prescriptions found.</div>}</div><Pagination page={page} hasNext={hasNext} hasPrevious={hasPrevious} onPage={onPage} /></>;
}

function IntegrationPlaceholder({ title, description }) {
  return <><div className="admin-page-heading"><div><span className="admin-eyebrow">INTEGRATION STATUS</span><h1>{title}</h1><p>Service availability for this admin workspace.</p></div></div><section className="admin-panel admin-integration-card"><span className="admin-integration-mark">!</span><div><h2>Backend integration required</h2><p>{description}</p></div><span className="admin-unavailable-badge">Not connected</span></section></>;
}

function AdminSettings({ user, onSave }) {
  const [profileEditing, setProfileEditing] = useState(false);
  const [profile, setProfile] = useState(() => ({
    first_name: user.first_name || "",
    last_name: user.last_name || "",
    email: user.email || "",
    phone_number: user.phone_number || "",
    address: user.address || "",
  }));
  useEffect(() => {
    setProfile({
      first_name: user.first_name || "",
      last_name: user.last_name || "",
      email: user.email || "",
      phone_number: user.phone_number || "",
      address: user.address || "",
    });
  }, [user]);
  const submitProfile = async (event) => {
    event.preventDefault();
    if (await onSave(profile)) setProfileEditing(false);
  };
  const cancelProfileEdit = () => {
    setProfile({
      first_name: user.first_name || "",
      last_name: user.last_name || "",
      email: user.email || "",
      phone_number: user.phone_number || "",
      address: user.address || "",
    });
    setProfileEditing(false);
  };
  const updateProfileField = (event) => {
    const { name, value } = event.target;
    setProfile((current) => ({ ...current, [name]: value }));
  };
  return <><div className="admin-page-heading"><div><span className="admin-eyebrow">ACCOUNT</span><h1>Administrator profile</h1><p>View or edit your administrator contact details.</p></div></div><div className="admin-profile-layout"><form className="admin-panel admin-form-panel" onSubmit={submitProfile}><div className="admin-settings-card-heading"><div><h2>Profile details</h2><p className="admin-form-hint">Account: {user.username}</p></div>{profileEditing ? <button className="admin-secondary-button" type="button" onClick={cancelProfileEdit}>Cancel</button> : <button className="admin-secondary-button" type="button" onClick={() => setProfileEditing(true)}>Edit profile</button>}</div><div className="admin-form-grid"><label className="admin-field"><span>First name</span><input name="first_name" value={profile.first_name} onChange={updateProfileField} disabled={!profileEditing} /></label><label className="admin-field"><span>Last name</span><input name="last_name" value={profile.last_name} onChange={updateProfileField} disabled={!profileEditing} /></label><label className="admin-field"><span>Email</span><input name="email" type="email" required value={profile.email} onChange={updateProfileField} disabled={!profileEditing} /></label><label className="admin-field"><span>Phone</span><input name="phone_number" value={profile.phone_number} onChange={updateProfileField} disabled={!profileEditing} /></label><label className="admin-field admin-field-full"><span>Address</span><textarea name="address" rows="3" value={profile.address} onChange={updateProfileField} disabled={!profileEditing} /></label></div>{profileEditing && <button className="admin-primary-button">Save profile</button>}</form></div></>;
}

function AdminModal({ title, onClose, children }) {
  return <div className="admin-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="admin-modal-title"><div className="admin-modal-heading"><div><span className="admin-eyebrow">ADMIN EDITOR</span><h2 id="admin-modal-title">{title}</h2></div><button className="admin-modal-close" onClick={onClose} aria-label="Close dialog">×</button></div>{children}</section></div>;
}

function PaymentMethodForm({ method, onSubmit }) {
  const [provider, setProvider] = useState(method?.provider || "razorpay");
  return <form className="admin-form-grid" onSubmit={(event) => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    onSubmit({
      code: fields.code.trim(),
      name: fields.name.trim(),
      description: fields.description.trim(),
      provider,
      checkout_method: provider === "cash_on_delivery" ? "" : fields.checkout_method,
      is_enabled: fields.is_enabled === "on",
    });
  }}>
    <label className="admin-field"><span>Code</span><input name="code" required pattern="[a-z0-9]+(?:[-_][a-z0-9]+)*" title="Use lowercase letters, numbers, hyphens, and underscores." defaultValue={method?.code || ""} /></label>
    <label className="admin-field"><span>Display name</span><input name="name" required maxLength="80" defaultValue={method?.name || ""} /></label>
    <label className="admin-field admin-field-full"><span>Description</span><textarea name="description" rows="2" maxLength="240" defaultValue={method?.description || ""} /></label>
    <label className="admin-field"><span>Provider</span><select value={provider} onChange={(event) => setProvider(event.target.value)}><option value="razorpay">Razorpay hosted checkout</option><option value="cash_on_delivery">Cash on delivery</option></select></label>
    <label className="admin-field"><span>Online payment type</span><select name="checkout_method" required={provider === "razorpay"} disabled={provider === "cash_on_delivery"} defaultValue={method?.checkout_method || "upi"}><option value="upi">UPI</option><option value="wallet">Wallet</option><option value="card">Credit / debit card</option><option value="netbanking">Net banking</option></select></label>
    <label className="admin-checkbox admin-field-full"><input name="is_enabled" type="checkbox" defaultChecked={method ? method.is_enabled : true} /> Enabled for customer checkout</label>
    <div className="admin-integration-note admin-field-full">Online payments require RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in the backend environment. Secrets must never be added to frontend settings.</div>
    <button className="admin-primary-button admin-field-full">Save payment method</button>
  </form>;
}

function AppointmentForm({ patients, doctors, onSubmit, onCreateDoctor }) {
  const [selectedDoctor, setSelectedDoctor] = useState("");
  const [addingDoctor, setAddingDoctor] = useState(false);
  const availableDoctors = doctors.filter((doctor) => doctor.is_approved && doctor.is_available);

  const createDoctor = async (values) => {
    const doctor = await onCreateDoctor(values);
    if (doctor) {
      setSelectedDoctor(String(doctor.id));
      setAddingDoctor(false);
    }
  };

  return <div className="admin-appointment-form">
    <form className="admin-form-grid" onSubmit={(event) => {
      event.preventDefault();
      const fields = Object.fromEntries(new FormData(event.currentTarget));
      onSubmit({
        patient: Number(fields.patient),
        doctor: Number(fields.doctor),
        appointment_date: fields.appointment_date,
        appointment_time: fields.appointment_time,
        reason: fields.reason,
        notes: fields.notes,
      });
    }}>
      <label className="admin-field"><span>Patient</span><select name="patient" required defaultValue=""><option value="" disabled>Select patient</option>{patients.filter((patient) => patient.is_active).map((patient) => <option key={patient.id} value={patient.id}>{patientName(patient)} · #{patient.id}</option>)}</select></label>
      <div className="admin-field admin-field-full">
        <span>Doctor</span>
        <div className="admin-appointment-doctor-select">
          <select name="doctor" required value={selectedDoctor} onChange={(event) => setSelectedDoctor(event.target.value)}>
            <option value="" disabled>Select doctor</option>
            {availableDoctors.map((doctor) => <option key={doctor.id} value={doctor.id}>{doctor.name} · {doctor.specialization}</option>)}
          </select>
          <button className="admin-secondary-button" type="button" onClick={() => setAddingDoctor((current) => !current)}>{addingDoctor ? "Cancel" : "＋ Add doctor"}</button>
        </div>
      </div>
      <label className="admin-field"><span>Date</span><input name="appointment_date" type="date" min={new Date().toISOString().slice(0, 10)} required /></label>
      <label className="admin-field"><span>Time</span><input name="appointment_time" type="time" required /></label>
      <label className="admin-field admin-field-full"><span>Reason</span><input name="reason" maxLength="240" /></label>
      <label className="admin-field admin-field-full"><span>Notes</span><textarea name="notes" rows="3" /></label>
      <button className="admin-primary-button admin-field-full" disabled={!patients.some((patient) => patient.is_active) || !availableDoctors.length}>Book appointment</button>
    </form>
    {addingDoctor && <section className="admin-panel admin-form-panel admin-inline-doctor-form">
      <div className="admin-settings-card-heading"><div><h2>Add a doctor</h2><p className="admin-form-hint">The new doctor will be selected for this appointment.</p></div></div>
      <DoctorForm onSubmit={createDoctor} />
    </section>}
  </div>;
}

function AppointmentRescheduleForm({ appointment, onSubmit }) {
  return <form className="admin-form-grid" onSubmit={(event) => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    onSubmit({
      appointment_date: fields.appointment_date,
      appointment_time: fields.appointment_time,
      reason: fields.reason,
      notes: fields.notes,
    });
  }}>
    <label className="admin-field"><span>New date</span><input name="appointment_date" type="date" min={new Date().toISOString().slice(0, 10)} required defaultValue={appointment?.appointment_date || ""} /></label>
    <label className="admin-field"><span>New time</span><input name="appointment_time" type="time" required defaultValue={appointment?.appointment_time?.slice(0, 5) || ""} /></label>
    <label className="admin-field admin-field-full"><span>Reason</span><input name="reason" defaultValue={appointment?.reason || ""} /></label>
    <label className="admin-field admin-field-full"><span>Notes</span><textarea name="notes" rows="3" defaultValue={appointment?.notes || ""} /></label>
    <button className="admin-primary-button admin-field-full">Save new time</button>
  </form>;
}

function PatientForm({ patient, onSubmit }) {
  return <form className="admin-form-grid" onSubmit={(event) => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const values = {
      username: fields.username,
      email: fields.email,
      first_name: fields.first_name,
      last_name: fields.last_name,
      phone_number: fields.phone_number,
      age: fields.age ? Number(fields.age) : null,
      gender: fields.gender,
      address: fields.address,
      blood_type: fields.blood_type,
      is_active: fields.is_active === "on",
    };
    if (fields.password) values.password = fields.password;
    onSubmit(values);
  }}>
    <label className="admin-field"><span>Username</span><input name="username" required defaultValue={patient?.username || ""} /></label>
    <label className="admin-field"><span>Email</span><input name="email" type="email" required defaultValue={patient?.email || ""} /></label>
    <label className="admin-field"><span>First name</span><input name="first_name" defaultValue={patient?.first_name || ""} /></label>
    <label className="admin-field"><span>Last name</span><input name="last_name" defaultValue={patient?.last_name || ""} /></label>
    <label className="admin-field"><span>Phone</span><input name="phone_number" defaultValue={patient?.phone_number || ""} /></label>
    <label className="admin-field"><span>Age</span><input name="age" type="number" min="0" max="150" defaultValue={patient?.age ?? ""} /></label>
    <label className="admin-field"><span>Gender</span><select name="gender" defaultValue={patient?.gender || ""}><option value="">Not specified</option><option value="female">Female</option><option value="male">Male</option><option value="non_binary">Non-binary</option><option value="prefer_not_to_say">Prefer not to say</option></select></label>
    <label className="admin-field"><span>Blood type</span><input name="blood_type" defaultValue={patient?.blood_type || ""} /></label>
    {!patient && <label className="admin-field admin-field-full"><span>Temporary password</span><input name="password" type="password" minLength="8" autoComplete="new-password" required /></label>}
    <label className="admin-field admin-field-full"><span>Address</span><textarea name="address" rows="2" defaultValue={patient?.address || ""} /></label>
    <label className="admin-checkbox admin-field-full"><input name="is_active" type="checkbox" defaultChecked={patient ? patient.is_active : true} /> Account active</label>
    <button className="admin-primary-button admin-field-full">Save patient</button>
  </form>;
}

function DoctorForm({ doctor, onSubmit }) {
  const [days, setDays] = useState((doctor?.available_days || []).join(", "));
  const [hours, setHours] = useState((doctor?.available_hours || []).join(", "));
  return <form className="admin-form-grid" onSubmit={(event) => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    onSubmit({
      name: fields.name,
      email: fields.email,
      phone_number: fields.phone_number,
      specialization: fields.specialization,
      qualifications: fields.qualifications,
      experience_years: Number(fields.experience_years || 0),
      consultation_fee: fields.consultation_fee || "0",
      bio: fields.bio,
      available_days: days.split(",").map((item) => item.trim()).filter(Boolean),
      available_hours: hours.split(",").map((item) => item.trim()).filter(Boolean),
      is_available: fields.is_available === "on",
      is_approved: fields.is_approved === "on",
    });
  }}>
    <label className="admin-field"><span>Doctor name</span><input name="name" required defaultValue={doctor?.name || ""} /></label>
    <label className="admin-field"><span>Specialization</span><input name="specialization" required defaultValue={doctor?.specialization || ""} /></label>
    <label className="admin-field"><span>Email</span><input name="email" type="email" defaultValue={doctor?.email || ""} /></label>
    <label className="admin-field"><span>Phone</span><input name="phone_number" defaultValue={doctor?.phone_number || ""} /></label>
    <label className="admin-field"><span>Qualifications</span><input name="qualifications" defaultValue={doctor?.qualifications || ""} /></label>
    <label className="admin-field"><span>Experience (years)</span><input name="experience_years" type="number" min="0" max="120" defaultValue={doctor?.experience_years || 0} /></label>
    <label className="admin-field"><span>Consultation fee</span><input name="consultation_fee" type="number" min="0" step="0.01" defaultValue={doctor?.consultation_fee || "0"} /></label>
    <label className="admin-field"><span>Available days</span><input value={days} onChange={(event) => setDays(event.target.value)} placeholder="Mon, Wed, Fri" /></label>
    <label className="admin-field admin-field-full"><span>Available hours</span><input value={hours} onChange={(event) => setHours(event.target.value)} placeholder="09:00, 13:30" /></label>
    <label className="admin-field admin-field-full"><span>Biography</span><textarea name="bio" rows="3" defaultValue={doctor?.bio || ""} /></label>
    <label className="admin-checkbox admin-field-full"><input name="is_available" type="checkbox" defaultChecked={doctor ? doctor.is_available : true} /> Accepting appointments</label>
    <label className="admin-checkbox admin-field-full"><input name="is_approved" type="checkbox" defaultChecked={doctor ? doctor.is_approved : true} /> Approved for public directory</label>
    <button className="admin-primary-button admin-field-full">Save doctor</button>
  </form>;
}

function MedicineForm({ medicine, suppliers, onSubmit }) {
  return <form className="admin-form-grid" onSubmit={(event) => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const values = {
      name: fields.name,
      generic_name: fields.generic_name,
      category: fields.category,
      strength: fields.strength,
      description: fields.description,
      price: fields.price || null,
      stock_quantity: Number(fields.stock_quantity || 0),
      low_stock_threshold: Number(fields.low_stock_threshold || 0),
      expiry_date: fields.expiry_date || null,
      supplier: fields.supplier ? Number(fields.supplier) : null,
      is_available: fields.is_available === "on",
    };
    const image = fields.image;
    if (image instanceof File && image.size > 0) {
      const payload = new FormData();
      Object.entries(values).forEach(([key, value]) => payload.append(key, value == null ? "" : String(value)));
      payload.append("image", image);
      onSubmit(payload);
    } else {
      onSubmit(values);
    }
  }}>
    <label className="admin-field"><span>Medicine name</span><input name="name" required defaultValue={medicine?.name || ""} /></label>
    <label className="admin-field"><span>Generic name</span><input name="generic_name" defaultValue={medicine?.generic_name || ""} /></label>
    <label className="admin-field"><span>Category</span><select name="category" defaultValue={medicine?.category || "tablet"}><option value="tablet">Tablet</option><option value="capsule">Capsule</option><option value="liquid">Liquid</option><option value="topical">Topical</option><option value="other">Other</option></select></label>
    <label className="admin-field"><span>Strength</span><input name="strength" defaultValue={medicine?.strength || ""} /></label>
    <label className="admin-field admin-field-full"><span>Product image (optional)</span><input name="image" type="file" accept="image/*" />{medicine?.image && <img className="admin-medicine-image-preview" src={medicine.image} alt={`${medicine.name} product`} />}</label>
    <label className="admin-field"><span>Price</span><input name="price" type="number" min="0" step="0.01" defaultValue={medicine?.price ?? ""} /></label>
    <label className="admin-field"><span>Stock quantity</span><input name="stock_quantity" type="number" min="0" required defaultValue={medicine?.stock_quantity || 0} /></label>
    <label className="admin-field"><span>Low-stock threshold</span><input name="low_stock_threshold" type="number" min="0" required defaultValue={medicine?.low_stock_threshold ?? 5} /></label>
    <label className="admin-field"><span>Expiry date</span><input name="expiry_date" type="date" defaultValue={medicine?.expiry_date || ""} /></label>
    <label className="admin-field"><span>Supplier</span><select name="supplier" defaultValue={medicine?.supplier || ""}><option value="">No supplier</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select></label>
    <label className="admin-checkbox"><input name="is_available" type="checkbox" defaultChecked={medicine ? medicine.is_available : true} /> Available in catalog</label>
    <label className="admin-field admin-field-full"><span>Description</span><textarea name="description" rows="3" defaultValue={medicine?.description || ""} /></label>
    <div className="admin-integration-note admin-field-full">Customers choose an enabled payment method during checkout. Online charges require server-side Razorpay configuration.</div>
    <button className="admin-primary-button admin-field-full">Save medicine</button>
  </form>;
}

function SupplierForm({ supplier, onSubmit }) {
  return <form className="admin-form-grid" onSubmit={(event) => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    onSubmit({
      name: fields.name,
      contact_name: fields.contact_name,
      email: fields.email,
      phone_number: fields.phone_number,
      address: fields.address,
      is_active: fields.is_active === "on",
    });
  }}>
    <label className="admin-field"><span>Supplier name</span><input name="name" required defaultValue={supplier?.name || ""} /></label>
    <label className="admin-field"><span>Contact name</span><input name="contact_name" defaultValue={supplier?.contact_name || ""} /></label>
    <label className="admin-field"><span>Email</span><input name="email" type="email" defaultValue={supplier?.email || ""} /></label>
    <label className="admin-field"><span>Phone</span><input name="phone_number" defaultValue={supplier?.phone_number || ""} /></label>
    <label className="admin-field admin-field-full"><span>Address</span><textarea name="address" rows="3" defaultValue={supplier?.address || ""} /></label>
    <label className="admin-checkbox admin-field-full"><input name="is_active" type="checkbox" defaultChecked={supplier ? supplier.is_active : true} /> Active supplier</label>
    <button className="admin-primary-button admin-field-full">Save supplier</button>
  </form>;
}

function OrderForm({ medicines, paymentMethods, onSubmit }) {
  const [medicineId, setMedicineId] = useState("");
  const today = new Date();
  const localDate = new Date(today.getTime() - today.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  const availableMedicines = medicines.filter((medicine) => (
    medicine.is_available
    && medicine.owner == null
    && medicine.price != null
    && medicine.stock_quantity > 0
    && (!medicine.expiry_date || medicine.expiry_date > localDate)
  ));
  const enabledPaymentMethods = paymentMethods.filter((method) => method.is_enabled);
  const selectedMedicine = availableMedicines.find((medicine) => String(medicine.id) === medicineId);
  return <form className="admin-form-grid" onSubmit={(event) => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    onSubmit({
      patient: Number(fields.patient),
      delivery_address: fields.delivery_address,
      contact_phone: fields.contact_phone,
      payment_method_id: fields.payment_method_id ? Number(fields.payment_method_id) : undefined,
      items: [{ medicine: Number(fields.medicine), quantity: Number(fields.quantity) }],
    });
  }}>
    <label className="admin-field"><span>Patient ID</span><input name="patient" type="number" min="1" required /></label>
    <label className="admin-field"><span>Contact phone</span><input name="contact_phone" required /></label>
    <label className="admin-field admin-field-full"><span>Medicine</span><select name="medicine" required value={medicineId} onChange={(event) => setMedicineId(event.target.value)}><option value="" disabled>Select priced, unexpired, in-stock medicine</option>{availableMedicines.map((medicine) => <option key={medicine.id} value={medicine.id}>{medicine.name} · {medicine.price} · stock {medicine.stock_quantity}</option>)}</select>{!availableMedicines.length && <small>No priced, unexpired medicines are currently in stock.</small>}</label>
    <label className="admin-field"><span>Quantity</span><input name="quantity" type="number" min="1" max={selectedMedicine?.stock_quantity} required defaultValue="1" /></label>
    <label className="admin-field admin-field-full"><span>Payment method</span><select name="payment_method_id" required defaultValue={paymentMethods.find((method) => method.code === "cash_on_delivery")?.id || enabledPaymentMethods[0]?.id || ""}><option value="" disabled>Select payment method</option>{enabledPaymentMethods.map((method) => <option key={method.id} value={method.id}>{method.name}</option>)}</select></label>
    <label className="admin-field admin-field-full"><span>Delivery address</span><textarea name="delivery_address" rows="3" required /></label>
    <div className="admin-integration-note admin-field-full">Order payment remains pending until verified by the provider or confirmed as cash after delivery.</div>
    <button className="admin-primary-button admin-field-full" disabled={!availableMedicines.length || !enabledPaymentMethods.length}>Create order</button>
  </form>;
}

function RecommendationForm({ onSubmit }) {
  return <form className="admin-form-grid" onSubmit={(event) => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    onSubmit({
      patient: Number(fields.patient),
      assessment_summary: fields.assessment_summary,
      informational_guidance: fields.informational_guidance,
      suggested_specialty: fields.suggested_specialty,
      risk_level: fields.risk_level,
      source_label: fields.source_label,
    });
  }}>
    <label className="admin-field"><span>Patient ID</span><input name="patient" type="number" min="1" required /></label>
    <label className="admin-field"><span>Risk indicator</span><select name="risk_level" defaultValue="low"><option value="low">Low</option><option value="moderate">Moderate</option><option value="high">High</option><option value="urgent">Urgent</option></select></label>
    <label className="admin-field admin-field-full"><span>Assessment summary</span><textarea name="assessment_summary" rows="3" required /></label>
    <label className="admin-field admin-field-full"><span>Informational guidance</span><textarea name="informational_guidance" rows="3" required /></label>
    <label className="admin-field"><span>Suggested specialty</span><input name="suggested_specialty" /></label>
    <label className="admin-field"><span>Source label</span><input name="source_label" placeholder="Source or service identifier" /></label>
    <div className="admin-integration-note admin-field-full">Do not enter definitive diagnoses or prescriptions. A qualified clinician must review all guidance.</div>
    <button className="admin-primary-button admin-field-full">Log for clinical review</button>
  </form>;
}

function PrescriptionForm({ onSubmit }) {
  return <form className="admin-form-grid" onSubmit={onSubmit}>
    <label className="admin-field"><span>Patient ID</span><input name="patient" type="number" min="1" required /></label>
    <label className="admin-field"><span>Doctor ID (optional)</span><input name="doctor" type="number" min="1" /></label>
    <label className="admin-field admin-field-full"><span>Diagnosis / title</span><input name="diagnosis" required /></label>
    <label className="admin-field"><span>Prescribed on</span><input name="prescribed_on" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} /></label>
    <label className="admin-field"><span>Medicine name</span><input name="medicine_name" required /></label>
    <label className="admin-field"><span>Dosage</span><input name="dosage" required /></label>
    <label className="admin-field"><span>Frequency</span><input name="frequency" required /></label>
    <label className="admin-field"><span>Duration</span><input name="duration" /></label>
    <label className="admin-field admin-field-full"><span>Instructions</span><input name="instructions" /></label>
    <label className="admin-field admin-field-full"><span>Clinical notes</span><textarea name="notes" rows="3" /></label>
    <div className="admin-integration-note admin-field-full">Confirm the patient and doctor IDs in the Patient and Doctor sections before creating this record.</div>
    <button className="admin-primary-button admin-field-full">Create prescription</button>
  </form>;
}

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export default AdminApp;
