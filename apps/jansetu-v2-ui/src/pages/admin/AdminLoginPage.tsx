import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  V2ApiError,
  isAllowedGovEmail,
  saveAuthSession,
  v2ApiClient,
} from "../../services/v2ApiClient";

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, seconds);
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function AdminLoginPage() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<"email" | "sso">("email");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState<string[]>(["", "", "", "", "", ""]);
  const [rememberDevice, setRememberDevice] = useState(true);

  const [sessionToken, setSessionToken] = useState("");
  const [expiresInSec, setExpiresInSec] = useState(0);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [demoHint, setDemoHint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (expiresInSec <= 0) return;
    const timer = window.setInterval(() => {
      setExpiresInSec((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [expiresInSec]);

  const handleSendOtp = async () => {
    setError(null);
    setInfoMsg(null);
    setDemoHint(null);

    const normalized = email.trim().toLowerCase();
    if (!normalized) {
      setError("Please enter your official government email address.");
      return;
    }
    if (!isAllowedGovEmail(normalized)) {
      setError(
        "Email domain not allowed. Use an official .gov.in, .nic.in, or nhai.org address."
      );
      return;
    }

    setSendingOtp(true);
    try {
      const res = await v2ApiClient.auth.sendDeptOtp(normalized, "ADMIN");
      setSessionToken(res.sessionToken);
      setExpiresInSec(res.expiresInSec || 300);
      setOtpSent(true);
      setOtp(["", "", "", "", "", ""]);
      if (res.demoMode && res.demoOtpHint) {
        setDemoHint(res.demoOtpHint);
      }
      setInfoMsg(`Verification code sent to ${res.maskedEmail || normalized}.`);
      window.setTimeout(() => inputRefs.current[0]?.focus(), 50);
    } catch (err) {
      const message =
        err instanceof V2ApiError ? err.message : "Unable to send OTP. Please try again.";
      setError(message);
    } finally {
      setSendingOtp(false);
    }
  };

  const handleOtpChange = (index: number, value: string) => {
    const clean = value.replace(/\D/g, "").slice(-1);
    const next = [...otp];
    next[index] = clean;
    setOtp(next);
    if (clean && index < inputRefs.current.length - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !otp[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handleOtpPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    const next = ["", "", "", "", "", ""];
    pasted.split("").forEach((ch, idx) => {
      next[idx] = ch;
    });
    setOtp(next);
    const focusIdx = Math.min(pasted.length, 5);
    inputRefs.current[focusIdx]?.focus();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const normalized = email.trim().toLowerCase();
    if (!isAllowedGovEmail(normalized)) {
      setError(
        "Email domain not allowed. Use an official .gov.in, .nic.in, or nhai.org address."
      );
      return;
    }
    if (!sessionToken) {
      setError("Please click 'Send OTP' first to request a verification code.");
      return;
    }
    const otpCode = otp.join("");
    if (otpCode.length !== 6) {
      setError("Please enter the complete 6-digit verification code.");
      return;
    }

    setVerifying(true);
    try {
      const res = await v2ApiClient.auth.verifyDeptOtp(normalized, otpCode, sessionToken);

      if ((res.user?.role || "").toUpperCase() !== "ADMIN") {
        setError(
          `Access denied: This account has role "${res.user?.role || "UNKNOWN"}". Super Admin Portal requires the ADMIN role.`
        );
        return;
      }

      saveAuthSession(res.accessToken, res.user, rememberDevice);
      navigate("/admin/dashboard", { replace: true });
    } catch (err) {
      const message =
        err instanceof V2ApiError
          ? err.message
          : "Verification failed. Please check the code and try again.";
      setError(message);
    } finally {
      setVerifying(false);
    }
  };

  return (
    <main className="min-h-[100dvh] w-full flex flex-col lg:flex-row bg-canvas text-ink antialiased overflow-x-clip">
      {/* Left 60% Auth Panel */}
      <section className="w-full lg:w-[60%] bg-card flex flex-col justify-between p-6 lg:p-10 min-h-[100dvh]">
        <header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-civic flex items-center justify-center text-white shrink-0">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                shield_person
              </span>
            </div>
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-display text-lg font-semibold text-ink tracking-tight">
                JanSetu
              </span>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-subtle text-ink-secondary text-[11px] font-semibold tracking-wide border border-line">
                SUPER ADMIN
              </span>
            </div>
          </div>
          <Link
            to="/"
            className="text-xs font-medium text-ink-muted hover:text-ink transition-colors whitespace-nowrap"
          >
            All Portals
          </Link>
        </header>

        <div className="w-full max-w-[400px] mx-auto my-auto py-8">
          <div className="mb-6">
            <h1 className="font-display text-2xl font-semibold tracking-tight text-ink mb-1">
              Admin Control Sign In
            </h1>
            <p className="text-sm text-ink-muted">
              System governance &amp; Agentic AI oversight console.
            </p>
          </div>

          <div
            className="grid grid-cols-2 p-1 rounded-lg bg-subtle border border-line mb-6"
            role="tablist"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "email"}
              onClick={() => {
                setActiveTab("email");
                setError(null);
              }}
              className={`py-1.5 px-3 rounded-md text-xs font-medium transition-colors ${
                activeTab === "email"
                  ? "bg-card text-ink shadow-card"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              Email OTP
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "sso"}
              onClick={() => {
                setActiveTab("sso");
                setError(null);
              }}
              className={`py-1.5 px-3 rounded-md text-xs font-medium transition-colors ${
                activeTab === "sso"
                  ? "bg-card text-ink shadow-card"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              Parichay SSO
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 p-3 rounded-lg bg-danger-soft border border-danger-border text-danger-dark text-xs flex items-start gap-2"
            >
              <span className="material-symbols-outlined text-[16px] shrink-0 mt-0.5" aria-hidden="true">
                error
              </span>
              <span>{error}</span>
            </div>
          )}

          {infoMsg && !error && (
            <div className="mb-4 p-3 rounded-lg bg-success-soft border border-success-border text-success-dark text-xs flex items-start gap-2">
              <span className="material-symbols-outlined text-[16px] shrink-0 mt-0.5" aria-hidden="true">
                check_circle
              </span>
              <span>{infoMsg}</span>
            </div>
          )}

          {demoHint && (
            <div className="mb-4 p-3 rounded-lg bg-civic-soft border border-civic-border text-civic-deep font-mono text-xs flex items-center justify-between gap-2 tabular-nums">
              <span>Demo OTP Hint</span>
              <span className="font-semibold tracking-widest">{demoHint}</span>
            </div>
          )}

          {activeTab === "email" ? (
            <form className="space-y-5" onSubmit={handleSubmit}>
              <div>
                <label
                  htmlFor="official-email"
                  className="block text-xs font-medium text-ink-secondary mb-1.5"
                >
                  Official Email
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="official-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="name@gov.in"
                    className="flex-1 min-w-0 h-10 px-3 rounded-lg bg-card border border-line text-sm text-ink placeholder:text-ink-dim focus:outline-none focus:border-civic focus:ring-2 focus:ring-civic-soft transition-colors"
                  />
                  <button
                    type="button"
                    disabled={sendingOtp}
                    onClick={handleSendOtp}
                    className={`h-10 px-4 rounded-lg text-xs font-medium whitespace-nowrap transition-colors shrink-0 disabled:opacity-60 ${
                      otpSent && expiresInSec > 0
                        ? "bg-success text-white hover:opacity-95"
                        : "bg-civic hover:bg-civic-hover text-white"
                    }`}
                  >
                    {sendingOtp
                      ? "Sending..."
                      : otpSent && expiresInSec > 0
                        ? "Resend OTP"
                        : "Send OTP"}
                  </button>
                </div>
                <p className="mt-1.5 text-xs text-ink-muted flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                    verified_user
                  </span>
                  Must end in .gov.in, .nic.in, or nhai.org
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-ink-secondary">
                    6-Digit Verification Code
                  </label>
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      expiresInSec > 0 ? "text-civic" : "text-ink-dim"
                    }`}
                  >
                    {expiresInSec > 0 ? formatCountdown(expiresInSec) : otpSent ? "Expired" : "—"}
                  </span>
                </div>
                <div className="grid grid-cols-6 gap-2">
                  {otp.map((digit, idx) => (
                    <input
                      key={idx}
                      ref={(el) => {
                        inputRefs.current[idx] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      autoComplete={idx === 0 ? "one-time-code" : "off"}
                      maxLength={1}
                      value={digit}
                      placeholder="•"
                      onChange={(e) => handleOtpChange(idx, e.target.value)}
                      onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                      onPaste={handleOtpPaste}
                      aria-label={`OTP digit ${idx + 1}`}
                      className="h-11 w-full text-center rounded-lg bg-card border border-line font-mono text-base font-semibold text-ink tabular-nums placeholder:text-ink-dim focus:outline-none focus:border-civic focus:ring-2 focus:ring-civic-soft transition-colors"
                    />
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between pt-0.5 gap-2">
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberDevice}
                    onChange={(e) => setRememberDevice(e.target.checked)}
                    className="w-4 h-4 rounded border-line-strong text-civic focus:ring-civic-soft"
                  />
                  <span className="text-xs text-ink-muted">Remember this device for 12h</span>
                </label>
                <button
                  type="button"
                  onClick={() => setInfoMsg("Contact State IT Helpdesk for Super Admin OTP resets.")}
                  className="text-xs font-medium text-civic hover:underline whitespace-nowrap"
                >
                  Security Help?
                </button>
              </div>

              <button
                type="submit"
                disabled={verifying}
                className="civic-btn-primary w-full h-10 disabled:opacity-60"
              >
                <span>{verifying ? "Verifying..." : "Verify & Sign In"}</span>
                {!verifying && (
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    arrow_forward
                  </span>
                )}
              </button>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-line" />
                <span className="shrink mx-3 text-[11px] font-medium text-ink-dim uppercase">OR</span>
                <div className="flex-grow border-t border-line" />
              </div>

              <button
                type="button"
                onClick={() => setActiveTab("sso")}
                className="civic-btn-secondary w-full h-10"
              >
                <span className="material-symbols-outlined text-[16px] text-ink-muted" aria-hidden="true">
                  key
                </span>
                <span>Sign in with Parichay / Hardware Key</span>
              </button>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-canvas border border-line space-y-1.5">
                <div className="flex items-center gap-2 text-ink text-sm font-semibold">
                  <span className="material-symbols-outlined text-civic text-[18px]" aria-hidden="true">
                    badge
                  </span>
                  <span>NIC Parichay Federated Identity</span>
                </div>
                <p className="text-xs text-ink-muted leading-relaxed">
                  Parichay SSO federation is provisioned at the State gateway. Use official Email
                  OTP sign-in for this environment.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveTab("email");
                  setInfoMsg("Please sign in with your official government Email OTP.");
                }}
                className="civic-btn-primary w-full h-10"
              >
                Use Official Email OTP
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("email")}
                className="civic-btn-secondary w-full h-10"
              >
                Back to Email OTP
              </button>
            </div>
          )}
        </div>

        <div className="h-4 hidden lg:block" />
      </section>

      {/* Right 40% Governance Overview */}
      <aside className="w-full lg:w-[40%] bg-canvas border-t lg:border-t-0 lg:border-l border-line flex flex-col justify-between p-8 lg:p-12 lg:min-h-[100dvh]">
        <div className="my-auto max-w-[420px] mx-auto w-full space-y-6">
          <div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-civic-soft text-civic-deep border border-civic-border text-[11px] font-semibold tracking-wide mb-4">
              <span className="w-1.5 h-1.5 rounded-full bg-civic" aria-hidden="true" />
              SYSTEM ADMINISTRATION
            </span>
            <h2 className="font-display text-2xl font-semibold tracking-tight text-ink leading-snug">
              Oversee every department. Let Agentic AI handle triage.
            </h2>
          </div>

          <div className="space-y-3">
            {[
              {
                icon: "domain_add",
                title: "Department Onboarding",
                desc: "Create departments & assign verified Dept Heads.",
              },
              {
                icon: "monitoring",
                title: "Unified Office Monitoring",
                desc: "Track SLA compliance across every office & district.",
              },
              {
                icon: "smart_toy",
                title: "Agentic AI Operations",
                desc: "Autonomous flags, triage auditing & social kill-switch.",
              },
            ].map((item) => (
              <div key={item.title} className="civic-card p-4 flex items-start gap-3.5">
                <div className="w-9 h-9 rounded-lg bg-civic-soft text-civic flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    {item.icon}
                  </span>
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-ink">{item.title}</h3>
                  <p className="text-xs text-ink-muted mt-0.5">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <footer className="pt-6 mt-8 border-t border-line flex flex-wrap items-center justify-between gap-3 max-w-[420px] mx-auto w-full">
          <span className="text-xs text-ink-muted">JanSetu Governance Core</span>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-success">
            <span className="w-2 h-2 rounded-full bg-success" aria-hidden="true" />
            Agentic AI Engine · Online
          </span>
        </footer>
      </aside>
    </main>
  );
}
