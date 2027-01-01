import React from "react";
import { useNavigate } from "react-router-dom";
import type { AuthUser, Locale } from "../../types/api";

/** JanSetu Official Brand Logo */
export const JanSetuLogoMark: React.FC<{ className?: string }> = ({
  className = "h-8 w-auto",
}) => (
  <img
    src="/jansetu-logo.jpg"
    alt="JanSetu"
    className={`${className} object-contain`}
  />
);

interface StitchHeaderProps {
  variant?: "tab" | "stack";
  title?: string;
  subtitle?: string;
  locale: Locale;
  onLocaleChange?: (loc: Locale) => void;
  user: AuthUser | null;
  onBack?: () => void;
  onOpenAuth: () => void;
  rightSlot?: React.ReactNode;
}

export const StitchHeader: React.FC<StitchHeaderProps> = ({
  variant = "tab",
  title = "JanSetu",
  subtitle = "Explore Map",
  locale,
  onLocaleChange,
  user,
  onBack,
  onOpenAuth,
  rightSlot,
}) => {
  const navigate = useNavigate();

  return (
    <header className="fixed top-0 left-0 right-0 z-40 mobile-glass-header">
      <div className="h-14 px-3.5 sm:px-4 max-w-6xl mx-auto flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {variant === "stack" && (
            <button
              type="button"
              aria-label="Go Back"
              onClick={onBack ?? (() => navigate(-1))}
              className="w-11 h-11 -ml-1.5 flex items-center justify-center rounded-full text-ink hover:bg-subtle mobile-pressable shrink-0"
            >
              <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
                arrow_back
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate("/")}
            className="flex items-center gap-2.5 min-w-0 text-left mobile-pressable"
          >
            <JanSetuLogoMark className="h-8 w-auto shrink-0 rounded-md" />
            {variant === "tab" ? (
              <div className="flex flex-col min-w-0">
                {title !== "JanSetu" && (
                  <span className="font-heading text-[15px] font-bold text-ink leading-none truncate">
                    {title}
                  </span>
                )}
                <span className="text-[11px] font-medium text-ink-muted truncate mt-0.5">
                  {subtitle}
                </span>
              </div>
            ) : (
              <h1 className="font-heading text-[15px] font-bold text-ink truncate">
                {title}
              </h1>
            )}
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {onLocaleChange && (
            <div
              className={`${
                rightSlot ? "hidden sm:inline-flex" : "inline-flex"
              } rounded-full bg-subtle p-0.5 border border-line`}
            >
              {(["en", "hi", "mr"] as Locale[]).map((loc) => (
                <button
                  key={loc}
                  type="button"
                  onClick={() => onLocaleChange(loc)}
                  className={`px-2 py-1 rounded-full text-[11px] font-semibold mobile-pressable ${
                    locale === loc
                      ? "bg-card text-ink shadow-card"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  {loc === "en" ? "EN" : loc === "hi" ? "हिं" : "मर"}
                </button>
              ))}
            </div>
          )}

          {rightSlot}

          {variant === "tab" && (
            <button
              type="button"
              aria-label="Public Dashboard"
              onClick={() => navigate("/dashboard")}
              className="w-10 h-10 flex items-center justify-center rounded-full text-ink-muted hover:text-ink hover:bg-subtle mobile-pressable"
            >
              <span className="material-symbols-outlined text-[21px]" aria-hidden="true">
                analytics
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenAuth}
            aria-label="Account & Role Login"
            title={
              user
                ? `${user.name || user.phoneMasked} (${user.role})`
                : "Login / Staff Portal"
            }
            className={`h-9 rounded-full bg-civic text-white flex items-center justify-center hover:bg-civic-hover mobile-pressable ${
              user ? "px-3 gap-1.5" : "w-9"
            }`}
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              person
            </span>
            {user && (
              <span className="text-[11px] font-semibold max-w-[74px] truncate">
                {user.role === "CITIZEN"
                  ? user.phoneMasked?.slice(-4) || "User"
                  : user.role === "ADMIN"
                    ? "ADMIN"
                    : user.departmentCode || "STAFF"}
              </span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
};
