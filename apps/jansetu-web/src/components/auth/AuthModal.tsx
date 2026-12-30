import React, { useEffect, useRef, useState } from "react";
import {
  RecaptchaVerifier,
  signInWithPhoneNumber,
  type ConfirmationResult,
} from "firebase/auth";
import { extractApiError } from "../../config/apiClient";
import { firebaseAuth } from "../../config/firebase";
import { verifyFirebaseCitizenToken } from "../../services/authApi";
import type { AuthTokenResponse, AuthUser, Locale } from "../../types/api";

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
  const [confirmationResult, setConfirmationResult] = useState<ConfirmationResult | null>(null);
  const [otpDigits, setOtpDigits] = useState(["", "", "", "", "", ""]);
  const [resendTimer, setResendTimer] = useState(0);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);

  useEffect(() => {
    setErrorMsg(null);
    if (!open && recaptchaRef.current) {
      recaptchaRef.current.clear();
      recaptchaRef.current = null;
    }
  }, [open]);

  useEffect(() => {
    if (resendTimer <= 0) return;
    const t = window.setInterval(
      () => setResendTimer((s) => Math.max(0, s - 1)),
      1000
    );
    return () => window.clearInterval(t);
  }, [resendTimer]);

  if (!open) return null;

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);
    try {
      const normalized = `+91${phoneDigits.replace(/\D/g, "").slice(-10)}`;
      if (recaptchaRef.current) {
        recaptchaRef.current.clear();
        recaptchaRef.current = null;
      }
      const verifier = new RecaptchaVerifier(firebaseAuth, "firebase-recaptcha-container", {
        size: "invisible",
      });
      recaptchaRef.current = verifier;
      const result = await signInWithPhoneNumber(firebaseAuth, normalized, verifier);
      setConfirmationResult(result);
      setOtpDigits(["", "", "", "", "", ""]);
      setResendTimer(30);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === "auth/unauthorized-domain") {
        setErrorMsg("Domain not authorized in Firebase Console → Authentication → Settings → Authorized domains.");
      } else if (code === "auth/too-many-requests") {
        setErrorMsg("Too many SMS requests. Please wait a few minutes and try again.");
      } else {
        setErrorMsg((err as Error)?.message || "Failed to send SMS OTP.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmationResult) return;
    setErrorMsg(null);
    setLoading(true);
    try {
      const code = otpDigits.join("");
      const cred = await confirmationResult.confirm(code);
      const firebaseIdToken = await cred.user.getIdToken();
      const res = await verifyFirebaseCitizenToken(firebaseIdToken, locale);
      const clean = phoneDigits.replace(/\D/g, "").slice(-10);
      onAuthenticated(res, `+91•••${clean.slice(-4)}`);
      setConfirmationResult(null);
      onClose();
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === "auth/invalid-verification-code") {
        setErrorMsg("Incorrect 6-digit SMS OTP. Please check and try again.");
      } else if (code === "auth/code-expired") {
        setErrorMsg("OTP expired. Please request a new SMS OTP.");
      } else {
        setErrorMsg(extractApiError(err).message);
      }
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
      document.getElementById(`otp-box-${idx + 1}`)?.focus();
    }
  };

  return (
    <div className="fixed inset-0 z-[60] bg-primary/60 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4">
      <div className="w-full max-w-[440px] max-h-[92vh] overflow-y-auto bg-surface-container-lowest rounded-t-3xl sm:rounded-3xl shadow-float border border-outline-variant/40">
        {/* Top Bar */}
        <div className="px-4 sm:px-5 pt-4 pb-3 border-b border-surface-container flex items-center justify-between gap-2">
          <h2 className="font-heading text-lg font-bold text-primary">
            JanSetu Sign In
          </h2>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-full bg-surface-container-low p-0.5">
              {(["en", "hi", "mr"] as Locale[]).map((loc) => (
                <button
                  key={loc}
                  type="button"
                  onClick={() => onLocaleChange(loc)}
                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${locale === loc
                    ? "bg-primary text-on-primary"
                    : "text-on-surface-variant"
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
              className="w-9 h-9 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-surface-container-low"
            >
              <span className="material-symbols-outlined text-[20px]">
                close
              </span>
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4">
          {/* Active Session Summary Card when signed in */}
          {currentUser && (
            <div className="p-3.5 rounded-xl bg-surface-container-low flex items-center justify-between gap-2">
              <div className="text-xs">
                <div className="font-bold text-primary">
                  {currentUser.name || "Citizen Account"}
                </div>
                {currentUser.role !== "CITIZEN" && (
                  <div className="text-[11px] text-secondary font-semibold">
                    {currentUser.designation || currentUser.role}
                    {currentUser.departmentCode
                      ? ` • ${currentUser.departmentCode}`
                      : ""}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onLogout}
                  className="px-3 py-1.5 rounded-lg bg-error-container text-on-error-container text-xs font-semibold"
                >
                  Logout
                </button>
              </div>
            </div>
          )}

          {reasonBanner && (
            <div className="px-3.5 py-2.5 rounded-xl bg-primary-fixed text-on-primary-fixed text-xs font-medium flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px]">info</span>
              <span>{reasonBanner}</span>
            </div>
          )}

          {errorMsg && (
            <div className="px-3.5 py-2.5 rounded-xl bg-error-container text-on-error-container text-xs font-semibold">
              {errorMsg}
            </div>
          )}

          <div className="space-y-4">
              <div id="firebase-recaptcha-container" />
              {!confirmationResult ? (
                <form onSubmit={handleSendOtp} className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-on-surface mb-1.5">
                      Indian Mobile Number
                    </label>
                    <div className="flex items-center rounded-xl border border-outline-variant bg-surface-container-lowest overflow-hidden focus-within:ring-2 focus-within:ring-secondary">
                      <span className="px-3.5 py-3 bg-surface-container-low border-r border-outline-variant/50 font-mono text-sm font-bold text-primary">
                        +91
                      </span>
                      <input
                        type="tel"
                        maxLength={10}
                        value={phoneDigits}
                        onChange={(e) =>
                          setPhoneDigits(e.target.value.replace(/\D/g, ""))
                        }
                        placeholder="Enter 10-digit number"
                        className="w-full px-3.5 py-3 font-mono text-sm text-on-surface focus:outline-none"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={loading || phoneDigits.length < 10}
                    className="w-full min-h-[48px] rounded-xl bg-secondary hover:bg-on-secondary-fixed-variant disabled:opacity-50 text-on-secondary font-semibold text-sm"
                  >
                    {loading ? "Sending OTP..." : "Send OTP via SMS"}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="space-y-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-on-surface-variant">
                      Sent to{" "}
                      <strong className="font-mono text-on-surface">
                        +91 {phoneDigits}
                      </strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => setConfirmationResult(null)}
                      className="text-secondary font-semibold hover:underline"
                    >
                      Change
                    </button>
                  </div>

                  <div className="grid grid-cols-6 gap-2">
                    {otpDigits.map((digit, i) => (
                      <input
                        key={i}
                        id={`otp-box-${i}`}
                        type="text"
                        inputMode="numeric"
                        maxLength={1}
                        value={digit}
                        onChange={(e) => handleOtpChar(i, e.target.value)}
                        className="h-12 text-center font-mono text-lg font-bold rounded-xl border border-outline-variant bg-surface-container-low focus:bg-surface-container-lowest focus:ring-2 focus:ring-secondary focus:outline-none"
                      />
                    ))}
                  </div>

                  <button
                    type="submit"
                    disabled={loading || otpDigits.join("").length !== 6}
                    className="w-full min-h-[48px] rounded-xl bg-secondary hover:bg-on-secondary-fixed-variant disabled:opacity-50 text-on-secondary font-semibold text-sm"
                  >
                    {loading ? "Verifying..." : "Verify & Continue"}
                  </button>

                  <div className="flex items-center justify-between text-xs text-on-surface-variant">
                    <span>
                      {resendTimer > 0
                        ? `Resend OTP in ${resendTimer}s`
                        : "Didn't receive SMS?"}
                    </span>
                    <button
                      type="button"
                      disabled={resendTimer > 0}
                      onClick={handleSendOtp}
                      className="font-semibold text-secondary disabled:opacity-40"
                    >
                      Resend OTP
                    </button>
                  </div>
                </form>
              )}
            </div>
        </div>
      </div>
    </div>
  );
};
