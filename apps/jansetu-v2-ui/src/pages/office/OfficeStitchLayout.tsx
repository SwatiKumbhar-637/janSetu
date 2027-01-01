import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AnimatedDrawer, AnimatedPopover, PageStage } from "../../components/ui/MotionPrimitives";
import "./officeStitch.css";
import {
  clearAuthSession,
  getInitials,
  getStoredUser,
  isApiConfigured,
} from "../../services/v2ApiClient";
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
  profileLabel,
  showHeaderSearch = false,
  transfersLabel = "Blocked Dependencies",
  transfersIcon = "block",
  children,
}) => {
  const storedUser = getStoredUser();
  const resolvedProfileLabel =
    profileLabel ||
    `${storedUser?.fullName || storedUser?.name || storedUser?.email || "Office Head"} · ${storedUser?.designation || "Office Head"}`;
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [alerts, setAlerts] = useState<
    Array<{ semanticIssueId: string; type: string; message: string }>
  >([]);
  const [officeBadge, setOfficeBadge] = useState<string>(storedUser?.officeId || "");
  const [officeStatusLabel, setOfficeStatusLabel] = useState<string>("Office Control · Online");
  const notifRef = useRef<HTMLDivElement | null>(null);
  const navigate = useNavigate();

  const handleLogout = () => {
    clearAuthSession();
    navigate("/");
  };

  useEffect(() => {
    if (!isApiConfigured()) return;
    officeApi
      .getDashboard()
      .then((res) => {
        if (res.office?.officeId) {
          setOfficeBadge(
            res.office.officeName
              ? `${res.office.officeId} · ${res.office.officeName}`
              : res.office.officeId
          );
          if (res.office.officeName) {
            setOfficeStatusLabel(`${res.office.officeName} · Online`);
          }
        }
        if (Array.isArray(res.recentAlerts)) {
          setAlerts(res.recentAlerts);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!notifOpen && !mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setNotifOpen(false);
        setMobileOpen(false);
      }
    };
    const onClickOutside = (e: MouseEvent) => {
      if (notifOpen && notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onClickOutside);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onClickOutside);
    };
  }, [notifOpen, mobileOpen]);

  const navItems: Array<{ key: OfficeNavKey; label: string; to: string; icon: string }> = [
    { key: "dashboard", label: "Dashboard", to: "/office/dashboard", icon: "dashboard" },
    { key: "issues", label: "Issues Queue", to: "/office/issues", icon: "inbox" },
    { key: "officers", label: "Field Officers", to: "/office/officers", icon: "engineering" },
    { key: "map", label: "Territory & Map", to: "/office/map", icon: "map" },
    { key: "transfers", label: transfersLabel, to: "/office/transfers", icon: transfersIcon },
    { key: "reports", label: "Reports & SLA", to: "/office/reports", icon: "assessment" },
    { key: "settings", label: "Office Settings", to: "/office/settings", icon: "settings" },
  ];

  const renderSidebarContent = (onNavigate?: () => void) => (
    <>
      <div>
        {/* Brand Header */}
        <div className="h-14 px-4 flex items-center justify-between gap-2 border-b border-line">
          <Link
            to="/office/dashboard"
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
              <span className="font-display text-[15px] font-bold text-ink tracking-tight block truncate">
                JanSetu
              </span>
              <span className="text-[11px] font-medium text-ink-muted uppercase tracking-wider block truncate">
                Office Head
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

        {/* Primary Navigation */}
        <nav aria-label="Office Head Portal" className="p-2.5 space-y-0.5">
          {navItems.map((item) => {
            const isActive = activeNav === item.key;
            return (
              <Link
                key={item.key}
                to={item.to}
                aria-current={isActive ? "page" : undefined}
                onClick={onNavigate}
                className={`group flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13.5px] font-medium transition-colors duration-150 ${
                  isActive
                    ? "bg-civic-soft text-civic-deep"
                    : "text-ink-secondary hover:bg-subtle hover:text-ink"
                }`}
              >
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
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Bottom Status & Sign Out */}
      <div className="p-3 border-t border-line space-y-2">
        <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-md bg-canvas border border-line">
          <span className="w-1.5 h-1.5 rounded-full bg-success shrink-0" aria-hidden="true" />
          <span className="text-xs font-medium text-ink-secondary truncate">
            {officeStatusLabel}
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
    <div className="office-stitch-root min-h-[100dvh] flex w-full overflow-x-clip bg-canvas text-ink font-sans antialiased">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-3 focus:py-1.5 focus:rounded-md focus:bg-civic focus:text-white focus:text-xs focus:font-medium"
      >
        Skip to main content
      </a>

      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:fixed lg:inset-y-0 lg:left-0 z-30 w-60 shrink-0 bg-card border-r border-line flex-col justify-between h-[100dvh] overflow-y-auto">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer Sidebar */}
      <AnimatedDrawer open={mobileOpen} onClose={() => setMobileOpen(false)}>
        {renderSidebarContent(() => setMobileOpen(false))}
      </AnimatedDrawer>

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 flex flex-col lg:pl-60">
        {/* Crisp White Top Bar */}
        <header className="h-14 bg-card border-b border-line px-4 sm:px-6 flex items-center justify-between gap-3 sticky top-0 z-20 min-w-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line bg-card text-ink-secondary hover:bg-subtle hover:text-ink transition-colors duration-150"
            >
              <span className="material-symbols-outlined" style={{ fontSize: 19 }} aria-hidden="true">
                menu
              </span>
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm min-w-0 truncate">
              {breadcrumbParentTo ? (
                <Link
                  to={breadcrumbParentTo}
                  className="text-ink-muted hover:text-ink whitespace-nowrap hidden sm:inline transition-colors duration-150"
                >
                  {breadcrumbParent}
                </Link>
              ) : (
                <span className="text-ink-muted whitespace-nowrap hidden sm:inline">
                  {breadcrumbParent}
                </span>
              )}
              <span className="text-ink-dim hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span
                className={
                  breadcrumbCurrentMono
                    ? "font-mono text-xs font-medium text-ink truncate"
                    : "font-medium text-ink truncate"
                }
              >
                {breadcrumbCurrent}
              </span>
            </nav>

            {officeBadge && (
              <span className="hidden xl:inline-flex items-center gap-1.5 pl-3 ml-1 border-l border-line text-xs text-ink-muted whitespace-nowrap shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-civic" aria-hidden="true" />
                <span>{officeBadge}</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            {showHeaderSearch && (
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
                  placeholder="Search issues, ID, village..."
                  aria-label="Search issues, ID, or village"
                  className="w-full h-8 rounded-md border border-line bg-canvas pl-8 pr-3 text-xs text-ink placeholder:text-ink-muted focus:border-civic focus:bg-card focus:outline-none focus:ring-2 focus:ring-civic-soft transition-colors duration-150"
                />
              </div>
            )}

            {/* Notification Bell + Dropdown */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                aria-label={`Notifications (${alerts.length} unread)`}
                aria-expanded={notifOpen}
                onClick={() => setNotifOpen((o) => !o)}
                className="relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line bg-card text-ink-muted hover:bg-subtle hover:text-ink transition-colors duration-150"
              >
                <span className="material-symbols-outlined" style={{ fontSize: 17 }} aria-hidden="true">
                  notifications
                </span>
                {alerts.length > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-1 -right-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-danger px-1 font-mono text-[10px] text-white tabular-nums"
                  >
                    {alerts.length}
                  </span>
                )}
              </button>

              <AnimatedPopover
                open={notifOpen}
                className="absolute right-0 mt-2 w-80 rounded-lg border border-line bg-card shadow-popover z-[500] overflow-hidden"
              >
                <div className="flex items-center justify-between border-b border-line px-3.5 py-2.5">
                  <span className="font-display text-xs font-semibold text-ink">
                    Alerts ({alerts.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    className="text-ink-muted hover:text-ink text-xs transition-colors duration-150"
                  >
                    Close
                  </button>
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-line">
                  {alerts.length === 0 ? (
                    <p className="px-4 py-6 text-center text-xs text-ink-muted">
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
                        className="w-full text-left px-3.5 py-2.5 hover:bg-canvas flex flex-col gap-0.5 transition-colors duration-150 active:scale-[0.99]"
                      >
                        <span className="font-mono text-[11px] font-medium text-civic">
                          {al.semanticIssueId}
                        </span>
                        <span className="text-xs text-ink-secondary leading-snug">
                          {al.message}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </AnimatedPopover>
            </div>

            {/* Profile Badge */}
            <div className="flex items-center gap-2 pl-2 border-l border-line">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-civic-soft text-civic-deep border border-civic-border text-[11px] font-semibold">
                {getInitials(resolvedProfileLabel.split("·")[0].split("•")[0].trim())}
              </span>
              <span className="hidden sm:inline text-xs font-medium text-ink whitespace-nowrap">
                {resolvedProfileLabel}
              </span>
            </div>
          </div>
        </header>

        <PageStage className="flex-1 flex flex-col min-w-0">
          <div id="main-content" className="flex-1 flex flex-col min-w-0">
            {children}
          </div>
        </PageStage>
      </div>
    </div>
  );
};
