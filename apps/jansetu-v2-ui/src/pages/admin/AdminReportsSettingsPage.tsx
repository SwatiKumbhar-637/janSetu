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
import {
  ActionPill,
  EmptyState,
  KpiStrip,
  PageHeader,
  TableSkeleton,
  ToastBanner,
} from "../../components/ui/Primitives";

const RANGE_OPTIONS: Array<{ value: "7d" | "30d" | "90d" | "ytd"; label: string }> = [
  { value: "7d", label: "Last 7 Days" },
  { value: "30d", label: "Last 30 Days" },
  { value: "90d", label: "Last 90 Days" },
  { value: "ytd", label: "Year to Date" },
];

const PAGE_SIZE = 20;

export function AdminReportsSettingsPage() {
  const location = useLocation();
  const [range, setRange] = useState<"7d" | "30d" | "90d" | "ytd">("30d");
  const [data, setData] = useState<AdminReportsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);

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

  const loadReports = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const res = await v2ApiClient.admin.getReports(range, signal);
        setData(res);
        setPage(1);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(
          err instanceof V2ApiError ? err.message : "Failed to load cross-department reports."
        );
      } finally {
        setLoading(false);
      }
    },
    [range]
  );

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
          ? "Global Social Escalation Kill-Switch engaged (outbound posting halted)."
          : "Global Social Escalation Kill-Switch released (department policy active)."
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
  const totalPages = Math.max(1, Math.ceil(summaryRows.length / PAGE_SIZE));
  const pagedRows = summaryRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const aiPct = Math.round(data?.kpis.aiAutomationPct ?? 0);
  const manualPct = Math.max(0, 100 - aiPct);

  const fmtNum = (n: number) => (
    <span className={n === 0 ? "text-ink-dim" : "text-ink"}>{n.toLocaleString()}</span>
  );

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
        <div className="flex items-center gap-2">
          <div className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-card border border-line">
            <span className="material-symbols-outlined text-ink-muted text-[15px]" aria-hidden="true">
              calendar_today
            </span>
            <select
              aria-label="Report date range"
              value={range}
              onChange={(e) => setRange(e.target.value as "7d" | "30d" | "90d" | "ytd")}
              className="bg-transparent text-xs font-medium text-ink focus:outline-none cursor-pointer"
            >
              {RANGE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <button type="button" onClick={handleExportCsv} className="civic-btn-secondary h-9">
            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
              download
            </span>
            <span className="hidden md:inline">Export CSV</span>
          </button>
          <button type="button" onClick={() => window.print()} className="civic-btn-primary h-9">
            <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
              print
            </span>
            <span className="hidden md:inline">Print / PDF</span>
          </button>
        </div>
      }
    >
      <main className="flex-1 p-4 sm:p-6 space-y-5 max-w-[1440px] w-full mx-auto">
        <PageHeader
          title="Cross-Department Reports & SLA Governance"
          subtitle="Statewide resolution telemetry, department SLA compliance, autonomous AI handling, and global social escalation kill-switch."
          actions={
            data?.syncedLabel ? (
              <span className="font-mono text-xs text-ink-muted bg-card border border-line px-2.5 py-1 rounded-md tabular-nums">
                {data.syncedLabel}
              </span>
            ) : undefined
          }
        />

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-danger-border bg-danger-soft px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-danger-dark text-sm"
          >
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">
                error
              </span>
              <span>{error}</span>
            </div>
            <button type="button" onClick={() => void loadReports()} className="civic-btn-secondary">
              Retry
            </button>
          </div>
        )}

        {/* Top KPI Strip */}
        {loading ? (
          <div className="civic-card grid grid-cols-2 lg:grid-cols-4 divide-x divide-line animate-pulse">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="px-4 py-4 space-y-2">
                <div className="h-3 w-24 rounded bg-subtle" />
                <div className="h-6 w-16 rounded bg-subtle" />
              </div>
            ))}
          </div>
        ) : (
          <KpiStrip
            items={[
              {
                label: `Total Resolved (${range})`,
                value: (data?.kpis.totalResolved ?? 0).toLocaleString(),
                hint: data?.kpis.resolvedDelta,
                tone: (data?.kpis.totalResolved ?? 0) > 0 ? "civic" : "default",
              },
              {
                label: "State Avg SLA",
                value: `${(data?.kpis.stateAvgSlaPct ?? 0).toFixed(1)}%`,
                hint: data?.kpis.slaDelta,
                tone: (data?.kpis.stateAvgSlaPct ?? 0) >= 90 ? "success" : "warning",
              },
              {
                label: "Fastest Dept",
                value: data?.kpis.fastestDeptLabel || "—",
              },
              {
                label: "AI Automation Rate",
                value: `${(data?.kpis.aiAutomationPct ?? 0).toFixed(1)}%`,
                hint: "Autonomous",
                tone: "civic",
              },
            ]}
          />
        )}

        {/* Global Social Escalation Kill-Switch Card */}
        <section
          id="kill-switch"
          aria-label="Global Social Escalation Kill-Switch"
          className={`civic-card p-5 sm:p-6 ${
            killSwitch?.enabled ? "border-danger bg-danger-soft/20" : ""
          }`}
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2.5">
                <span
                  className={`material-symbols-outlined text-[20px] ${
                    killSwitch?.enabled ? "text-danger" : "text-civic"
                  }`}
                  aria-hidden="true"
                >
                  power_settings_new
                </span>
                <h2 className="font-display text-base font-semibold text-ink">
                  Global Social Escalation Kill-Switch
                </h2>
                {!killLoading && killSwitch && (
                  <ActionPill tone={killSwitch.enabled ? "critical" : "neutral"}>
                    {killSwitch.enabled ? "Engaged · Posting Halted" : "Inactive · Normal"}
                  </ActionPill>
                )}
              </div>
              <p className="text-xs text-ink-muted leading-relaxed">
                Immediately halts all automated outbound public social media escalations across
                every department. Individual department policies remain preserved underneath.
              </p>
              {killSwitch?.updatedAt && (
                <p className="font-mono text-[11px] text-ink-muted tabular-nums">
                  Last updated: {killSwitch.updatedAt}
                  {killSwitch.updatedBy ? ` · ${killSwitch.updatedBy}` : ""}
                </p>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 lg:min-w-[420px]">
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
                className="flex-1 min-w-0 h-10 px-3 rounded-lg bg-card border border-line text-xs text-ink placeholder:text-ink-dim focus:outline-none focus:border-civic focus:ring-2 focus:ring-civic-soft disabled:opacity-60"
              />
              <button
                type="button"
                disabled={killLoading || killSaving || !killSwitch}
                onClick={() => void handleToggleKillSwitch()}
                className={`h-10 px-4 rounded-lg text-xs font-medium whitespace-nowrap transition-colors disabled:opacity-60 ${
                  killSwitch?.enabled
                    ? "bg-success hover:opacity-95 text-white"
                    : "bg-danger hover:opacity-95 text-white"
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
              className="mt-4 rounded-lg border border-danger-border bg-danger-soft px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-danger-dark text-xs"
            >
              <span>{killError}</span>
              <button type="button" onClick={() => void loadKillSwitch()} className="civic-btn-secondary">
                Retry
              </button>
            </div>
          )}
        </section>

        {/* Analytics Charts Row */}
        <section aria-label="Analytics Charts" className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 civic-card p-5 sm:p-6 flex flex-col justify-between min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
              <div>
                <h2 className="font-display text-base font-semibold text-ink">
                  SLA Compliance by Department
                </h2>
                <p className="text-xs text-ink-muted">
                  Percentage of grievances resolved within statutory SLA window
                </p>
              </div>
              <span className="font-mono text-xs text-ink-muted tabular-nums">Target: 90.0%</span>
            </div>

            {loading ? (
              <div className="h-56 rounded-lg bg-subtle animate-pulse" />
            ) : slaBars.length === 0 ? (
              <EmptyState
                icon="bar_chart"
                title="No SLA chart data"
                description="No department SLA records are available for the selected range."
              />
            ) : (
              <div className="overflow-x-auto">
                <div className="min-w-[420px]">
                  <div className="relative h-56 flex items-end justify-between gap-4 pt-6 pb-2 border-b border-line px-2">
                    <div className="absolute inset-x-0 bottom-[82%] border-t border-dashed border-line-strong pointer-events-none flex justify-end">
                      <span className="text-[10px] font-mono text-ink-muted bg-card px-1 -mt-2.5 tabular-nums">
                        90% SLA
                      </span>
                    </div>
                    {slaBars.map((bar) => (
                      <div
                        key={bar.deptCode || bar.label}
                        className="flex-1 flex flex-col items-center gap-2 group"
                      >
                        <span
                          className={`font-mono text-xs tabular-nums ${
                            bar.highlight
                              ? "text-civic font-semibold"
                              : "text-ink-secondary group-hover:text-ink"
                          }`}
                        >
                          {bar.value.toFixed(1)}%
                        </span>
                        <div className="w-full max-w-[44px] bg-subtle rounded-t-md h-40 flex items-end overflow-hidden">
                          <div
                            className="w-full bg-civic rounded-t-md transition-all duration-200 group-hover:bg-civic-hover"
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
                        className={`flex-1 text-xs truncate ${
                          bar.highlight ? "text-ink font-semibold" : "text-ink-muted"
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

          <div className="lg:col-span-5 civic-card p-5 sm:p-6 flex flex-col justify-between min-w-0">
            <div>
              <h2 className="font-display text-base font-semibold text-ink">
                AI vs Manual Resolution Share
              </h2>
              <p className="text-xs text-ink-muted">
                Autonomous triage &amp; closure vs. department head override
              </p>
            </div>
            <div className="my-6 flex items-center justify-center">
              <div
                className="relative w-44 h-44 rounded-full flex items-center justify-center"
                style={{
                  background: `conic-gradient(#0369a1 0% ${aiPct}%, #e2e8f0 ${aiPct}% 100%)`,
                }}
              >
                <div className="w-32 h-32 rounded-full bg-card flex flex-col items-center justify-center">
                  <span className="font-display text-2xl font-semibold text-ink tabular-nums">
                    {aiPct}%
                  </span>
                  <span className="text-xs text-ink-muted">AI Automated</span>
                </div>
              </div>
            </div>
            <div className="space-y-2.5 pt-3 border-t border-line text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-civic shrink-0" aria-hidden="true" />
                  <span className="text-ink font-medium">Agentic AI Automated</span>
                </div>
                <span className="font-mono text-ink font-semibold tabular-nums">
                  {aiPct}% ({(data?.kpis.aiAutomatedCount ?? 0).toLocaleString()})
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-line-strong shrink-0" aria-hidden="true" />
                  <span className="text-ink-muted">Head Override</span>
                </div>
                <span className="font-mono text-ink-muted tabular-nums">
                  {manualPct}% ({(data?.kpis.manualOverrideCount ?? 0).toLocaleString()})
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Department Summary Table */}
        <section aria-label="Department Summary Table" className="civic-card overflow-hidden">
          <div className="px-4 sm:px-6 py-4 border-b border-line flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-ink">
                Department &amp; Offices Summary Report
              </h2>
              <p className="text-xs text-ink-muted">
                Operational breakdown across active departments
              </p>
            </div>
            <span className="font-mono text-xs text-ink-muted tabular-nums">
              {summaryRows.length} Departments
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left border-collapse">
              <thead>
                <tr className="bg-subtle/70 border-b border-line text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  <th className="px-5 py-3">Department</th>
                  <th className="px-4 py-3 text-right">Offices</th>
                  <th className="px-4 py-3 text-right">Villages</th>
                  <th className="px-4 py-3 text-right">Open Issues</th>
                  <th className="px-4 py-3 text-right">Resolved ({range})</th>
                  <th className="px-4 py-3 text-right">SLA %</th>
                  <th className="px-5 py-3 text-right">AI Auto-Handled</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-sm">
                {loading ? (
                  <TableSkeleton rows={5} columns={7} />
                ) : pagedRows.length === 0 ? (
                  <tr>
                    <td colSpan={7}>
                      <EmptyState
                        icon="table_rows"
                        title="No report rows"
                        description="No department summary rows are available for the selected range."
                      />
                    </td>
                  </tr>
                ) : (
                  pagedRows.map((row) => {
                    const slaLow = typeof row.slaPct === "number" && row.slaPct < 80;
                    return (
                      <tr key={row.deptCode} className="hover:bg-canvas transition-colors">
                        <td className="px-5 py-3.5">
                          <div className="font-medium text-ink">{row.deptName}</div>
                          <div className="font-mono text-[11px] text-ink-muted tabular-nums">
                            {row.deptCode}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs text-right tabular-nums">
                          {fmtNum(row.officesCount)}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs text-right tabular-nums">
                          {fmtNum(row.villagesCount)}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs text-right tabular-nums">
                          {fmtNum(row.openIssues)}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs text-right tabular-nums">
                          {fmtNum(row.resolvedCount)}
                        </td>
                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          {typeof row.slaPct === "number" ? (
                            slaLow ? (
                              <ActionPill tone="critical" dot={false}>
                                {row.slaPct.toFixed(1)}%
                              </ActionPill>
                            ) : (
                              <span className="font-mono text-xs font-medium text-ink tabular-nums">
                                {row.slaPct.toFixed(1)}%
                              </span>
                            )
                          ) : (
                            <span className="font-mono text-xs text-ink-dim">—</span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 font-mono text-xs text-right tabular-nums whitespace-nowrap">
                          {typeof row.aiAutoHandledPct === "number" ? (
                            <span className="text-civic font-medium">
                              {row.aiAutoHandledPct.toFixed(1)}%
                            </span>
                          ) : (
                            <span className="text-ink-dim">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="px-5 py-3 border-t border-line flex items-center justify-between text-xs text-ink-muted">
              <span className="tabular-nums">
                Page {page} of {totalPages}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="civic-btn-secondary h-8 px-3 disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="civic-btn-secondary h-8 px-3 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </section>
      </main>

      <ToastBanner message={toastMessage} />
    </AdminStitchLayout>
  );
}
