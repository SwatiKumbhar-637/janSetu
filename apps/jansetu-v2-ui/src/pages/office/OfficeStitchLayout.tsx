import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import "./officeStitch.css";
import { clearAuthSession, isApiConfigured } from "../../services/v2ApiClient";
import { officeApi } from "../../services/officeApi";

export type OfficeNavKey =
  | "dashboard"
  | "issues"
  | "officers"
  | "map"
  | "reviews"
  | "transfers"
  | "reports"
  | "settings";

interface OfficeStitchLayoutProps {
  activeNav: OfficeNavKey;
  breadcrumbParent: string;
  breadcrumbParentTo?: string;
  breadcrumbCurrent: string;
  breadcrumbCurrentMono?: boolean;
  profileLabel?: string;
  showHeaderSearch?: boolean;
  sidebarBorderClass?: string;
  hideReviewsNav?: boolean;
  transfersLabel?: string;
  transfersIcon?: string;
  children: React.ReactNode;
}

export const OfficeStitchLayout: React.FC<OfficeStitchLayoutProps> = ({
  activeNav,
  breadcrumbParent,
  breadcrumbParentTo,
  breadcrumbCurrent,
  breadcrumbCurrentMono = false,
  profileLabel = "Pravin Shinde • Office Head",
  showHeaderSearch = false,
  sidebarBorderClass = "border-sidebar-hover",
  hideReviewsNav = true,
  transfersLabel = "Blocked Dependencies",
  transfersIcon = "block",
  children,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [alerts, setAlerts] = useState<Array<{ semanticIssueId: string; type: string; message: string }>>([]);
  const [officeBadge, setOfficeBadge] = useState(
    localStorage.getItem("jansetu_dev_office_id") || "RD_SAN_MIR"
  );
  const navigate = useNavigate();

  const handleLogout = () => {
    clearAuthSession();
    navigate("/ops/login");
  };

  useEffect(() => {
    if (!isApiConfigured()) return;
    officeApi
      .getDashboard()
      .then((res) => {
        if (res.office?.officeId) {
          setOfficeBadge(`${res.office.officeId} • ${res.office.officeName}`);
        }
        if (Array.isArray(res.recentAlerts)) {
          setAlerts(res.recentAlerts);
        }
      })
      .catch(() => {});
  }, []);

  const handleSwitchDevOffice = () => {
    const current = localStorage.getItem("jansetu_dev_office_id") || "RD_SAN_MIR";
    const next = window.prompt(
      "Switch Office Context (e.g. RD_SAN_MIR, WS_SAN_MIR, ED_SAN_MIR):",
      current === "RD_SAN_MIR" ? "WS_SAN_MIR" : "RD_SAN_MIR"
    );
    if (!next) return;
    localStorage.setItem("jansetu_dev_office_id", next.trim());
    window.location.reload();
  };

  const navItemClass = (key: OfficeNavKey) =>
    activeNav === key
      ? "flex items-center justify-between rounded bg-primary-container px-3 py-2.5 text-on-primary-container transition-colors duration-state-change"
      : "flex items-center justify-between rounded px-3 py-2.5 text-sidebar-muted hover:bg-sidebar-hover hover:text-on-sidebar transition-colors duration-state-change";

  const sidebarContent = (
    <>
      <div className="flex flex-col gap-gutter-lg p-gutter-lg">
        {/* Brand Header */}
        <div className="flex items-center justify-between gap-2 px-2 py-1">
          <div className="flex items-center gap-gutter-md">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded bg-primary text-on-primary">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                account_balance
              </span>
            </div>
            <div className="flex flex-col">
              <span className="font-title text-title-lg text-on-sidebar leading-tight">
                JanSetu
              </span>
              <span className="font-label text-label-sm text-sidebar-muted">
                Office Head
              </span>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden inline-flex h-8 w-8 items-center justify-center rounded text-sidebar-muted hover:bg-sidebar-hover hover:text-on-sidebar"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        {/* Primary Navigation */}
        <nav aria-label="Office Head Portal" className="flex flex-col gap-1">
          <Link
            to="/office/dashboard"
            aria-current={activeNav === "dashboard" ? "page" : undefined}
            onClick={() => setMobileOpen(false)}
            className={navItemClass("dashboard")}
          >
            <span className="flex items-center gap-gutter-md">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                dashboard
              </span>
              <span className="font-label text-label-lg">Dashboard</span>
            </span>
          </Link>

          <Link
            to="/office/issues"
            aria-current={activeNav === "issues" ? "page" : undefined}
            onClick={() => setMobileOpen(false)}
            className={navItemClass("issues")}
          >
            <span className="flex items-center gap-gutter-md">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                inbox
              </span>
              <span className="font-label text-label-lg">Issues Queue</span>
            </span>
          </Link>

          <Link
            to="/office/officers"
            aria-current={activeNav === "officers" ? "page" : undefined}
            onClick={() => setMobileOpen(false)}
            className={navItemClass("officers")}
          >
            <span className="flex items-center gap-gutter-md">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                engineering
              </span>
              <span className="font-label text-label-lg">Field Officers</span>
            </span>
          </Link>

          <Link
            to="/office/map"
            aria-current={activeNav === "map" ? "page" : undefined}
            onClick={() => setMobileOpen(false)}
            className={navItemClass("map")}
          >
            <span className="flex items-center gap-gutter-md">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                map
              </span>
              <span className="font-label text-label-lg">Territory &amp; Live Map</span>
            </span>
          </Link>

          <Link
            to="/office/transfers"
            aria-current={activeNav === "transfers" ? "page" : undefined}
            onClick={() => setMobileOpen(false)}
            className={navItemClass("transfers")}
          >
            <span className="flex items-center gap-gutter-md">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                {transfersIcon}
              </span>
              <span className="font-label text-label-lg">{transfersLabel}</span>
            </span>
          </Link>

          <Link
            to="/office/reports"
            aria-current={activeNav === "reports" ? "page" : undefined}
            onClick={() => setMobileOpen(false)}
            className={navItemClass("reports")}
          >
            <span className="flex items-center gap-gutter-md">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                assessment
              </span>
              <span className="font-label text-label-lg">Reports &amp; SLA</span>
            </span>
          </Link>

          <Link
            to="/office/settings"
            aria-current={activeNav === "settings" ? "page" : undefined}
            onClick={() => setMobileOpen(false)}
            className={navItemClass("settings")}
          >
            <span className="flex items-center gap-gutter-md">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                settings
              </span>
              <span className="font-label text-label-lg">Office Settings</span>
            </span>
          </Link>
        </nav>
      </div>

      {/* Bottom Status Pill & Sign Out */}
      <div className="p-gutter-lg flex flex-col gap-2">
        <div
          className={`flex items-center gap-2 rounded-full bg-sidebar-hover px-3 py-2 border ${sidebarBorderClass}`}
        >
          <span
            className="inline-block h-2 w-2 rounded-full bg-success shrink-0"
            aria-hidden="true"
          />
          <span className="font-label text-label-md text-on-sidebar">
            BDO Office Control • Online
          </span>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-on-sidebar/90 hover:bg-sidebar-hover hover:text-on-sidebar transition-colors font-label text-label-lg"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            logout
          </span>
          <span>Sign Out</span>
        </button>
      </div>
    </>
  );

  return (
    <div className="office-stitch-root min-h-screen flex w-full overflow-x-hidden bg-background text-on-surface font-body antialiased">
      {/* Desktop Left Sidebar */}
      <aside
        className={`hidden lg:flex w-[248px] shrink-0 min-h-screen bg-sidebar text-on-sidebar flex-col justify-between border-r ${sidebarBorderClass}`}
      >
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/40"
            aria-hidden="true"
            onClick={() => setMobileOpen(false)}
          />
          <aside
            className={`relative z-10 w-[264px] max-w-[85vw] h-full bg-sidebar text-on-sidebar flex flex-col justify-between border-r ${sidebarBorderClass} overflow-y-auto shadow-xl`}
          >
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="bg-surface-container-lowest border-b border-outline-variant px-4 sm:px-gutter-xl py-3 flex items-center justify-between gap-3 lg:gap-gutter-lg min-w-0">
          <div className="flex items-center gap-2.5 lg:gap-gutter-md min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden inline-flex h-9 w-9 shrink-0 items-center justify-center rounded border border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container-low"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                menu
              </span>
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 min-w-0 truncate">
              {breadcrumbParentTo ? (
                <Link
                  to={breadcrumbParentTo}
                  className="font-label text-label-lg text-on-surface-variant hover:text-on-surface whitespace-nowrap hidden sm:inline"
                >
                  {breadcrumbParent}
                </Link>
              ) : (
                <span className="font-label text-label-lg text-on-surface-variant whitespace-nowrap hidden sm:inline">
                  {breadcrumbParent}
                </span>
              )}
              <span className="text-on-surface-variant hidden sm:inline">/</span>
              <span
                className={
                  breadcrumbCurrentMono
                    ? "font-mono text-mono-md text-on-surface truncate"
                    : "font-title text-title-md text-on-surface truncate"
                }
              >
                {breadcrumbCurrent}
              </span>
            </nav>

            <button
              type="button"
              onClick={handleSwitchDevOffice}
              title="Click to switch active office (local testing)"
              className="hidden xl:inline-flex items-center gap-1.5 rounded-full bg-primary-container px-3 py-1 font-label text-label-md text-on-primary-container whitespace-nowrap shrink-0 hover:opacity-90 cursor-pointer"
            >
              <span>{officeBadge}</span>
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                swap_horiz
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2 sm:gap-gutter-md shrink-0">
            {showHeaderSearch && (
              <div className="relative w-56 xl:w-64 hidden md:block">
                <span
                  className="material-symbols-outlined text-[18px] text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                >
                  search
                </span>
                <input
                  type="search"
                  placeholder="Search issues, ID, village..."
                  aria-label="Search issues, ID, or village"
                  className="w-full rounded border border-outline-variant bg-surface-container-low pl-9 pr-3 py-1.5 font-body text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:bg-surface-container-lowest focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
            )}

            {/* Notification Bell + Dropdown */}
            <div className="relative">
              <button
                type="button"
                aria-label={`Notifications (${alerts.length} unread)`}
                aria-expanded={notifOpen}
                onClick={() => setNotifOpen((o) => !o)}
                className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded border border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface transition-colors duration-state-change"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  notifications
                </span>
                {alerts.length > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-1 -right-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-error px-1 font-label text-label-sm text-on-error tabular-nums"
                  >
                    {alerts.length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-lg border border-outline-variant bg-surface-container-lowest shadow-lg z-[500] overflow-hidden">
                  <div className="flex items-center justify-between border-b border-outline-variant px-4 py-2.5">
                    <span className="font-title text-title-sm text-on-surface">
                      Notifications ({alerts.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-on-surface-variant hover:text-on-surface text-xs"
                    >
                      Close
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-outline-variant">
                    {alerts.length === 0 ? (
                      <p className="px-4 py-6 text-center font-body text-body-sm text-on-surface-variant">
                        No new alerts or escalations right now.
                      </p>
                    ) : (
                      alerts.map((al) => (
                        <button
                          key={al.semanticIssueId}
                          type="button"
                          onClick={() => {
                            setNotifOpen(false);
                            navigate(`/office/issues/${al.semanticIssueId}`);
                          }}
                          className="w-full text-left px-4 py-3 hover:bg-surface-container-low flex flex-col gap-0.5"
                        >
                          <span className="font-mono text-mono-sm text-primary">
                            {al.semanticIssueId}
                          </span>
                          <span className="font-body text-body-sm text-on-surface">
                            {al.message}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Profile Badge & Sign Out */}
            <div className="flex items-center gap-2 rounded border border-outline-variant bg-surface-container-lowest px-2 sm:px-3 py-1.5">
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary font-label text-label-sm">
                PS
              </span>
              <span className="hidden sm:inline font-label text-label-md text-on-surface whitespace-nowrap">
                {profileLabel}
              </span>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Sign out"
              title="Sign out"
              className="inline-flex h-9 items-center gap-1.5 rounded border border-outline-variant bg-surface-container-lowest px-2.5 text-on-surface-variant hover:bg-surface-container-low hover:text-error transition-colors font-label text-label-md"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                logout
              </span>
              <span className="hidden md:inline">Sign Out</span>
            </button>
          </div>
        </header>

        {children}
      </div>
    </div>
  );
};
