import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  clearAuthSession,
  getInitials,
  getStoredAdminBadges,
  getStoredUser,
} from "../../services/v2ApiClient";
import type { AdminNavBadges } from "../../types/v2Api";

export type AdminNavKey =
  | "overview"
  | "departments"
  | "add-department"
  | "offices"
  | "ai-oversight"
  | "reports"
  | "settings";

export interface AdminBreadcrumbItem {
  label: string;
  to?: string;
  mono?: boolean;
}

interface AdminStitchLayoutProps {
  activeKey: AdminNavKey;
  breadcrumb: AdminBreadcrumbItem[];
  showStatePill?: boolean;
  stateLabel?: string;
  statusPill?: ReactNode;
  headerSearch?: {
    placeholder: string;
    value: string;
    onChange: (value: string) => void;
    widthClass?: string;
  };
  headerRight?: ReactNode;
  showProfile?: boolean;
  profileLabel?: string;
  showFooter?: boolean;
  aiLiveBadge?: boolean;
  badges?: AdminNavBadges;
  children: ReactNode;
}

interface NavItem {
  key: AdminNavKey;
  label: string;
  icon: string;
  to: string;
  badgeType?: "departments" | "offices" | "live";
}

const NAV_ITEMS: NavItem[] = [
  { key: "overview", label: "Overview", icon: "dashboard", to: "/admin/dashboard" },
  {
    key: "departments",
    label: "Departments",
    icon: "domain",
    to: "/admin/departments",
    badgeType: "departments",
  },
  {
    key: "add-department",
    label: "Add Department",
    icon: "add_business",
    to: "/admin/departments/new",
  },
  {
    key: "offices",
    label: "All Offices",
    icon: "apartment",
    to: "/admin/departments",
    badgeType: "offices",
  },
  {
    key: "ai-oversight",
    label: "Agentic AI Monitor",
    icon: "smart_toy",
    to: "/admin/ai-oversight",
    badgeType: "live",
  },
  { key: "reports", label: "Reports & SLA", icon: "analytics", to: "/admin/reports" },
  { key: "settings", label: "Settings", icon: "settings", to: "/admin/reports#kill-switch" },
];

export function AdminStitchLayout({
  activeKey,
  breadcrumb,
  showStatePill = true,
  stateLabel,
  statusPill,
  headerSearch,
  headerRight,
  showProfile = true,
  profileLabel,
  showFooter = false,
  aiLiveBadge = false,
  badges,
  children,
}: AdminStitchLayoutProps) {
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [storedBadges, setStoredBadges] = useState<AdminNavBadges | null>(() =>
    getStoredAdminBadges()
  );
  const user = getStoredUser();

  useEffect(() => {
    if (badges) {
      setStoredBadges(badges);
    }
  }, [badges]);

  const effectiveBadges = badges || storedBadges;
  const resolvedName = profileLabel || user?.fullName || user?.name || "System Admin";
  const resolvedRole = user?.role ? user.role.replace(/_/g, " ") : "ADMIN";
  const resolvedInitials = getInitials(user?.fullName || user?.name || "SA");
  const resolvedStatePill =
    stateLabel ||
    (user?.stateName ? `${user.stateName} • State Governance` : user?.stateCode ? `${user.stateCode} • State Governance` : "State Governance");

  const handleSignOut = () => {
    clearAuthSession();
    navigate("/admin/login", { replace: true });
  };

  const renderBadge = (item: NavItem, isActive: boolean) => {
    if (item.badgeType === "live") {
      if (!aiLiveBadge && !effectiveBadges?.aiLive && !isActive) return null;
      return (
        <span className="bg-tertiary-fixed text-on-tertiary-fixed-variant font-label-mono text-label-mono px-2 py-0.5 rounded-full shrink-0">
          LIVE
        </span>
      );
    }
    if (item.badgeType === "departments" && typeof effectiveBadges?.departmentsCount === "number") {
      return (
        <span className="bg-surface-container-highest text-on-surface-variant font-label-mono text-label-mono px-1.5 py-0.5 rounded-full shrink-0">
          {effectiveBadges.departmentsCount}
        </span>
      );
    }
    if (item.badgeType === "offices" && typeof effectiveBadges?.officesCount === "number") {
      return (
        <span className="bg-surface-container-highest text-on-surface-variant font-label-mono text-label-mono px-1.5 py-0.5 rounded-full shrink-0">
          {effectiveBadges.officesCount}
        </span>
      );
    }
    return null;
  };

  const renderSidebarContent = (onNavigate?: () => void) => (
    <>
      <div>
        {/* Brand Header */}
        <div className="h-16 px-4 flex items-center justify-between border-b border-outline-variant">
          <Link
            to="/admin/dashboard"
            onClick={onNavigate}
            className="flex items-center gap-2.5 min-w-0"
          >
            <div className="w-7 h-7 rounded-lg bg-primary-container flex items-center justify-center text-on-primary shadow-sm shrink-0">
              <span
                className="material-symbols-outlined"
                style={{ fontSize: 16, fontVariationSettings: "'FILL' 1, 'wght' 400, 'GRAD' 0, 'opsz' 20" }}
              >
                account_balance
              </span>
            </div>
            <span className="font-headline-sm text-headline-sm text-on-surface tracking-tight">
              JanSetu
            </span>
          </Link>
          <div className="flex items-center gap-1.5">
            <span className="bg-secondary-container text-on-secondary-fixed-variant font-label-md text-label-md px-2 py-0.5 rounded-full">
              {resolvedRole}
            </span>
            {onNavigate && (
              <button
                type="button"
                aria-label="Close menu"
                onClick={onNavigate}
                className="lg:hidden p-1 rounded-lg text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface"
              >
                <span className="material-symbols-outlined" style={{ fontSize: 20 }}>
                  close
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Navigation Links */}
        <nav aria-label="Admin Sidebar Navigation" className="p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const isActive = item.key === activeKey;
            return (
              <Link
                key={item.key}
                to={item.to}
                onClick={onNavigate}
                aria-current={isActive ? "page" : undefined}
                className={
                  isActive
                    ? "flex items-center justify-between px-3 py-2 rounded-lg bg-primary-fixed text-primary font-label-lg text-label-lg transition-colors"
                    : "flex items-center justify-between px-3 py-2 rounded-lg text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface font-label-lg text-label-lg transition-colors"
                }
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="material-symbols-outlined shrink-0"
                    style={{
                      fontSize: 18,
                      fontVariationSettings: isActive
                        ? "'FILL' 1, 'wght' 400, 'GRAD' 0, 'opsz' 20"
                        : "'FILL' 0, 'wght' 400, 'GRAD' 0, 'opsz' 20",
                    }}
                  >
                    {item.icon}
                  </span>
                  <span className="truncate">{item.label}</span>
                </div>
                {renderBadge(item, isActive)}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Bottom Autonomous AI Status Pill & Sign Out */}
      <div className="p-3 border-t border-outline-variant space-y-2">
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-surface-container-lowest border border-outline-variant">
          <span className="w-2 h-2 rounded-full bg-tertiary-container animate-pulse shrink-0" />
          <span className="font-label-md text-label-md text-on-surface truncate">
            AI Engine • Autonomous
          </span>
        </div>
        <button
          type="button"
          onClick={handleSignOut}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-surface-container-lowest border border-outline-variant text-on-surface-variant hover:text-on-error-container hover:bg-error-container/30 hover:border-error-container font-label-md text-label-md transition-colors"
        >
          <span className="material-symbols-outlined" style={{ fontSize: 16 }}>
            logout
          </span>
          <span>Sign Out</span>
        </button>
      </div>
    </>
  );

  return (
    <div className="min-h-screen w-full max-w-full bg-background text-on-surface flex overflow-x-clip">
      {/* Desktop Fixed 240px Left Sidebar */}
      <aside className="hidden lg:flex lg:fixed lg:inset-y-0 lg:left-0 z-30 w-60 shrink-0 bg-surface-container-low border-r border-outline-variant flex-col justify-between h-screen overflow-y-auto">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer Overlay (< lg) */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-inverse-surface/40 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[82vw] h-full bg-surface-container-low border-r border-outline-variant flex flex-col justify-between shadow-xl overflow-y-auto">
            {renderSidebarContent(() => setMobileMenuOpen(false))}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0 max-w-full lg:pl-60">
        {/* White Top Bar */}
        <header className="bg-surface-container-lowest border-b border-outline-variant px-4 sm:px-6 py-3 flex items-center justify-between gap-3 sticky top-0 z-20 min-w-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            {/* Mobile Hamburger */}
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 -ml-1 rounded-lg text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface border border-outline-variant shrink-0"
            >
              <span className="material-symbols-outlined" style={{ fontSize: 20 }}>
                menu
              </span>
            </button>

            <nav
              aria-label="Breadcrumb"
              className="flex items-center gap-1.5 font-body-md text-body-md min-w-0 overflow-hidden"
            >
              {breadcrumb.map((item, idx) => {
                const isLast = idx === breadcrumb.length - 1;
                return (
                  <span key={`${item.label}-${idx}`} className="flex items-center gap-1.5 min-w-0">
                    {idx > 0 && <span className="text-outline shrink-0">/</span>}
                    {item.to && !isLast ? (
                      <Link
                        to={item.to}
                        className="text-on-surface-variant hover:text-on-surface transition-colors truncate"
                      >
                        {item.label}
                      </Link>
                    ) : (
                      <span
                        className={
                          isLast
                            ? item.mono
                              ? "text-on-surface font-label-mono text-label-mono truncate"
                              : "text-on-surface font-label-lg text-label-lg truncate"
                            : "text-on-surface-variant truncate"
                        }
                      >
                        {item.label}
                      </span>
                    )}
                  </span>
                );
              })}
            </nav>

            {showStatePill && (
              <span className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary-fixed/60 text-on-primary-fixed-variant font-label-md text-label-md shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-primary-container" />
                {resolvedStatePill}
              </span>
            )}

            {statusPill}
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {headerSearch && (
              <div className={`relative hidden md:block ${headerSearch.widthClass ?? "w-64 lg:w-72"}`}>
                <span
                  className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline pointer-events-none"
                  style={{ fontSize: 16 }}
                >
                  search
                </span>
                <input
                  type="text"
                  value={headerSearch.value}
                  onChange={(e) => headerSearch.onChange(e.target.value)}
                  placeholder={headerSearch.placeholder}
                  className="w-full pl-9 pr-3 py-1.5 bg-surface-container-low border border-outline-variant rounded-lg font-body-sm text-body-sm text-on-surface placeholder-outline focus:outline-none focus:border-primary-container focus:ring-2 focus:ring-primary-fixed transition-all"
                />
              </div>
            )}

            {headerRight}

            {!headerRight && (
              <button
                type="button"
                aria-label="Notifications"
                className="relative p-2 rounded-lg text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface border border-outline-variant transition-colors"
              >
                <span className="material-symbols-outlined" style={{ fontSize: 18 }}>
                  notifications
                </span>
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-primary-container" />
              </button>
            )}

            {showProfile && (
              <div className="flex items-center gap-2.5 pl-2 border-l border-outline-variant">
                <div className="w-7 h-7 rounded-full bg-primary-container text-on-primary flex items-center justify-center font-label-md text-label-md shrink-0">
                  {resolvedInitials}
                </div>
                <span className="hidden sm:inline font-label-md text-label-md text-on-surface whitespace-nowrap">
                  {resolvedName}
                </span>
                <button
                  type="button"
                  onClick={handleSignOut}
                  title="Sign Out"
                  aria-label="Sign out"
                  className="p-1.5 rounded-lg text-on-surface-variant hover:text-on-error-container hover:bg-error-container/30 transition-colors"
                >
                  <span className="material-symbols-outlined" style={{ fontSize: 17 }}>
                    logout
                  </span>
                </button>
              </div>
            )}
          </div>
        </header>

        {/* Main Content */}
        <div className="flex-1 flex flex-col min-w-0 max-w-full">{children}</div>

        {/* Optional Shared Footer */}
        {showFooter && (
          <footer className="bg-surface-container-lowest border-t border-outline-variant flex flex-col sm:flex-row justify-between items-center gap-3 w-full px-4 sm:px-6 py-4">
            <span className="font-body-sm text-body-sm text-on-surface-variant">
              JanSetu Admin Portal • All Systems Operational
            </span>
            <div className="flex items-center gap-6">
              <a
                href="#privacy"
                onClick={(e) => e.preventDefault()}
                className="font-label-md text-label-md text-on-surface-variant hover:text-on-surface transition-colors duration-150"
              >
                Privacy Policy
              </a>
              <a
                href="#terms"
                onClick={(e) => e.preventDefault()}
                className="font-label-md text-label-md text-on-surface-variant hover:text-on-surface transition-colors duration-150"
              >
                Terms of Service
              </a>
              <a
                href="#support"
                onClick={(e) => e.preventDefault()}
                className="font-label-md text-label-md text-on-surface-variant hover:text-on-surface transition-colors duration-150"
              >
                Support
              </a>
            </div>
          </footer>
        )}
      </div>
    </div>
  );
}
