import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  ExternalLink,
  Landmark,
  MapPin,
  ShieldCheck,
  Smartphone,
  Users,
} from "lucide-react";
import {
  isAllowedGovEmail,
  saveAuthSession,
  v2ApiClient,
  V2ApiError,
} from "../services/v2ApiClient";

type PortalTab = "citizen" | "department";
type DeptRoleChoice = "DEPT_HEAD" | "OFFICE_HEAD" | "ADMIN" | "JE";

interface IndiaNode {
  id: string;
  label: string;
  sub: string;
  x: number;
  y: number;
  active?: boolean;
}

const INDIA_NODES: IndiaNode[] = [
  { id: "DEL", label: "New Delhi", sub: "National Policy Hub", x: 162, y: 122 },
  { id: "JAI", label: "Jaipur", sub: "Rajasthan Node", x: 132, y: 156 },
  { id: "LKO", label: "Lucknow", sub: "UP Civic Grid", x: 205, y: 154 },
  { id: "MUC", label: "Mumbai", sub: "State Command (MUC / MUS)", x: 102, y: 244, active: true },
  { id: "PUN", label: "Pune", sub: "Active Pilot District (PUN)", x: 118, y: 258, active: true },
  { id: "SAT", label: "Satara", sub: "Active Pilot District (SAT)", x: 116, y: 274, active: true },
  { id: "SAN", label: "Sangli", sub: "Active Pilot District (SAN)", x: 126, y: 286, active: true },
  { id: "KOL", label: "Kolhapur", sub: "Active Pilot District (KOL)", x: 114, y: 294, active: true },
  { id: "HYD", label: "Hyderabad", sub: "Telangana Node", x: 175, y: 278 },
  { id: "BLR", label: "Bengaluru", sub: "Karnataka Node", x: 155, y: 332 },
];

const ROLE_OPTIONS: Array<{
  id: DeptRoleChoice;
  label: string;
  shortDesc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: "DEPT_HEAD",
    label: "Dept Head",
    shortDesc: "District offices & escalations",
    icon: Building2,
  },
  {
    id: "OFFICE_HEAD",
    label: "Office Head",
    shortDesc: "Assign JEs & resolve issues",
    icon: Landmark,
  },
  {
    id: "ADMIN",
    label: "State Admin",
    shortDesc: "Departments, AI monitor & SLA",
    icon: ShieldCheck,
  },
  {
    id: "JE",
    label: "Field JE",
    shortDesc: "Site inspection & repair proof",
    icon: Smartphone,
  },
];

const CITIZEN_APP_URL =
  (import.meta as ImportMeta & { env?: Record<string, string> }).env?.VITE_CITIZEN_APP_URL ||
  "https://main.dezz54qem2gxz.amplifyapp.com";

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, seconds);
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export const PortalHubPage: React.FC = () => {
  const navigate = useNavigate();

  const [portalTab, setPortalTab] = useState<PortalTab>("department");
  const [roleChoice, setRoleChoice] = useState<DeptRoleChoice>("DEPT_HEAD");
  const [hoveredNode, setHoveredNode] = useState<IndiaNode>(
    INDIA_NODES.find((n) => n.id === "SAN") || INDIA_NODES[3]
  );

  // Email OTP state (Admin / Dept Head / Office Head)
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState<string[]>(["", "", "", "", "", ""]);
  const [otpSent, setOtpSent] = useState(false);
  const [sessionToken, setSessionToken] = useState("");
  const [countdownSec, setCountdownSec] = useState(0);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const otpRefs = useRef<Array<HTMLInputElement | null>>([]);

  // Field JE quick login state
  const [jeEmployeeId, setJeEmployeeId] = useState("MH-SAN-JE-042");
  const [jePin, setJePin] = useState("1234");

  useEffect(() => {
    if (countdownSec <= 0) return;
    const timer = window.setInterval(() => {
      setCountdownSec((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [countdownSec]);

  const handleRoleSwitch = (nextRole: DeptRoleChoice) => {
    setRoleChoice(nextRole);
    setErrorMsg(null);
    setInfoMsg(null);
  };

  const handleSendOtp = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    const trimmed = email.trim().toLowerCase();
    if (!trimmed) {
      setErrorMsg("Enter your official government email address.");
      return;
    }
    if (!isAllowedGovEmail(trimmed)) {
      setErrorMsg("Use an official .gov.in, .nic.in, or nhai.org email address.");
      return;
    }

    setSendingOtp(true);
    try {
      const portalParam = roleChoice === "ADMIN" ? "ADMIN" : "DEPT";
      const res = await v2ApiClient.auth.sendDeptOtp(trimmed, portalParam);
      setSessionToken(res.sessionToken || "");
      setOtpSent(true);
      setCountdownSec(res.expiresInSec || 300);
      setOtp(["", "", "", "", "", ""]);
      const hint = res.demoMode && res.demoOtpHint ? ` (Demo OTP: ${res.demoOtpHint})` : "";
      setInfoMsg(`OTP sent to ${res.maskedEmail || trimmed}.${hint}`);
      window.setTimeout(() => otpRefs.current[0]?.focus(), 50);
    } catch (err) {
      setErrorMsg(
        err instanceof V2ApiError ? err.message : "Failed to send OTP. Please try again."
      );
    } finally {
      setSendingOtp(false);
    }
  };

  const handleOtpChange = (index: number, value: string) => {
    const char = value.replace(/\D/g, "").slice(-1);
    const next = [...otp];
    next[index] = char;
    setOtp(next);
    setErrorMsg(null);
    if (char && index < 5) {
      otpRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    const next = ["", "", "", "", "", ""];
    for (let i = 0; i < pasted.length; i += 1) {
      next[i] = pasted[i];
    }
    setOtp(next);
    otpRefs.current[Math.min(pasted.length, 5)]?.focus();
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !otp[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    const trimmedEmail = email.trim().toLowerCase();
    const otpCode = otp.join("");

    if (!isAllowedGovEmail(trimmedEmail)) {
      setErrorMsg("Use an official .gov.in, .nic.in, or nhai.org email address.");
      return;
    }
    if (!sessionToken) {
      setErrorMsg("Click 'Send OTP' first to request a verification code.");
      return;
    }
    if (otpCode.length !== 6) {
      setErrorMsg("Enter the complete 6-digit OTP.");
      return;
    }

    setVerifying(true);
    try {
      const res = await v2ApiClient.auth.verifyDeptOtp(trimmedEmail, otpCode, sessionToken);
      if (!res?.accessToken || !res?.user) {
        throw new V2ApiError("Invalid verification response from server.", 500, "INVALID_RESPONSE");
      }

      const actualRole = (res.user.role || "").toUpperCase();
      if (roleChoice === "ADMIN" && actualRole !== "ADMIN") {
        setErrorMsg(
          `This email has role "${actualRole || "UNKNOWN"}", not ADMIN. Switch role tab or use an Admin email.`
        );
        return;
      }

      saveAuthSession(res.accessToken, res.user, true);

      if (actualRole === "ADMIN") {
        navigate("/admin/dashboard", { replace: true });
      } else if (actualRole === "OFFICE_HEAD") {
        navigate("/office/dashboard", { replace: true });
      } else if (actualRole === "JE" || actualRole === "FIELD_OFFICER") {
        navigate("/je/home", { replace: true });
      } else {
        navigate("/dept/dashboard", { replace: true });
      }
    } catch (err) {
      setErrorMsg(
        err instanceof V2ApiError ? err.message : "Invalid or expired OTP. Please try again."
      );
    } finally {
      setVerifying(false);
    }
  };

  const handleJeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!jeEmployeeId.trim()) {
      setErrorMsg("Enter your Employee ID.");
      return;
    }
    if (!jePin.trim()) {
      setErrorMsg("Enter your 4-digit PIN (Demo PIN: 1234).");
      return;
    }
    setVerifying(true);
    try {
      const res = await v2ApiClient.auth.loginJe(jeEmployeeId.trim(), jePin.trim());
      if (!res?.accessToken || !res?.user) {
        throw new V2ApiError("Invalid JE login response.", 500, "INVALID_RESPONSE");
      }
      saveAuthSession(res.accessToken, res.user, true);
      localStorage.setItem("jansetu_dev_employee_id", jeEmployeeId.trim());
      navigate("/je/home", { replace: true });
    } catch (err) {
      setErrorMsg(
        err instanceof V2ApiError ? err.message : "Invalid JE Employee ID or PIN."
      );
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-canvas text-ink flex flex-col">
      {/* Subtle 2px National Civic Hairline */}
      <div className="h-0.5 w-full flex" aria-hidden="true">
        <div className="flex-1 bg-[#EA580C]/80" />
        <div className="flex-1 bg-card" />
        <div className="flex-1 bg-[#047857]/80" />
      </div>

      {/* Crisp Header */}
      <header className="bg-card/95 backdrop-blur-sm border-b border-line sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-md bg-civic text-white flex items-center justify-center shrink-0">
              <span
                className="material-symbols-outlined"
                aria-hidden="true"
                style={{ fontSize: 18, fontVariationSettings: "'FILL' 1, 'wght' 500" }}
              >
                account_balance
              </span>
            </div>
            <div className="min-w-0 leading-tight">
              <div className="flex items-center gap-2">
                <span className="font-display text-[15px] font-bold tracking-tight text-ink">
                  JanSetu
                </span>
                <span className="text-xs font-medium text-ink-muted hidden sm:inline">
                  जनसेतु
                </span>
              </div>
              <p className="text-[11px] text-ink-muted hidden sm:block truncate">
                Maharashtra Civic Operations &amp; SLA Bridge
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden md:inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary">
              <span className="w-1.5 h-1.5 rounded-full bg-success" aria-hidden="true" />
              Maharashtra Pilot · 6 Districts
            </span>
            <a
              href={CITIZEN_APP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="civic-btn-secondary h-8 !px-3"
            >
              <span>Citizen App</span>
              <ExternalLink className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
            </a>
          </div>
        </div>
      </header>

      {/* Main Split Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 lg:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
        {/* Left: Editorial Headline + Light Architectural Civic Network Map */}
        <section className="lg:col-span-7 flex flex-col gap-6">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 text-xs font-mono font-medium uppercase tracking-wider text-civic">
              <span className="w-1.5 h-1.5 rounded-full bg-civic" aria-hidden="true" />
              Civic Governance Infrastructure
            </div>
            <h1 className="font-display text-3xl sm:text-4xl lg:text-[40px] font-bold tracking-tight text-ink leading-[1.12]">
              One accountable bridge between{" "}
              <span className="text-civic">citizens and civic offices.</span>
            </h1>
            <p className="text-sm sm:text-[15px] text-ink-secondary max-w-xl leading-relaxed">
              Citizens file geo-tagged infrastructure reports with instant AI verification.
              Departments route work across State, District, Taluka, and Ward offices with
              enforced SLA tracking.
            </p>
          </div>

          {/* Light Architectural India Civic Network Card */}
          <div
            className="civic-card p-5 sm:p-6 overflow-hidden relative"
            style={{
              backgroundImage: "radial-gradient(#e2e8f0 1px, transparent 1px)",
              backgroundSize: "18px 18px",
            }}
          >
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center relative">
              {/* SVG Map of India — Light Cartographic Precision */}
              <div className="md:col-span-7 flex justify-center">
                <svg
                  viewBox="0 0 360 400"
                  className="w-full max-w-[290px] sm:max-w-[310px] h-auto"
                  role="img"
                  aria-label="JanSetu India Civic Network Map"
                >
                  {/* Stylized India Silhouette */}
                  <path
                    d="M158 26 L178 36 L195 44 L190 62 L208 78 L216 94 L204 108 L224 122 L248 134 L274 140 L292 128 L314 134 L328 152 L318 172 L298 186 L292 204 L278 194 L268 176 L248 178 L244 202 L226 226 L204 248 L192 276 L178 308 L166 342 L152 372 L140 374 L132 348 L120 322 L106 290 L98 256 L84 236 L62 224 L54 204 L72 190 L66 172 L86 154 L106 138 L120 118 L136 96 L136 74 L148 54 L146 36 Z"
                    fill="#F1F5F9"
                    stroke="#CBD5E1"
                    strokeWidth="1.5"
                    strokeLinejoin="round"
                  />

                  {/* Maharashtra Pilot Corridor Highlight */}
                  <path
                    d="M96 232 L142 228 L174 242 L162 274 L132 296 L108 292 L98 256 Z"
                    fill="#E0F2FE"
                    stroke="#0369A1"
                    strokeOpacity="0.65"
                    strokeWidth="1.25"
                  />

                  {/* Network Routing Lines */}
                  <g stroke="#0369A1" strokeOpacity="0.25" strokeWidth="1" strokeDasharray="3 3">
                    <line x1="162" y1="122" x2="102" y2="244" />
                    <line x1="102" y1="244" x2="118" y2="258" />
                    <line x1="118" y1="258" x2="126" y2="286" />
                    <line x1="126" y1="286" x2="114" y2="294" />
                    <line x1="118" y1="258" x2="175" y2="278" />
                    <line x1="126" y1="286" x2="155" y2="332" />
                  </g>

                  {/* City / District Nodes */}
                  {INDIA_NODES.map((node) => {
                    const isSelected = hoveredNode.id === node.id;
                    return (
                      <g
                        key={node.id}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredNode(node)}
                        onClick={() => setHoveredNode(node)}
                      >
                        {(node.active || isSelected) && (
                          <circle
                            cx={node.x}
                            cy={node.y}
                            r={isSelected ? 11 : 7}
                            fill={isSelected ? "#0369A1" : "#047857"}
                            fillOpacity="0.16"
                          />
                        )}
                        <circle
                          cx={node.x}
                          cy={node.y}
                          r={isSelected ? 5 : node.active ? 3.8 : 2.8}
                          fill={isSelected ? "#0369A1" : node.active ? "#047857" : "#94A3B8"}
                          stroke="#FFFFFF"
                          strokeWidth="1.5"
                        />
                      </g>
                    );
                  })}
                </svg>
              </div>

              {/* Right Map Info Panel */}
              <div className="md:col-span-5 flex flex-col gap-3">
                <div className="rounded-lg bg-card border border-line p-3.5 shadow-card">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span
                      className={`font-mono text-[10px] uppercase tracking-wider font-semibold ${
                        hoveredNode.active ? "text-success" : "text-ink-muted"
                      }`}
                    >
                      {hoveredNode.active ? "Active Pilot Node" : "National Grid Node"}
                    </span>
                    <MapPin
                      className={`w-3.5 h-3.5 ${
                        hoveredNode.active ? "text-civic" : "text-ink-muted"
                      }`}
                      aria-hidden="true"
                    />
                  </div>
                  <div className="font-display text-base font-semibold text-ink">
                    {hoveredNode.label}
                  </div>
                  <div className="text-xs text-ink-muted mt-0.5">{hoveredNode.sub}</div>
                </div>

                <div className="rounded-lg bg-card border border-line grid grid-cols-2 divide-x divide-y divide-line overflow-hidden">
                  <div className="p-3">
                    <div className="font-display text-lg font-semibold text-ink tabular-nums">
                      15
                    </div>
                    <div className="text-[11px] text-ink-muted">Departments</div>
                  </div>
                  <div className="p-3">
                    <div className="font-display text-lg font-semibold text-civic tabular-nums">
                      90+
                    </div>
                    <div className="text-[11px] text-ink-muted">Mapped Offices</div>
                  </div>
                  <div className="p-3">
                    <div className="font-display text-lg font-semibold text-ink tabular-nums">
                      6
                    </div>
                    <div className="text-[11px] text-ink-muted">Pilot Districts</div>
                  </div>
                  <div className="p-3">
                    <div className="font-display text-lg font-semibold text-success tabular-nums">
                      24/7
                    </div>
                    <div className="text-[11px] text-ink-muted">AI SLA Audit</div>
                  </div>
                </div>

                <p className="text-[11px] text-ink-muted leading-relaxed">
                  Hover or tap any corridor node to inspect active Maharashtra routing coverage.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Right: Unified Citizen & Departmental Sign-In Card */}
        <section className="lg:col-span-5">
          <div className="civic-card p-6 sm:p-7">
            {/* Mode Switcher */}
            <div
              className="grid grid-cols-2 p-1 rounded-lg bg-subtle border border-line mb-6"
              role="tablist"
              aria-label="Portal Access Mode"
            >
              <button
                type="button"
                role="tab"
                aria-selected={portalTab === "citizen"}
                onClick={() => {
                  setPortalTab("citizen");
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
                className={`flex items-center justify-center gap-2 py-2 px-3 rounded-md text-xs font-semibold transition-colors duration-150 ${
                  portalTab === "citizen"
                    ? "bg-card text-ink shadow-card"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                <Users className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Citizen Portal</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={portalTab === "department"}
                onClick={() => {
                  setPortalTab("department");
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
                className={`flex items-center justify-center gap-2 py-2 px-3 rounded-md text-xs font-semibold transition-colors duration-150 ${
                  portalTab === "department"
                    ? "bg-card text-ink shadow-card"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Operations Login</span>
              </button>
            </div>

            {portalTab === "citizen" ? (
              <div className="space-y-5">
                <div>
                  <h2 className="font-display text-lg font-semibold text-ink">
                    Citizen Civic Portal
                  </h2>
                  <p className="text-xs text-ink-muted mt-1 leading-relaxed">
                    Report local infrastructure issues in 30 seconds and track repairs from
                    submission to verified closure.
                  </p>
                </div>

                <div className="space-y-2.5 rounded-lg bg-canvas border border-line p-4">
                  <div className="flex items-start gap-2.5 text-xs text-ink-secondary">
                    <CheckCircle2 className="w-4 h-4 text-success mt-0.5 shrink-0" aria-hidden="true" />
                    <span>Live GPS &amp; AI camera check prevents duplicate or invalid reports</span>
                  </div>
                  <div className="flex items-start gap-2.5 text-xs text-ink-secondary">
                    <CheckCircle2 className="w-4 h-4 text-success mt-0.5 shrink-0" aria-hidden="true" />
                    <span>Auto-routed to the exact District, Taluka &amp; Ward office</span>
                  </div>
                  <div className="flex items-start gap-2.5 text-xs text-ink-secondary">
                    <CheckCircle2 className="w-4 h-4 text-success mt-0.5 shrink-0" aria-hidden="true" />
                    <span>Before/After repair proof with Citizen Approve or Reopen</span>
                  </div>
                </div>

                <a
                  href={CITIZEN_APP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="civic-btn-primary w-full h-10 !text-sm"
                >
                  <span>Open Citizen Reporting Portal</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </a>

                <p className="text-[11px] text-center text-ink-muted">
                  Citizens sign in using 10-digit Mobile OTP on the Citizen Portal.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                <div>
                  <h2 className="font-display text-lg font-semibold text-ink">
                    Departmental &amp; Officer Sign In
                  </h2>
                  <p className="text-xs text-ink-muted mt-1">
                    Select your governance role to access your workspace.
                  </p>
                </div>

                {/* Role Selector */}
                <div className="grid grid-cols-2 gap-2">
                  {ROLE_OPTIONS.map((role) => {
                    const Icon = role.icon;
                    const active = roleChoice === role.id;
                    return (
                      <button
                        key={role.id}
                        type="button"
                        onClick={() => handleRoleSwitch(role.id)}
                        className={`text-left rounded-lg border p-2.5 transition-colors duration-150 ${
                          active
                            ? "border-civic bg-civic-soft text-civic-deep"
                            : "border-line bg-card hover:bg-canvas text-ink-secondary"
                        }`}
                      >
                        <div className="flex items-center gap-1.5 font-semibold text-xs">
                          <Icon
                            className={`w-3.5 h-3.5 ${active ? "text-civic" : "text-ink-muted"}`}
                          />
                          <span>{role.label}</span>
                        </div>
                        <div className="text-[11px] text-ink-muted mt-0.5 line-clamp-1">
                          {role.shortDesc}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    className="rounded-lg bg-danger-soft border border-danger-border px-3 py-2 text-xs text-danger-dark"
                  >
                    {errorMsg}
                  </div>
                )}

                {infoMsg && (
                  <div
                    role="status"
                    className="rounded-lg bg-success-soft border border-success-border px-3 py-2 text-xs text-success-dark"
                  >
                    {infoMsg}
                  </div>
                )}

                {roleChoice === "JE" ? (
                  <form onSubmit={handleJeSubmit} className="space-y-3.5">
                    <div>
                      <label
                        htmlFor="je-emp-id"
                        className="block text-xs font-medium text-ink-secondary mb-1"
                      >
                        JE Employee ID
                      </label>
                      <input
                        id="je-emp-id"
                        type="text"
                        value={jeEmployeeId}
                        onChange={(e) => setJeEmployeeId(e.target.value)}
                        placeholder="e.g. MH-SAN-JE-042"
                        className="w-full h-10 rounded-lg border border-line-strong bg-card px-3 text-sm font-mono text-ink focus:outline-none focus:border-civic focus:ring-2 focus:ring-civic-soft transition-colors duration-150"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="je-pin"
                        className="block text-xs font-medium text-ink-secondary mb-1"
                      >
                        4-Digit Field PIN
                      </label>
                      <input
                        id="je-pin"
                        type="password"
                        value={jePin}
                        onChange={(e) => setJePin(e.target.value)}
                        placeholder="••••"
                        className="w-full h-10 rounded-lg border border-line-strong bg-card px-3 text-sm font-mono text-ink focus:outline-none focus:border-civic focus:ring-2 focus:ring-civic-soft transition-colors duration-150"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={verifying}
                      className="civic-btn-primary w-full h-10 !text-sm disabled:opacity-50"
                    >
                      <span>{verifying ? "Signing in..." : "Open JE Field Companion"}</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleVerifyOtp} className="space-y-4">
                    <div>
                      <label
                        htmlFor="gov-email"
                        className="block text-xs font-medium text-ink-secondary mb-1"
                      >
                        Official Government Email
                      </label>
                      <div className="flex gap-2">
                        <input
                          id="gov-email"
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="name@maharashtra.gov.in"
                          className="flex-1 min-w-0 h-10 rounded-lg border border-line-strong bg-card px-3 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-civic focus:ring-2 focus:ring-civic-soft transition-colors duration-150"
                        />
                        <button
                          type="button"
                          onClick={handleSendOtp}
                          disabled={sendingOtp}
                          className="shrink-0 h-10 rounded-lg bg-ink hover:bg-ink-secondary disabled:opacity-50 text-card px-3.5 text-xs font-semibold transition-colors duration-150 active:scale-[0.98]"
                        >
                          {sendingOtp ? "Sending..." : otpSent ? "Resend" : "Send OTP"}
                        </button>
                      </div>
                      <p className="text-[11px] text-ink-muted mt-1">
                        Allowed domains: .gov.in, .nic.in, .nhai.org
                      </p>
                    </div>

                    {otpSent && (
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="text-xs font-medium text-ink-secondary">
                            6-Digit Verification OTP
                          </label>
                          {countdownSec > 0 && (
                            <span className="text-[11px] font-mono tabular-nums text-ink-muted">
                              Expires in {formatCountdown(countdownSec)}
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-6 gap-2">
                          {otp.map((digit, idx) => (
                            <input
                              key={idx}
                              ref={(el) => {
                                otpRefs.current[idx] = el;
                              }}
                              type="text"
                              inputMode="numeric"
                              maxLength={1}
                              value={digit}
                              onChange={(e) => handleOtpChange(idx, e.target.value)}
                              onPaste={handleOtpPaste}
                              onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                              aria-label={`OTP digit ${idx + 1}`}
                              className="h-11 rounded-lg border border-line-strong bg-card text-center font-mono text-base font-semibold text-ink focus:outline-none focus:border-civic focus:ring-2 focus:ring-civic-soft transition-colors duration-150"
                            />
                          ))}
                        </div>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={verifying || !otpSent}
                      className="civic-btn-primary w-full h-10 !text-sm disabled:opacity-50"
                    >
                      <span>{verifying ? "Verifying..." : "Verify & Sign In"}</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        </section>
      </main>

      {/* Compact Footer */}
      <footer className="border-t border-line bg-card">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-ink-muted">
          <span>JanSetu Civic Governance Platform · Government of Maharashtra Pilot</span>
          <span>Geo-Verified Reporting · Automated SLA · Transparent Closure</span>
        </div>
      </footer>
    </div>
  );
};
