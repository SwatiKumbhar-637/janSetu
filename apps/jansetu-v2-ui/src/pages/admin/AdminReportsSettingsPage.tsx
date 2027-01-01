import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import {
  V2ApiError,
  downloadCsvFile,
  v2ApiClient,
} from "../../services/v2ApiClient";
import type {
  AdminReportsData,
  SocialEscalationKillSwitchState,
} from "../../types/v2Api";
import { AdminStitchLayout } from "./AdminStitchLayout";

const RANGE_OPTIONS: Array<{ value: "7d" | "30d" | "90d" | "ytd"; label: string }> = [
  { value: "7d", label: "Last 7 Days" },
  { value: "30d", label: "Last 30 Days" },
  { value: "90d", label: "Last 90 Days" },
  { value: "ytd", label: "Year to Date" },
];

const WHISPER_SHADOW = {
  boxShadow: "0 1px 2px 0 rgba(15, 23, 42, 0.03), 0 4px 12px -2px rgba(15, 23, 42, 0.04)",
};

export function AdminReportsSettingsPage() {
  const location = useLocation();
  const [range, setRange] = useState<"7d" | "30d" | "90d" | "ytd">("30d");
  const [data, setData] = useState<AdminReportsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Social Escalation Kill-Switch state
  const [killSwitch, setKillSwitch] = useState<SocialEscalationKillSwitchState | null>(null);
  const [killLoading, setKillLoading] = useState(true);
  const [killError, setKillError] = useState<string | null>(null);
  const [killReason, setKillReason] = useState("");
  const [killSaving, setKillSaving] = useState(false);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  const showToast = (message: string) => {
    setToastMessage(message);
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 3000);
  };

  const loadReports = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const res = await v2ApiClient.admin.getReports(range, signal);
      setData(res);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setError(
        err instanceof V2ApiError
          ? err.message
          : "Failed to load cross-department reports."
      );
    } finally {
      setLoading(false);
    }
  }, [range]);

  const loadKillSwitch = useCallback(async (signal?: AbortSignal) => {
    setKillLoading(true);
    setKillError(null);
    try {
      const res = await v2ApiClient.admin.getSocialKillSwitch(signal);
      setKillSwitch(res);
      setKillReason(res.reason || "");
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setKillError(
        err instanceof V2ApiError
          ? err.message
          : "Failed to load Social Escalation Kill-Switch status."
      );
    } finally {
      setKillLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadReports(controller.signal);
    return () => controller.abort();
  }, [loadReports]);

  useEffect(() => {
    const controller = new AbortController();
    void loadKillSwitch(controller.signal);
    return () => controller.abort();
  }, [loadKillSwitch]);

  useEffect(() => {
    if (location.hash === "#kill-switch" && !killLoading) {
      const el = document.getElementById("kill-switch");
      el?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [location.hash, killLoading]);

  const handleExportCsv = () => {
    const rows = data?.summaryRows ?? [];
    if (rows.length === 0) {
      showToast("No report rows available to export.");
      return;
    }
    downloadCsvFile(
      `jansetu-admin-report-${range}.csv`,
      [
        "Dept Code",
        "Department Name",
        "Offices",
        "Villages",
        "Open Issues",
        "Resolved",
        "SLA %",
        "AI Auto-Handled %",
      ],
      rows.map((r) => [
        r.deptCode,
        r.deptName,
        r.officesCount,
        r.villagesCount,
        r.openIssues,
        r.resolvedCount,
        typeof r.slaPct === "number" ? r.slaPct.toFixed(1) : "",
        typeof r.aiAutoHandledPct === "number" ? r.aiAutoHandledPct.toFixed(1) : "",
      ])
    );
    showToast(`Exported ${rows.length} department summary rows to CSV.`);
  };

  const handleToggleKillSwitch = async () => {
    if (!killSwitch) return;
    setKillError(null);
    const trimmedReason = killReason.trim();
    if (!trimmedReason) {
      setKillError("Please enter a governance reason before toggling the kill-switch.");
      return;
    }

    const nextEnabled = !killSwitch.enabled;
    setKillSaving(true);
    try {
      const updated = await v2ApiClient.admin.updateSocialKillSwitch({
        enabled: nextEnabled,
        reason: trimmedReason,
      });
      setKillSwitch(updated);
      setKillReason(updated.reason || trimmedReason);
      showToast(
        updated.enabled
          ? "Global Social Escalation Kill-Switch ENGAGED (outbound posting halted)."
          : "Global Social Escalation Kill-Switch RELEASED (department policy active)."
      );
    } catch (err) {
      setKillError(
        err instanceof V2ApiError
          ? err.message
          : "Failed to update Social Escalation Kill-Switch."
      );
    } finally {
      setKillSaving(false);
    }
  };

  const slaBars = data?.slaByDepartment ?? [];
  const summaryRows = data?.summaryRows ?? [];
  const aiPct = Math.round(data?.kpis.aiAutomationPct ?? 0);
  const manualPct = Math.max(0, 100 - aiPct);

  return (
    <AdminStitchLayout
      activeKey="reports"
      showStatePill={false}
      showProfile={false}
      showFooter
      breadcrumb={[
        { label: "Admin", to: "/admin/dashboard" },
        { label: "Reports & Governance" },
      ]}
      headerRight={
        <div className="flex items-center gap-2 sm:gap-2.5">
          <div className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-container-low border border-outline-variant">
            <span className="material-symbols-outlined text-on-surface-variant" style={{ fontSize: 16 }}>
              calendar_today
            </span>
            <select
              aria-label="Report date range"
              value={range}
              onChange={(e) => setRange(e.target.value as "7d" | "30d" | "90d" | "ytd")}
              className="bg-transparent font-label-lg text-label-lg text-on-surface focus:outline-none cursor-pointer"
            >
              {RANGE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-1.5 rounded-lg bg-surface-container-lowest border border-outline-variant text-on-surface font-label-lg text-label-lg hover:bg-surface-container-low transition-colors duration-150 whitespace-nowrap"
          >
            <span className="material-symbols-outlined text-on-surface-variant" style={{ fontSize: 16 }}>
              download
            </span>
            <span className="hidden md:inline">Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-1.5 rounded-lg bg-primary-container text-on-primary font-label-lg text-label-lg hover:bg-primary transition-colors duration-150 whitespace-nowrap"
            style={WHISPER_SHADOW}
          >
            <span className="material-symbols-outlined" style={{ fontSize: 16 }}>
              print
            </span>
            <span className="hidden md:inline">Print / Save PDF</span>
            <span className="md:hidden">PDF</span>
          </button>
        </div>
      }
    >
      {/* Main Content Canvas */}
      <main className="flex-1 p-4 sm:p-6 space-y-4 max-w-[1440px] w-full mx-auto">
        {/* Page Title Row */}
        <div className="flex flex-wrap items-end justify-between gap-2 pb-1">
          <div>
            <h1 className="font-headline-md text-headline-md text-on-surface">
              Cross-Department Reports &amp; SLA Governance
            </h1>
            <p className="font-body-sm text-body-sm text-on-surface-variant mt-0.5">
              Statewide resolution telemetry, department SLA compliance, autonomous AI handling,
              and global social escalation kill-switch controls.
            </p>
          </div>
          {data?.syncedLabel && (
            <span className="font-label-mono text-label-mono text-on-surface-variant bg-surface-container-lowest border border-outline-variant px-2.5 py-1 rounded-lg shrink-0">
              {data.syncedLabel}
            </span>
          )}
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-error-container bg-error-container/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-on-error-container"
          >
            <div className="flex items-center gap-2.5 font-body-md text-body-md">
              <span className="material-symbols-outlined shrink-0" style={{ fontSize: 18 }}>
                error
              </span>
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadReports()}
              className="px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-outline-variant text-on-surface font-label-md text-label-md hover:bg-surface-container-low transition-colors"
            >
              Retry
            </button>
          </div>
        )}

        {/* Top Row: 4 KPI Cards */}
        <section
          aria-label="Key Performance Indicators"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
        >
          {loading ? (
            Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 animate-pulse space-y-3"
                style={WHISPER_SHADOW}
              >
                <div className="h-4 w-28 rounded bg-surface-container-high" />
                <div className="h-8 w-20 rounded bg-surface-container-high" />
              </div>
            ))
          ) : (
            <>
              <div
                className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 flex flex-col justify-between"
                style={WHISPER_SHADOW}
              >
                <div className="flex items-center justify-between">
                  <span className="font-label-md text-label-md text-on-surface-variant">
                    Total Resolved ({range})
                  </span>
                  <span className="w-7 h-7 rounded-lg bg-primary-fixed text-primary-container flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined" style={{ fontSize: 16 }}>
                      task_alt
                    </span>
                  </span>
                </div>
                <div className="mt-3 flex items-baseline justify-between gap-2">
                  <span className="font-headline-lg text-headline-lg text-on-surface">
                    {(data?.kpis.totalResolved ?? 0).toLocaleString()}
                  </span>
                  {data?.kpis.resolvedDelta && (
                    <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-fixed-variant font-label-mono text-label-mono">
                      {data.kpis.resolvedDelta}
                    </span>
                  )}
                </div>
              </div>

              <div
                className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 flex flex-col justify-between"
                style={WHISPER_SHADOW}
              >
                <div className="flex items-center justify-between">
                  <span className="font-label-md text-label-md text-on-surface-variant">
                    State Avg SLA
                  </span>
                  <span className="w-7 h-7 rounded-lg bg-primary-fixed text-primary-container flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined" style={{ fontSize: 16 }}>
                      speed
                    </span>
                  </span>
                </div>
                <div className="mt-3 flex items-baseline justify-between gap-2">
                  <span className="font-headline-lg text-headline-lg text-on-surface">
                    {(data?.kpis.stateAvgSlaPct ?? 0).toFixed(1)}%
                  </span>
                  {data?.kpis.slaDelta && (
                    <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-fixed-variant font-label-mono text-label-mono">
                      {data.kpis.slaDelta}
                    </span>
                  )}
                </div>
              </div>

              <div
                className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 flex flex-col justify-between"
                style={WHISPER_SHADOW}
              >
                <div className="flex items-center justify-between">
                  <span className="font-label-md text-label-md text-on-surface-variant">
                    Fastest Dept
                  </span>
                  <span className="w-7 h-7 rounded-lg bg-tertiary-fixed text-on-tertiary-fixed-variant flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined" style={{ fontSize: 16 }}>
                      bolt
                    </span>
                  </span>
                </div>
                <div className="mt-3 flex items-baseline justify-between gap-2">
                  <span className="font-headline-sm text-headline-sm text-on-surface truncate">
                    {data?.kpis.fastestDeptLabel || "—"}
                  </span>
                </div>
              </div>

              <div
                className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 flex flex-col justify-between"
                style={WHISPER_SHADOW}
              >
                <div className="flex items-center justify-between">
                  <span className="font-label-md text-label-md text-on-surface-variant">
                    AI Automation Rate
                  </span>
                  <span className="w-7 h-7 rounded-lg bg-primary-fixed text-primary-container flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined" style={{ fontSize: 16 }}>
                      smart_toy
                    </span>
                  </span>
                </div>
                <div className="mt-3 flex items-baseline justify-between gap-2">
                  <span className="font-headline-lg text-headline-lg text-on-surface">
                    {(data?.kpis.aiAutomationPct ?? 0).toFixed(1)}%
                  </span>
                  <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-primary-fixed text-primary font-label-mono text-label-mono">
                    Autonomous
                  </span>
                </div>
              </div>
            </>
          )}
        </section>

        {/* Global Social Escalation Kill-Switch Card */}
        <section
          id="kill-switch"
          aria-label="Global Social Escalation Kill-Switch"
          className={`bg-surface-container-lowest border rounded-xl p-5 sm:p-6 ${
            killSwitch?.enabled ? "border-error" : "border-outline-variant"
          }`}
          style={WHISPER_SHADOW}
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2.5">
                <span
                  className={`material-symbols-outlined ${
                    killSwitch?.enabled ? "text-error" : "text-primary-container"
                  }`}
                  style={{ fontSize: 20 }}
                >
                  power_settings_new
                </span>
                <h2 className="font-headline-sm text-headline-sm text-on-surface">
                  Global Social Escalation Kill-Switch
                </h2>
                {!killLoading && killSwitch && (
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-label-md text-label-md ${
                      killSwitch.enabled
                        ? "bg-error-container text-on-error-container"
                        : "bg-tertiary-fixed text-on-tertiary-fixed-variant"
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        killSwitch.enabled ? "bg-error" : "bg-tertiary"
                      }`}
                    />
                    {killSwitch.enabled ? "ENGAGED • POSTING HALTED" : "INACTIVE • NORMAL"}
                  </span>
                )}
              </div>
              <p className="font-body-sm text-body-sm text-on-surface-variant">
                Immediately halts all automated outbound public social media escalations across
                every department. Individual department policies remain preserved underneath.
              </p>
              {killSwitch?.updatedAt && (
                <p className="font-label-mono text-label-mono text-on-surface-variant pt-0.5">
                  Last updated: {killSwitch.updatedAt}
                  {killSwitch.updatedBy ? ` • ${killSwitch.updatedBy}` : ""}
                </p>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 lg:min-w-[420px]">
              <input
                type="text"
                value={killReason}
                disabled={killLoading || killSaving}
                onChange={(e) => {
                  setKillReason(e.target.value);
                  if (killError) setKillError(null);
                }}
                placeholder="Reason (e.g. Model Code of Conduct / API maintenance)"
                aria-label="Kill-switch reason"
                className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant font-body-sm text-body-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-primary-container focus:ring-2 focus:ring-primary-fixed disabled:opacity-60"
              />
              <button
                type="button"
                disabled={killLoading || killSaving || !killSwitch}
                onClick={() => void handleToggleKillSwitch()}
                className={`px-4 py-2 rounded-lg font-label-lg text-label-lg whitespace-nowrap transition-colors disabled:opacity-60 ${
                  killSwitch?.enabled
                    ? "bg-tertiary-container hover:bg-tertiary text-on-primary"
                    : "bg-error hover:opacity-90 text-on-error"
                }`}
              >
                {killSaving
                  ? "Updating..."
                  : killSwitch?.enabled
                  ? "Release Kill-Switch"
                  : "Engage Kill-Switch"}
              </button>
            </div>
          </div>

          {killError && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-error-container bg-error-container/40 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-on-error-container font-body-sm text-body-sm"
            >
              <span>{killError}</span>
              <button
                type="button"
                onClick={() => void loadKillSwitch()}
                className="px-2.5 py-1 rounded bg-surface-container-lowest border border-outline-variant text-on-surface font-label-md text-label-md"
              >
                Retry
              </button>
            </div>
          )}
        </section>

        {/* Middle Row: 2-Column Split (60% / 40%) */}
        <section
          aria-label="Analytics Charts"
          className="grid grid-cols-1 lg:grid-cols-12 gap-4"
        >
          {/* Left (60% -> 7 cols): SLA Compliance by Department */}
          <div
            className="lg:col-span-7 bg-surface-container-lowest border border-outline-variant rounded-xl p-5 sm:p-6 flex flex-col justify-between min-w-0"
            style={WHISPER_SHADOW}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-6">
              <div>
                <h2 className="font-headline-sm text-headline-sm text-on-surface">
                  SLA Compliance by Department
                </h2>
                <p className="font-body-sm text-body-sm text-on-surface-variant">
                  Percentage of grievances resolved within statutory SLA window
                </p>
              </div>
              <span className="font-label-mono text-label-mono text-on-surface-variant">
                Target: 90.0%
              </span>
            </div>

            {loading ? (
              <div className="h-56 rounded-lg bg-surface-container-low animate-pulse" />
            ) : slaBars.length === 0 ? (
              <div className="h-56 flex items-center justify-center font-body-md text-body-md text-on-surface-variant">
                No department SLA chart data available for this range.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <div className="min-w-[420px]">
                  <div className="relative h-56 flex items-end justify-between gap-4 pt-6 pb-2 border-b border-outline-variant px-2">
                    <div className="absolute inset-x-0 bottom-[82%] border-t border-dashed border-outline pointer-events-none flex justify-end">
                      <span className="text-[10px] font-label-mono text-on-surface-variant bg-surface-container-lowest px-1 -mt-2.5">
                        90% SLA
                      </span>
                    </div>
                    {slaBars.map((bar) => (
                      <div key={bar.deptCode || bar.label} className="flex-1 flex flex-col items-center gap-2 group">
                        <span
                          className={`font-label-mono text-label-mono ${
                            bar.highlight
                              ? "text-primary font-semibold"
                              : "text-on-surface opacity-80 group-hover:opacity-100"
                          }`}
                        >
                          {bar.value.toFixed(1)}%
                        </span>
                        <div className="w-full max-w-[44px] bg-surface-container-low rounded-t-lg h-40 flex items-end overflow-hidden">
                          <div
                            className="w-full bg-primary-container rounded-t-lg transition-all duration-300 group-hover:bg-primary"
                            style={{ height: `${Math.min(100, Math.max(0, bar.value))}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="flex items-center justify-between gap-4 pt-3 px-2 text-center">
                    {slaBars.map((bar) => (
                      <span
                        key={bar.deptCode || bar.label}
                        className={`flex-1 font-label-md text-label-md truncate ${
                          bar.highlight
                            ? "text-on-surface font-semibold"
                            : "text-on-surface-variant"
                        }`}
                      >
                        {bar.label}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right (40% -> 5 cols): AI vs Manual Resolution Share */}
          <div
            className="lg:col-span-5 bg-surface-container-lowest border border-outline-variant rounded-xl p-5 sm:p-6 flex flex-col justify-between min-w-0"
            style={WHISPER_SHADOW}
          >
            <div>
              <h2 className="font-headline-sm text-headline-sm text-on-surface">
                AI vs Manual Resolution Share
              </h2>
              <p className="font-body-sm text-body-sm text-on-surface-variant">
                Autonomous triage &amp; closure vs. department head override
              </p>
            </div>
            <div className="my-6 flex items-center justify-center">
              <div
                className="relative w-44 h-44 rounded-full flex items-center justify-center"
                style={{
                  background: `conic-gradient(#2563eb 0% ${aiPct}%, #e0e3e5 ${aiPct}% 100%)`,
                }}
              >
                <div className="w-32 h-32 rounded-full bg-surface-container-lowest flex flex-col items-center justify-center">
                  <span className="font-headline-lg text-headline-lg text-on-surface">
                    {aiPct}%
                  </span>
                  <span className="font-label-md text-label-md text-on-surface-variant">
                    AI Automated
                  </span>
                </div>
              </div>
            </div>
            <div className="space-y-2.5 pt-2 border-t border-outline-variant">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-primary-container shrink-0" />
                  <span className="font-body-md text-body-md text-on-surface">
                    Agentic AI Automated
                  </span>
                </div>
                <span className="font-label-mono text-label-mono text-on-surface font-semibold">
                  {aiPct}% ({(data?.kpis.aiAutomatedCount ?? 0).toLocaleString()})
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-surface-container-highest shrink-0" />
                  <span className="font-body-md text-body-md text-on-surface-variant">
                    Head Override
                  </span>
                </div>
                <span className="font-label-mono text-label-mono text-on-surface-variant">
                  {manualPct}% ({(data?.kpis.manualOverrideCount ?? 0).toLocaleString()})
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Bottom Card: Department & Offices Summary Report */}
        <section
          aria-label="Department Summary Table"
          className="bg-surface-container-lowest border border-outline-variant rounded-xl overflow-hidden"
          style={WHISPER_SHADOW}
        >
          <div className="px-4 sm:px-6 py-4 border-b border-outline-variant flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-headline-sm text-headline-sm text-on-surface">
                Department &amp; Offices Summary Report
              </h2>
              <p className="font-body-sm text-body-sm text-on-surface-variant">
                Operational breakdown across active departments
              </p>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-surface-container-low border border-outline-variant font-label-mono text-label-mono text-on-surface-variant shrink-0">
              {summaryRows.length} Departments
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left border-collapse">
              <thead>
                <tr className="bg-surface-container-low border-b border-outline-variant">
                  <th className="px-6 py-3 font-label-md text-label-md text-on-surface-variant">
                    Dept Code
                  </th>
                  <th className="px-6 py-3 font-label-md text-label-md text-on-surface-variant">
                    Department Name
                  </th>
                  <th className="px-6 py-3 font-label-md text-label-md text-on-surface-variant text-right">
                    Offices
                  </th>
                  <th className="px-6 py-3 font-label-md text-label-md text-on-surface-variant text-right">
                    Villages
                  </th>
                  <th className="px-6 py-3 font-label-md text-label-md text-on-surface-variant text-right">
                    Open Issues
                  </th>
                  <th className="px-6 py-3 font-label-md text-label-md text-on-surface-variant text-right">
                    Resolved ({range})
                  </th>
                  <th className="px-6 py-3 font-label-md text-label-md text-on-surface-variant text-right">
                    SLA %
                  </th>
                  <th className="px-6 py-3 font-label-md text-label-md text-on-surface-variant text-right">
                    AI Auto-Handled %
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant">
                {loading ? (
                  Array.from({ length: 4 }).map((_, idx) => (
                    <tr key={idx} className="animate-pulse">
                      {Array.from({ length: 8 }).map((__, colIdx) => (
                        <td key={colIdx} className="px-6 py-3.5">
                          <div className="h-4 rounded bg-surface-container-high w-full max-w-[90px]" />
                        </td>
                      ))}
                    </tr>
                  ))
                ) : summaryRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-6 py-10 text-center font-body-md text-body-md text-on-surface-variant">
                      No report summary rows available for the selected range.
                    </td>
                  </tr>
                ) : (
                  summaryRows.map((row) => {
                    const slaGood = typeof row.slaPct === "number" && row.slaPct >= 90;
                    return (
                      <tr
                        key={row.deptCode}
                        className="hover:bg-surface-container-low transition-colors duration-150"
                      >
                        <td className="px-6 py-3.5 font-label-mono text-label-mono text-on-surface-variant whitespace-nowrap">
                          {row.deptCode}
                        </td>
                        <td className="px-6 py-3.5 font-label-lg text-label-lg text-on-surface whitespace-nowrap">
                          {row.deptName}
                        </td>
                        <td className="px-6 py-3.5 font-label-mono text-label-mono text-on-surface text-right">
                          {row.officesCount}
                        </td>
                        <td className="px-6 py-3.5 font-label-mono text-label-mono text-on-surface text-right">
                          {row.villagesCount}
                        </td>
                        <td className="px-6 py-3.5 font-label-mono text-label-mono text-on-surface text-right">
                          {row.openIssues}
                        </td>
                        <td className="px-6 py-3.5 font-label-mono text-label-mono text-on-surface text-right">
                          {row.resolvedCount}
                        </td>
                        <td className="px-6 py-3.5 text-right whitespace-nowrap">
                          {typeof row.slaPct === "number" ? (
                            <span
                              className={`px-2 py-0.5 rounded-full font-label-mono text-label-mono ${
                                slaGood
                                  ? "bg-tertiary-fixed text-on-tertiary-fixed-variant"
                                  : "bg-surface-container-low text-on-surface"
                              }`}
                            >
                              {row.slaPct.toFixed(1)}%
                            </span>
                          ) : (
                            <span className="font-label-mono text-label-mono text-on-surface-variant">
                              —
                            </span>
                          )}
                        </td>
                        <td className="px-6 py-3.5 font-label-mono text-label-mono text-primary text-right whitespace-nowrap">
                          {typeof row.aiAutoHandledPct === "number"
                            ? `${row.aiAutoHandledPct.toFixed(1)}%`
                            : "—"}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      {/* Toast Notification */}
      {toastMessage && (
        <div
          className="fixed bottom-6 right-6 z-50 flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-inverse-surface text-inverse-on-surface font-body-sm text-body-sm"
          style={WHISPER_SHADOW}
        >
          <span
            className="material-symbols-outlined text-tertiary-fixed-dim"
            style={{ fontSize: 18 }}
          >
            check_circle
          </span>
          <span>{toastMessage}</span>
        </div>
      )}
    </AdminStitchLayout>
  );
}
