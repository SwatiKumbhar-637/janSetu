import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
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
    <div className="bg-surface-container-lowest text-on-surface antialiased min-h-screen flex flex-col lg:flex-row overflow-x-hidden">
      <main className="w-full lg:w-[60%] bg-surface-container-lowest flex flex-col justify-between min-h-screen p-6 sm:p-8 lg:p-10">
        <header className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-primary-container flex items-center justify-center text-on-primary shadow-sm shrink-0">
            <span className="material-symbols-outlined text-[20px]">account_balance</span>
          </div>
          <span className="font-headline-sm text-headline-sm text-on-surface tracking-tight">
            JanSetu
          </span>
          <span className="px-2.5 py-0.5 rounded-full bg-primary-fixed text-primary font-label-md text-label-md">
            DEPT PORTAL
          </span>
        </header>

        <div className="w-full max-w-[400px] mx-auto my-auto py-8">
          <div className="mb-6">
            <h1 className="font-headline-lg text-headline-lg text-on-surface mb-1.5">
              Welcome back
            </h1>
            <p className="font-body-md text-body-md text-on-surface-variant">
              Sign in with your verified official government email.
            </p>
          </div>

          <div
            className="grid grid-cols-2 p-1 rounded-lg bg-surface-container-low border border-outline-variant/60 mb-6"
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
              className={`py-1.5 px-3 rounded-md font-label-lg text-label-lg transition-all ${
                activeTab === "email"
                  ? "bg-surface-container-lowest text-on-surface shadow-sm"
                  : "text-on-surface-variant hover:text-on-surface"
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
              className={`py-1.5 px-3 rounded-md font-label-lg text-label-lg transition-all ${
                activeTab === "parichay"
                  ? "bg-surface-container-lowest text-on-surface shadow-sm"
                  : "text-on-surface-variant hover:text-on-surface"
              }`}
            >
              Parichay SSO
            </button>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="mb-4 px-3.5 py-2.5 rounded-lg bg-error-container/50 border border-error/40 text-error font-body-sm text-body-sm flex items-start gap-2"
            >
              <span className="material-symbols-outlined text-[18px] shrink-0 mt-0.5">error</span>
              <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div className="mb-4 px-3.5 py-2.5 rounded-lg bg-tertiary-fixed/40 border border-tertiary/30 text-tertiary font-body-sm text-body-sm flex items-start gap-2">
              <span className="material-symbols-outlined text-[18px] shrink-0 mt-0.5">
                check_circle
              </span>
              <span>{infoMsg}</span>
            </div>
          )}

          {activeTab === "parichay" ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-surface-container-low border border-outline-variant text-on-surface-variant font-body-sm text-body-sm">
                Government Parichay SSO integration is provisioned by the State Admin. Please sign
                in using Email OTP until SSO federation is activated for your district.
              </div>
              <button
                type="button"
                onClick={() => setActiveTab("email")}
                className="w-full py-2.5 px-4 rounded-lg bg-primary-container hover:bg-primary text-on-primary font-label-lg text-label-lg transition-colors shadow-sm"
              >
                Use Email OTP Sign In
              </button>
            </div>
          ) : (
            <form className="space-y-5" onSubmit={handleSubmit}>
              <div>
                <label
                  htmlFor="official-email"
                  className="block font-label-lg text-label-lg text-on-surface mb-1.5"
                >
                  Official Email
                </label>
                <div className="flex rounded-lg border border-outline-variant bg-surface-container-lowest overflow-hidden focus-within:border-primary-container focus-within:ring-2 focus-within:ring-primary-fixed transition-all">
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
                    className="w-full min-w-0 px-3.5 py-2.5 border-0 bg-transparent font-body-md text-body-md text-on-surface placeholder:text-on-surface-variant/60 focus:ring-0 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={sendingOtp}
                    onClick={handleSendOtp}
                    className={`px-4 py-2.5 text-on-primary font-label-lg text-label-lg whitespace-nowrap transition-colors shrink-0 disabled:opacity-60 ${
                      otpSent && countdownSec > 0
                        ? "bg-tertiary hover:bg-tertiary"
                        : "bg-primary-container hover:bg-primary"
                    }`}
                  >
                    {sendingOtp ? "Sending..." : otpSent && countdownSec > 0 ? "OTP Sent" : "Send OTP"}
                  </button>
                </div>
                <p className="mt-1.5 font-body-sm text-body-sm text-on-surface-variant">
                  Allowlisted domains: .gov.in, .nic.in, nhai.org
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="font-label-lg text-label-lg text-on-surface">
                    One-Time Password
                  </label>
                  {countdownSec > 0 ? (
                    <span className="font-label-md text-label-md text-on-surface-variant tabular-nums">
                      Expires in {formatCountdown(countdownSec)}
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={sendingOtp || !email.trim()}
                      onClick={handleSendOtp}
                      className="font-label-md text-label-md text-primary hover:underline disabled:opacity-50"
                    >
                      {otpSent ? "Resend OTP" : "Request OTP"}
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-6 gap-2 sm:gap-2.5">
                  {otp.map((digit, idx) => (
                    <input
                      key={idx}
                      ref={(el) => {
                        inputRefs.current[idx] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      maxLength={1}
                      value={digit}
                      placeholder="•"
                      onPaste={idx === 0 ? handleOtpPaste : undefined}
                      onChange={(e) => handleOtpChange(idx, e.target.value)}
                      onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                      className="w-full h-11 text-center rounded-lg border border-outline-variant bg-surface-container-lowest font-label-mono text-headline-sm text-on-surface tabular-nums focus:border-primary-container focus:ring-2 focus:ring-primary-fixed focus:outline-none transition-all"
                    />
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between pt-0.5">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberDevice}
                    onChange={(e) => setRememberDevice(e.target.checked)}
                    className="w-4 h-4 rounded border-outline-variant text-primary-container focus:ring-primary-fixed"
                  />
                  <span className="font-body-sm text-body-sm text-on-surface-variant">
                    Remember this device for 12h
                  </span>
                </label>
                <a
                  href="#need-access"
                  onClick={(e) => {
                    e.preventDefault();
                    setInfoMsg("Contact your State Administrator to provision your department email.");
                  }}
                  className="font-label-md text-label-md text-primary hover:underline"
                >
                  Need access?
                </a>
              </div>

              <button
                type="submit"
                disabled={verifying}
                className="w-full py-2.5 px-4 rounded-lg bg-primary-container hover:bg-primary text-on-primary font-label-lg text-label-lg transition-colors shadow-sm disabled:opacity-60"
              >
                {verifying ? "Verifying..." : "Verify & Sign In"}
              </button>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-outline-variant/70" />
                <span className="flex-shrink mx-3 font-label-md text-label-md text-on-surface-variant">
                  OR
                </span>
                <div className="flex-grow border-t border-outline-variant/70" />
              </div>

              <button
                type="button"
                onClick={() => setActiveTab("parichay")}
                className="w-full py-2.5 px-4 rounded-lg bg-surface-container-lowest hover:bg-surface-container-low border border-outline-variant text-on-surface font-label-lg text-label-lg transition-colors flex items-center justify-center gap-2"
              >
                <span className="material-symbols-outlined text-[18px] text-primary">
                  verified_user
                </span>
                <span>Continue with Government Parichay ID</span>
              </button>
            </form>
          )}
        </div>

        <div className="h-4" />
      </main>

      <aside
        className="w-full lg:w-[40%] bg-surface-container-low border-t lg:border-t-0 lg:border-l border-outline-variant flex flex-col justify-between p-6 sm:p-8 lg:p-12"
        style={{
          backgroundImage: "radial-gradient(#c3c6d7 1px, transparent 1px)",
          backgroundSize: "20px 20px",
        }}
      >
        <div className="my-auto space-y-8">
          <div>
            <span className="inline-flex items-center px-3 py-1 rounded-full bg-surface-container-lowest border border-outline-variant font-label-md text-label-md text-on-surface-variant mb-4">
              DEPARTMENT HEAD PORTAL
            </span>
            <h2 className="font-headline-lg text-headline-lg text-on-surface leading-tight">
              Unified governance across every district office.
            </h2>
          </div>

          <div className="space-y-3.5">
            <div className="p-4 rounded-xl bg-surface-container-lowest border border-outline-variant flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-lg bg-primary-fixed flex items-center justify-center text-primary shrink-0">
                <span className="material-symbols-outlined text-[20px]">domain</span>
              </div>
              <div>
                <h3 className="font-label-lg text-label-lg text-on-surface">
                  Office-Level Control
                </h3>
                <p className="font-body-sm text-body-sm text-on-surface-variant mt-0.5">
                  Manage taluka and district workflows, officer rosters, and citizen escalations
                  from one console.
                </p>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-surface-container-lowest border border-outline-variant flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-lg bg-primary-fixed flex items-center justify-center text-primary shrink-0">
                <span className="material-symbols-outlined text-[20px]">shield_lock</span>
              </div>
              <div>
                <h3 className="font-label-lg text-label-lg text-on-surface">
                  Verified .gov.in / .nic.in Access
                </h3>
                <p className="font-body-sm text-body-sm text-on-surface-variant mt-0.5">
                  Enforced domain verification with Parichay SSO and time-bound OTP session
                  security.
                </p>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-surface-container-lowest border border-outline-variant flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-lg bg-primary-fixed flex items-center justify-center text-primary shrink-0">
                <span className="material-symbols-outlined text-[20px]">monitoring</span>
              </div>
              <div>
                <h3 className="font-label-lg text-label-lg text-on-surface">
                  Real-Time SLA Oversight
                </h3>
                <p className="font-body-sm text-body-sm text-on-surface-variant mt-0.5">
                  Track grievance resolution timelines and service-level compliance across
                  departments.
                </p>
              </div>
            </div>
          </div>
        </div>

        <footer className="pt-8 flex flex-wrap items-center justify-between gap-3 border-t border-outline-variant/60">
          <span className="font-body-sm text-body-sm text-on-surface-variant">
            Government of Maharashtra • Civic Ops Suite
          </span>
          <div className="inline-flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-tertiary" />
            <span className="font-label-md text-label-md text-tertiary">
              All systems operational
            </span>
          </div>
        </footer>
      </aside>
    </div>
  );
};
