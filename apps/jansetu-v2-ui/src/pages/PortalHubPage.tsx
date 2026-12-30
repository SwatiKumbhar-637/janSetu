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
  Sparkles,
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
  { id: "PUN", label: "Pune", sub: "Active Test District (PUN)", x: 118, y: 258, active: true },
  { id: "SAT", label: "Satara", sub: "Active Test District (SAT)", x: 116, y: 274, active: true },
  { id: "SAN", label: "Sangli", sub: "Active Test District (SAN)", x: 126, y: 286, active: true },
  { id: "KOL", label: "Kolhapur", sub: "Active Test District (KOL)", x: 114, y: 294, active: true },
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
    shortDesc: "Manage district offices & escalations",
    icon: Building2,
  },
  {
    id: "OFFICE_HEAD",
    label: "Office Head",
    shortDesc: "Assign JEs & resolve civic issues",
    icon: Landmark,
  },
  {
    id: "ADMIN",
    label: "State Admin",
    shortDesc: "Departments, AI oversight & SLA",
    icon: ShieldCheck,
  },
  {
    id: "JE",
    label: "Field JE",
    shortDesc: "Field inspection & repair proof",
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
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col">
      {/* Tricolor hairline */}
      <div className="h-1 w-full bg-gradient-to-r from-[#FF9933] via-white to-[#138808]" />

      {/* Header */}
      <header className="bg-white/90 backdrop-blur border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#1D4ED8] to-[#0F172A] text-white font-bold flex items-center justify-center text-sm shadow-sm">
              JS
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold tracking-tight text-slate-900">
                  JanSetu
                </span>
                <span className="text-xs font-semibold text-[#FF9933] hidden sm:inline">
                  • जनसेतु
                </span>
              </div>
              <p className="text-xs text-slate-500 hidden sm:block">
                Citizen-to-Government Civic Governance Bridge
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="hidden md:inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-medium text-emerald-700">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              Maharashtra Pilot Live · 6 Districts
            </span>
            <a
              href={CITIZEN_APP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 transition"
            >
              <span>Citizen App</span>
              <ExternalLink className="w-3.5 h-3.5 text-slate-500" />
            </a>
          </div>
        </div>
      </header>

      {/* Main Split Section */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 lg:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* Left: Creative India Civic Map & Story */}
        <section className="lg:col-span-7 flex flex-col gap-6">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full bg-blue-50 border border-blue-200 px-3 py-1 text-xs font-semibold text-blue-700 w-fit">
              <Sparkles className="w-3.5 h-3.5" />
              AI-Verified Civic Infrastructure Platform
            </div>
            <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-slate-900 leading-[1.15]">
              One Bridge Between{" "}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#1D4ED8] via-[#2563EB] to-[#059669]">
                Every Citizen &amp; Civic Office
              </span>
            </h1>
            <p className="text-sm sm:text-base text-slate-600 max-w-2xl leading-relaxed">
              Citizens report geo-tagged civic issues with instant AI verification.
              Departments route work across State, District, Taluka, and Village/Ward
              offices with transparent SLA tracking.
            </p>
          </div>

          {/* Interactive India Civic Network Map Card */}
          <div className="relative rounded-2xl bg-gradient-to-br from-[#0B162C] via-[#10203F] to-[#0F172A] text-white p-5 sm:p-6 shadow-xl overflow-hidden border border-slate-800">
            {/* Subtle radial glow */}
            <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-blue-500/15 blur-3xl pointer-events-none" />
            <div className="absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-emerald-500/10 blur-3xl pointer-events-none" />

            <div className="relative grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
              {/* SVG Map of India */}
              <div className="md:col-span-7 flex justify-center">
                <svg
                  viewBox="0 0 360 400"
                  className="w-full max-w-[300px] sm:max-w-[330px] h-auto drop-shadow-[0_12px_30px_rgba(37,99,235,0.25)]"
                  role="img"
                  aria-label="JanSetu India Civic Network Map"
                >
                  <defs>
                    <linearGradient id="indiaFill" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#1E3A8A" stopOpacity="0.85" />
                      <stop offset="55%" stopColor="#1E293B" stopOpacity="0.92" />
                      <stop offset="100%" stopColor="#0F172A" stopOpacity="0.95" />
                    </linearGradient>
                    <linearGradient id="mhHighlight" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.45" />
                      <stop offset="100%" stopColor="#10B981" stopOpacity="0.35" />
                    </linearGradient>
                  </defs>

                  {/* Stylized India Silhouette */}
                  <path
                    d="M158 26 L178 36 L195 44 L190 62 L208 78 L216 94 L204 108 L224 122 L248 134 L274 140 L292 128 L314 134 L328 152 L318 172 L298 186 L292 204 L278 194 L268 176 L248 178 L244 202 L226 226 L204 248 L192 276 L178 308 L166 342 L152 372 L140 374 L132 348 L120 322 L106 290 L98 256 L84 236 L62 224 L54 204 L72 190 L66 172 L86 154 L106 138 L120 118 L136 96 L136 74 L148 54 L146 36 Z"
                    fill="url(#indiaFill)"
                    stroke="#60A5FA"
                    strokeOpacity="0.45"
                    strokeWidth="1.75"
                    strokeLinejoin="round"
                  />

                  {/* Maharashtra Pilot Corridor Highlight */}
                  <path
                    d="M96 232 L142 228 L174 242 L162 274 L132 296 L108 292 L98 256 Z"
                    fill="url(#mhHighlight)"
                    stroke="#34D399"
                    strokeOpacity="0.6"
                    strokeWidth="1.2"
                  />

                  {/* Network connection lines */}
                  <g stroke="#60A5FA" strokeOpacity="0.28" strokeWidth="1" strokeDasharray="3 3">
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
                        {node.active && (
                          <circle
                            cx={node.x}
                            cy={node.y}
                            r={isSelected ? 11 : 8}
                            fill={isSelected ? "#34D399" : "#60A5FA"}
                            fillOpacity="0.22"
                          />
                        )}
                        <circle
                          cx={node.x}
                          cy={node.y}
                          r={isSelected ? 5 : node.active ? 4 : 3}
                          fill={node.active ? "#34D399" : "#93C5FD"}
                          stroke="#0F172A"
                          strokeWidth="1.5"
                        />
                      </g>
                    );
                  })}
                </svg>
              </div>

              {/* Right Map Info Panel */}
              <div className="md:col-span-5 flex flex-col gap-4">
                <div className="rounded-xl bg-white/10 backdrop-blur border border-white/15 p-3.5">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-[11px] uppercase tracking-wider font-semibold text-emerald-300">
                      {hoveredNode.active ? "Active Pilot Node" : "National Grid Node"}
                    </span>
                    <MapPin className="w-3.5 h-3.5 text-emerald-300" />
                  </div>
                  <div className="text-base font-bold text-white">{hoveredNode.label}</div>
                  <div className="text-xs text-slate-300 mt-0.5">{hoveredNode.sub}</div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl bg-white/5 border border-white/10 p-3">
                    <div className="text-lg font-bold text-white">15</div>
                    <div className="text-[11px] text-slate-300">Civic Departments</div>
                  </div>
                  <div className="rounded-xl bg-white/5 border border-white/10 p-3">
                    <div className="text-lg font-bold text-emerald-300">90+</div>
                    <div className="text-[11px] text-slate-300">Mapped Offices</div>
                  </div>
                  <div className="rounded-xl bg-white/5 border border-white/10 p-3">
                    <div className="text-lg font-bold text-blue-300">6</div>
                    <div className="text-[11px] text-slate-300">Pilot Districts</div>
                  </div>
                  <div className="rounded-xl bg-white/5 border border-white/10 p-3">
                    <div className="text-lg font-bold text-amber-300">AI</div>
                    <div className="text-[11px] text-slate-300">Gate &amp; SLA Audit</div>
                  </div>
                </div>

                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Hover or tap nodes on the India map to inspect active civic corridors.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Right: Unified Citizen & Departmental Sign-In Card */}
        <section className="lg:col-span-5">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-lg p-6 sm:p-7">
            {/* Top Mode Switcher: Citizen vs Department */}
            <div
              className="grid grid-cols-2 p-1 rounded-xl bg-slate-100 border border-slate-200 mb-6"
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
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-sm font-semibold transition ${
                  portalTab === "citizen"
                    ? "bg-white text-blue-700 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Users className="w-4 h-4" />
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
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-sm font-semibold transition ${
                  portalTab === "department"
                    ? "bg-white text-blue-700 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Building2 className="w-4 h-4" />
                <span>Department Login</span>
              </button>
            </div>

            {portalTab === "citizen" ? (
              <div className="space-y-5">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    Citizen Civic Portal
                  </h2>
                  <p className="text-sm text-slate-600 mt-1">
                    Report local infrastructure issues in 30 seconds and track repairs
                    from submission to verified closure.
                  </p>
                </div>

                <div className="space-y-2.5 rounded-xl bg-slate-50 border border-slate-200 p-4">
                  <div className="flex items-start gap-2.5 text-sm text-slate-700">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                    <span>Live GPS &amp; AI camera check prevents duplicate/invalid reports</span>
                  </div>
                  <div className="flex items-start gap-2.5 text-sm text-slate-700">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                    <span>Auto-routed to the exact District, Taluka &amp; Ward office</span>
                  </div>
                  <div className="flex items-start gap-2.5 text-sm text-slate-700">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                    <span>Before/After repair proof with Citizen Approve or Reopen</span>
                  </div>
                </div>

                <a
                  href={CITIZEN_APP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#1D4ED8] to-[#2563EB] hover:from-[#1E40AF] hover:to-[#1D4ED8] text-white font-semibold py-3 px-4 text-sm shadow-sm transition"
                >
                  <span>Continue to Citizen Login &amp; Reporting</span>
                  <ArrowRight className="w-4 h-4" />
                </a>

                <p className="text-xs text-center text-slate-500">
                  Citizens sign in using 10-digit Mobile OTP on the Citizen Portal.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    Departmental &amp; Officer Sign In
                  </h2>
                  <p className="text-sm text-slate-600 mt-1">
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
                        className={`text-left rounded-xl border p-2.5 transition ${
                          active
                            ? "border-blue-600 bg-blue-50/70 text-blue-900 shadow-sm"
                            : "border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                        }`}
                      >
                        <div className="flex items-center gap-1.5 font-semibold text-xs">
                          <Icon
                            className={`w-3.5 h-3.5 ${
                              active ? "text-blue-600" : "text-slate-500"
                            }`}
                          />
                          <span>{role.label}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">
                          {role.shortDesc}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {errorMsg && (
                  <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
                    {errorMsg}
                  </div>
                )}

                {infoMsg && (
                  <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-700">
                    {infoMsg}
                  </div>
                )}

                {roleChoice === "JE" ? (
                  <form onSubmit={handleJeSubmit} className="space-y-3.5">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        JE Employee ID
                      </label>
                      <input
                        type="text"
                        value={jeEmployeeId}
                        onChange={(e) => setJeEmployeeId(e.target.value)}
                        placeholder="e.g. MH-SAN-JE-042"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        4-Digit Field PIN
                      </label>
                      <input
                        type="password"
                        value={jePin}
                        onChange={(e) => setJePin(e.target.value)}
                        placeholder="••••"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                    <button
                      type="submit"
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold py-2.5 px-4 text-sm transition"
                    >
                      <span>Open JE Field Companion</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleVerifyOtp} className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Official Government Email
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="name@maharashtra.gov.in"
                          className="flex-1 min-w-0 rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                        <button
                          type="button"
                          onClick={handleSendOtp}
                          disabled={sendingOtp}
                          className="shrink-0 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white px-3.5 py-2.5 text-xs font-semibold transition"
                        >
                          {sendingOtp ? "Sending..." : otpSent ? "Resend" : "Send OTP"}
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1">
                        Allowed: .gov.in, .nic.in, .nhai.org
                      </p>
                    </div>

                    {otpSent && (
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="text-xs font-semibold text-slate-700">
                            6-Digit Verification OTP
                          </label>
                          {countdownSec > 0 && (
                            <span className="text-[11px] font-mono text-slate-500">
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
                              className="h-11 rounded-lg border border-slate-300 text-center font-mono text-base font-bold focus:outline-none focus:ring-2 focus:ring-blue-600"
                            />
                          ))}
                        </div>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={verifying || !otpSent}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#1D4ED8] to-[#2563EB] hover:from-[#1E40AF] hover:to-[#1D4ED8] disabled:opacity-50 text-white font-semibold py-2.5 px-4 text-sm shadow-sm transition"
                    >
                      <span>{verifying ? "Verifying..." : "Verify & Sign In"}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        </section>
      </main>

      {/* Compact Footer Strip */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>JanSetu Civic Governance Platform · Government of Maharashtra Pilot</span>
          <span>Geo-Verified Reporting · Automated SLA · Transparent Closure</span>
        </div>
      </footer>
    </div>
  );
};
