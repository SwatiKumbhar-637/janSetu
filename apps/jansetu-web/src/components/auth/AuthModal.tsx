import React, { useEffect, useRef, useState } from "react";
import { extractApiError } from "../../config/apiClient";
import {
  sendCitizenOtp,
  verifyCitizenOtp,
} from "../../services/authApi";
import type { AuthTokenResponse, AuthUser, Locale } from "../../types/api";
import { DraggableSheet } from "../common/MotionPrimitives";

interface AuthModalProps {
  open: boolean;
  locale: Locale;
  currentUser: AuthUser | null;
  reasonBanner?: string | null;
  onLocaleChange: (loc: Locale) => void;
  onClose: () => void;
  onLogout: () => void;
  onAuthenticated: (
    payload: AuthTokenResponse,
    phoneMasked?: string
  ) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  locale,
  currentUser,
  reasonBanner,
  onLocaleChange,
  onClose,
  onLogout,
  onAuthenticated,
}) => {
  const [phoneDigits, setPhoneDigits] = useState("");
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [otpDigits, setOtpDigits] = useState(["", "", "", "", "", ""]);
  const [resendTimer, setResendTimer] = useState(0);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [demoHint, setDemoHint] = useState<string | null>(null);
  const otpRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    setErrorMsg(null);
  }, [open]);

  useEffect(() => {
    if (resendTimer <= 0) return;
    const t = window.setInterval(
      () => setResendTimer((s) => Math.max(0, s - 1)),
      1000
    );
    return () => window.clearInterval(t);
  }, [resendTimer]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);
    try {
      const normalized = `+91${phoneDigits.replace(/\D/g, "").slice(-10)}`;
      const res = await sendCitizenOtp(normalized, locale);
      setSessionToken(res.sessionToken);
      setResendTimer(res.resendAvailableInSeconds || 30);
      if (res.demoOtpHint) {
        setDemoHint(`Demo OTP: ${res.demoOtpHint}`);
        setOtpDigits(res.demoOtpHint.split(""));
      }
      window.setTimeout(() => otpRefs.current[0]?.focus(), 50);
    } catch (err) {
      setErrorMsg(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionToken) return;
    setErrorMsg(null);
    setLoading(true);
    try {
      const code = otpDigits.join("");
      const res = await verifyCitizenOtp(sessionToken, code);
      const clean = phoneDigits.replace(/\D/g, "").slice(-10);
      onAuthenticated(res, `+91•••${clean.slice(-4)}`);
      onClose();
    } catch (err) {
      setErrorMsg(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  };

  const handleOtpChar = (idx: number, val: string) => {
    const digit = val.replace(/\D/g, "").slice(-1);
    const next = [...otpDigits];
    next[idx] = digit;
    setOtpDigits(next);
    if (digit && idx < 5) {
      otpRefs.current[idx + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !otpDigits[idx] && idx > 0) {
      otpRefs.current[idx - 1]?.focus();
    }
  };

  const handleOtpPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    const next = ["", "", "", "", "", ""];
    pasted.split("").forEach((ch, i) => {
      next[i] = ch;
    });
    setOtpDigits(next);
    otpRefs.current[Math.min(pasted.length, 5)]?.focus();
  };

  return (
    <DraggableSheet
      open={open}
      onClose={onClose}
      zIndexClass="z-[60]"
      maxWidthClass="max-w-[440px]"
      ariaLabel="JanSetu Sign In"
    >
      <div className="overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom,0px)]">
        {/* Grab handle on mobile (drag down to dismiss) */}
        <div className="sm:hidden flex justify-center pt-2.5 cursor-grab active:cursor-grabbing">
          <span className="w-10 h-1 rounded-full bg-line-strong" aria-hidden="true" />
        </div>

        {/* Top Bar */}
        <div className="px-4 sm:px-5 pt-3.5 pb-3 border-b border-line flex items-center justify-between gap-2">
          <h2 className="font-heading text-lg font-semibold text-ink tracking-tight">
            JanSetu Sign In
          </h2>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-full bg-subtle border border-line p-0.5">
              {(["en", "hi", "mr"] as Locale[]).map((loc) => (
                <button
                  key={loc}
                  type="button"
                  onClick={() => onLocaleChange(loc)}
                  className={`min-h-[32px] px-2.5 rounded-full text-[11px] font-semibold transition-colors ${
                    locale === loc
                      ? "bg-civic text-white"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  {loc === "en" ? "EN" : loc === "hi" ? "हिं" : "मर"}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close login modal"
              className="w-11 h-11 rounded-full flex items-center justify-center text-ink-muted hover:bg-subtle mobile-pressable"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                close
              </span>
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4">
          {currentUser && (
            <div className="p-3.5 rounded-xl bg-canvas border border-line flex items-center justify-between gap-2">
              <div className="text-xs min-w-0">
                <div className="font-semibold text-ink truncate">
                  {currentUser.name || "Citizen Account"}
                </div>
                {currentUser.role !== "CITIZEN" && (
                  <div className="text-[11px] text-civic font-medium truncate">
                    {currentUser.designation || currentUser.role}
                    {currentUser.departmentCode
                      ? ` · ${currentUser.departmentCode}`
                      : ""}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={onLogout}
                className="min-h-[36px] px-3 rounded-lg bg-error-container text-on-error-container text-xs font-semibold mobile-pressable shrink-0"
              >
                Logout
              </button>
            </div>
          )}

          {reasonBanner && (
            <div className="px-3.5 py-2.5 rounded-xl bg-civic-soft border border-civic-border text-civic-deep text-xs font-medium flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">
                info
              </span>
              <span>{reasonBanner}</span>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="px-3.5 py-2.5 rounded-xl bg-error-container border border-error/30 text-on-error-container text-xs font-medium"
            >
              {errorMsg}
            </div>
          )}

          <div className="space-y-4">
            {!sessionToken ? (
              <form onSubmit={handleSendOtp} className="space-y-3.5">
                <div>
                  <label
                    htmlFor="citizen-phone"
                    className="block text-xs font-semibold text-ink-secondary mb-1.5"
                  >
                    Indian Mobile Number
                  </label>
                  <div className="flex items-center rounded-xl border border-line bg-card overflow-hidden focus-within:border-civic focus-within:ring-2 focus-within:ring-civic-soft">
                    <span className="px-3.5 py-3 bg-subtle border-r border-line font-mono text-sm font-semibold text-ink tabular-nums">
                      +91
                    </span>
                    <input
                      id="citizen-phone"
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel-national"
                      maxLength={10}
                      value={phoneDigits}
                      onChange={(e) =>
                        setPhoneDigits(e.target.value.replace(/\D/g, ""))
                      }
                      placeholder="Enter 10-digit number"
                      className="w-full px-3.5 py-3 font-mono text-sm text-ink placeholder:text-ink-dim focus:outline-none tabular-nums"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={loading || phoneDigits.length < 10}
                  className="w-full min-h-[48px] rounded-xl bg-civic hover:bg-civic-hover disabled:opacity-50 text-white font-semibold text-sm mobile-pressable"
                >
                  {loading ? "Sending OTP..." : "Send OTP via SMS"}
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtp} className="space-y-3.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-ink-muted">
                    Sent to{" "}
                    <strong className="font-mono text-ink tabular-nums">
                      +91 {phoneDigits}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setSessionToken(null)}
                    className="text-civic font-semibold hover:underline min-h-[32px] px-1"
                  >
                    Change
                  </button>
                </div>

                {demoHint && (
                  <div className="text-xs font-mono text-civic-deep bg-civic-soft border border-civic-border px-3 py-2 rounded-lg tabular-nums">
                    {demoHint}
                  </div>
                )}

                <div className="grid grid-cols-6 gap-2">
                  {otpDigits.map((digit, i) => (
                    <input
                      key={i}
                      ref={(el) => {
                        otpRefs.current[i] = el;
                      }}
                      id={`otp-box-${i}`}
                      type="text"
                      inputMode="numeric"
                      autoComplete={i === 0 ? "one-time-code" : "off"}
                      maxLength={1}
                      value={digit}
                      aria-label={`OTP digit ${i + 1}`}
                      onChange={(e) => handleOtpChar(i, e.target.value)}
                      onKeyDown={(e) => handleOtpKeyDown(i, e)}
                      onPaste={handleOtpPaste}
                      className="h-12 text-center font-mono text-lg font-semibold text-ink tabular-nums rounded-xl border border-line bg-canvas focus:bg-card focus:border-civic focus:ring-2 focus:ring-civic-soft focus:outline-none"
                    />
                  ))}
                </div>

                <button
                  type="submit"
                  disabled={loading || otpDigits.join("").length !== 6}
                  className="w-full min-h-[48px] rounded-xl bg-civic hover:bg-civic-hover disabled:opacity-50 text-white font-semibold text-sm mobile-pressable"
                >
                  {loading ? "Verifying..." : "Verify & Continue"}
                </button>

                <div className="flex items-center justify-between text-xs text-ink-muted">
                  <span className="tabular-nums">
                    {resendTimer > 0
                      ? `Resend OTP in ${resendTimer}s`
                      : "Didn't receive SMS?"}
                  </span>
                  <button
                    type="button"
                    disabled={resendTimer > 0}
                    onClick={handleSendOtp}
                    className="font-semibold text-civic disabled:opacity-40 min-h-[36px] px-1"
                  >
                    Resend OTP
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </DraggableSheet>
  );
};
