import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AnimatedDrawer, PageStage } from "../../components/ui/MotionPrimitives";
import {
  clearAuthSession,
  getInitials,
  getStoredDeptBadges,
  getStoredUser,
} from "../../services/v2ApiClient";

export type DeptNavKey =
  | "dashboard"
  | "offices"
  | "add-office"
  | "map"
  | "escalations"
  | "reports"
  | "settings";

interface DeptStitchLayoutProps {
  activeNav: DeptNavKey;
  breadcrumbParent?: string;
  breadcrumbParentTo?: string;
  breadcrumbCurrent: string;
  districtPill?: string;
  searchPlaceholder?: string;
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  officesCount?: number;
  escalationsCount?: number;
  subHeader?: React.ReactNode;
  showFooter?: boolean;
  fullHeight?: boolean;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{
  key: DeptNavKey;
  label: string;
  to: string;
  icon: string;
  badgeTone?: "neutral" | "error";
}> = [
  { key: "dashboard", label: "Dashboard", to: "/dept/dashboard", icon: "dashboard" },
  {
    key: "offices",
    label: "Offices & Heads",
    to: "/dept/offices",
    icon: "corporate_fare",
    badgeTone: "neutral",
  },
  { key: "add-office", label: "Add Office", to: "/dept/offices/new", icon: "add_business" },
  { key: "map", label: "Territory Map", to: "/dept/map", icon: "map" },
  {
    key: "escalations",
    label: "Escalations",
    to: "/dept/escalations",
    icon: "warning",
    badgeTone: "error",
  },
  { key: "reports", label: "Reports & SLA", to: "/dept/reports", icon: "analytics" },
  { key: "settings", label: "Settings", to: "/dept/settings", icon: "settings" },
];

export const DeptStitchLayout: React.FC<DeptStitchLayoutProps> = ({
  activeNav,
  breadcrumbParent = "Department",
  breadcrumbParentTo,
  breadcrumbCurrent,
  districtPill,
  searchPlaceholder = "Search offices, heads, IDs...",
  searchValue,
  onSearchChange,
  officesCount,
  escalationsCount,
  subHeader,
  showFooter = false,
  fullHeight = false,
  children,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [localSearch, setLocalSearch] = useState("");
  const navigate = useNavigate();

  const user = getStoredUser();
  const storedBadges = getStoredDeptBadges();

  const resolvedOfficesBadge =
    officesCount !== undefined ? officesCount : storedBadges?.officesCount;
  const resolvedEscalationsBadge =
    escalationsCount !== undefined ? escalationsCount : storedBadges?.escalationsCount;

  const userName = user?.fullName || user?.email?.split("@")[0] || "Department Head";
  const userInitials = getInitials(userName);
  const userRoleLabel = user?.designation || "Dept Head";

  const resolvedDistrictLabel =
    districtPill ||
    [user?.stateName || user?.stateCode, user?.districtName || user?.districtCode]
      .filter(Boolean)
      .join(" · ") ||
    user?.deptCode ||
    "Department Portal";

  useEffect(() => {
    if (searchValue !== undefined) {
      setLocalSearch(searchValue);
    }
  }, [searchValue]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  const handleLogout = () => {
    clearAuthSession();
    navigate("/dept/login", { replace: true });
  };

  const getBadgeValue = (key: DeptNavKey): number | undefined => {
    if (key === "offices") return resolvedOfficesBadge;
    if (key === "escalations") return resolvedEscalationsBadge;
    return undefined;
  };

  const renderSidebarContent = (onNavigate?: () => void) => (
    <>
      <div>
        <div className="h-14 px-4 flex items-center justify-between gap-2 border-b border-line">
          <Link
            to="/dept/dashboard"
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
            <div className="leading-tight min-w-0">
              <div className="font-display text-[15px] font-bold text-ink tracking-tight truncate">
                JanSetu
              </div>
              <div className="text-[11px] font-medium text-ink-muted uppercase tracking-wider truncate">
                Department Head
              </div>
            </div>
          </Link>
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 rounded-md text-ink-muted hover:bg-subtle hover:text-ink transition-colors duration-150"
          >
            <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">
              close
            </span>
          </button>
        </div>

        <nav aria-label="Department Navigation" className="p-2.5 space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const isActive = item.key === activeNav;
            const badgeVal = getBadgeValue(item.key);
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
                <span className="flex items-center gap-2.5 min-w-0">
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
                </span>
                {typeof badgeVal === "number" && (
                  <span
                    className={`px-1.5 py-0.5 rounded-md font-mono text-[11px] tabular-nums shrink-0 ${
                      item.badgeTone === "error"
                        ? badgeVal > 0
                          ? "bg-danger-soft text-danger-dark border border-danger-border"
                          : "bg-subtle text-ink-dim"
                        : isActive
                          ? "bg-card text-civic-deep border border-civic-border"
                          : "bg-subtle text-ink-muted"
                    }`}
                  >
                    {badgeVal}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="p-3 border-t border-line space-y-2">
        <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-md bg-canvas border border-line">
          <span className="w-1.5 h-1.5 rounded-full bg-success shrink-0" aria-hidden="true" />
          <span className="text-xs font-medium text-ink-secondary truncate">
            {user?.deptCode ? `${user.deptCode} · Online` : "State Dept · Online"}
          </span>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center justify-center gap-2 px-2.5 py-1.5 rounded-md bg-card border border-line text-xs font-medium text-ink-secondary hover:bg-danger-soft hover:border-danger-border hover:text-danger transition-colors duration-150 active:scale-[0.98]"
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
    <div
      className={`bg-canvas text-ink flex w-full overflow-x-clip ${
        fullHeight ? "min-h-[100dvh] lg:h-[100dvh] lg:overflow-hidden" : "min-h-[100dvh]"
      }`}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-3 focus:py-1.5 focus:rounded-md focus:bg-civic focus:text-white focus:text-xs focus:font-medium"
      >
        Skip to main content
      </a>

      {/* Desktop Fixed 240px Sidebar */}
      <aside className="hidden lg:flex lg:fixed lg:inset-y-0 lg:left-0 z-30 w-60 shrink-0 bg-card border-r border-line flex-col justify-between h-[100dvh] overflow-y-auto select-none">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      <AnimatedDrawer open={mobileOpen} onClose={() => setMobileOpen(false)}>
        {renderSidebarContent(() => setMobileOpen(false))}
      </AnimatedDrawer>

      {/* Main Content Area */}
      <div
        className={`flex-1 flex flex-col min-w-0 bg-canvas lg:pl-60 ${
          fullHeight ? "lg:h-full lg:overflow-hidden" : ""
        }`}
      >
        {/* Crisp White Top Bar */}
        <header className="h-14 bg-card border-b border-line px-4 sm:px-6 flex items-center justify-between gap-3 shrink-0 sticky top-0 z-20">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 -ml-1 rounded-md text-ink-secondary hover:bg-subtle hover:text-ink border border-line shrink-0 transition-colors duration-150"
            >
              <span className="material-symbols-outlined" style={{ fontSize: 19 }} aria-hidden="true">
                menu
              </span>
            </button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm min-w-0">
              {breadcrumbParentTo ? (
                <Link
                  to={breadcrumbParentTo}
                  className="text-ink-muted hover:text-ink transition-colors duration-150 truncate"
                >
                  {breadcrumbParent}
                </Link>
              ) : (
                <span className="text-ink-muted truncate">{breadcrumbParent}</span>
              )}
              <span className="text-ink-dim shrink-0" aria-hidden="true">
                /
              </span>
              <span className="text-ink font-medium truncate">{breadcrumbCurrent}</span>
            </nav>
            <span className="hidden xl:inline-flex items-center gap-1.5 pl-3 ml-1 border-l border-line text-xs text-ink-muted whitespace-nowrap shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-civic" aria-hidden="true" />
              {resolvedDistrictLabel}
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {onSearchChange && (
              <div className="relative w-52 xl:w-64 hidden md:block">
                <span
                  className="material-symbols-outlined text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ fontSize: 16 }}
                  aria-hidden="true"
                >
                  search
                </span>
                <input
                  type="search"
                  value={searchValue ?? localSearch}
                  onChange={(e) => {
                    setLocalSearch(e.target.value);
                    onSearchChange(e.target.value);
                  }}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  className="w-full h-8 pl-8 pr-3 bg-canvas border border-line rounded-md text-xs text-ink placeholder:text-ink-muted focus:bg-card focus:border-civic focus:outline-none focus:ring-2 focus:ring-civic-soft transition-colors duration-150"
                />
              </div>
            )}
            <button
              type="button"
              aria-label="Escalation notifications"
              onClick={() => navigate("/dept/escalations")}
              className="relative inline-flex h-8 w-8 items-center justify-center rounded-md text-ink-muted hover:bg-subtle hover:text-ink border border-line transition-colors duration-150"
            >
              <span className="material-symbols-outlined" style={{ fontSize: 17 }} aria-hidden="true">
                notifications
              </span>
              {typeof resolvedEscalationsBadge === "number" && resolvedEscalationsBadge > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-danger text-white font-mono text-[10px] flex items-center justify-center tabular-nums">
                  {resolvedEscalationsBadge > 99 ? "99+" : resolvedEscalationsBadge}
                </span>
              )}
            </button>
            <div className="flex items-center gap-2 pl-2 border-l border-line">
              <Link
                to="/dept/settings"
                className="w-7 h-7 rounded-full bg-civic-soft text-civic-deep border border-civic-border text-[11px] font-semibold flex items-center justify-center shrink-0"
                title={`${userName} · ${userRoleLabel}`}
              >
                {userInitials}
              </Link>
              <div className="hidden xl:block text-xs font-medium text-ink whitespace-nowrap">
                {userName}{" "}
                <span className="text-ink-muted font-normal">· {userRoleLabel}</span>
              </div>
            </div>
          </div>
        </header>

        {subHeader}

        <PageStage className="flex-1 flex flex-col min-w-0">
          <div id="main-content" className="flex-1 flex flex-col min-w-0">
            {children}
          </div>
        </PageStage>

        {showFooter && (
          <footer className="bg-card border-t border-line flex flex-col sm:flex-row justify-between items-center gap-2 w-full px-4 sm:px-6 py-3 mt-auto shrink-0">
            <div className="text-xs text-ink-muted">JanSetu Department Operations Portal</div>
            <div className="text-xs text-ink-muted">{resolvedDistrictLabel}</div>
          </footer>
        )}
      </div>
    </div>
  );
};
