import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AnimatedDrawer, PageStage } from "../../components/ui/MotionPrimitives";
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
    key: "ai-oversight",
    label: "AI Monitor",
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

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileMenuOpen]);

  const effectiveBadges = badges || storedBadges;
  const resolvedName = profileLabel || user?.fullName || user?.name || "System Admin";
  const resolvedRole = user?.role ? user.role.replace(/_/g, " ") : "ADMIN";
  const resolvedInitials = getInitials(user?.fullName || user?.name || "SA");
  const resolvedStateLabel =
    stateLabel ||
    (user?.stateName
      ? `${user.stateName} · State Governance`
      : user?.stateCode
        ? `${user.stateCode} · State Governance`
        : "State Governance");

  const handleSignOut = () => {
    clearAuthSession();
    navigate("/admin/login", { replace: true });
  };

  const renderBadge = (item: NavItem, isActive: boolean) => {
    if (item.badgeType === "live") {
      const showLiveDot = aiLiveBadge || effectiveBadges?.aiLive || isActive;
      return (
        <span
          className="inline-flex items-center gap-1.5 shrink-0"
          title="AI Engine Live"
          aria-label="Live"
        >
          <span
            className={`w-2 h-2 rounded-full ${
              showLiveDot ? "bg-success" : "bg-success/60"
            }`}
          />
        </span>
      );
    }
    if (item.badgeType === "departments" && typeof effectiveBadges?.departmentsCount === "number") {
      return (
        <span
          className={`font-mono text-[11px] tabular-nums px-1.5 py-0.5 rounded-md shrink-0 ${
            isActive
              ? "bg-card text-civic-deep border border-civic-border"
              : "bg-subtle text-ink-muted"
          }`}
        >
          {effectiveBadges.departmentsCount}
        </span>
      );
    }
    if (item.badgeType === "offices" && typeof effectiveBadges?.officesCount === "number") {
      return (
        <span
          className={`font-mono text-[11px] tabular-nums px-1.5 py-0.5 rounded-md shrink-0 ${
            isActive
              ? "bg-card text-civic-deep border border-civic-border"
              : "bg-subtle text-ink-muted"
          }`}
        >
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
        <div className="h-14 px-4 flex items-center justify-between border-b border-line">
          <Link
            to="/admin/dashboard"
            onClick={onNavigate}
            className="flex items-center gap-2.5 min-w-0"
          >
            <div className="w-7 h-7 rounded-md bg-civic flex items-center justify-center text-white shrink-0">
              <span
                className="material-symbols-outlined"
                aria-hidden="true"
                style={{ fontSize: 16, fontVariationSettings: "'FILL' 1, 'wght' 500" }}
              >
                account_balance
              </span>
            </div>
            <div className="min-w-0 leading-tight">
              <span className="font-display text-[15px] font-bold text-ink tracking-tight block truncate">
                JanSetu
              </span>
              <span className="text-[11px] font-medium text-ink-muted uppercase tracking-wider block truncate">
                {resolvedRole}
              </span>
            </div>
          </Link>
          {onNavigate && (
            <button
              type="button"
              aria-label="Close navigation menu"
              onClick={onNavigate}
              className="lg:hidden p-1.5 rounded-md text-ink-muted hover:bg-subtle hover:text-ink transition-colors duration-150"
            >
              <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">
                close
              </span>
            </button>
          )}
        </div>

        {/* Navigation Links */}
        <nav aria-label="Admin Sidebar Navigation" className="p-2.5 space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const isActive = item.key === activeKey;
            return (
              <Link
                key={item.key}
                to={item.to}
                onClick={onNavigate}
                aria-current={isActive ? "page" : undefined}
                className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13.5px] font-medium transition-colors duration-150 ${
                  isActive
                    ? "bg-civic-soft text-civic-deep"
                    : "text-ink-secondary hover:bg-subtle hover:text-ink"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`material-symbols-outlined shrink-0 ${
                      isActive ? "text-civic" : "text-ink-muted group-hover:text-ink-secondary"
                    }`}
                    aria-hidden="true"
                    style={{
                      fontSize: 18,
                      fontVariationSettings: isActive
                        ? "'FILL' 1, 'wght' 500, 'opsz' 20"
                        : "'FILL' 0, 'wght' 400, 'opsz' 20",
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

      {/* Bottom AI Engine Status & Sign Out */}
      <div className="p-3 border-t border-line space-y-2">
        <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-md bg-canvas border border-line">
          <span className="w-1.5 h-1.5 rounded-full bg-success shrink-0" aria-hidden="true" />
          <span className="text-xs font-medium text-ink-secondary truncate">
            AI Engine · Autonomous
          </span>
        </div>
        <button
          type="button"
          onClick={handleSignOut}
          className="w-full flex items-center justify-center gap-2 px-2.5 py-1.5 rounded-md bg-card border border-line text-xs font-medium text-ink-secondary hover:text-danger hover:bg-danger-soft hover:border-danger-border transition-colors duration-150 active:scale-[0.98]"
        >
          <span className="material-symbols-outlined" style={{ fontSize: 15 }} aria-hidden="true">
            logout
          </span>
          <span>Sign Out</span>
        </button>
      </div>
    </>
  );

  return (
    <div className="min-h-[100dvh] w-full max-w-full bg-canvas text-ink flex overflow-x-clip">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-3 focus:py-1.5 focus:rounded-md focus:bg-civic focus:text-white focus:text-xs focus:font-medium"
      >
        Skip to main content
      </a>

      {/* Desktop Fixed 240px Left Sidebar */}
      <aside className="hidden lg:flex lg:fixed lg:inset-y-0 lg:left-0 z-30 w-60 shrink-0 bg-card border-r border-line flex-col justify-between h-[100dvh] overflow-y-auto">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer Overlay (< lg) */}
      <AnimatedDrawer open={mobileMenuOpen} onClose={() => setMobileMenuOpen(false)}>
        {renderSidebarContent(() => setMobileMenuOpen(false))}
      </AnimatedDrawer>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0 max-w-full lg:pl-60">
        {/* Crisp White Top Bar */}
        <header className="h-14 bg-card border-b border-line px-4 sm:px-6 flex items-center justify-between gap-3 sticky top-0 z-20 min-w-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 -ml-1 rounded-md text-ink-secondary hover:bg-subtle hover:text-ink border border-line shrink-0 transition-colors duration-150"
            >
              <span className="material-symbols-outlined" style={{ fontSize: 19 }} aria-hidden="true">
                menu
              </span>
            </button>

            <nav
              aria-label="Breadcrumb"
              className="flex items-center gap-1.5 text-sm min-w-0 overflow-hidden"
            >
              {breadcrumb.map((item, idx) => {
                const isLast = idx === breadcrumb.length - 1;
                return (
                  <span key={`${item.label}-${idx}`} className="flex items-center gap-1.5 min-w-0">
                    {idx > 0 && (
                      <span className="text-ink-dim shrink-0" aria-hidden="true">
                        /
                      </span>
                    )}
                    {item.to && !isLast ? (
                      <Link
                        to={item.to}
                        className="text-ink-muted hover:text-ink transition-colors duration-150 truncate"
                      >
                        {item.label}
                      </Link>
                    ) : (
                      <span
                        className={
                          isLast
                            ? item.mono
                              ? "text-ink font-mono text-xs font-medium truncate"
                              : "text-ink font-medium truncate"
                            : "text-ink-muted truncate"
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
              <span className="hidden xl:inline-flex items-center gap-1.5 pl-3 ml-1 border-l border-line text-xs text-ink-muted whitespace-nowrap shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-civic" aria-hidden="true" />
                {resolvedStateLabel}
              </span>
            )}

            {statusPill}
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {headerSearch && (
              <div className={`relative hidden md:block ${headerSearch.widthClass ?? "w-60 lg:w-72"}`}>
                <span
                  className="material-symbols-outlined absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none"
                  style={{ fontSize: 16 }}
                  aria-hidden="true"
                >
                  search
                </span>
                <input
                  type="search"
                  value={headerSearch.value}
                  onChange={(e) => headerSearch.onChange(e.target.value)}
                  placeholder={headerSearch.placeholder}
                  aria-label={headerSearch.placeholder}
                  className="w-full h-8 pl-8 pr-3 bg-canvas border border-line rounded-md text-xs text-ink placeholder:text-ink-muted focus:bg-card focus:border-civic focus:outline-none focus:ring-2 focus:ring-civic-soft transition-colors duration-150"
                />
              </div>
            )}

            {headerRight}

            {!headerRight && (
              <button
                type="button"
                aria-label="Notifications"
                className="relative inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-muted hover:bg-subtle hover:text-ink border border-line transition-colors duration-150"
              >
                <span className="material-symbols-outlined" style={{ fontSize: 17 }} aria-hidden="true">
                  notifications
                </span>
                <span
                  aria-hidden="true"
                  className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-civic"
                />
              </button>
            )}

            {showProfile && (
              <div className="flex items-center gap-2 pl-2 border-l border-line">
                <div className="w-7 h-7 rounded-full bg-civic-soft text-civic-deep border border-civic-border flex items-center justify-center text-[11px] font-semibold shrink-0">
                  {resolvedInitials}
                </div>
                <span className="hidden sm:inline text-xs font-medium text-ink whitespace-nowrap">
                  {resolvedName}
                </span>
              </div>
            )}
          </div>
        </header>

        {/* Main Content */}
        <PageStage className="flex-1 flex flex-col min-w-0 max-w-full">
          <div id="main-content" className="flex-1 flex flex-col min-w-0 max-w-full">
            {children}
          </div>
        </PageStage>

        {/* Optional Shared Footer */}
        {showFooter && (
          <footer className="bg-card border-t border-line flex flex-col sm:flex-row justify-between items-center gap-2 w-full px-4 sm:px-6 py-3 mt-auto">
            <span className="text-xs text-ink-muted">
              JanSetu Civic Operations · State Administration
            </span>
            <div className="flex items-center gap-5 text-xs text-ink-muted">
              <a
                href="#privacy"
                onClick={(e) => e.preventDefault()}
                className="hover:text-ink transition-colors duration-150"
              >
                Privacy
              </a>
              <a
                href="#terms"
                onClick={(e) => e.preventDefault()}
                className="hover:text-ink transition-colors duration-150"
              >
                Terms
              </a>
              <a
                href="#support"
                onClick={(e) => e.preventDefault()}
                className="hover:text-ink transition-colors duration-150"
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
