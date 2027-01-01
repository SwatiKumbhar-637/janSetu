import React from "react";
import { NavLink, useLocation } from "react-router-dom";
import { motion } from "motion/react";
import type { AuthUser, Locale } from "../../types/api";
import { useTranslator } from "../../i18n/translations";
import { SPRING_DOCK } from "../common/MotionPrimitives";

interface MobileBottomDockProps {
  locale: Locale;
  pendingVerifyCount: number;
  user: AuthUser | null;
  onOpenReportCamera: () => void;
  onOpenProfileMenu: () => void;
}

export const MobileBottomDock: React.FC<MobileBottomDockProps> = ({
  locale,
  pendingVerifyCount,
  user,
  onOpenReportCamera,
  onOpenProfileMenu,
}) => {
  const t = useTranslator(locale);
  const location = useLocation();

  const isExploreActive =
    location.pathname === "/" || location.pathname.startsWith("/issue/");
  const isActivityActive = location.pathname.startsWith("/activity");
  const isAlertsActive = location.pathname.startsWith("/notifications");
  const isProfileActive = location.pathname.startsWith("/vote");

  const handleProfileClick = (e: React.MouseEvent) => {
    e.preventDefault();
    onOpenProfileMenu();
  };

  return (
    <nav
      aria-label="Primary Bottom Navigation"
      className="fixed bottom-0 left-0 right-0 z-40 mobile-glass-dock"
    >
      <div className="max-w-lg mx-auto flex justify-around items-center h-[68px] px-2">
        {/* 1. Explore Map */}
        <NavLink
          to="/"
          end
          className={`relative flex flex-col items-center justify-center gap-0.5 min-w-[60px] min-h-[44px] rounded-xl mobile-pressable ${
            isExploreActive ? "text-civic font-semibold" : "text-ink-muted hover:text-ink"
          }`}
        >
          {isExploreActive && (
            <motion.span
              layoutId="citizen-dock-pill"
              transition={SPRING_DOCK}
              aria-hidden="true"
              className="absolute inset-x-1 inset-y-0.5 rounded-xl bg-civic-soft/80 border border-civic-border/60"
            />
          )}
          <span className="relative z-10 material-symbols-outlined text-[22px]" aria-hidden="true">
            explore
          </span>
          <span className="relative z-10 text-[11px] leading-none">
            {locale === "en" ? "Explore" : t("mapTab")}
          </span>
        </NavLink>

        {/* 2. My Activity */}
        <NavLink
          to="/activity"
          className={`relative flex flex-col items-center justify-center gap-0.5 min-w-[60px] min-h-[44px] rounded-xl mobile-pressable ${
            isActivityActive ? "text-civic font-semibold" : "text-ink-muted hover:text-ink"
          }`}
        >
          {isActivityActive && (
            <motion.span
              layoutId="citizen-dock-pill"
              transition={SPRING_DOCK}
              aria-hidden="true"
              className="absolute inset-x-1 inset-y-0.5 rounded-xl bg-civic-soft/80 border border-civic-border/60"
            />
          )}
          <span className="relative z-10 material-symbols-outlined text-[22px]" aria-hidden="true">
            assignment
          </span>
          <span className="relative z-10 text-[11px] leading-none">Activity</span>
        </NavLink>

        {/* 3. Raised Center Civic Camera FAB */}
        <motion.button
          type="button"
          onClick={onOpenReportCamera}
          whileTap={{ scale: 0.92 }}
          transition={{ type: "spring", duration: 0.25, bounce: 0.2 }}
          aria-label="Report Issue"
          className="flex flex-col items-center justify-center -mt-6 w-14 h-14 rounded-full bg-civic text-white shadow-fab hover:bg-civic-hover ring-4 ring-card transition-colors duration-150"
        >
          <span className="material-symbols-outlined text-[25px]" aria-hidden="true">
            add_a_photo
          </span>
        </motion.button>

        {/* 4. Notifications */}
        <NavLink
          to="/notifications"
          className={`relative flex flex-col items-center justify-center gap-0.5 min-w-[60px] min-h-[44px] rounded-xl mobile-pressable ${
            isAlertsActive ? "text-civic font-semibold" : "text-ink-muted hover:text-ink"
          }`}
        >
          {isAlertsActive && (
            <motion.span
              layoutId="citizen-dock-pill"
              transition={SPRING_DOCK}
              aria-hidden="true"
              className="absolute inset-x-1 inset-y-0.5 rounded-xl bg-civic-soft/80 border border-civic-border/60"
            />
          )}
          <div className="relative z-10">
            <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
              notifications
            </span>
            {pendingVerifyCount > 0 && (
              <motion.span
                key={pendingVerifyCount}
                initial={{ scale: 0.7 }}
                animate={{ scale: 1 }}
                transition={{ type: "spring", duration: 0.32, bounce: 0.3 }}
                className="absolute -top-1 -right-2 min-w-[16px] h-[16px] px-1 rounded-full bg-error text-white text-[10px] font-bold flex items-center justify-center tabular-nums"
              >
                {pendingVerifyCount}
              </motion.span>
            )}
          </div>
          <span className="relative z-10 text-[11px] leading-none">Alerts</span>
        </NavLink>

        {/* 5. Profile / Staff Portal */}
        <a
          href="/officer"
          onClick={handleProfileClick}
          className={`relative flex flex-col items-center justify-center gap-0.5 min-w-[60px] min-h-[44px] rounded-xl mobile-pressable ${
            isProfileActive ? "text-civic font-semibold" : "text-ink-muted hover:text-ink"
          }`}
        >
          {isProfileActive && (
            <motion.span
              layoutId="citizen-dock-pill"
              transition={SPRING_DOCK}
              aria-hidden="true"
              className="absolute inset-x-1 inset-y-0.5 rounded-xl bg-civic-soft/80 border border-civic-border/60"
            />
          )}
          <span className="relative z-10 material-symbols-outlined text-[22px]" aria-hidden="true">
            person
          </span>
          <span className="relative z-10 text-[11px] leading-none">
            {user?.role === "ADMIN"
              ? "Admin"
              : user && user.role !== "CITIZEN"
                ? "Officer"
                : "Profile"}
          </span>
        </a>
      </div>
    </nav>
  );
};
