import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  isAllowedGovEmail,
  saveAuthSession,
  v2ApiClient,
  V2ApiError,
} from "../../services/v2ApiClient";

function formatCountdown(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export const DeptLoginPage: React.FC = () => {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<"email" | "parichay">("email");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState<string[]>(["", "", "", "", "", ""]);
  const [rememberDevice, setRememberDevice] = useState(true);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [sessionToken, setSessionToken] = useState("");
  const [countdownSec, setCountdownSec] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (countdownSec <= 0) return;
    const timer = window.setInterval(() => {
      setCountdownSec((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [countdownSec]);

  const handleSendOtp = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    const trimmed = email.trim().toLowerCase();
    if (!trimmed) {
      setErrorMsg("Please enter your official government email address.");
      return;
    }
    if (!isAllowedGovEmail(trimmed)) {
      setErrorMsg("Email must belong to an allowlisted domain (.gov.in, .nic.in, or nhai.org).");
      return;
    }

    setSendingOtp(true);
    try {
      const res = await v2ApiClient.auth.sendDeptOtp(trimmed);
      setSessionToken(res.sessionToken || "");
      setOtpSent(true);
      setCountdownSec(res.expiresInSec || 300);
      setOtp(["", "", "", "", "", ""]);
      const hint = res.demoMode && res.demoOtpHint ? ` (Demo OTP: ${res.demoOtpHint})` : "";
      setInfoMsg(`Verification code sent to ${res.maskedEmail || res.email || trimmed}.${hint}`);
      inputRefs.current[0]?.focus();
    } catch (err) {
      const message =
        err instanceof V2ApiError ? err.message : "Failed to send OTP. Please try again.";
      setErrorMsg(message);
    } finally {
      setSendingOtp(false);
    }
  };

  const handleOtpChange = (index: number, value: string) => {
    const cleaned = value.replace(/\D/g, "");
    const char = cleaned.slice(-1);
    const next = [...otp];
    next[index] = char;
    setOtp(next);
    setErrorMsg(null);
    if (char.length === 1 && index < 5) {
      inputRefs.current[index + 1]?.focus();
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
    const focusIdx = Math.min(pasted.length, 5);
    inputRefs.current[focusIdx]?.focus();
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !otp[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    const trimmedEmail = email.trim().toLowerCase();
    const otpCode = otp.join("");

    if (!isAllowedGovEmail(trimmedEmail)) {
      setErrorMsg("Email must belong to an allowlisted domain (.gov.in, .nic.in, or nhai.org).");
      return;
    }
    if (otpCode.length !== 6) {
      setErrorMsg("Please enter the complete 6-digit One-Time Password.");
      return;
    }
    if (!sessionToken) {
      setErrorMsg("Please request a new OTP before verifying.");
      return;
    }

    setVerifying(true);
    try {
      const res = await v2ApiClient.auth.verifyDeptOtp(trimmedEmail, otpCode, sessionToken);
      if (!res?.accessToken || !res?.user) {
        throw new V2ApiError("Invalid verification response from server.", 500, "INVALID_RESPONSE");
      }
      saveAuthSession(res.accessToken, res.user, rememberDevice);
      navigate("/dept/dashboard", { replace: true });
    } catch (err) {
      const message =
        err instanceof V2ApiError ? err.message : "Invalid or expired OTP. Please try again.";
      setErrorMsg(message);
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="bg-canvas text-ink antialiased min-h-[100dvh] flex flex-col lg:flex-row overflow-x-clip">
      <main className="w-full lg:w-[60%] bg-card flex flex-col justify-between min-h-[100dvh] p-6 sm:p-8 lg:p-10">
        <header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-civic flex items-center justify-center text-white shrink-0">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                account_balance
              </span>
            </div>
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-display text-lg font-semibold text-ink tracking-tight">
                JanSetu
              </span>
              <span className="px-2 py-0.5 rounded-full bg-civic-soft text-civic-deep border border-civic-border text-[11px] font-semibold tracking-wide">
                DEPT PORTAL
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
              Welcome back
            </h1>
            <p className="text-sm text-ink-muted">
              Sign in with your verified official government email.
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
                setErrorMsg(null);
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
              aria-selected={activeTab === "parichay"}
              onClick={() => {
                setActiveTab("parichay");
                setErrorMsg(null);
              }}
              className={`py-1.5 px-3 rounded-md text-xs font-medium transition-colors ${
                activeTab === "parichay"
                  ? "bg-card text-ink shadow-card"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              Parichay SSO
            </button>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="mb-4 px-3.5 py-2.5 rounded-lg bg-danger-soft border border-danger-border text-danger-dark text-xs flex items-start gap-2"
            >
              <span className="material-symbols-outlined text-[16px] shrink-0 mt-0.5" aria-hidden="true">
                error
              </span>
              <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div className="mb-4 px-3.5 py-2.5 rounded-lg bg-success-soft border border-success-border text-success-dark text-xs flex items-start gap-2">
              <span className="material-symbols-outlined text-[16px] shrink-0 mt-0.5" aria-hidden="true">
                check_circle
              </span>
              <span>{infoMsg}</span>
            </div>
          )}

          {activeTab === "parichay" ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-canvas border border-line text-ink-muted text-xs leading-relaxed">
                Government Parichay SSO integration is provisioned by the State Admin. Please sign
                in using Email OTP until SSO federation is activated for your district.
              </div>
              <button
                type="button"
                onClick={() => setActiveTab("email")}
                className="civic-btn-primary w-full h-10"
              >
                Use Email OTP Sign In
              </button>
            </div>
          ) : (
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
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setErrorMsg(null);
                    }}
                    placeholder="name@gov.in or pd.weh@nhai.org"
                    autoComplete="email"
                    className="flex-1 min-w-0 h-10 px-3 rounded-lg bg-card border border-line text-sm text-ink placeholder:text-ink-dim focus:outline-none focus:border-civic focus:ring-2 focus:ring-civic-soft transition-colors"
                  />
                  <button
                    type="button"
                    disabled={sendingOtp}
                    onClick={handleSendOtp}
                    className={`h-10 px-4 rounded-lg text-xs font-medium whitespace-nowrap transition-colors shrink-0 disabled:opacity-60 ${
                      otpSent && countdownSec > 0
                        ? "bg-success text-white hover:opacity-95"
                        : "bg-civic hover:bg-civic-hover text-white"
                    }`}
                  >
                    {sendingOtp
                      ? "Sending..."
                      : otpSent && countdownSec > 0
                        ? "OTP Sent"
                        : "Send OTP"}
                  </button>
                </div>
                <p className="mt-1.5 text-xs text-ink-muted">
                  Allowlisted domains: .gov.in, .nic.in, nhai.org
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-ink-secondary">
                    One-Time Password
                  </label>
                  {countdownSec > 0 ? (
                    <span className="font-mono text-xs text-civic tabular-nums">
                      Expires in {formatCountdown(countdownSec)}
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={sendingOtp || !email.trim()}
                      onClick={handleSendOtp}
                      className="text-xs font-medium text-civic hover:underline disabled:opacity-50"
                    >
                      {otpSent ? "Resend OTP" : "Request OTP"}
                    </button>
                  )}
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
                      aria-label={`OTP digit ${idx + 1}`}
                      onPaste={idx === 0 ? handleOtpPaste : undefined}
                      onChange={(e) => handleOtpChange(idx, e.target.value)}
                      onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                      className="w-full h-11 text-center rounded-lg border border-line bg-card font-mono text-base font-semibold text-ink tabular-nums placeholder:text-ink-dim focus:border-civic focus:ring-2 focus:ring-civic-soft focus:outline-none transition-colors"
                    />
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between pt-0.5">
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
                  onClick={() =>
                    setInfoMsg("Contact your State Administrator to provision your department email.")
                  }
                  className="text-xs font-medium text-civic hover:underline"
                >
                  Need access?
                </button>
              </div>

              <button
                type="submit"
                disabled={verifying}
                className="civic-btn-primary w-full h-10 disabled:opacity-60"
              >
                {verifying ? "Verifying..." : "Verify & Sign In"}
              </button>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-line" />
                <span className="flex-shrink mx-3 text-[11px] font-medium text-ink-dim uppercase">
                  OR
                </span>
                <div className="flex-grow border-t border-line" />
              </div>

              <button
                type="button"
                onClick={() => setActiveTab("parichay")}
                className="civic-btn-secondary w-full h-10"
              >
                <span className="material-symbols-outlined text-[16px] text-civic" aria-hidden="true">
                  verified_user
                </span>
                <span>Continue with Government Parichay ID</span>
              </button>
            </form>
          )}
        </div>

        <div className="h-4 hidden lg:block" />
      </main>

      <aside className="w-full lg:w-[40%] bg-canvas border-t lg:border-t-0 lg:border-l border-line flex flex-col justify-between p-6 sm:p-8 lg:p-12 lg:min-h-[100dvh]">
        <div className="my-auto max-w-[420px] mx-auto w-full space-y-6">
          <div>
            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-card border border-line text-[11px] font-semibold tracking-wide text-ink-secondary mb-4">
              DEPARTMENT HEAD PORTAL
            </span>
            <h2 className="font-display text-2xl font-semibold tracking-tight text-ink leading-snug">
              Unified governance across every district office.
            </h2>
          </div>

          <div className="space-y-3">
            {[
              {
                icon: "domain",
                title: "Office-Level Control",
                desc: "Manage taluka and district workflows, officer rosters, and citizen escalations from one console.",
              },
              {
                icon: "shield_lock",
                title: "Verified .gov.in / .nic.in Access",
                desc: "Enforced domain verification with Parichay SSO and time-bound OTP session security.",
              },
              {
                icon: "monitoring",
                title: "Real-Time SLA Oversight",
                desc: "Track grievance resolution timelines and service-level compliance across departments.",
              },
            ].map((item) => (
              <div key={item.title} className="civic-card p-4 flex items-start gap-3.5">
                <div className="w-9 h-9 rounded-lg bg-civic-soft flex items-center justify-center text-civic shrink-0">
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    {item.icon}
                  </span>
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-ink">{item.title}</h3>
                  <p className="text-xs text-ink-muted mt-0.5 leading-relaxed">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <footer className="pt-6 mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-line max-w-[420px] mx-auto w-full">
          <span className="text-xs text-ink-muted">Government of Maharashtra · Civic Ops Suite</span>
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-success">
            <span className="w-2 h-2 rounded-full bg-success" aria-hidden="true" />
            All systems operational
          </div>
        </footer>
      </aside>
    </div>
  );
};
