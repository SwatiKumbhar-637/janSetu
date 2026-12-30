import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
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
  { key: "add-office", label: "Add New Office", to: "/dept/offices/new", icon: "add_business" },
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

  const resolvedDistrictPill =
    districtPill ||
    [user?.stateName || user?.stateCode, user?.districtName || user?.districtCode]
      .filter(Boolean)
      .join(" • ") ||
    user?.deptCode ||
    "Department Portal";

  useEffect(() => {
    if (searchValue !== undefined) {
      setLocalSearch(searchValue);
    }
  }, [searchValue]);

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
        <div className="px-4 py-4 flex items-center justify-between gap-3 border-b border-outline-variant/50">
          <Link
            to="/dept/dashboard"
            onClick={onNavigate}
            className="flex items-center gap-3 min-w-0"
          >
            <div className="w-8 h-8 rounded-lg bg-primary-container flex items-center justify-center text-on-primary shrink-0">
              <span
                className="material-symbols-outlined text-[18px]"
                style={{ fontVariationSettings: "'FILL' 1" }}
              >
                account_balance
              </span>
            </div>
            <div className="leading-tight min-w-0">
              <div className="font-headline-sm text-headline-sm text-on-surface tracking-tight truncate">
                JanSetu
              </div>
              <div className="font-label-md text-label-md text-on-surface-variant truncate">
                Department Head
              </div>
            </div>
          </Link>
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        <nav aria-label="Primary Navigation" className="p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const isActive = item.key === activeNav;
            const badgeVal = getBadgeValue(item.key);
            return (
              <Link
                key={item.key}
                to={item.to}
                onClick={onNavigate}
                aria-current={isActive ? "page" : undefined}
                className={`flex items-center justify-between px-3 py-2 rounded-lg font-label-lg text-label-lg transition-colors duration-150 ${
                  isActive
                    ? "bg-primary-fixed/60 text-primary-container font-medium"
                    : "text-on-surface-variant hover:bg-surface-container hover:text-on-surface"
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="material-symbols-outlined text-[19px] shrink-0"
                    style={isActive ? { fontVariationSettings: "'FILL' 1" } : undefined}
                  >
                    {item.icon}
                  </span>
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof badgeVal === "number" && (
                  <span
                    className={`px-2 py-0.5 rounded-full font-label-mono text-label-mono tabular-nums shrink-0 ${
                      item.badgeTone === "error"
                        ? badgeVal > 0
                          ? "bg-error-container text-error"
                          : "bg-surface-container-high text-on-surface-variant"
                        : isActive
                        ? "bg-surface-container-lowest text-primary-container border border-primary-fixed-dim/50"
                        : "bg-surface-container-high text-on-surface-variant"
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

      <div className="p-4 border-t border-outline-variant/50 space-y-2.5">
        <div className="flex items-center gap-2 px-3 py-2 rounded-full bg-surface-container-lowest border border-outline-variant/60 shadow-[0_1px_2px_0_rgba(15,23,42,0.04)]">
          <span className="w-2 h-2 rounded-full bg-tertiary shrink-0" />
          <span className="font-label-md text-label-md text-on-surface truncate">
            {user?.deptCode ? `${user.deptCode} • Online` : "State Dept • Online"}
          </span>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-outline-variant/70 bg-surface-container-lowest hover:bg-error-container/30 hover:border-error/40 text-on-surface-variant hover:text-error font-label-md text-label-md transition-colors"
        >
          <span className="material-symbols-outlined text-[18px]">logout</span>
          <span>Sign Out</span>
        </button>
      </div>
    </>
  );

  return (
    <div
      className={`bg-surface text-on-surface flex w-full overflow-x-clip ${
        fullHeight ? "min-h-screen lg:h-screen lg:overflow-hidden" : "min-h-screen"
      }`}
    >
      {/* Desktop Fixed 240px Sidebar */}
      <aside className="hidden lg:flex lg:fixed lg:inset-y-0 lg:left-0 z-30 w-[240px] shrink-0 bg-surface-container-low border-r border-outline-variant/60 flex-col justify-between h-screen overflow-y-auto select-none">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-inverse-surface/40 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-[240px] max-w-[82vw] bg-surface-container-low border-r border-outline-variant/60 flex flex-col justify-between h-full z-10 shadow-xl select-none overflow-y-auto">
            {renderSidebarContent(() => setMobileOpen(false))}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div
        className={`flex-1 flex flex-col min-w-0 bg-surface lg:pl-[240px] ${
          fullHeight ? "lg:h-full lg:overflow-hidden" : ""
        }`}
      >
        {/* White Top Bar */}
        <header className="bg-surface-container-lowest border-b border-outline-variant/60 px-4 sm:px-6 py-3 flex items-center justify-between gap-3 shrink-0 sticky top-0 z-20">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 -ml-1 rounded-lg text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface shrink-0"
            >
              <span className="material-symbols-outlined text-[22px]">menu</span>
            </button>
            <div className="flex items-center gap-1.5 sm:gap-2 font-body-md text-body-md min-w-0">
              {breadcrumbParentTo ? (
                <Link
                  to={breadcrumbParentTo}
                  className="text-on-surface-variant hover:text-on-surface transition-colors truncate"
                >
                  {breadcrumbParent}
                </Link>
              ) : (
                <span className="text-on-surface-variant truncate">{breadcrumbParent}</span>
              )}
              <span className="text-outline-variant shrink-0">/</span>
              <span className="text-on-surface font-label-lg truncate">{breadcrumbCurrent}</span>
            </div>
            <span className="hidden md:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-primary-fixed text-primary font-label-md text-label-md shrink-0">
              {resolvedDistrictPill}
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-4 shrink-0">
            <div className="relative w-52 xl:w-64 hidden md:block">
              <span className="material-symbols-outlined text-[18px] text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
                search
              </span>
              <input
                type="text"
                value={onSearchChange ? searchValue ?? localSearch : localSearch}
                onChange={(e) => {
                  setLocalSearch(e.target.value);
                  onSearchChange?.(e.target.value);
                }}
                placeholder={searchPlaceholder}
                className="w-full pl-9 pr-3 py-1.5 bg-surface border border-outline-variant/70 rounded-lg font-body-sm text-body-sm text-on-surface placeholder:text-on-surface-variant/70 focus:outline-none focus:border-primary-container focus:ring-2 focus:ring-primary-fixed"
              />
            </div>
            <button
              type="button"
              aria-label="Notifications"
              onClick={() => navigate("/dept/escalations")}
              className="relative p-2 rounded-lg text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface transition-colors"
            >
              <span className="material-symbols-outlined text-[20px]">notifications</span>
              {typeof resolvedEscalationsBadge === "number" && resolvedEscalationsBadge > 0 && (
                <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-error text-on-error font-label-mono text-[10px] flex items-center justify-center tabular-nums">
                  {resolvedEscalationsBadge > 99 ? "99+" : resolvedEscalationsBadge}
                </span>
              )}
            </button>
            <div className="flex items-center gap-2.5 pl-2 border-l border-outline-variant/60">
              <Link
                to="/dept/settings"
                className="w-8 h-8 rounded-full bg-primary-fixed text-primary font-label-md text-label-md flex items-center justify-center font-semibold shrink-0"
                title={`${userName} • ${userRoleLabel}`}
              >
                {userInitials}
              </Link>
              <div className="hidden xl:block font-label-md text-label-md text-on-surface whitespace-nowrap">
                {userName}{" "}
                <span className="text-on-surface-variant font-body-sm">• {userRoleLabel}</span>
              </div>
              <button
                type="button"
                aria-label="Sign out"
                title="Sign out"
                onClick={handleLogout}
                className="p-1.5 rounded-lg text-on-surface-variant hover:bg-error-container/30 hover:text-error transition-colors"
              >
                <span className="material-symbols-outlined text-[18px]">logout</span>
              </button>
            </div>
          </div>
        </header>

        {subHeader}

        {children}

        {showFooter && (
          <footer className="bg-surface-container-lowest border-t border-outline-variant/60 flex flex-col sm:flex-row justify-between items-center gap-2 w-full px-4 sm:px-6 py-4 mt-auto shrink-0">
            <div className="font-body-sm text-body-sm text-on-surface-variant">
              JanSetu Portal • All Systems Operational
            </div>
            <div className="flex items-center gap-5 font-label-md text-label-md">
              <a
                href="#privacy"
                onClick={(e) => e.preventDefault()}
                className="text-on-surface-variant hover:text-on-surface transition-colors duration-150"
              >
                Privacy Policy
              </a>
              <a
                href="#terms"
                onClick={(e) => e.preventDefault()}
                className="text-on-surface-variant hover:text-on-surface transition-colors duration-150"
              >
                Terms of Service
              </a>
              <a
                href="#support"
                onClick={(e) => e.preventDefault()}
                className="text-on-surface-variant hover:text-on-surface transition-colors duration-150"
              >
                Support
              </a>
            </div>
          </footer>
        )}
      </div>
    </div>
  );
};
