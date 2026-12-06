import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, apiUrl, rowsFrom } from "./api.js";

const icons = {
  home: <><path d="m3 10 9-7 9 7" /><path d="M5 9v11h14V9M9 20v-6h6v6" /></>,
  grid: <><rect x="3" y="3" width="8" height="8" rx="2" /><rect x="13" y="3" width="8" height="5" rx="2" /><rect x="13" y="10" width="8" height="11" rx="2" /><rect x="3" y="13" width="8" height="8" rx="2" /></>,
  users: <><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="10" cy="7" r="4" /><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></>,
  clipboard: <><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 4.5V3h6v1.5M8 10h8M8 14h8M8 18h5" /></>,
  pill: <><path d="m10.5 20.5 10-10a5.66 5.66 0 0 0-8-8l-10 10a5.66 5.66 0 0 0 8 8Z" /><path d="m8.5 8.5 7 7" /></>,
  bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></>,
  file: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6M8 13h8M8 17h8" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M5 21a7 7 0 0 1 14 0" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  arrow: <><path d="M5 12h14M13 6l6 6-6 6" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  check: <><path d="m5 12 4 4L19 6" /></>,
  menu: <><path d="M4 6h16M4 12h16M4 18h16" /></>,
  logout: <><path d="M10 17l5-5-5-5M15 12H3" /><path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7" /></>,
  close: <><path d="m18 6-12 12M6 6l12 12" /></>,
  chevron: <><path d="m9 18 6-6-6-6" /></>,
  dots: <><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></>,
  edit: <><path d="m15 5 4 4M4 20l4-.8L19 8a2.1 2.1 0 0 0-3-3L5 16z" /><path d="M4 20h16" /></>,
  phone: <><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.2 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.96.36 1.9.7 2.8a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.9.34 1.84.58 2.8.7A2 2 0 0 1 22 16.92Z" /></>,
};

const navigation = [
  { section: "EXPLORE", items: [{ id: "Home", icon: "home" }, { id: "About Us", icon: "users" }, { id: "Find Doctors", icon: "users" }] },
  { section: "YOUR CARE", items: [{ id: "User Dashboard", icon: "grid" }, { id: "Book Appointment", icon: "calendar" }, { id: "My Appointments", icon: "clipboard" }, { id: "Video Consultation", icon: "phone" }, { id: "Medical Records", icon: "file" }, { id: "Medical Reports", icon: "file" }, { id: "Upload Prescription", icon: "file" }, { id: "Health ID", icon: "grid" }] },
  { section: "WELLNESS", items: [{ id: "Medicine Management", icon: "pill" }, { id: "Medicine Reminder", icon: "bell" }, { id: "Appointment Reminders", icon: "calendar" }, { id: "Health Checkup Reminders", icon: "bell" }, { id: "My Prescriptions", icon: "file" }, { id: "Family Members", icon: "users" }] },
  { section: "ORDERS", items: [{ id: "Medicine Shop", icon: "pill" }, { id: "My Orders", icon: "clipboard" }, { id: "Payment History", icon: "file" }] },
  { section: "ACCOUNT", items: [{ id: "Notifications", icon: "bell" }, { id: "My Profile", icon: "user" }, { id: "Doctor Ratings", icon: "clipboard" }, { id: "Feedback", icon: "clipboard" }, { id: "Support Tickets", icon: "phone" }, { id: "Emergency Contacts", icon: "phone" }, { id: "Language & Region", icon: "grid" }, { id: "Contact Us", icon: "clipboard" }, { id: "User Login", icon: "user" }, { id: "User Registration", icon: "plus" }] },
];

const colors = ["lavender", "mint", "peach", "blue"];
const localDate = (value = new Date()) => {
  const date = new Date(value.getTime() - value.getTimezoneOffset() * 60_000);
  return date.toISOString().slice(0, 10);
};
const initials = (name = "") => name.replace(/^Dr\.\s*/i, "").split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("").toUpperCase();
const prettyTime = (time = "") => {
  const [hour, minute] = time.slice(0, 5).split(":").map(Number);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return time;
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
};
const time24 = (time = "") => {
  if (/^\d{2}:\d{2}/.test(time)) return time.slice(0, 5);
  const match = time.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return "";
  let hour = Number(match[1]) % 12;
  if (match[3].toUpperCase() === "PM") hour += 12;
  return `${String(hour).padStart(2, "0")}:${match[2]}`;
};
const prettyDate = (date) => date ? new Date(`${date}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" }) : "";
const fullName = (user = {}) => [user.first_name, user.last_name].filter(Boolean).join(" ") || user.username || "";
const errorMessage = (error) => error instanceof Error ? error.message : "Something went wrong. Please try again.";
const isFutureAppointment = (appointment) => ["pending", "confirmed"].includes(appointment.status) && appointment.appointment_date >= localDate();
const readLocalList = (key) => {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
};

function Icon({ name, size = 20 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icons[name]}</svg>;
}

function ThemeToggle({ theme, onToggleTheme }) {
  const nextTheme = theme === "dark" ? "light" : "dark";
  return <button className="site-theme-toggle" type="button" onClick={onToggleTheme} aria-label={`Switch to ${nextTheme} theme`} aria-pressed={theme === "dark"} title={`Switch to ${nextTheme} theme`}>
    <span aria-hidden="true">{theme === "dark" ? "☀" : "☾"}</span><span>{theme === "dark" ? "Light mode" : "Dark mode"}</span>
  </button>;
}

function SiteHeader({ page, user, goTo, logout, search, setSearch, unreadCount, mobileNav, setMobileNav, theme, onToggleTheme }) {
  const primaryLinks = [
    { id: "Home", label: "Home" },
    { id: "About Us", label: "About" },
    { id: "Find Doctors", label: "Doctors" },
    { id: "AI Medical Chatbot", label: "AI Chat" },
  ];
  const groups = navigation
    .filter((group) => group.section !== "EXPLORE")
    .map((group) => ({
      ...group,
      label: {
        "YOUR CARE": "My care",
        WELLNESS: "Services",
        ORDERS: "Orders",
        ACCOUNT: "My account",
      }[group.section],
    }));
  const activePage = (id) => (
    page === id
    || (id === "Find Doctors" && ["Doctor List", "Doctor Details"].includes(page))
    || (id === "Medicine Shop" && page === "Medicine Details")
    || (id === "User Dashboard" && page === "Dashboard")
    || (id === "Medical Records" && page === "Medical History")
    || (id === "My Profile" && page === "User Profile")
  );
  const navigateFromMenu = (event, id) => {
    goTo(id);
    setMobileNav(false);
    const menu = event.currentTarget.closest("details");
    if (menu) menu.open = false;
  };

  return <header className="site-header">
    <div className="site-contact-bar">
      <div className="site-contact-inner">
        <span>Careflow patient portal</span>
        <button type="button" onClick={() => goTo("Contact Us")}><Icon name="phone" size={14} /> Contact our care team</button>
      </div>
    </div>
    <div className="site-header-inner">
      <button className="brand site-brand" onClick={() => goTo("Home")} aria-label="Careflow home">
        <span className="brand-mark"><span /></span><span>careflow<span className="brand-period">.</span></span>
      </button>
      <nav className={`site-nav ${mobileNav ? "site-nav-open" : ""}`} aria-label="Main navigation">
        <div className="site-nav-inner">
          {primaryLinks.map((item) => <button
            className={`site-nav-link ${activePage(item.id) ? "site-nav-link-active" : ""}`}
            key={item.id}
            onClick={() => { goTo(item.id); setMobileNav(false); }}
          >{item.label}</button>)}
          {groups.map((group) => <details className="site-nav-menu" key={group.section}>
            <summary className={group.items.some((item) => activePage(item.id)) ? "site-nav-link-active" : ""}>{group.label} <Icon name="chevron" size={14} /></summary>
            <div className="site-mega-menu site-category-menu">
              <section className="site-mega-group">
                {group.items
                  .filter((item) => !(user && ["User Login", "User Registration"].includes(item.id)))
                  .map((item) => <button key={item.id} onClick={(event) => navigateFromMenu(event, item.id)}>{item.id}</button>)}
                {group.section === "ACCOUNT" && user && <button onClick={logout}>Sign out</button>}
              </section>
            </div>
          </details>)}
          <ThemeToggle theme={theme} onToggleTheme={onToggleTheme} />
        </div>
      </nav>
      <div className="site-header-actions">
        <button className="site-header-icon" aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ""}`} onClick={() => goTo("Notifications")}>
          <Icon name="bell" size={19} />{unreadCount > 0 && <span className="site-header-count">{unreadCount}</span>}
        </button>
        {user
          ? <button className="site-profile-button" onClick={() => goTo("User Profile")} aria-label="Open profile">
              <Avatar user={user} name={fullName(user)} /><span>{fullName(user) || user.username}</span>
            </button>
          : <div className="site-auth-actions">
              <button className="site-signin-button" onClick={() => goTo("Login")}>Sign in</button>
              <button className="btn btn-primary site-register-button" onClick={() => goTo("Registration")}>Sign up</button>
            </div>}
      </div>
      <button
        className="site-mobile-toggle"
        type="button"
        aria-label={mobileNav ? "Close navigation" : "Open navigation"}
        aria-expanded={mobileNav}
        onClick={() => setMobileNav((open) => !open)}
      >
        <Icon name={mobileNav ? "close" : "menu"} />
      </button>
    </div>
  </header>;
}

function App() {
  const [page, setPage] = useState(() => (
    new URLSearchParams(window.location.search).get("reset_password") === "1"
      ? "Reset Password"
      : "Home"
  ));
  const [theme, setTheme] = useState(() => localStorage.getItem("careflow-patient-theme") === "dark" ? "dark" : "light");
  const [user, setUser] = useState(null);
  const [doctors, setDoctors] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [medicines, setMedicines] = useState([]);
  const [medicineOrderItems, setMedicineOrderItems] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const [logs, setLogs] = useState([]);
  const [prescriptions, setPrescriptions] = useState([]);
  const [orders, setOrders] = useState([]);
  const [payments, setPayments] = useState([]);
  const [paymentMethods, setPaymentMethods] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [history, setHistory] = useState({ appointments: [], prescriptions: [], medication_logs: [] });
  const [loading, setLoading] = useState(false);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [modal, setModal] = useState("");
  const [mobileNav, setMobileNav] = useState(false);
  const [search, setSearch] = useState("");
  const [selectedAppointment, setSelectedAppointment] = useState(null);
  const [selectedDoctor, setSelectedDoctor] = useState(null);
  const [selectedMedicine, setSelectedMedicine] = useState(null);
  const [chatMessage, setChatMessage] = useState("");
  const [chatMessages, setChatMessages] = useState([]);
  const [prescriptionFile, setPrescriptionFile] = useState(null);
  const [booking, setBooking] = useState({ doctor: "", date: "", time: "", reason: "", notes: "" });
  const [medicineForm, setMedicineForm] = useState(emptyMedicineForm());
  const [editingSchedule, setEditingSchedule] = useState(null);
  const [familyMembers, setFamilyMembers] = useState(() => readLocalList("careflow-family-members"));
  const [emergencyContacts, setEmergencyContacts] = useState(() => readLocalList("careflow-emergency-contacts"));
  const [medicalReports, setMedicalReports] = useState(() => readLocalList("careflow-medical-reports"));
  const [checkupReminders, setCheckupReminders] = useState(() => readLocalList("careflow-checkup-reminders"));
  const [supportTickets, setSupportTickets] = useState(() => readLocalList("careflow-support-tickets"));
  const [doctorReviews, setDoctorReviews] = useState(() => readLocalList("careflow-doctor-reviews"));
  const [language, setLanguage] = useState(() => localStorage.getItem("careflow-language") || "English");
  const catalogRequestRef = useRef(null);
  const profile = useMemo(() => ({
    ...user,
    name: fullName(user || {}),
    email: user?.email || "",
    phone: user?.phone_number || "",
    birthday: user?.date_of_birth || "",
    blood: user?.blood_type || "",
    avatar: user?.profile_image || "",
  }), [user]);
  const unreadCount = notifications.filter((item) => !item.is_read).length;

  useEffect(() => {
    localStorage.setItem("careflow-patient-theme", theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem("careflow-family-members", JSON.stringify(familyMembers));
  }, [familyMembers]);
  useEffect(() => {
    localStorage.setItem("careflow-emergency-contacts", JSON.stringify(emergencyContacts));
  }, [emergencyContacts]);
  useEffect(() => {
    localStorage.setItem("careflow-medical-reports", JSON.stringify(medicalReports));
  }, [medicalReports]);
  useEffect(() => {
    localStorage.setItem("careflow-checkup-reminders", JSON.stringify(checkupReminders));
  }, [checkupReminders]);
  useEffect(() => {
    localStorage.setItem("careflow-support-tickets", JSON.stringify(supportTickets));
  }, [supportTickets]);
  useEffect(() => {
    localStorage.setItem("careflow-doctor-reviews", JSON.stringify(doctorReviews));
  }, [doctorReviews]);
  useEffect(() => {
    localStorage.setItem("careflow-language", language);
    document.documentElement.lang = language === "English" ? "en" : language === "Spanish" ? "es" : language === "French" ? "fr" : "en";
  }, [language]);

  const toggleTheme = () => setTheme((current) => current === "dark" ? "light" : "dark");

  const loadPatientData = useCallback(async () => {
    const [appointmentResult, medicineResult, scheduleResult, logResult, prescriptionResult, notificationResult, historyResult, orderResult, paymentResult] = await Promise.all([
      api.get("/api/appointments/"),
      api.get("/api/medicines/"),
      api.get("/api/medication-schedules/"),
      api.get("/api/medication-logs/"),
      api.get("/api/prescriptions/"),
      api.get("/api/notifications/"),
      api.get("/api/medical-history/"),
      api.get("/api/medicine-orders/"),
      api.get("/api/payments/"),
    ]);
    setAppointments(rowsFrom(appointmentResult));
    setMedicines(rowsFrom(medicineResult));
    setSchedules(rowsFrom(scheduleResult));
    setLogs(rowsFrom(logResult));
    setPrescriptions(rowsFrom(prescriptionResult));
    setOrders(rowsFrom(orderResult));
    setPayments(rowsFrom(paymentResult));
    setNotifications(rowsFrom(notificationResult));
    setHistory(historyResult);
  }, []);

  const refreshOrders = useCallback(async () => {
    const [orderResult, paymentResult] = await Promise.all([
      api.get("/api/medicine-orders/"),
      api.get("/api/payments/"),
    ]);
    setOrders(rowsFrom(orderResult));
    setPayments(rowsFrom(paymentResult));
  }, []);

  const loadDoctors = useCallback(async () => {
    try {
      setDoctors(rowsFrom(await api.get("/api/doctors/")));
    } catch (loadError) {
      setError(errorMessage(loadError));
    }
  }, []);

  const loadCatalog = useCallback(async () => {
    if (catalogRequestRef.current) return catalogRequestRef.current;
    const request = (async () => {
      setCatalogLoading(true);
      try {
        let response = await api.get("/api/medicines/");
        const catalog = rowsFrom(response);
        let pageNumber = 2;
        while (response?.next) {
          response = await api.get(`/api/medicines/?page=${pageNumber}`);
          catalog.push(...rowsFrom(response));
          pageNumber += 1;
        }
        setMedicines(catalog);
        setSelectedMedicine((current) => (
          current ? catalog.find((medicine) => medicine.id === current.id) || null : null
        ));
      } catch (loadError) {
        setError(errorMessage(loadError));
      } finally {
        setCatalogLoading(false);
        catalogRequestRef.current = null;
      }
    })();
    catalogRequestRef.current = request;
    return request;
  }, []);

  const loadPaymentMethods = useCallback(async () => {
    try {
      setPaymentMethods(rowsFrom(await api.get("/api/payment-methods/")));
    } catch (loadError) {
      setError(errorMessage(loadError));
    }
  }, []);

  const loadUserData = useCallback(async (currentUser) => {
    if (currentUser?.role === "admin") {
      window.location.replace("/admin");
      return;
    }
    setUser(currentUser);
    try {
      await loadPatientData();
    } catch (loadError) {
      setError(errorMessage(loadError));
    }
  }, [loadPatientData]);

  const refreshPatientData = async () => {
    try {
      await loadPatientData();
    } catch (loadError) {
      setError(errorMessage(loadError));
    }
  };

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("reset_password") === "1") return;
    loadDoctors();
    loadCatalog();
    api.get("/api/auth/me/")
      .then(async (currentUser) => {
        if (!currentUser) {
          setUser(null);
          return;
        }
        if (currentUser?.role === "admin" && window.location.pathname.replace(/\/+$/, "") === "/frontend") {
          setUser(null);
          return;
        }
        await loadUserData(currentUser);
        setPage("Dashboard");
      })
      .catch(() => setUser(null));
  }, [loadDoctors, loadCatalog, loadUserData]);

  useEffect(() => {
    if (page !== "Medicine Shop" && page !== "Medicine Details") return undefined;
    const refreshCatalog = () => {
      if (document.visibilityState === "visible") loadCatalog();
    };
    refreshCatalog();
    const intervalId = window.setInterval(refreshCatalog, 30_000);
    window.addEventListener("focus", refreshCatalog);
    document.addEventListener("visibilitychange", refreshCatalog);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", refreshCatalog);
      document.removeEventListener("visibilitychange", refreshCatalog);
    };
  }, [page, loadCatalog]);

  useEffect(() => {
    if (page !== "Medicine Shop") return;
    const refreshPaymentMethods = () => {
      if (document.visibilityState === "visible") loadPaymentMethods();
    };
    refreshPaymentMethods();
    const intervalId = window.setInterval(refreshPaymentMethods, 30_000);
    window.addEventListener("focus", refreshPaymentMethods);
    document.addEventListener("visibilitychange", refreshPaymentMethods);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", refreshPaymentMethods);
      document.removeEventListener("visibilitychange", refreshPaymentMethods);
    };
  }, [page, loadPaymentMethods]);

  useEffect(() => {
    if (page !== "My Orders") return undefined;
    const refreshVisibleOrders = () => {
      if (document.visibilityState === "visible") {
        refreshOrders().catch((loadError) => setError(errorMessage(loadError)));
      }
    };
    refreshVisibleOrders();
    const intervalId = window.setInterval(refreshVisibleOrders, 30_000);
    window.addEventListener("focus", refreshVisibleOrders);
    document.addEventListener("visibilitychange", refreshVisibleOrders);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", refreshVisibleOrders);
      document.removeEventListener("visibilitychange", refreshVisibleOrders);
    };
  }, [page, refreshOrders]);

  const goTo = (nextPage) => {
    const aliases = { "User Dashboard": "Dashboard", "My Profile": "User Profile", "Find Doctors": "Doctor List", "Medical Records": "Medical History", "User Login": "Login", "User Registration": "Registration" };
    const targetPage = aliases[nextPage] || nextPage;
    setPage(targetPage);
    setError("");
    setNotice("");
    setMobileNav(false);
    if (["Dashboard", "Book Appointment", "My Appointments", "Video Consultation", "Medicine Management", "Medicine Reminder", "Appointment Reminders", "Health Checkup Reminders", "My Prescriptions", "Medical History", "Medical Reports", "Health ID", "Notifications", "User Profile", "My Orders", "Payment History", "Upload Prescription", "Family Members", "Doctor Ratings", "Feedback", "Support Tickets", "Emergency Contacts", "Language & Region"].includes(targetPage) && !user) {
      setPage("Login");
    }
  };

  const addMedicineToOrder = (medicine) => {
    setMedicineOrderItems((current) => {
      const existing = current.find((item) => item.medicine.id === medicine.id);
      if (existing?.quantity >= medicine.stock_quantity) return current;
      if (existing) {
        return current.map((item) => item.medicine.id === medicine.id
          ? { ...item, medicine, quantity: item.quantity + 1 }
          : item);
      }
      return [...current, { medicine, quantity: 1 }];
    });
  };

  const updateMedicineOrderQuantity = (medicineId, quantity) => {
    setMedicineOrderItems((current) => current.map((item) => item.medicine.id === medicineId
      ? { ...item, quantity: Math.max(1, Math.min(quantity || 1, item.medicine.stock_quantity)) }
      : item));
  };

  const removeMedicineFromOrder = (medicineId) => {
    setMedicineOrderItems((current) => current.filter((item) => item.medicine.id !== medicineId));
  };

  const startOnlinePayment = async (payment, orderId) => {
    const checkout = await runAction(() => api.post(`/api/payments/${payment.id}/initiate/`, {}));
    if (!checkout) return;
    try {
      if (!window.Razorpay) {
        await new Promise((resolve, reject) => {
          const script = document.createElement("script");
          script.src = "https://checkout.razorpay.com/v1/checkout.js";
          script.onload = resolve;
          script.onerror = () => reject(new Error("Could not load secure payment checkout."));
          document.body.appendChild(script);
        });
      }
      const razorpay = new window.Razorpay({
        key: checkout.key_id,
        amount: checkout.amount,
        currency: checkout.currency,
        name: "Careflow Medicine Shop",
        description: `Order #${orderId}`,
        order_id: checkout.gateway_order_id,
        method: { [checkout.method]: true },
        handler: async (response) => {
          const verified = await runAction(
            () => api.post(`/api/payments/${payment.id}/verify/`, response),
            "Payment verified successfully.",
          );
          if (verified) await refreshPatientData();
        },
        modal: {
          ondismiss: () => setNotice("Checkout closed. Your order remains pending payment."),
        },
        theme: { color: "#236f68" },
      });
      razorpay.open();
    } catch (checkoutError) {
      setError(errorMessage(checkoutError));
    }
  };

  const submitNewOrder = async (order) => {
    const result = await runAction(
      () => api.post("/api/medicine-orders/", order),
      "Your order has been placed.",
    );
    if (!result) return;
    setMedicineOrderItems([]);
    await refreshPatientData();
    setPage("My Orders");
    const payment = result.payment;
    if (payment?.payment_method_provider === "razorpay") {
      await startOnlinePayment(payment, result.id);
    } else {
      setNotice("Your order has been placed. Pay on delivery.");
    }
  };

  const cancelOrder = async (order) => {
    const result = await runAction(
      () => api.post(`/api/medicine-orders/${order.id}/cancel/`, {}),
      "Order cancelled.",
    );
    if (result) await refreshPatientData();
  };

  const runAction = async (action, successMessage = "") => {
    setError("");
    setNotice("");
    setLoading(true);
    try {
      const result = await action();
      if (successMessage) setNotice(successMessage);
      return result;
    } catch (actionError) {
      setError(errorMessage(actionError));
      return undefined;
    } finally {
      setLoading(false);
    }
  };

  const handleAuth = async (mode, form) => {
    const path = mode === "Registration" ? "/api/auth/register/" : "/api/auth/login/";
    const payload = mode === "Registration"
      ? {
          username: form.username,
          email: form.email,
          password: form.password,
          confirm_password: form.confirm_password,
          first_name: form.first_name,
          last_name: form.last_name,
          phone_number: form.phone_number,
          age: form.age ? Number(form.age) : null,
          gender: form.gender,
          address: form.address,
        }
      : { identity: form.identity, password: form.password, remember_me: form.remember_me };
    const response = await runAction(async () => {
      const createdOrLoggedIn = await api.post(path, payload);
      if (mode === "Registration") {
        return api.post("/api/auth/login/", {
          identity: form.username,
          password: form.password,
          remember_me: true,
        });
      }
      return createdOrLoggedIn;
    });
    if (response) {
      await loadUserData(response);
      setPage("Dashboard");
      setNotice(mode === "Registration" ? "Your account has been created." : "Welcome back.");
    }
  };

  const requestPasswordReset = async (form) => {
    const response = await runAction(() => api.post("/api/auth/password-reset/", {
      identity: form.identity,
    }));
    if (response) setNotice(response.detail);
  };

  const confirmPasswordReset = async (form) => {
    const params = new URLSearchParams(window.location.search);
    const response = await runAction(() => api.post("/api/auth/password-reset/confirm/", {
      uid: params.get("uid"),
      token: params.get("token"),
      new_username: form.new_username,
      new_password: form.new_password,
      confirm_password: form.confirm_password,
    }));
    if (response) {
      window.history.replaceState({}, "", window.location.pathname);
      setPage("Login");
      setNotice(response.detail);
    }
  };

  const logout = async () => {
    const result = await runAction(() => api.post("/api/auth/logout/", {}));
    if (result !== undefined) {
      setUser(null);
      setPage("Home");
      setAppointments([]);
      setSchedules([]);
      setMedicines([]);
      setMedicineOrderItems([]);
      setLogs([]);
      setPrescriptions([]);
      setOrders([]);
      setPayments([]);
      setNotifications([]);
      setNotice("You have signed out.");
    }
  };

  const submitBooking = async (event) => {
    event.preventDefault();
    const doctor = doctors.find((item) => String(item.id) === String(booking.doctor));
    if (!doctor) {
      setError("Choose an available doctor before booking.");
      return;
    }
    const response = await runAction(() => api.post("/api/appointments/", {
      doctor: doctor.id,
      appointment_date: booking.date,
      appointment_time: time24(booking.time),
      reason: booking.reason,
      notes: booking.notes,
    }));
    if (response) {
      await refreshPatientData();
      setModal("");
      setBooking({ doctor: "", date: "", time: "", reason: "", notes: "" });
      setPage("My Appointments");
      setNotice("Your appointment request has been submitted.");
    }
  };

  const cancelAppointment = async (appointment) => {
    const response = await runAction(() => api.post(`/api/appointments/${appointment.id}/cancel/`, {}), "Appointment cancelled.");
    if (response) await refreshPatientData();
  };

  const openReschedule = (appointment) => {
    setSelectedAppointment(appointment);
    setBooking({
      doctor: String(appointment.doctor),
      date: appointment.appointment_date,
      time: appointment.appointment_time.slice(0, 5),
      reason: appointment.reason || "",
      notes: appointment.notes || "",
    });
    setModal("reschedule");
  };

  const submitReschedule = async (event) => {
    event.preventDefault();
    if (!selectedAppointment) return;
    const response = await runAction(() => api.post(`/api/appointments/${selectedAppointment.id}/reschedule/`, {
      appointment_date: booking.date,
      appointment_time: time24(booking.time),
      reason: booking.reason,
      notes: booking.notes,
    }));
    if (response) {
      await refreshPatientData();
      setModal("");
      setNotice("Your reschedule request has been saved.");
    }
  };

  const openMedicineForm = (schedule = null) => {
    const medicine = schedule ? medicines.find((item) => item.id === schedule.medicine) : null;
    setEditingSchedule(schedule);
    setMedicineForm(schedule ? {
      name: schedule.medicine_name || medicine?.name || "",
      dosage: schedule.dosage,
      category: medicine?.category || "tablet",
      strength: medicine?.strength || "",
      frequency: schedule.frequency,
      reminder_times: (schedule.reminder_times || []).join(", "),
      start_date: schedule.start_date,
      end_date: schedule.end_date || "",
      instructions: schedule.instructions || "",
    } : emptyMedicineForm());
    setModal("medicine");
  };

  const saveMedicine = async (event) => {
    event.preventDefault();
    const reminderTimes = [...new Set(medicineForm.reminder_times.split(",").map((item) => time24(item.trim()) || item.trim()).filter(Boolean))];
    const body = {
      dosage: medicineForm.dosage,
      frequency: medicineForm.frequency,
      reminder_times: reminderTimes,
      start_date: medicineForm.start_date,
      end_date: medicineForm.end_date || null,
      instructions: medicineForm.instructions,
    };
    const response = await runAction(async () => {
      let medicineId;
      if (editingSchedule) {
        medicineId = editingSchedule.medicine;
        const existingMedicine = medicines.find((item) => item.id === medicineId);
        if (existingMedicine?.owner === user.id) {
          await api.patch(`/api/medicines/${medicineId}/`, {
            name: medicineForm.name,
            category: medicineForm.category,
            strength: medicineForm.strength,
          });
        } else {
          const personalMedicine = await api.post("/api/medicines/", {
            name: medicineForm.name,
            category: medicineForm.category,
            strength: medicineForm.strength,
          });
          medicineId = personalMedicine.id;
        }
        return api.patch(`/api/medication-schedules/${editingSchedule.id}/`, { ...body, medicine: medicineId });
      }
      const createdMedicine = await api.post("/api/medicines/", {
        name: medicineForm.name,
        category: medicineForm.category,
        strength: medicineForm.strength,
      });
      medicineId = createdMedicine.id;
      try {
        return await api.post("/api/medication-schedules/", { ...body, medicine: medicineId });
      } catch (scheduleError) {
        throw new Error(`The medicine record was saved, but its schedule could not be created: ${errorMessage(scheduleError)}`);
      }
    });
    if (response) {
      await refreshPatientData();
      setModal("");
      setNotice("Medicine schedule saved.");
    }
  };

  const deleteMedicine = async (schedule) => {
    const response = await runAction(() => api.delete(`/api/medication-schedules/${schedule.id}/`), "Medicine schedule removed.");
    if (response !== undefined) await refreshPatientData();
  };

  const completeReminder = async (schedule, time) => {
    const today = localDate();
    const normalizedTime = time24(time);
    let log = logs.find((item) => item.schedule === schedule.id && item.scheduled_date === today && item.reminder_time.slice(0, 5) === normalizedTime);
    const response = await runAction(async () => {
      if (!log) {
        log = await api.post("/api/medication-logs/", {
          schedule: schedule.id,
          scheduled_date: today,
          reminder_time: normalizedTime,
        });
      }
      return api.post(`/api/medication-logs/${log.id}/complete/`, {});
    }, "Dose marked as taken.");
    if (response) await refreshPatientData();
  };

  const saveProfile = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const response = await runAction(() => api.patch("/api/auth/me/", {
      first_name: fields.get("first_name"),
      last_name: fields.get("last_name"),
      email: fields.get("email"),
      phone_number: fields.get("phone_number"),
      age: fields.get("age") ? Number(fields.get("age")) : null,
      gender: fields.get("gender"),
      address: fields.get("address"),
      date_of_birth: fields.get("date_of_birth") || null,
      blood_type: fields.get("blood_type"),
    }));
    if (response) {
      setUser(response);
      setModal("");
      setNotice("Profile details updated.");
    }
  };

  const uploadAvatar = async (event) => {
    const image = event.target.files?.[0];
    if (!image) return;
    if (!image.type.startsWith("image/") || image.size > 5 * 1024 * 1024) {
      setError("Choose an image smaller than 5 MB.");
      event.target.value = "";
      return;
    }
    const body = new FormData();
    body.append("profile_image", image);
    const response = await runAction(() => api.upload("/api/auth/me/", body));
    if (response) setUser(response);
  };

  const changePassword = async (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const response = await runAction(() => api.post("/api/auth/change-password/", {
      current_password: data.get("current_password"),
      new_password: data.get("new_password"),
    }), "Password changed.");
    if (response) setModal("");
  };

  const markNotificationRead = async (item) => {
    const response = await runAction(() => api.post(`/api/notifications/${item.id}/mark_read/`, {}));
    if (response) {
      setNotifications((current) => current.map((noticeItem) => noticeItem.id === item.id ? { ...noticeItem, is_read: true } : noticeItem));
    }
  };

  const downloadPrescription = async (prescription, shouldPrint = false) => {
    const blob = await runAction(() => api.blob(`/api/prescriptions/${prescription.id}/pdf/`));
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    if (shouldPrint) {
      const printWindow = window.open(url, "_blank", "noopener,noreferrer");
      if (!printWindow) setError("Allow pop-ups to print the prescription PDF.");
    } else {
      const link = document.createElement("a");
      link.href = url;
      link.download = `careflow-prescription-${prescription.id}.pdf`;
      link.click();
    }
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const downloadInvoice = (order, payment) => {
    const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      "\"": "&quot;",
      "'": "&#39;",
    })[character]);
    const items = (order.items || []).map((item) => {
      const subtotal = (Number(item.unit_price) * Number(item.quantity)).toFixed(2);
      return `<tr><td>${escapeHtml(item.medicine_name || "Medicine")}</td><td>${escapeHtml(item.quantity)}</td><td>${escapeHtml(item.unit_price)}</td><td>${subtotal}</td></tr>`;
    }).join("");
    const paymentDetails = payment
      ? `<p>Payment method: ${escapeHtml(payment.payment_method_name || "Not specified")} · Status: ${escapeHtml(payment.status)}</p>`
      : "";
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Invoice ${escapeHtml(order.id)}</title><style>body{font-family:Arial;padding:40px;color:#243642}table{width:100%;border-collapse:collapse}th,td{padding:10px;border-bottom:1px solid #ddd;text-align:left}h1{color:#287c79}</style></head><body><h1>Careflow invoice</h1><p>Order #${escapeHtml(order.id)} · ${escapeHtml(order.created_at ? new Date(order.created_at).toLocaleString() : "")}</p>${paymentDetails}<table><thead><tr><th>Medicine</th><th>Qty</th><th>Unit price</th><th>Subtotal</th></tr></thead><tbody>${items}</tbody></table><h2>Total: ${escapeHtml(order.total_amount)}</h2></body></html>`;
    const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `careflow-invoice-${order.id}.html`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const sendContact = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    const response = await runAction(() => api.post("/api/contact/", values), "Your message has been sent to the care team.");
    if (response) form.reset();
  };

  const enableReminders = async () => {
    if (!("Notification" in window)) {
      setError("This browser does not support desktop notifications.");
      return;
    }
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      setError("Browser notifications were not enabled. You can still view reminders here.");
      return;
    }
    const due = schedules.flatMap((schedule) => (schedule.reminder_times || []).map((time) => `${schedule.medicine_name} · ${prettyTime(time)}`));
    new Notification("Careflow medicine schedule", { body: due.length ? due.join("\n") : "You have no medicines scheduled today." });
    setNotice("Browser reminders are enabled for this session.");
  };

  if (["Login", "Registration", "Forgot Password", "Reset Password"].includes(page)) {
    return <AuthPage
      mode={page}
      onMode={goTo}
      onSubmit={handleAuth}
      onRequestReset={requestPasswordReset}
      onConfirmReset={confirmPasswordReset}
      error={error}
      notice={notice}
      loading={loading}
      theme={theme}
      onToggleTheme={toggleTheme}
    />;
  }

  const sortedAppointments = [...appointments].sort((a, b) => `${a.appointment_date}T${a.appointment_time}`.localeCompare(`${b.appointment_date}T${b.appointment_time}`));
  const today = localDate();

  return <div className="app-shell" data-theme={theme}>
    <SiteHeader
      page={page}
      user={user}
      goTo={goTo}
      logout={logout}
      search={search}
      setSearch={setSearch}
      unreadCount={unreadCount}
      mobileNav={mobileNav}
      setMobileNav={setMobileNav}
      theme={theme}
      onToggleTheme={toggleTheme}
    />
    <main className="main-area">
      <div className={`page-content ${page === "Home" ? "home-page-content" : ""}`}>
        {error && <div className="alert alert-error" role="alert">{error}<button onClick={() => setError("")} aria-label="Dismiss error"><Icon name="close" size={16} /></button></div>}
        {notice && <div className="alert alert-success" role="status">{notice}<button onClick={() => setNotice("")} aria-label="Dismiss notice"><Icon name="close" size={16} /></button></div>}
        {loading && <div className="loading-bar" aria-label="Loading" />}
        {page === "Home" && <HomePage goTo={goTo} user={user} doctors={doctors} search={search} setSearch={setSearch} />}
        {page === "About Us" && <AboutPage goTo={goTo} />}
        {page === "Dashboard" && <Dashboard profile={profile} appointments={sortedAppointments} medicines={schedules.filter((schedule) => schedule.start_date <= today && (!schedule.end_date || schedule.end_date >= today) && schedule.is_active)} prescriptions={prescriptions} orders={orders} notifications={notifications} goTo={goTo} setModal={setModal} />}
        {page === "Doctor List" && <DoctorList doctors={doctors} search={search} setBooking={setBooking} goTo={goTo} onDetails={(doctor) => { setSelectedDoctor(doctor); goTo("Doctor Details"); }} />}
        {page === "Doctor Details" && <DoctorDetails doctor={selectedDoctor} setBooking={setBooking} goTo={goTo} />}
        {page === "Book Appointment" && <BookAppointment doctors={doctors} appointments={appointments} booking={booking} setBooking={setBooking} onSubmit={submitBooking} />}
        {page === "My Appointments" && <Appointments appointments={sortedAppointments} onCancel={cancelAppointment} onReschedule={openReschedule} goTo={goTo} />}
        {page === "Video Consultation" && <VideoConsultation appointments={sortedAppointments} />}
        {page === "Appointment Reminders" && <AppointmentReminders appointments={sortedAppointments} />}
        {page === "Health Checkup Reminders" && <HealthCheckupReminders reminders={checkupReminders} setReminders={setCheckupReminders} />}
        {page === "Medicine Management" && <MedicineManagement schedules={schedules} onAdd={() => openMedicineForm()} onEdit={openMedicineForm} onDelete={deleteMedicine} />}
        {page === "Medicine Shop" && <MedicineShop medicines={medicines.filter((item) => item.owner == null)} paymentMethods={paymentMethods} search={search} orderItems={medicineOrderItems} profile={profile} user={user} loading={loading || catalogLoading} onRefreshCatalog={loadCatalog} onAddMedicine={addMedicineToOrder} onQuantityChange={updateMedicineOrderQuantity} onRemoveMedicine={removeMedicineFromOrder} onSubmit={submitNewOrder} onDetails={(item) => { setSelectedMedicine(item); goTo("Medicine Details"); }} goTo={goTo} />}
        {page === "Medicine Details" && <MedicineDetails medicine={selectedMedicine} goTo={goTo} />}
        {page === "My Orders" && <PatientOrders orders={orders} payments={payments} onCancel={cancelOrder} onInvoice={downloadInvoice} onPay={startOnlinePayment} goTo={goTo} />}
        {page === "Payment History" && <PatientPayments payments={payments} />}
        {page === "Medicine Reminder" && <Reminders schedules={schedules.filter((schedule) => schedule.start_date <= today && (!schedule.end_date || schedule.end_date >= today) && schedule.is_active)} logs={logs} today={today} onComplete={completeReminder} onEnable={enableReminders} />}
        {page === "My Prescriptions" && <Prescriptions prescriptions={prescriptions} onDownload={downloadPrescription} />}
        {page === "Medical History" && <MedicalHistory history={history} />}
        {page === "Medical Reports" && <MedicalReports reports={medicalReports} setReports={setMedicalReports} />}
        {page === "Health ID" && <HealthId profile={profile} />}
        {page === "Upload Prescription" && <PrescriptionUpload file={prescriptionFile} onFile={setPrescriptionFile} />}
        {page === "AI Medical Chatbot" && <MedicalChat messages={chatMessages} setMessages={setChatMessages} value={chatMessage} setValue={setChatMessage} goTo={goTo} />}
        {page === "Notifications" && <Notifications items={notifications} onRead={markNotificationRead} />}
        {page === "User Profile" && <UserProfile profile={profile} user={user} onSave={saveProfile} onUpload={uploadAvatar} onChangePassword={() => setModal("password")} />}
        {page === "Family Members" && <FamilyMembers members={familyMembers} setMembers={setFamilyMembers} />}
        {page === "Doctor Ratings" && <DoctorRatings doctors={doctors} reviews={doctorReviews} setReviews={setDoctorReviews} />}
        {page === "Support Tickets" && <SupportTickets tickets={supportTickets} setTickets={setSupportTickets} />}
        {page === "Emergency Contacts" && <EmergencyContacts contacts={emergencyContacts} setContacts={setEmergencyContacts} />}
        {page === "Language & Region" && <LanguageSettings language={language} setLanguage={setLanguage} />}
        {page === "Contact Us" && <ContactPage user={user} onSubmit={sendContact} />}
        {page === "Feedback" && <FeedbackPage />}
      </div>
      <footer className="page-footer"><span>© {new Date().getFullYear()} Careflow Health</span><span><i className="online-dot" /> Your health data is private and secure</span></footer>
    </main>
    {modal === "medicine" && <Modal title={editingSchedule ? "Edit medication" : "Add a medication"} subtitle="Set the details and reminder times for your routine." onClose={() => setModal("")}><MedicineForm form={medicineForm} setForm={setMedicineForm} onSubmit={saveMedicine} /></Modal>}
    {modal === "reschedule" && <Modal title="Reschedule appointment" subtitle="Choose a new date and time for your visit." onClose={() => setModal("")}><BookingForm doctors={doctors} appointments={appointments} booking={booking} setBooking={setBooking} onSubmit={submitReschedule} reschedule appointmentId={selectedAppointment?.id} /></Modal>}
    {modal === "password" && <Modal title="Change password" subtitle="Choose a new, secure password for your account." onClose={() => setModal("")}><PasswordForm onSubmit={changePassword} /></Modal>}
  </div>;
}

function emptyMedicineForm() {
  return { name: "", dosage: "", category: "tablet", strength: "", frequency: "Once daily", reminder_times: "08:00", start_date: localDate(), end_date: "", instructions: "" };
}

function Avatar({ user, name }) {
  return user?.profile_image
    ? <img className="avatar avatar-user" src={apiUrl(user.profile_image)} alt={`${name} profile`} />
    : <div className="avatar avatar-user">{initials(name) || "?"}</div>;
}

function PageHeading({ eyebrow, title, description, children }) {
  return <div className="page-heading"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1>{description && <p>{description}</p>}</div>{children && <div className="heading-actions">{children}</div>}</div>;
}

function HomePage({ goTo, user, doctors, search, setSearch }) {
  const featuredDoctors = doctors.slice(0, 3);
  const serviceCards = [
    { page: "Book Appointment", icon: "calendar", title: "Appointments", text: "Find a doctor, choose a time, and manage visits." },
    { page: "Medical Records", icon: "file", title: "Medical records", text: "Keep your health history and prescriptions close." },
    { page: "Medicine Shop", icon: "pill", title: "Medicine shop", text: "Browse the clinic catalog and track orders." },
    { page: "Medicine Reminder", icon: "bell", title: "Medicine reminders", text: "Organize your medication schedule." },
    { page: "Contact Us", icon: "users", title: "Care team support", text: "Send a message when you need assistance." },
  ];

  return <div className="home-page">
    <section className="home-hero" aria-labelledby="home-title">
      <div className="home-hero-copy">
        <div className="home-hero-badges">
          <span className="soft-badge"><Icon name="check" size={14} /> Patient-first care</span>
          <span className="soft-badge"><Icon name="calendar" size={14} /> Book appointments</span>
          <span className="soft-badge"><Icon name="file" size={14} /> Your care, connected</span>
        </div>
        <h1 id="home-title">Excellence in<br /><span>Healthcare</span> with<br />Compassionate Care</h1>
        <p>Find trusted care, book appointments with available doctors, and keep your health details, prescriptions, and reminders together.</p>
        <form className="home-doctor-search" onSubmit={(event) => { event.preventDefault(); goTo("Find Doctors"); }}>
          <Icon name="search" size={18} />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search doctors or specialties" aria-label="Search doctors or specialties" />
          <button className="btn btn-primary" type="submit">Find care</button>
        </form>
        <div className="home-hero-steps" aria-label="How Careflow helps">
          <div><strong>01</strong><span>Find a doctor</span></div>
          <div><strong>02</strong><span>Book a visit</span></div>
          <div><strong>03</strong><span>Manage your care</span></div>
        </div>
        <div className="home-hero-actions">
          <button className="btn btn-primary" onClick={() => goTo(user ? "Book Appointment" : "Registration")}>Book appointment <Icon name="arrow" size={16} /></button>
          <button className="hero-secondary-link" onClick={() => goTo("About Us")}><span className="hero-play-icon">▶</span> About Careflow</button>
        </div>
        <button className="home-contact-card" type="button" onClick={() => goTo("Contact Us")}>
          <span className="home-contact-icon"><Icon name="phone" size={19} /></span>
          <span><small>Need help with your care?</small><strong>Contact our care team</strong></span>
          <Icon name="arrow" size={17} />
        </button>
      </div>
      <figure className="home-hero-visual">
        <img src="https://images.unsplash.com/photo-1594824476967-48c8b964273f?auto=format&fit=crop&w=1400&q=85" alt="Doctor in teal scrubs in a bright clinic" fetchpriority="high" />
        <div className="home-hero-image-shade" />
        <div className="home-hero-note home-hero-note-top">
          <span><Icon name="calendar" size={19} /></span>
          <div><small>Careflow</small><strong>Care, all in one place</strong></div>
        </div>
        <button className="home-hero-note home-hero-note-bottom" type="button" onClick={() => goTo("Find Doctors")}>
          <span><Icon name="users" size={20} /></span>
          <div><small>Available care team</small><strong>{doctors.length ? `${doctors.length} ${doctors.length === 1 ? "doctor" : "doctors"} to explore` : "Browse our doctor directory"}</strong></div>
          <Icon name="arrow" size={16} />
        </button>
      </figure>
    </section>
    <section className="home-services-section">
      <div className="section-title-row"><div><h2>Explore your care</h2><p>Helpful services for everyday health.</p></div></div>
      <div className="home-service-grid">
        {serviceCards.map((service) => <button className="home-service-card" key={service.page} onClick={() => goTo(service.page)}>
          <span className="feature-icon"><Icon name={service.icon} /></span>
          <span className="home-service-copy"><strong>{service.title}</strong><small>{service.text}</small></span>
          <Icon name="arrow" size={17} />
        </button>)}
      </div>
    </section>
    <div className="section-title-row"><div><h2>Featured doctors</h2><p>Explore available doctors at our clinic</p></div><button className="text-button" onClick={() => goTo("Find Doctors")}>See all doctors <Icon name="arrow" size={15} /></button></div>
    <div className="featured-doctors">
      {featuredDoctors.map((doctor, index) => <article className="panel featured-doctor" key={doctor.id}>
        <div className={`doctor-avatar avatar-${colors[index % colors.length]}`}>{initials(doctor.name)}</div>
        <div><strong>{doctor.name}</strong><span>{doctor.specialization}</span></div>
        <button className="icon-button" onClick={() => goTo("Find Doctors")} aria-label={`View ${doctor.name}`}><Icon name="arrow" size={17} /></button>
      </article>)}
      {!featuredDoctors.length && <div className="panel featured-empty"><EmptyState title="Doctor profiles will appear here" description="The clinic has not published any doctor profiles yet." button="Find doctors" onClick={() => goTo("Find Doctors")} /></div>}
    </div>
    <div className="home-feature-grid">
      <Feature icon="users" title="Care you can trust" text="Find experienced doctors who put your wellbeing first." />
      <Feature icon="calendar" title="Appointments, simplified" text="Book and manage visits around your schedule." />
      <Feature icon="pill" title="Feel on top of things" text="Keep your medications and reminders in one place." />
    </div>
  </div>;
}

function AboutPage({ goTo }) {
  return <><PageHeading eyebrow="ABOUT CAREFLOW" title="Care that fits your life." description="A patient-first place to manage everyday healthcare." /><div className="about-hero panel"><span className="booking-aside-icon"><Icon name="users" size={22} /></span><h2>More connected care, with you at the center.</h2><p>Careflow brings appointments, personal health records, and medication routines together in one straightforward portal.</p><div className="home-hero-actions"><button className="btn btn-primary" onClick={() => goTo("Find Doctors")}>Meet our doctors</button><button className="btn btn-outline" onClick={() => goTo("Contact Us")}>Contact our team</button></div></div><div className="about-values"><Feature icon="check" title="Our mission" text="Make it easier for patients to stay informed, organized, and connected with their care team." /><Feature icon="users" title="Our vision" text="A more accessible and thoughtful healthcare experience, built around patient needs." /><Feature icon="file" title="Your privacy" text="Personal health information is available only through your account and the services currently connected to this portal." /></div></>;
}

function Feature({ icon, title, text }) {
  return <article className="feature-card"><span className="feature-icon"><Icon name={icon} /></span><h3>{title}</h3><p>{text}</p></article>;
}

function Dashboard({ profile, appointments, medicines, prescriptions, orders, notifications, goTo, setModal }) {
  const upcoming = appointments.filter(isFutureAppointment);
  const next = upcoming[0];
  const pendingOrders = orders.filter((order) => ["pending", "approved", "processing"].includes(order.status));
  const recentNotifications = [...notifications].sort((a, b) => new Date(b.sent_at || b.created_at) - new Date(a.sent_at || a.created_at)).slice(0, 3);
  const recentPrescriptions = prescriptions.slice(0, 3);
  const todayLabel = new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" }).toUpperCase();
  return <><div className="welcome-strip"><div><div className="eyebrow light-eyebrow">{todayLabel}</div><h1>A little care goes a long way, {profile.name.split(" ")[0] || "friend"}<span>.</span></h1><p>Here’s your health at a glance. You’re doing great — keep it up.</p></div><div className="welcome-art" aria-hidden="true"><div className="art-sun" /><div className="art-plant plant-one">♧</div><div className="art-plant plant-two">♧</div><div className="art-heart">♡</div></div></div>
    <div className="section-title-row"><div><h2>Your health overview</h2><p>A snapshot of your wellness journey</p></div><button className="text-button" onClick={() => goTo("User Profile")}>View health profile <Icon name="arrow" size={16} /></button></div>
    <div className="stats-grid"><StatCard icon="calendar" tone="blue" label="Total appointments" value={appointments.length} caption="All appointment records" trend="View history" /><StatCard icon="clock" tone="purple" label="Upcoming appointments" value={upcoming.length} caption="Scheduled visits" trend="View appointments" /><StatCard icon="check" tone="green" label="Completed visits" value={appointments.filter((item) => item.status === "completed").length} caption="Your care history" trend="View history" /><StatCard icon="pill" tone="orange" label="Pending medicine orders" value={pendingOrders.length} caption="Awaiting fulfillment" trend="Track orders" /><StatCard icon="file" tone="blue" label="Prescriptions" value={prescriptions.length} caption="In your care records" trend="View prescriptions" /></div>
    <div className="dashboard-columns"><section className="panel appointments-panel"><div className="panel-heading"><div><h3>Upcoming appointments</h3><p>Your next visits with care</p></div></div>{next ? <div className="next-appointment-card"><div className="appointment-date"><span>{new Date(`${next.appointment_date}T12:00:00`).toLocaleDateString("en-US", { month: "short" }).toUpperCase()}</span><strong>{new Date(`${next.appointment_date}T12:00:00`).getDate()}</strong><span>{new Date(`${next.appointment_date}T12:00:00`).toLocaleDateString("en-US", { weekday: "short" }).toUpperCase()}</span></div><div className={`doctor-avatar avatar-${colors[next.doctor % colors.length]}`}>{initials(next.doctor_name)}</div><div className="appointment-info"><strong>{next.doctor_name}</strong><span>{next.specialization}</span><div className="appointment-meta"><span><Icon name="clock" size={14} /> {prettyTime(next.appointment_time)}</span><Status status={next.status} /></div></div><button className="icon-button appointment-arrow" onClick={() => goTo("My Appointments")} aria-label="View all appointments"><Icon name="arrow" size={18} /></button></div> : <EmptyState title="No upcoming appointments" button="Book an appointment" onClick={() => goTo("Book Appointment")} />}<div className="panel-bottom-link"><button className="text-button" onClick={() => goTo("My Appointments")}>View all appointments <Icon name="arrow" size={15} /></button></div></section>
      <section className="panel medication-panel"><div className="panel-heading"><div><h3>Today’s medications</h3><p>Your daily wellness routine</p></div><button className="text-button" onClick={() => goTo("Medicine Management")}>See all</button></div><div className="medication-list">{medicines.slice(0, 3).map((schedule) => <div className="medication-row" key={schedule.id}><div className="medicine-icon medicine-blue"><Icon name="pill" size={17} /></div><div className="medicine-details"><strong>{schedule.medicine_name}</strong><span>{schedule.dosage}</span></div><div className="medicine-time">{(schedule.reminder_times || []).map(prettyTime).join(", ")}<span>Daily schedule</span></div></div>)}{!medicines.length && <EmptyState title="No medications added yet" button="Add medication" onClick={() => goTo("Medicine Management")} />}</div><button className="reminder-banner" onClick={() => goTo("Medicine Reminder")}><span className="reminder-bell"><Icon name="bell" size={17} /></span><span><strong>Stay on schedule</strong><small>See your medicine reminders</small></span><Icon name="arrow" size={16} /></button></section></div>
    <section className="quick-actions"><div><h3>What would you like to do?</h3><p>Your care, made simple.</p></div><button onClick={() => goTo("Book Appointment")}><span className="quick-icon quick-blue"><Icon name="calendar" /></span><span><strong>Book a visit</strong><small>Find the right specialist</small></span><Icon name="arrow" size={16} /></button><button onClick={() => setModal("medicine")}><span className="quick-icon quick-purple"><Icon name="plus" /></span><span><strong>Add medication</strong><small>Update your routine</small></span><Icon name="arrow" size={16} /></button><button onClick={() => goTo("My Prescriptions")}><span className="quick-icon quick-green"><Icon name="file" /></span><span><strong>View prescriptions</strong><small>Your treatment history</small></span><Icon name="arrow" size={16} /></button></section>
    <div className="dashboard-recent-grid">
      <section className="panel dashboard-recent-panel">
        <div className="panel-heading"><div><h3>Recent prescriptions</h3><p>Your latest treatment records</p></div><button className="text-button" onClick={() => goTo("My Prescriptions")}>View all</button></div>
        {recentPrescriptions.length ? recentPrescriptions.map((prescription) => <div className="dashboard-recent-row" key={prescription.id}>
          <span className="dashboard-recent-icon"><Icon name="file" size={16} /></span>
          <div><strong>{prescription.diagnosis || "Prescription"}</strong><small>{prescription.doctor_name || "Care team"} · {prettyDate(prescription.prescribed_on)}</small></div>
        </div>) : <EmptyState title="No prescriptions yet" description="Your doctor-issued prescriptions will appear here." />}
      </section>
      <section className="panel dashboard-recent-panel">
        <div className="panel-heading"><div><h3>Recent notifications</h3><p>Important updates for your care</p></div><button className="text-button" onClick={() => goTo("Notifications")}>View all</button></div>
        {recentNotifications.length ? recentNotifications.map((notification) => <div className="dashboard-recent-row" key={notification.id}>
          <span className="dashboard-recent-icon"><Icon name="bell" size={16} /></span>
          <div><strong>{notification.title}</strong><small>{notification.message}</small></div>
        </div>) : <EmptyState title="You're all caught up" description="New care updates will appear here." />}
      </section>
    </div>
  </>;
}

function StatCard({ icon, tone, label, value, caption, trend }) {
  return <div className="stat-card"><div className={`stat-icon stat-${tone}`}><Icon name={icon} size={19} /></div><span className="stat-label">{label}</span><div className="stat-value">{String(value).padStart(2, "0")}</div><div className="stat-foot"><span>{caption}</span><span className="stat-trend">{trend}</span></div></div>;
}

function DoctorList({ doctors, search, setBooking, goTo, onDetails }) {
  const [specialty, setSpecialty] = useState("All specialties");
  const specialties = [...new Set(doctors.map((doctor) => doctor.specialization))].sort();
  const filtered = doctors.filter((doctor) => (specialty === "All specialties" || doctor.specialization === specialty) && `${doctor.name} ${doctor.specialization}`.toLowerCase().includes(search.toLowerCase()));
  return <><PageHeading eyebrow="YOUR CARE TEAM" title="Find your doctor" description="Meet the people who are here to help you feel your best." /><div className="filter-toolbar"><label className="select-wrap"><span>Specialty</span><select value={specialty} onChange={(event) => setSpecialty(event.target.value)}><option>All specialties</option>{specialties.map((item) => <option key={item}>{item}</option>)}</select></label><span className="result-count">{filtered.length} specialists</span></div><div className="doctor-grid">{filtered.map((doctor, index) => <article className="doctor-card" key={doctor.id}><div className="doctor-card-top"><div className={`doctor-avatar large avatar-${colors[index % colors.length]}`}>{initials(doctor.name)}</div><span className="rating"><strong>{doctor.experience_years || 0} yrs</strong></span></div><h3>{doctor.name}</h3><span className="doctor-specialty">{doctor.specialization}</span><div className="doctor-experience">{doctor.qualifications || "Qualified specialist"}</div><div className="doctor-availability"><span className="online-dot" /> {doctor.available_days?.length ? doctor.available_days.join(", ") : "Consultation fee"} <strong>{doctor.available_days?.length ? (doctor.available_hours || []).join(", ") : doctor.consultation_fee ? `$${doctor.consultation_fee}` : "Contact clinic"}</strong></div><button className="btn btn-outline full-button" onClick={() => onDetails(doctor)}>Doctor details <Icon name="arrow" size={15} /></button><button className="text-button doctor-book-link" onClick={() => { setBooking((current) => ({ ...current, doctor: String(doctor.id) })); goTo("Book Appointment"); }}>Book appointment</button></article>)}{!filtered.length && <div className="panel empty-reminders"><EmptyState title="No doctors match your search" description={doctors.length ? "Try a different name or specialty." : "The clinic has not added doctors yet."} /></div>}</div></>;
}

function DoctorDetails({ doctor, setBooking, goTo }) {
  if (!doctor) return <UnavailablePage eyebrow="DOCTOR PROFILE" title="Doctor details" description="Choose a doctor from Find Doctors to see their profile." feature="Doctor profile" />;
  return <><PageHeading eyebrow="DOCTOR PROFILE" title={doctor.name} description={doctor.specialization}><button className="btn btn-primary" onClick={() => { setBooking((current) => ({ ...current, doctor: String(doctor.id) })); goTo("Book Appointment"); }}>Book appointment</button></PageHeading><div className="doctor-detail-layout"><section className="panel doctor-detail-card"><div className="doctor-detail-head"><div className="doctor-avatar large avatar-lavender">{initials(doctor.name)}</div><div><h2>{doctor.name}</h2><span className="doctor-specialty">{doctor.specialization}</span></div></div><h3>About</h3><p>{doctor.bio || "A profile biography has not been added yet."}</p><div className="detail-facts"><div><span>QUALIFICATION</span><strong>{doctor.qualifications || "Not provided"}</strong></div><div><span>EXPERIENCE</span><strong>{doctor.experience_years || 0} years</strong></div><div><span>CONSULTATION FEE</span><strong>{doctor.consultation_fee ? `$${doctor.consultation_fee}` : "Contact clinic"}</strong></div><div><span>AVAILABILITY</span><strong>{doctor.available_days?.length ? doctor.available_days.join(", ") : "Contact clinic"}</strong></div></div></section><aside className="panel booking-aside"><div className="booking-aside-icon"><Icon name="calendar" size={22} /></div><h3>Plan a visit</h3><p>Available hours: {(doctor.available_hours || []).join(", ") || "Contact the clinic for current hours."}</p><button className="btn btn-primary full-button" onClick={() => { setBooking((current) => ({ ...current, doctor: String(doctor.id) })); goTo("Book Appointment"); }}>Choose appointment time</button></aside></div></>;
}

function BookAppointment({ doctors, appointments, booking, setBooking, onSubmit }) {
  return <><PageHeading eyebrow="SCHEDULE YOUR CARE" title="Book an appointment" description="Choose a doctor and find a time that works for you." /><div className="booking-layout"><div className="panel booking-main"><form className="form-fields booking-fields" onSubmit={onSubmit}><label className="field"><span>Doctor</span><select required value={booking.doctor} onChange={(event) => setBooking({ ...booking, doctor: event.target.value, time: "" })}><option value="">Select a doctor</option>{doctors.map((doctor) => <option key={doctor.id} value={doctor.id}>{doctor.name} · {doctor.specialization}</option>)}</select></label><div className="field-grid"><label className="field"><span>Appointment date</span><input type="date" required min={new Date().toISOString().slice(0, 10)} value={booking.date} onChange={(event) => setBooking({ ...booking, date: event.target.value, time: "" })} /></label><label className="field"><span>Available time</span><AvailableTimeSelect doctors={doctors} appointments={appointments} booking={booking} setBooking={setBooking} /></label></div><label className="field"><span>Reason for visit</span><input maxLength="240" placeholder="Briefly describe the reason for your visit" value={booking.reason} onChange={(event) => setBooking({ ...booking, reason: event.target.value })} /></label><label className="field"><span>Additional notes</span><textarea rows="3" placeholder="Anything else your doctor should know?" value={booking.notes} onChange={(event) => setBooking({ ...booking, notes: event.target.value })} /></label><button className="btn btn-primary submit-button" type="submit">Request appointment <Icon name="arrow" size={16} /></button></form></div><aside className="panel booking-aside"><div className="booking-aside-icon"><Icon name="calendar" size={22} /></div><h3>A good place to start.</h3><p>Every appointment is a chance to take a positive step in your health journey.</p><div className="aside-note"><Icon name="check" size={17} /><span>Your request will be reviewed by the clinic</span></div><div className="aside-note"><Icon name="check" size={17} /><span>You can reschedule or cancel later</span></div></aside></div></>;
}

function BookingForm({ doctors, appointments, booking, setBooking, onSubmit, reschedule, appointmentId }) {
  return <form className="modal-form" onSubmit={onSubmit}><label className="field"><span>Doctor</span><select required value={booking.doctor} disabled={reschedule} onChange={(event) => setBooking({ ...booking, doctor: event.target.value, time: "" })}>{doctors.map((doctor) => <option key={doctor.id} value={doctor.id}>{doctor.name} · {doctor.specialization}</option>)}</select></label><div className="field-grid"><label className="field"><span>Date</span><input type="date" required min={new Date().toISOString().slice(0, 10)} value={booking.date} onChange={(event) => setBooking({ ...booking, date: event.target.value, time: "" })} /></label><label className="field"><span>Time</span><AvailableTimeSelect doctors={doctors} appointments={appointments} booking={booking} setBooking={setBooking} appointmentId={appointmentId} /></label></div><label className="field"><span>Reason</span><input value={booking.reason} onChange={(event) => setBooking({ ...booking, reason: event.target.value })} /></label><label className="field"><span>Notes</span><textarea rows="3" value={booking.notes} onChange={(event) => setBooking({ ...booking, notes: event.target.value })} /></label><button className="btn btn-primary submit-button" type="submit">{reschedule ? "Save new appointment time" : "Confirm appointment"} <Icon name="arrow" size={16} /></button></form>;
}

function AvailableTimeSelect({ doctors, appointments, booking, setBooking, appointmentId }) {
  const doctor = doctors.find((item) => String(item.id) === String(booking.doctor));
  const offeredTimes = doctor?.available_hours?.length
    ? doctor.available_hours.map((time) => time24(time) || time).filter(Boolean)
    : ["09:00", "10:30", "11:30", "13:15", "14:00", "15:30"];
  const bookedTimes = new Set(appointments.filter((item) => item.id !== appointmentId && String(item.doctor) === String(booking.doctor) && item.appointment_date === booking.date && ["pending", "confirmed"].includes(item.status)).map((item) => time24(item.appointment_time)));
  const times = offeredTimes.filter((time) => !bookedTimes.has(time));
  return <select required disabled={!doctor || !booking.date || !times.length} value={time24(booking.time)} onChange={(event) => setBooking({ ...booking, time: event.target.value })}><option value="">{!doctor ? "Choose a doctor first" : !booking.date ? "Choose a date first" : times.length ? "Select an available time" : "No available times"}</option>{times.map((time) => <option key={time} value={time}>{prettyTime(time)}</option>)}</select>;
}

function Appointments({ appointments, onCancel, onReschedule, goTo }) {
  const [tab, setTab] = useState("upcoming");
  const upcoming = appointments.filter(isFutureAppointment);
  const previous = appointments.filter((appointment) => !isFutureAppointment(appointment));
  const shown = tab === "upcoming" ? upcoming : previous;
  return <><PageHeading eyebrow="YOUR CARE, ON YOUR TIME" title="My appointments" description="Keep track of your upcoming visits and past care."><button className="btn btn-primary" onClick={() => goTo("Book Appointment")}><Icon name="plus" size={17} /> Book appointment</button></PageHeading><div className="appointment-tabs" role="tablist" aria-label="Appointment list"><button type="button" role="tab" aria-selected={tab === "upcoming"} className={tab === "upcoming" ? "selected" : ""} onClick={() => setTab("upcoming")}>Upcoming <span>{upcoming.length}</span></button><button type="button" role="tab" aria-selected={tab === "previous"} className={tab === "previous" ? "selected" : ""} onClick={() => setTab("previous")}>Previous <span>{previous.length}</span></button></div><div className="appointments-list-panel panel"><div className="list-panel-heading"><div><h3>{tab === "upcoming" ? "Upcoming visits" : "Previous visits"}</h3><p>{shown.length} {shown.length === 1 ? "appointment" : "appointments"}</p></div><span className="soft-badge">{tab === "upcoming" ? "UPCOMING" : "PAST & CANCELLED"}</span></div>{shown.length ? shown.map((appointment, index) => <div className="appointment-list-row" key={appointment.id}><div className={`doctor-avatar avatar-${colors[index % colors.length]}`}>{initials(appointment.doctor_name)}</div><div className="appointment-row-main"><strong>{appointment.doctor_name}</strong><span>{appointment.specialization}</span></div><div className="appointment-row-detail"><small>DATE & TIME</small><span>{prettyDate(appointment.appointment_date)} · {prettyTime(appointment.appointment_time)}</span>{appointment.reason && <small>{appointment.reason}</small>}</div><Status status={appointment.status} />{tab === "upcoming" && <div className="row-actions"><button className="text-button" onClick={() => onReschedule(appointment)}>Reschedule</button><button className="cancel-button" onClick={() => onCancel(appointment)}>Cancel</button></div>}</div>) : <EmptyState title={tab === "upcoming" ? "No upcoming appointments" : "No previous appointments"} description={tab === "upcoming" ? "When you book a visit, it will show up here." : "Completed or cancelled visits will appear here."} button={tab === "upcoming" ? "Book an appointment" : undefined} onClick={() => goTo("Book Appointment")} />}</div></>;
}

function Status({ status }) {
  const label = status ? status[0].toUpperCase() + status.slice(1) : "Unknown";
  return <span className={`status-pill status-${status}`}><i /> {label}</span>;
}

function MedicineShop({ medicines, paymentMethods, search, orderItems, profile, user, loading, onRefreshCatalog, onAddMedicine, onQuantityChange, onRemoveMedicine, onSubmit, onDetails, goTo }) {
  const [selectedPaymentMethodId, setSelectedPaymentMethodId] = useState("");
  const filtered = medicines.filter((medicine) => `${medicine.name} ${medicine.generic_name} ${medicine.category} ${medicine.strength}`.toLowerCase().includes(search.toLowerCase()));
  const total = orderItems.reduce((sum, item) => sum + Number(item.medicine.price) * item.quantity, 0);
  useEffect(() => {
    if (!paymentMethods.length) return;
    setSelectedPaymentMethodId((current) => (
      paymentMethods.some((method) => String(method.id) === current)
        ? current
        : String(paymentMethods.find((method) => method.checkout_available)?.id || "")
    ));
  }, [paymentMethods]);
  const handleSubmit = (event) => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    onSubmit({
      delivery_address: fields.delivery_address,
      contact_phone: fields.contact_phone,
      payment_method_id: Number(selectedPaymentMethodId),
      items: orderItems.map((item) => ({ medicine: item.medicine.id, quantity: item.quantity })),
    });
  };

  return <>
    <PageHeading eyebrow="MEDICINE CATALOG" title="Medicine shop" description="Browse the clinic catalog, add available medicines to your order, and check out here."><button className="btn btn-outline" type="button" onClick={onRefreshCatalog} disabled={loading}>{loading ? "Refreshing…" : "Refresh catalog"}</button></PageHeading>
    <div className="integration-notice"><Icon name="file" size={18} /><span>Online payments use secure hosted checkout. Card details are handled by the payment provider and are never stored here; consult a pharmacist or clinician about medicine suitability.</span></div>
    <div id="medicine-shop-catalog" className="shop-grid">{filtered.map((medicine) => {
      const expired = medicine.expiry_date && medicine.expiry_date <= localDate();
      const available = medicine.is_available && medicine.price != null && medicine.stock_quantity > 0 && !expired;
      const cartItem = orderItems.find((item) => item.medicine.id === medicine.id);
      const stockLimitReached = cartItem?.quantity >= medicine.stock_quantity;
      const orderButtonLabel = !medicine.is_available
        ? "Unavailable"
        : expired
        ? "Expired"
        : medicine.stock_quantity < 1
          ? "Out of stock"
          : medicine.price == null
            ? "Price required"
            : user
              ? (stockLimitReached ? "Stock limit reached" : cartItem ? "Add another" : "Add to order")
              : "Sign in to order";
      return <article className="panel shop-card medicine-product-card" key={medicine.id}>
        <div className="shop-card-top">
          <span className="shop-card-mark">{medicine.image ? <img src={medicine.image} alt="" loading="lazy" /> : <Icon name="pill" size={19} />}</span>
          <span className="shop-card-category">{medicine.category}</span>
          <span className={`shop-stock ${available ? "" : "out-of-stock"}`}>{!medicine.is_available ? "Unavailable" : expired ? "Expired" : medicine.stock_quantity > 0 ? `${medicine.stock_quantity} in stock` : "Stock unavailable"}</span>
        </div>
        <h3>{medicine.name}</h3>
        <p>{medicine.description || medicine.generic_name || medicine.strength || medicine.category}</p>
        <div className="shop-card-price"><span>Catalog price</span><strong>{medicine.price == null ? "Not configured" : medicine.price}</strong></div>
        <div className="shop-card-actions">
          <button className="btn btn-outline" onClick={() => onDetails(medicine)}>Details</button>
          <button className="btn btn-primary" disabled={!available || (user && stockLimitReached)} onClick={() => user ? onAddMedicine(medicine) : goTo("Login")}>
            {orderButtonLabel}
          </button>
        </div>
      </article>;
      })}{!filtered.length && <div className="panel shop-empty"><EmptyState title={loading ? "Loading medicine catalog" : medicines.length ? "No medicines match your search" : "No catalog medicines available"} description={loading ? "Fetching the latest available medicines." : medicines.length ? "Try another medicine name." : "The clinic has not published a public medicine catalog yet."} /></div>}</div>
    <section className="panel new-order-form new-order-panel">
      <div className="section-title-row"><div><h2>Your order</h2><p>Review your items and enter delivery details to place the order.</p></div><span className="table-count">{orderItems.length} medicine{orderItems.length === 1 ? "" : "s"}</span></div>
      {orderItems.length ? <form onSubmit={handleSubmit}>
        <div className="new-order-lines">{orderItems.map((item) => <div className="new-order-line" key={item.medicine.id}>
          <div className="medicine-table-name"><strong>{item.medicine.name}</strong><span>{item.medicine.generic_name || item.medicine.strength || item.medicine.category} · {item.medicine.price} each</span></div>
          <label className="order-quantity"><span>Quantity</span><input type="number" min="1" max={item.medicine.stock_quantity} value={item.quantity} onChange={(event) => onQuantityChange(item.medicine.id, Number(event.target.value))} aria-label={`Quantity of ${item.medicine.name}`} /></label>
          <strong className="order-price">{(Number(item.medicine.price) * item.quantity).toFixed(2)}</strong>
          <button className="cancel-button" type="button" onClick={() => onRemoveMedicine(item.medicine.id)}>Remove</button>
        </div>)}</div>
        <div className="field-grid">
          <label className="field"><span>Delivery address</span><textarea name="delivery_address" rows="3" required defaultValue={profile.address || ""} /></label>
          <label className="field"><span>Contact phone</span><input name="contact_phone" required defaultValue={profile.phone || ""} /></label>
        </div>
        <div className="order-payment-card">
          <div className="order-payment-heading"><span className="order-payment-mark"><Icon name="file" size={18} /></span><div><h3>Payment method</h3><p>Select an enabled payment option for this order.</p></div></div>
          <label className="field"><span>Choose payment method</span><select required value={selectedPaymentMethodId} onChange={(event) => setSelectedPaymentMethodId(event.target.value)}><option value="" disabled>{paymentMethods.length ? "Choose a payment method" : "Loading payment methods…"}</option>{paymentMethods.map((method) => <option key={method.id} value={method.id} disabled={!method.checkout_available}>{method.name}{method.checkout_available ? "" : " — temporarily unavailable"}</option>)}</select></label>
          {paymentMethods.find((method) => String(method.id) === selectedPaymentMethodId)?.description && <p className="order-payment-note">{paymentMethods.find((method) => String(method.id) === selectedPaymentMethodId).description}</p>}
          <div className="order-payment-row"><span>Items ({orderItems.reduce((sum, item) => sum + item.quantity, 0)})</span><strong>{total.toFixed(2)}</strong></div>
          <div className="order-payment-row order-payment-total"><span>Order total</span><strong>{total.toFixed(2)}</strong></div>
          <p className="order-payment-note">Card numbers and security codes are processed only by the payment provider and are never stored by this website.</p>
          <div className="new-order-actions"><button className="btn btn-primary" type="submit" disabled={loading || !user || !selectedPaymentMethodId}>Place order &amp; pay</button></div>
        </div>
      </form> : <p className="admin-empty">Add an in-stock medicine above to start your order.</p>}
    </section>
  </>;
}

function MedicineDetails({ medicine, goTo }) {
  if (!medicine) return <UnavailablePage eyebrow="MEDICINE CATALOG" title="Medicine details" description="Select a medicine from the shop to view its information." feature="Medicine information" />;
  const expired = medicine.expiry_date && medicine.expiry_date <= localDate();
  const availability = !medicine.is_available
    ? "Unavailable"
    : expired
      ? "Expired"
      : medicine.stock_quantity > 0
        ? `${medicine.stock_quantity} in stock`
        : "Out of stock";
  return <><PageHeading eyebrow="MEDICINE INFORMATION" title={medicine.name} description={medicine.generic_name || medicine.strength || medicine.category} /><div className="panel medicine-detail-card"><div className="medicine-icon medicine-blue">{medicine.image ? <img src={medicine.image} alt={`${medicine.name} product`} /> : <Icon name="pill" size={24} />}</div><div className="detail-facts"><div><span>TYPE</span><strong>{medicine.category}</strong></div><div><span>STRENGTH</span><strong>{medicine.strength || "Not specified"}</strong></div><div><span>AVAILABILITY</span><strong>{availability}</strong></div><div><span>PRICE</span><strong>{medicine.price == null ? "Not configured" : medicine.price}</strong></div></div><h3>Information</h3><p>{medicine.description || "No additional product information has been provided."}</p><div className="integration-notice"><Icon name="file" size={18} /><span>Orders reserve available stock. A qualified care professional or pharmacist should advise whether a medicine is appropriate for you.</span></div><div className="home-hero-actions"><button className="btn btn-outline" onClick={() => goTo("Medicine Shop")}>Back to medicine shop</button></div></div></>;
}

const ORDER_PROGRESS_STAGES = [
  { status: "pending", label: "Order Placed" },
  { status: "approved", label: "Order Confirmed" },
  { status: "processing", label: "Processing" },
  { status: "shipped", label: "Shipped" },
  { status: "out_for_delivery", label: "Out for Delivery" },
  { status: "delivered", label: "Delivered" },
];

const ORDER_STATUS_LABELS = {
  pending: "Order Placed",
  approved: "Order Confirmed",
  processing: "Processing",
  shipped: "Shipped",
  out_for_delivery: "Out for Delivery",
  delivered: "Delivered",
  rejected: "Rejected",
  cancelled: "Cancelled",
};

function PatientOrders({ orders, payments, onCancel, onInvoice, onPay, goTo }) {
  const [trackingOrderId, setTrackingOrderId] = useState(null);
  return <>
    <PageHeading eyebrow="ORDER TRACKING" title="My orders" description="View your medicines, payment, delivery progress, and order actions.">
      <button className="btn btn-primary" onClick={() => goTo("Medicine Shop")}><Icon name="pill" size={17} /> Shop medicines</button>
    </PageHeading>
    <div className="orders-list">{orders.map((order) => {
      const payment = payments.find((item) => item.order === order.id);
      const canCancel = ["pending", "approved", "processing"].includes(order.status);
      const isTerminal = ["rejected", "cancelled"].includes(order.status);
      const activeStage = ORDER_PROGRESS_STAGES.findIndex((stage) => stage.status === order.status);
      const isTrackingOpen = trackingOrderId === order.id;
      return <article className="panel patient-order-card" key={order.id}>
        <div className="patient-order-heading">
          <div><h3>Order #{order.id}</h3><span>Placed {new Date(order.created_at).toLocaleString()}</span></div>
          <span className={`status-pill status-${order.status}`}><i />{ORDER_STATUS_LABELS[order.status] || order.status}</span>
        </div>
        <section className="patient-order-section" aria-label={`Medicines in order ${order.id}`}>
          <h4>Ordered medicines</h4>
          <div className="patient-order-items">{order.items?.map((item) => (
            <p key={item.id}><span>{item.medicine_name} × {item.quantity}</span><strong>{(Number(item.unit_price) * Number(item.quantity)).toFixed(2)}</strong></p>
          ))}</div>
          <div className="patient-order-summary"><span>Order total</span><strong>{order.total_amount}</strong></div>
        </section>
        <div className="patient-order-payment">
          <div><span>Payment · {payment?.payment_method_name || "Method not recorded"}</span><strong className={`payment-status payment-${payment?.status || "unrecorded"}`}>{payment?.status || "Not recorded"}</strong></div>
          <strong>{payment?.amount ?? order.total_amount}</strong>
          <small>{payment?.transaction_id ? `Transaction ${payment.transaction_id}` : payment?.payment_date ? `Paid ${new Date(payment.payment_date).toLocaleString()}` : "Payment has not been confirmed."}</small>
          {payment?.status === "pending" && payment.payment_method_provider === "razorpay" && payment.checkout_available && <button className="text-button" onClick={() => onPay(payment, order.id)}>Continue to payment</button>}
        </div>
        <div className="patient-order-actions">
          <button
            className="text-button"
            type="button"
            aria-expanded={isTrackingOpen}
            aria-controls={`order-tracking-${order.id}`}
            onClick={() => setTrackingOrderId(isTrackingOpen ? null : order.id)}
          >{isTrackingOpen ? "Hide tracking" : "Track order"}</button>
          <span>{order.tracking_number ? `Tracking number: ${order.tracking_number}` : "Tracking number not assigned yet"}</span>
          <button className="text-button" type="button" onClick={() => onInvoice(order, payment)}><Icon name="file" size={14} /> Download invoice</button>
          {canCancel && <button className="cancel-button" type="button" onClick={() => onCancel(order)}>Cancel order</button>}
        </div>
        {isTrackingOpen && <div className="patient-order-tracking" id={`order-tracking-${order.id}`} aria-live="polite">
          <h4>Order progress</h4>
          {isTerminal
            ? <p className="order-tracking-terminal">This order was {order.status === "rejected" ? "rejected" : "cancelled"} and will not progress through delivery.</p>
            : <ol className="order-tracking-timeline">{ORDER_PROGRESS_STAGES.map((stage, index) => {
              const stageClass = index < activeStage ? "complete" : index === activeStage ? "current" : "upcoming";
              return <li className={`order-tracking-step ${stageClass}`} key={stage.status}>
                <span className="order-tracking-marker" aria-hidden="true">{index < activeStage ? "✓" : index + 1}</span>
                <span className="order-tracking-label">{stage.label}{index === activeStage && <small>Current status</small>}</span>
              </li>;
            })}</ol>}
          <p className="order-tracking-updated">Last updated {new Date(order.updated_at || order.created_at).toLocaleString()}</p>
        </div>}
      </article>;
    })}
    {!orders.length && <div className="panel shop-empty"><EmptyState title="No orders yet" description="Orders you place from the medicine catalog will appear here." button="Browse medicine shop" onClick={() => goTo("Medicine Shop")} /></div>}
    </div>
  </>;
}

function PatientPayments({ payments }) {
  return <><PageHeading eyebrow="PAYMENTS" title="Payment history" description="Review payment method, transaction reference, status, and payment date." /><div className="panel admin-table-wrap"><table className="admin-table"><thead><tr><th>Transaction</th><th>Order</th><th>Amount</th><th>Method / reference</th><th>Status</th><th>Date</th></tr></thead><tbody>{payments.map((payment) => <tr key={payment.id}><td>{payment.transaction_id || `#${payment.id}`}</td><td>#{payment.order}</td><td>{payment.amount}</td><td>{payment.payment_method_name || payment.payment_method || "Not specified"}<small>{payment.transaction_id || payment.provider_reference || "No transaction yet"}</small></td><td><span className={`admin-status status-${payment.status}`}>{payment.status}</span></td><td>{payment.payment_date ? new Date(payment.payment_date).toLocaleString() : new Date(payment.created_at).toLocaleDateString()}</td></tr>)}</tbody></table>{!payments.length && <div className="admin-empty">No payment entries.</div>}</div></>;
}

function UnavailablePage({ eyebrow, title, description, feature }) {
  return <><PageHeading eyebrow={eyebrow} title={title} description={description} /><div className="panel unavailable-card"><span className="booking-aside-icon"><Icon name="file" size={22} /></span><h2>{feature} is not connected yet</h2><p>The frontend is ready for this section, but the backend does not currently provide this service. No sample transactions or records are shown.</p></div></>;
}

function PrescriptionUpload({ file, onFile }) {
  return <><PageHeading eyebrow="SHARE WITH YOUR CARE TEAM" title="Upload prescription" description="Select an image or PDF prescription file." /><div className="panel upload-panel"><label className="field"><span>Prescription file (image or PDF)</span><input type="file" accept="image/*,.pdf,application/pdf" onChange={(event) => onFile(event.target.files?.[0] || null)} /></label>{file && <div className="selected-file"><Icon name="file" size={18} /><span>{file.name} · {(file.size / 1024 / 1024).toFixed(2)} MB</span><button className="cancel-button" onClick={() => onFile(null)}>Remove</button></div>}<div className="integration-notice"><Icon name="file" size={18} /><span>Your file stays in this browser selection and has not been uploaded. Secure prescription-upload storage is not configured.</span></div><button className="btn btn-primary" disabled>Upload unavailable</button></div></>;
}

function MedicalChat({ messages, setMessages, value, setValue, goTo }) {
  const send = (event) => {
    event.preventDefault();
    const text = value.trim();
    if (!text) return;
    setMessages((current) => [...current,
      { role: "you", text },
      { role: "assistant", text: "The AI assistant is not connected yet, so I cannot answer health questions. Please contact your care team. For a possible emergency, contact your local emergency service." },
    ]);
    setValue("");
  };

  return <section className="chat-page" aria-labelledby="chat-page-title">
    <header className="chat-page-header">
      <div className="chat-page-brand">
        <span className="chat-page-icon"><Icon name="users" size={25} /></span>
        <div>
          <div className="chat-eyebrow">CAREFLOW HEALTH ASSISTANT</div>
          <h1 id="chat-page-title">How can we help you today?</h1>
          <p>Ask a question or get in touch with your care team.</p>
        </div>
      </div>
      <div className="chat-header-actions">
        <span className="chat-status"><i /> PREVIEW · AI OFFLINE</span>
        <button className="btn btn-primary" type="button" onClick={() => goTo("Contact Us")}>Contact care team</button>
      </div>
    </header>
    <div className="chat-panel">
      <div className="chat-panel-header">
        <span className="chat-agent-icon"><Icon name="users" size={19} /></span>
        <div><strong>Careflow assistant</strong><span>Chat preview</span></div>
      </div>
      <div className="chat-notice" role="status">AI responses are not enabled. This preview cannot provide medical advice or monitor emergencies.</div>
      <div className="chat-messages" aria-live="polite">
        {messages.length
          ? messages.map((message, index) => <div key={index} className={`chat-message chat-${message.role}`}><strong>{message.role === "you" ? "You" : "Careflow"}</strong><p>{message.text}</p></div>)
          : <div className="chat-welcome"><strong>Welcome to Careflow</strong><p>This chat is a preview and cannot answer questions yet. Our care team can help with health concerns.</p></div>}
      </div>
      <form className="chat-form" onSubmit={send}>
        <label className="field"><span className="sr-only">Your message</span><input value={value} onChange={(event) => setValue(event.target.value)} placeholder="Type a message..." maxLength="1000" /></label>
        <button className="btn btn-primary" type="submit" disabled={!value.trim()}>Send <Icon name="arrow" size={15} /></button>
      </form>
      <p className="chat-footnote">For urgent concerns, contact your local emergency service.</p>
    </div>
  </section>;
}

function VideoConsultation({ appointments }) {
  const upcoming = appointments.filter(isFutureAppointment);
  return <><PageHeading eyebrow="VIRTUAL CARE" title="Video consultation" description="Review upcoming online visits and join when the clinic opens the session." /><div className="video-layout">{upcoming.length ? upcoming.map((appointment) => <article className="panel video-card" key={appointment.id}><div className="video-preview"><div className="video-preview-mark"><Icon name="phone" size={28} /></div><span>{appointment.status}</span></div><div className="video-card-body"><h3>{appointment.doctor_name}</h3><p>{prettyDate(appointment.appointment_date)} · {prettyTime(appointment.appointment_time)}</p><div className="integration-notice"><Icon name="file" size={17} /><span>Video-room access is not connected. The clinic must enable a secure consultation provider before a session can join.</span></div><button className="btn btn-outline full-button" disabled>Join consultation unavailable</button></div></article>) : <div className="panel shop-empty"><EmptyState title="No upcoming video visits" description="Book an appointment with a doctor to see it here." /></div>}</div></>;
}

function AppointmentReminders({ appointments }) {
  const upcoming = appointments.filter(isFutureAppointment);
  return <><PageHeading eyebrow="REMINDERS" title="Appointment reminders" description="Keep track of your upcoming visits." /><div className="reminder-grid">{upcoming.length ? upcoming.map((appointment) => <article className="panel reminder-setting-card" key={appointment.id}><span className="stat-icon stat-blue"><Icon name="calendar" size={20} /></span><div><h3>{appointment.doctor_name}</h3><p>{prettyDate(appointment.appointment_date)} · {prettyTime(appointment.appointment_time)}</p></div><button className="btn btn-outline" onClick={() => window.Notification && Notification.requestPermission()}>Enable notification</button></article>) : <div className="panel shop-empty"><EmptyState title="No appointments to remind you about" description="Upcoming confirmed or pending appointments will appear here." /></div>}</div></>;
}

function HealthCheckupReminders({ reminders, setReminders }) {
  const addReminder = (event) => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setReminders((current) => [...current, { id: Date.now(), title: fields.title, date: fields.date, frequency: fields.frequency }]);
    event.currentTarget.reset();
  };
  const removeReminder = (id) => setReminders((current) => current.filter((item) => item.id !== id));
  return <><PageHeading eyebrow="PREVENTIVE CARE" title="Health checkup reminders" description="Plan routine checks and follow-up examinations." /><form className="panel reminder-form" onSubmit={addReminder}><div className="field-grid"><label className="field"><span>Checkup name</span><input name="title" required placeholder="e.g. Annual blood test" /></label><label className="field"><span>Reminder date</span><input type="date" name="date" required /></label></div><label className="field"><span>Frequency</span><select name="frequency"><option>One time</option><option>Monthly</option><option>Every 3 months</option><option>Every 6 months</option><option>Yearly</option></select></label><button className="btn btn-primary">Add reminder</button></form><div className="reminder-grid">{reminders.map((reminder) => <article className="panel reminder-setting-card" key={reminder.id}><span className="stat-icon stat-green"><Icon name="check" size={20} /></span><div><h3>{reminder.title}</h3><p>{prettyDate(reminder.date)} · {reminder.frequency}</p></div><button className="icon-button delete-button" aria-label={`Remove ${reminder.title}`} onClick={() => removeReminder(reminder.id)}><Icon name="close" size={17} /></button></article>)}</div></>;
}

function FamilyMembers({ members, setMembers }) {
  const addMember = (event) => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setMembers((current) => [...current, { id: Date.now(), name: fields.name, relationship: fields.relationship, phone: fields.phone }]);
    event.currentTarget.reset();
  };
  return <><PageHeading eyebrow="MY FAMILY" title="Family members" description="Save family profiles for faster coordination and care planning." /><form className="panel family-form" onSubmit={addMember}><div className="field-grid"><label className="field"><span>Full name</span><input name="name" required /></label><label className="field"><span>Relationship</span><select name="relationship" required><option>Spouse</option><option>Child</option><option>Parent</option><option>Sibling</option><option>Other</option></select></label></div><label className="field"><span>Phone number (optional)</span><input name="phone" /></label><button className="btn btn-primary">Add family member</button></form><div className="family-grid">{members.map((member) => <article className="panel family-card" key={member.id}><div className="doctor-avatar avatar-mint">{initials(member.name)}</div><div><h3>{member.name}</h3><p>{member.relationship} · {member.phone || "No phone"}</p></div><button className="icon-button delete-button" aria-label={`Remove ${member.name}`} onClick={() => setMembers((current) => current.filter((item) => item.id !== member.id))}><Icon name="close" size={17} /></button></article>)}</div></>;
}

function MedicalReports({ reports, setReports }) {
  const addReport = (event) => {
    const files = [...event.target.files];
    if (!files.length) return;
    setReports((current) => [...current, ...files.map((file) => ({ id: `${Date.now()}-${file.name}`, name: file.name, type: file.type || "document", size: file.size, date: new Date().toISOString() }))]);
  };
  return <><PageHeading eyebrow="HEALTH DOCUMENTS" title="Medical reports" description="Organize report metadata on this device." /><div className="panel upload-panel"><label className="field"><span>Upload report (PDF or image)</span><input type="file" accept=".pdf,image/*" multiple onChange={addReport} /></label><div className="integration-notice"><Icon name="file" size={18} /><span>Only file names are stored in this browser. Secure report storage is not connected, so the files are not uploaded to Careflow.</span></div></div><div className="report-grid">{reports.map((report) => <article className="panel report-card" key={report.id}><span className="prescription-symbol"><Icon name="file" size={19} /></span><div><h3>{report.name}</h3><p>{(report.size / 1024).toFixed(1)} KB · {new Date(report.date).toLocaleDateString()}</p></div><button className="icon-button delete-button" aria-label={`Remove ${report.name}`} onClick={() => setReports((current) => current.filter((item) => item.id !== report.id))}><Icon name="close" size={17} /></button></article>)}</div></>;
}

function HealthId({ profile }) {
  const id = `CF-${String(profile.id || "0000").padStart(6, "0")}`;
  return <><PageHeading eyebrow="HEALTH ID" title="Your QR health ID" description="A quick identifier for your Careflow health profile." /><section className="panel health-id-card"><div className="qr-code" aria-label={`QR identifier ${id}`}><div>{Array.from({ length: 36 }).map((_, index) => <i key={index} className={(index * 7 + index % 3) % 5 === 0 ? "qr-dark" : ""} />)}</div></div><div><h2>{profile.name || "Careflow patient"}</h2><p>Health ID: <strong>{id}</strong></p><p>{profile.email || "Email not provided"}</p><div className="integration-notice"><Icon name="file" size={18} /><span>QR display is local-only and not a verified emergency medical credential.</span></div></div></section></>;
}

function DoctorRatings({ doctors, reviews, setReviews }) {
  const submitReview = (event) => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setReviews((current) => [...current, { id: Date.now(), doctor: fields.doctor, rating: Number(fields.rating), comment: fields.comment, date: new Date().toISOString() }]);
    event.currentTarget.reset();
  };
  return <><PageHeading eyebrow="SHARE YOUR EXPERIENCE" title="Doctor ratings" description="Record your feedback for a care team member." /><form className="panel rating-form" onSubmit={submitReview}><label className="field"><span>Doctor</span><select name="doctor" required><option value="">Choose a doctor</option>{doctors.map((doctor) => <option key={doctor.id} value={doctor.name}>{doctor.name}</option>)}</select></label><label className="field"><span>Rating</span><select name="rating" required><option value="5">5 — Excellent</option><option value="4">4 — Good</option><option value="3">3 — Okay</option><option value="2">2 — Needs improvement</option><option value="1">1 — Poor</option></select></label><label className="field"><span>Comment</span><textarea name="comment" rows="4" required maxLength="1000" /></label><button className="btn btn-primary">Save rating</button></form><div className="review-grid">{reviews.map((review) => <article className="panel review-card" key={review.id}><div><h3>{review.doctor}</h3><span className="review-stars">{"★".repeat(review.rating)}{"☆".repeat(5 - review.rating)}</span></div><p>{review.comment}</p><small>{new Date(review.date).toLocaleDate()}</small></article>)}</div></>;
}

function SupportTickets({ tickets, setTickets }) {
  const createTicket = (event) => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setTickets((current) => [{ id: `CF-${String(Date.now()).slice(-6)}`, subject: fields.subject, category: fields.category, message: fields.message, status: "Open", date: new Date().toISOString() }, ...current]);
    event.currentTarget.reset();
  };
  return <><PageHeading eyebrow="CARE SUPPORT" title="Support tickets" description="Create a support request for portal or care coordination issues." /><form className="panel ticket-form" onSubmit={createTicket}><div className="field-grid"><label className="field"><span>Category</span><select name="category"><option>Appointments</option><option>Medicine orders</option><option>Account</option><option>Medical records</option><option>Other</option></select></label><label className="field"><span>Subject</span><input name="subject" required maxLength="120" /></label></div><label className="field"><span>Description</span><textarea name="message" rows="5" required maxLength="1000" /></label><button className="btn btn-primary">Create ticket</button></form><div className="ticket-list">{tickets.map((ticket) => <article className="panel ticket-card" key={ticket.id}><div><h3>{ticket.subject}</h3><span>#{ticket.id} · {ticket.category}</span></div>  <Status status={ticket.status.toLowerCase()} /><p>{ticket.message}</p><small>{new Date(ticket.date).toLocaleString()}</small></article>)}</div></>;
}

function EmergencyContacts({ contacts, setContacts }) {
  const addContact = (event) => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setContacts((current) => [...current, { id: Date.now(), name: fields.name, relationship: fields.relationship, phone: fields.phone }]);
    event.currentTarget.reset();
  };
  return <><PageHeading eyebrow="EMERGENCY DETAILS" title="Emergency contacts" description="Keep important contacts easy to find." /><div className="alert alert-error"><strong>For a medical emergency, contact your local emergency service now.</strong></div><form className="panel emergency-form" onSubmit={addContact}><div className="field-grid"><label className="field"><span>Contact name</span><input name="name" required /></label><label className="field"><span>Relationship</span><input name="relationship" required placeholder="e.g. Parent or friend" /></label></div><label className="field"><span>Phone number</span><input name="phone" type="tel" required /></label><button className="btn btn-primary">Save emergency contact</button></form><div className="family-grid">{contacts.map((contact) => <article className="panel family-card" key={contact.id}><span className="doctor-avatar avatar-peach"><Icon name="phone" size={17} /></span><div><h3>{contact.name}</h3><p>{contact.relationship} · {contact.phone}</p></div><button className="icon-button delete-button" aria-label={`Remove ${contact.name}`} onClick={() => setContacts((current) => current.filter((item) => item.id !== contact.id))}><Icon name="close" size={17} /></button></article>)}</div></>;
}

function LanguageSettings({ language, setLanguage }) {
  const options = ["English", "Spanish", "French", "Tamil", "Hindi"];
  return <><PageHeading eyebrow="REGION" title="Language & region" description="Choose the language preference for this portal." /><section className="panel language-card"><label className="field"><span>Display language</span><select value={language} onChange={(event) => setLanguage(event.target.value)}>{options.map((option) => <option key={option}>{option}</option>)}</select></label><p>Careflow remembers this preference on this device. Full translation of all portal content is not enabled yet.</p><button className="btn btn-primary" onClick={() => setLanguage(language)}>Save preference</button></section></>;
}

function FeedbackPage() {
  const [rating, setRating] = useState(0);
  return <><PageHeading eyebrow="HELP US IMPROVE" title="Feedback" description="Tell us about your experience using Careflow." /><form className="panel feedback-panel" onSubmit={(event) => event.preventDefault()}><label className="field"><span>Your rating</span><select value={rating} onChange={(event) => setRating(Number(event.target.value))}><option value="0">Choose a rating</option><option value="5">5 — Excellent</option><option value="4">4 — Good</option><option value="3">3 — Okay</option><option value="2">2 — Needs improvement</option><option value="1">1 — Poor</option></select></label><label className="field"><span>Your comments</span><textarea rows="5" maxLength="1000" placeholder="Share your feedback..." /></label><div className="integration-notice"><Icon name="file" size={18} /><span>Feedback submission is not connected to a service yet. Your comments will not be sent.</span></div><button className="btn btn-primary" type="button" disabled>Submit feedback unavailable</button></form></>;
}

function MedicineManagement({ schedules, onAdd, onEdit, onDelete }) {
  return <><PageHeading eyebrow="YOUR DAILY WELLNESS" title="Medicine management" description="Manage the medications and schedules in your routine."><button className="btn btn-primary" onClick={onAdd}><Icon name="plus" size={17} /> Add medication</button></PageHeading><div className="medicine-summary"><div className="panel medicine-summary-card"><span className="stat-icon stat-purple"><Icon name="pill" size={19} /></span><div><strong>{schedules.length} active medications</strong><span>Keep your list up to date for better care.</span></div></div><div className="panel medicine-summary-card"><span className="stat-icon stat-green"><Icon name="check" size={19} /></span><div><strong>Your routine is looking good</strong><span>Set reminders that fit your day.</span></div></div></div><div className="panel medicine-table"><div className="list-panel-heading"><div><h3>Your medications</h3><p>Details, frequency, and reminder schedule</p></div><span className="table-count">{schedules.length} total</span></div>{schedules.length ? schedules.map((schedule) => <div className="medicine-table-row" key={schedule.id}><div className="medicine-icon medicine-blue"><Icon name="pill" size={18} /></div><div className="medicine-table-name"><strong>{schedule.medicine_name}</strong><span>{schedule.dosage}{schedule.instructions ? ` · ${schedule.instructions}` : ""}</span></div><div className="medicine-table-frequency"><small>FREQUENCY</small><span>{schedule.frequency}</span></div><div className="medicine-table-frequency"><small>REMINDERS</small><span><Icon name="clock" size={14} /> {(schedule.reminder_times || []).map(prettyTime).join(", ")}</span></div><div className="medicine-row-actions"><button className="icon-button edit-button" aria-label={`Edit ${schedule.medicine_name}`} onClick={() => onEdit(schedule)}><Icon name="edit" size={17} /></button><button className="icon-button delete-button" aria-label={`Remove ${schedule.medicine_name}`} onClick={() => onDelete(schedule)}><Icon name="close" size={17} /></button></div></div>) : <EmptyState title="Your medicine list is empty" description="Add a medication to keep your schedule organized." button="Add medication" onClick={onAdd} />}</div></>;
}

function MedicineForm({ form, setForm, onSubmit }) {
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  return <form className="modal-form" onSubmit={onSubmit}><label className="field"><span>Medication name</span><input required maxLength="160" placeholder="e.g. Vitamin D3" value={form.name} onChange={(event) => update("name", event.target.value)} /></label><div className="field-grid"><label className="field"><span>Dosage</span><input required maxLength="120" placeholder="e.g. 1 capsule" value={form.dosage} onChange={(event) => update("dosage", event.target.value)} /></label><label className="field"><span>Strength (optional)</span><input value={form.strength} onChange={(event) => update("strength", event.target.value)} /></label></div><div className="field-grid"><label className="field"><span>Medicine type</span><select value={form.category} onChange={(event) => update("category", event.target.value)}><option value="tablet">Tablet</option><option value="capsule">Capsule</option><option value="liquid">Liquid</option><option value="topical">Topical</option><option value="other">Other</option></select></label><label className="field"><span>Frequency</span><select value={form.frequency} onChange={(event) => update("frequency", event.target.value)}><option>Once daily</option><option>Twice daily</option><option>Three times daily</option><option>As needed</option><option>Weekly</option></select></label></div><label className="field"><span>Reminder times (24-hour, comma-separated)</span><input required placeholder="08:00, 20:00" value={form.reminder_times} onChange={(event) => update("reminder_times", event.target.value)} pattern="([01][0-9]|2[0-3]):[0-5][0-9](,[ ]*([01][0-9]|2[0-3]):[0-5][0-9])*" /></label><div className="field-grid"><label className="field"><span>Start date</span><input type="date" required value={form.start_date} onChange={(event) => update("start_date", event.target.value)} /></label><label className="field"><span>End date (optional)</span><input type="date" min={form.start_date} value={form.end_date} onChange={(event) => update("end_date", event.target.value)} /></label></div><label className="field"><span>Additional instructions</span><textarea maxLength="240" rows="2" value={form.instructions} onChange={(event) => update("instructions", event.target.value)} /></label><button className="btn btn-primary submit-button" type="submit">Save medication <Icon name="check" size={16} /></button></form>;
}

function Reminders({ schedules, logs, today, onComplete, onEnable }) {
  const reminders = schedules.flatMap((schedule) => (schedule.reminder_times || []).map((time) => {
    const log = logs.find((item) => item.schedule === schedule.id && item.scheduled_date === today && item.reminder_time.slice(0, 5) === time.slice(0, 5));
    return { schedule, time, log };
  })).sort((a, b) => a.time.localeCompare(b.time));
  return <><PageHeading eyebrow="A GENTLE NUDGE" title="Medicine reminders" description="Your daily medicine schedule and completion history."><button className="btn btn-outline" onClick={onEnable}><Icon name="bell" size={16} /> Enable browser notifications</button></PageHeading><div className="reminder-banner-large"><span className="reminder-bell"><Icon name="bell" size={19} /></span><div><strong>Your schedule for today</strong><p>Mark each dose when you have taken it.</p></div><span className="reminder-count">{reminders.length} reminders</span></div><div className="timeline">{reminders.map(({ schedule, time, log }, index) => <div className={`timeline-row ${log?.status === "completed" ? "reminder-taken" : ""}`} key={`${schedule.id}-${time}`}><div className="timeline-time">{prettyTime(time)}<span>{index < 2 ? "TODAY" : "LATER"}</span></div><div className="timeline-track"><i /></div><div className="panel reminder-card"><div className="medicine-icon medicine-blue"><Icon name="pill" size={18} /></div><div className="medicine-details"><strong>{schedule.medicine_name}</strong><span>{schedule.dosage} · {schedule.frequency}</span></div><button className={`btn ${log?.status === "completed" ? "btn-success" : "btn-outline"}`} disabled={!!log && log.status !== "pending"} onClick={() => onComplete(schedule, time)}><Icon name="check" size={16} /> {log?.status === "completed" ? "Taken" : log?.status === "skipped" ? "Skipped" : "Mark as taken"}</button></div></div>)}{!reminders.length && <div className="panel empty-reminders"><EmptyState title="No reminders scheduled" description="Add medications to see your daily reminders here." /></div>}</div></>;
}

function Prescriptions({ prescriptions, onDownload }) {
  return <><PageHeading eyebrow="YOUR HEALTH RECORDS" title="My prescriptions" description="Your digital prescriptions and treatment instructions." /><div className="prescription-summary"><div className="prescription-count"><span className="prescription-count-icon"><Icon name="file" /></span><div><strong>{prescriptions.length}</strong><span>Total prescriptions</span></div></div><span className="soft-badge"><span className="online-dot" /> PRIVATE RECORDS</span></div><div className="prescription-list">{prescriptions.map((prescription, index) => <article className="panel prescription-card" key={prescription.id}><div className="prescription-card-head"><span className={`prescription-symbol prescription-${index % 3}`}><Icon name="file" size={19} /></span><span className="prescription-status active">DIGITAL</span></div><div className="prescription-date">{prettyDate(prescription.prescribed_on)}</div><h3>{prescription.diagnosis || "Prescription"}</h3><p className="prescription-doctor">Prescribed by <strong>{prescription.doctor_name || "Your care team"}</strong></p><div className="prescription-medicine"><Icon name="pill" size={16} /><span>{prescription.items.map((item) => `${item.medicine_name} · ${item.dosage} · ${item.frequency}`).join("; ") || "No medicine details listed"}</span></div>{prescription.notes && <p className="prescription-notes">{prescription.notes}</p>}<div className="prescription-actions"><button className="prescription-link" onClick={() => onDownload(prescription)}>Download PDF <Icon name="arrow" size={15} /></button><button className="prescription-link" onClick={() => onDownload(prescription, true)}>Print</button></div></article>)}{!prescriptions.length && <div className="panel empty-reminders"><EmptyState title="No prescriptions available" description="Your doctor-issued prescriptions will appear here." /></div>}</div></>;
}

function MedicalHistory({ history }) {
  const items = [
    ...history.appointments.map((item) => ({ id: `appointment-${item.id}`, date: item.appointment_date, type: "Appointment", title: `${item.doctor_name} · ${item.specialization}`, detail: `${item.status} ${item.reason ? `· ${item.reason}` : ""}` })),
    ...history.prescriptions.map((item) => ({ id: `prescription-${item.id}`, date: item.prescribed_on, type: "Prescription", title: item.diagnosis || "Prescription", detail: `${item.items.length} prescribed medicine(s)` })),
    ...history.medication_logs.map((item) => ({ id: `log-${item.id}`, date: item.scheduled_date, type: "Medicine", title: item.medicine_name, detail: `${item.status} · ${prettyTime(item.reminder_time)}` })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  return <><PageHeading eyebrow="YOUR HEALTH RECORDS" title="Medical history" description="A date-wise view of appointments, prescriptions, and medicine reminders." /><div className="panel history-panel">{items.map((item) => <article className="history-row" key={item.id}><span className="history-date">{prettyDate(item.date)}</span><span className="history-type">{item.type}</span><div><strong>{item.title}</strong><p>{item.detail}</p></div></article>)}{!items.length && <EmptyState title="No history yet" description="Your care activity will appear here as it happens." />}</div></>;
}

function Notifications({ items, onRead }) {
  return <><PageHeading eyebrow="STAY IN THE LOOP" title="Notifications" description="Appointment updates and important care messages." /><div className="panel notifications-panel">{items.map((item) => <article className={`notification-row ${item.is_read ? "" : "notification-unread"}`} key={item.id}><span className="notification-icon"><Icon name={item.category === "medication" ? "pill" : "bell"} size={18} /></span><div><strong>{item.title}</strong><p>{item.message}</p><small>{new Date(item.sent_at || item.created_at).toLocaleString()}</small></div>{!item.is_read && <button className="text-button" onClick={() => onRead(item)}>Mark read</button>}</article>)}{!items.length && <EmptyState title="You're all caught up" description="New messages and appointment updates will appear here." />}</div></>;
}

function UserProfile({ profile, user, onSave, onUpload, onChangePassword }) {
  return <><PageHeading eyebrow="YOUR ACCOUNT" title="Your profile" description="Your personal health information, all in one place." /><div className="profile-layout"><div className="panel profile-card"><div className="profile-cover"><div className="profile-avatar-large">{user?.profile_image ? <img src={apiUrl(user.profile_image)} alt="Profile" /> : initials(profile.name) || "?"}</div></div><div className="profile-card-body"><h2>{profile.name || "Your name"}</h2><span className="profile-email">{profile.email}</span><div className="profile-member"><span className="online-dot" /> Careflow member</div><label className="btn btn-outline full-button upload-button">Upload profile image<input type="file" accept="image/*" onChange={onUpload} /></label><button className="btn btn-outline full-button" onClick={onChangePassword}>Change password</button></div></div><form className="panel personal-info profile-edit-form" onSubmit={onSave}><div className="panel-heading"><div><h3>Personal information</h3><p>Update your contact and health details</p></div></div><div className="field-grid"><label className="field"><span>First name</span><input name="first_name" required defaultValue={user?.first_name || ""} /></label><label className="field"><span>Last name</span><input name="last_name" required defaultValue={user?.last_name || ""} /></label></div><label className="field"><span>Email address</span><input name="email" type="email" required defaultValue={user?.email || ""} /></label><div className="field-grid"><label className="field"><span>Mobile number</span><input name="phone_number" defaultValue={user?.phone_number || ""} /></label><label className="field"><span>Age</span><input name="age" type="number" min="0" max="130" defaultValue={user?.age ?? ""} /></label></div><div className="field-grid"><label className="field"><span>Gender</span><select name="gender" defaultValue={user?.gender || ""}><option value="">Select</option><option value="female">Female</option><option value="male">Male</option><option value="non_binary">Non-binary</option><option value="prefer_not_to_say">Prefer not to say</option></select></label><label className="field"><span>Date of birth</span><input name="date_of_birth" type="date" defaultValue={user?.date_of_birth || ""} /></label></div><div className="field-grid"><label className="field"><span>Blood type</span><select name="blood_type" defaultValue={user?.blood_type || ""}><option value="">Not provided</option>{["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"].map((item) => <option key={item}>{item}</option>)}</select></label><label className="field"><span>Address</span><input name="address" defaultValue={user?.address || ""} /></label></div><button className="btn btn-primary submit-button" type="submit">Save profile <Icon name="check" size={16} /></button></form></div></>;
}

function ContactPage({ user, onSubmit }) {
  return <><PageHeading eyebrow="WE'RE HERE TO HELP" title="Contact us" description="Send a message to the Careflow support team." /><div className="contact-layout"><form className="panel contact-form" onSubmit={onSubmit}><div className="field-grid"><label className="field"><span>Name</span><input name="name" required maxLength="160" defaultValue={fullName(user || {})} /></label><label className="field"><span>Email</span><input name="email" type="email" required defaultValue={user?.email || ""} /></label></div><label className="field"><span>Subject</span><input name="subject" required maxLength="180" /></label><label className="field"><span>Message</span><textarea name="message" rows="6" required minLength="10" /></label><button className="btn btn-primary submit-button" type="submit">Send message <Icon name="arrow" size={16} /></button></form><aside className="panel contact-aside"><div className="booking-aside-icon"><Icon name="bell" size={22} /></div><h3>How can we help?</h3><p>For urgent medical concerns, please contact your healthcare provider or local emergency services.</p><div className="contact-detail"><strong>Email</strong><span>Clinic email not configured</span></div><div className="contact-detail"><strong>Phone</strong><span>Clinic phone not configured</span></div><div className="contact-detail"><strong>Location</strong><span>Clinic address not configured</span></div><small>These details can be added by your site administrator.</small></aside></div></>;
}

function EmptyState({ title, description, button, onClick }) {
  return <div className="empty-state"><span className="empty-icon"><Icon name="calendar" size={20} /></span><strong>{title}</strong>{description && <p>{description}</p>}{button && <button className="text-button" onClick={onClick}>{button} <Icon name="arrow" size={15} /></button>}</div>;
}

function Modal({ title, subtitle, onClose, children }) {
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title"><button className="icon-button modal-close" onClick={onClose} aria-label="Close"><Icon name="close" /></button><div className="modal-heading"><h2 id="modal-title">{title}</h2><p>{subtitle}</p></div>{children}</section></div>;
}

function PasswordForm({ onSubmit }) {
  return <form className="modal-form" onSubmit={onSubmit}><label className="field"><span>Current password</span><input name="current_password" type="password" autoComplete="current-password" required /></label><label className="field"><span>New password</span><input name="new_password" type="password" minLength="8" autoComplete="new-password" required /></label><button className="btn btn-primary submit-button" type="submit">Update password</button></form>;
}

function AuthPage({ mode, onMode, onSubmit, onRequestReset, onConfirmReset, error, notice, loading, theme, onToggleTheme }) {
  const isRegister = mode === "Registration";
  const isForgot = mode === "Forgot Password";
  const isReset = mode === "Reset Password";
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [formError, setFormError] = useState("");
  const handleSubmit = (event) => {
    event.preventDefault();
    setFormError("");
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const password = isReset ? values.new_password : values.password;
    if ((isRegister || isReset) && password !== values.confirm_password) {
      setFormError("The passwords do not match.");
      return;
    }
    if (isForgot) onRequestReset(values);
    else if (isReset) onConfirmReset(values);
    else onSubmit(mode, values);
  };
  const title = isRegister
    ? "Create your account"
    : isForgot
      ? "Forgot your password?"
      : isReset
        ? "Reset your password"
        : "Welcome back";
  const subtitle = isRegister
    ? "Start making your health a little easier."
    : isForgot
      ? "Enter your email or username and we'll send a secure reset link."
      : isReset
        ? "Choose a new username and password for your account."
        : "Sign in to continue to your health dashboard.";
  const submitLabel = isRegister
    ? "Create account"
    : isForgot
      ? "Send reset link"
      : isReset
        ? "Reset password"
        : "Sign in";
  const switchLabel = isRegister
    ? "Already have an account?"
    : isForgot || isReset
      ? "Back to your account?"
      : "New to Careflow?";
  const switchAction = isRegister || isForgot || isReset ? "Sign in" : "Create an account";
  const switchMode = isRegister || isForgot || isReset ? "Login" : "Registration";

  return <main className="auth-page auth-page-reference" data-theme={theme}>
    <header className="auth-site-header">
      <button className="brand auth-site-brand" onClick={() => onMode("Home")} aria-label="Careflow home">
        <span className="brand-mark"><span /></span><span>careflow<span className="brand-period">.</span></span>
      </button>
      <ThemeToggle theme={theme} onToggleTheme={onToggleTheme} />
    </header>
    <div className="auth-layout">
      <section className="auth-story">
        <span className="auth-story-kicker">CARE THAT FITS YOUR LIFE</span>
        <h1>Care that keeps<br />you moving.</h1>
        <p>Manage appointments, connect with your care team, and keep your health details together in one calm, simple place.</p>
        <div className="auth-quote">
          <strong>Care, made a little easier.</strong>
          <p>Small steps toward better health start with the right support.</p>
        </div>
        <div className="auth-story-art" aria-hidden="true"><div className="art-sun" /><span>✳</span><span>♡</span></div>
      </section>
      <div className="auth-form-wrap">
        <div className="auth-form-card">
          <div className="auth-form-heading">
            <span className="auth-form-icon"><Icon name={isRegister ? "user" : "home"} size={21} /></span>
            <h2>{title}</h2>
            <p>{subtitle}</p>
          </div>
          {notice && <div className="alert alert-success" role="status">{notice}</div>}
          {(error || formError) && <div className="alert alert-error" role="alert">{formError || error}</div>}
          <form className="modal-form auth-fields" onSubmit={handleSubmit}>
            {isRegister ? <>
              <div className="field-grid">
                <label className="field"><span>First name</span><input name="first_name" autoComplete="given-name" required /></label>
                <label className="field"><span>Last name</span><input name="last_name" autoComplete="family-name" required /></label>
              </div>
              <label className="field"><span>Email address</span><input type="email" name="email" autoComplete="email" required /></label>
              <label className="field"><span>Mobile number</span><input name="phone_number" autoComplete="tel" /></label>
              <div className="field-grid">
                <label className="field"><span>Age</span><input type="number" name="age" min="0" max="130" /></label>
                <label className="field"><span>Gender</span><select name="gender" defaultValue=""><option value="">Select</option><option value="female">Female</option><option value="male">Male</option><option value="non_binary">Non-binary</option><option value="prefer_not_to_say">Prefer not to say</option></select></label>
              </div>
              <label className="field"><span>Address</span><input name="address" autoComplete="street-address" /></label>
              <label className="field"><span>Username</span><input name="username" minLength="3" autoComplete="username" required /></label>
              <label className="field"><span>Password</span><span className="password-input"><input name="password" type={showPassword ? "text" : "password"} minLength="8" autoComplete="new-password" required /><button type="button" onClick={() => setShowPassword(!showPassword)}>{showPassword ? "Hide" : "Show"}</button></span></label>
              <label className="field"><span>Confirm password</span><span className="password-input"><input name="confirm_password" type={showConfirm ? "text" : "password"} minLength="8" autoComplete="new-password" required /><button type="button" onClick={() => setShowConfirm(!showConfirm)}>{showConfirm ? "Hide" : "Show"}</button></span></label>
            </> : isForgot ? <>
              <label className="field"><span>Email or username</span><input name="identity" autoComplete="username" required /></label>
            </> : isReset ? <>
              <label className="field"><span>New username</span><input name="new_username" minLength="3" maxLength="150" autoComplete="username" required /></label>
              <label className="field"><span>New password</span><span className="password-input"><input name="new_password" type={showPassword ? "text" : "password"} minLength="8" autoComplete="new-password" required /><button type="button" onClick={() => setShowPassword(!showPassword)}>{showPassword ? "Hide" : "Show"}</button></span></label>
              <label className="field"><span>Confirm password</span><span className="password-input"><input name="confirm_password" type={showConfirm ? "text" : "password"} minLength="8" autoComplete="new-password" required /><button type="button" onClick={() => setShowConfirm(!showConfirm)}>{showConfirm ? "Hide" : "Show"}</button></span></label>
            </> : <>
              <label className="field"><span>Email or username</span><input name="identity" autoComplete="username" required /></label>
              <label className="field"><span>Password</span><span className="password-input"><input name="password" type={showPassword ? "text" : "password"} autoComplete="current-password" required /><button type="button" onClick={() => setShowPassword(!showPassword)}>{showPassword ? "Hide" : "Show"}</button></span></label>
              <div className="auth-form-options"><label><input name="remember_me" type="checkbox" value="true" /> Remember me</label><button type="button" className="text-button" onClick={() => onMode("Forgot Password")}>Forgot password?</button></div>
            </>}
            <button className="btn btn-primary submit-button" type="submit" disabled={loading}>{loading ? "Please wait…" : submitLabel} <Icon name="arrow" size={16} /></button>
          </form>
          <div className="auth-switch">{switchLabel} <button onClick={() => onMode(switchMode)}>{switchAction}</button></div>
          <div className="auth-terms">Your health information is handled securely.</div>
        </div>
      </div>
    </div>
    <div className="auth-footer"><span>© {new Date().getFullYear()} Careflow Health</span><span>Made with care, for your wellbeing.</span></div>
  </main>;
}

export default App;
