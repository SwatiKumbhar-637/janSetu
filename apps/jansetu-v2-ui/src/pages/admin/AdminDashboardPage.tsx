import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  V2ApiError,
  getInitials,
  saveAdminBadges,
  v2ApiClient,
} from "../../services/v2ApiClient";
import type { AdminDashboardData } from "../../types/v2Api";
import {
  ActionPill,
  EmptyState,
  FilterToolbar,
  TableSkeleton,
} from "../../components/ui/Primitives";
import { AdminStitchLayout } from "./AdminStitchLayout";

const RANGE_OPTIONS: Array<{ value: "7d" | "30d" | "90d"; label: string }> = [
  { value: "7d", label: "Last 7 Days" },
  { value: "30d", label: "Last 30 Days" },
  { value: "90d", label: "Last 90 Days" },
];

const OVERVIEW_PAGE_SIZE = 15;

export function AdminDashboardPage() {
  const [activeTab, setActiveTab] = useState<"overview" | "ai" | "sla">("overview");
  const [range, setRange] = useState<"7d" | "30d" | "90d">("30d");
  const [districtFilter, setDistrictFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const res = await v2ApiClient.admin.getDashboard(range, signal);
        setData(res);
        if (res.badges) {
          saveAdminBadges(res.badges);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(
          err instanceof V2ApiError
            ? err.message
            : "Failed to load admin dashboard telemetry."
        );
      } finally {
        setLoading(false);
      }
    },
    [range]
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadDashboard(controller.signal);
    return () => controller.abort();
  }, [loadDashboard]);

  useEffect(() => {
    setPage(1);
  }, [districtFilter, search, activeTab]);

  const departments = data?.departments ?? [];
  const districtOptions = useMemo(
    () =>
      Array.from(
        new Map(
          departments
            .filter((d) => d.districtCode)
            .map((d) => [
              d.districtCode!.toUpperCase(),
              d.districtName || d.districtCode!.toUpperCase(),
            ])
        ).entries()
      )
        .map(([code, label]) => ({ code, label }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [departments]
  );

  const filteredDepts = useMemo(() => {
    const q = search.toLowerCase().trim();
    return departments.filter((dept) => {
      if (
        districtFilter !== "all" &&
        (dept.districtCode || "").toUpperCase() !== districtFilter
      ) {
        return false;
      }
      if (!q) return true;
      return `${dept.deptCode} ${dept.deptName} ${dept.headName} ${dept.districtCode || ""} ${dept.districtName || ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [departments, districtFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filteredDepts.length / OVERVIEW_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visibleDepts = useMemo(() => {
    const start = (safePage - 1) * OVERVIEW_PAGE_SIZE;
    return filteredDepts.slice(start, start + OVERVIEW_PAGE_SIZE);
  }, [filteredDepts, safePage]);

  const slaBars = data?.slaDistribution ?? [];
  const avgSla = data?.kpis.avgStateSlaPct ?? 0;

  return (
    <AdminStitchLayout
      activeKey="overview"
      aiLiveBadge
      badges={data?.badges}
      stateLabel={data?.stateLabel}
      breadcrumb={[
        { label: "Admin", to: "/admin/dashboard" },
        { label: "Overview" },
      ]}
      headerSearch={{
        placeholder: "Search departments, offices, heads...",
        value: search,
        onChange: setSearch,
        widthClass: "w-64 lg:w-72",
      }}
    >
      <main className="px-4 sm:px-6 py-5 space-y-4 max-w-[1440px] w-full mx-auto">
        {/* Flattened Single Toolbar */}
        <FilterToolbar
          activeTab={activeTab}
          onTabChange={setActiveTab}
          tabs={[
            { id: "overview", label: "Executive Overview" },
            { id: "ai", label: "AI Automation" },
            { id: "sla", label: "SLA Summary" },
          ]}
          filters={
            <select
              aria-label="Date range"
              value={range}
              onChange={(e) => setRange(e.target.value as "7d" | "30d" | "90d")}
              className="h-8 bg-card border border-line hover:border-line-strong text-ink-secondary text-xs font-medium px-2.5 rounded-md focus:outline-none focus:border-civic focus:ring-2 focus:ring-civic-soft cursor-pointer transition-colors duration-150"
            >
              {RANGE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          }
          actions={
            <Link to="/admin/departments/new" className="civic-btn-primary h-8 !px-3">
              <span className="material-symbols-outlined" style={{ fontSize: 15 }} aria-hidden="true">
                add
              </span>
              <span>Add Department</span>
            </Link>
          }
        />

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-danger-border bg-danger-soft px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-danger-dark"
          >
            <div className="flex items-center gap-2 text-sm">
              <span className="material-symbols-outlined shrink-0" style={{ fontSize: 18 }} aria-hidden="true">
                error
              </span>
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadDashboard()}
              className="civic-btn-secondary !py-1 !px-3 !text-xs"
            >
              Retry
            </button>
          </div>
        )}

        {/* 5-Column Hairline Executive KPI Strip */}
        <section className="civic-card grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-line overflow-hidden">
          {loading ? (
            Array.from({ length: 5 }).map((_, idx) => (
              <div key={idx} className="px-4 py-3.5 animate-pulse space-y-2">
                <div className="h-3 w-24 rounded bg-subtle" />
                <div className="h-7 w-14 rounded bg-subtle" />
              </div>
            ))
          ) : (
            <>
              <div className="px-4 py-3.5">
                <div className="text-xs font-medium text-ink-muted">Total Departments</div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="font-display text-2xl font-semibold text-ink tabular-nums">
                    {data?.kpis.totalDepartments ?? 0}
                  </span>
                  <span className="text-xs text-ink-muted tabular-nums">
                    {data?.kpis.activeDepartments ?? 0} active
                  </span>
                </div>
              </div>

              <div className="px-4 py-3.5">
                <div className="text-xs font-medium text-ink-muted">Total Offices</div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="font-display text-2xl font-semibold text-ink tabular-nums">
                    {data?.kpis.totalOffices ?? 0}
                  </span>
                  {data?.kpis.officesDelta && (
                    <span className="text-xs font-medium text-success tabular-nums">
                      {data.kpis.officesDelta}
                    </span>
                  )}
                </div>
              </div>

              <div className="px-4 py-3.5">
                <div className="text-xs font-medium text-ink-muted">Villages Covered</div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="font-display text-2xl font-semibold text-ink tabular-nums">
                    {(data?.kpis.villagesCovered ?? 0).toLocaleString()}
                  </span>
                  {typeof data?.kpis.districtsCount === "number" && (
                    <span className="text-xs text-ink-muted tabular-nums">
                      {data.kpis.districtsCount} districts
                    </span>
                  )}
                </div>
              </div>

              <div className="px-4 py-3.5">
                <div className="text-xs font-medium text-ink-muted">Avg State SLA</div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span
                    className={`font-display text-2xl font-semibold tabular-nums ${
                      avgSla === 0
                        ? "text-ink-dim"
                        : avgSla < 75
                          ? "text-danger"
                          : "text-success"
                    }`}
                  >
                    {avgSla.toFixed(1)}%
                  </span>
                  {data?.kpis.slaStatusLabel && (
                    <span className="text-xs text-ink-muted truncate">
                      {data.kpis.slaStatusLabel}
                    </span>
                  )}
                </div>
              </div>

              <div className="px-4 py-3.5 bg-civic-soft/35">
                <div className="text-xs font-medium text-civic-deep">
                  AI Auto-Handled ({range})
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="font-display text-2xl font-semibold text-civic tabular-nums">
                    {(data?.kpis.aiAutoHandledCount ?? 0).toLocaleString()}
                  </span>
                  <span className="text-xs font-mono font-medium text-civic-deep tabular-nums">
                    {Math.round(data?.kpis.aiAutoHandledPct ?? 0)}% auto
                  </span>
                </div>
              </div>
            </>
          )}
        </section>

        {/* Middle Row: 8 / 4 Split */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {activeTab !== "ai" && (
            <div
              className={`${
                activeTab === "sla" ? "lg:col-span-12" : "lg:col-span-8"
              } civic-card overflow-hidden flex flex-col min-w-0`}
            >
              <div className="px-4 sm:px-5 py-3.5 border-b border-line flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-sm font-semibold text-ink">
                    Departments Performance
                  </h2>
                  <p className="text-xs text-ink-muted mt-0.5">
                    Live SLA compliance and autonomous AI resolution by department
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {districtOptions.length > 0 && (
                    <select
                      aria-label="Filter departments by district"
                      value={districtFilter}
                      onChange={(e) => setDistrictFilter(e.target.value)}
                      className="h-8 bg-canvas border border-line hover:border-line-strong rounded-md px-2.5 text-xs font-medium text-ink-secondary focus:outline-none focus:border-civic cursor-pointer transition-colors duration-150"
                    >
                      <option value="all">All Districts ({districtOptions.length})</option>
                      {districtOptions.map((dist) => (
                        <option key={dist.code} value={dist.code}>
                          {dist.label} ({dist.code})
                        </option>
                      ))}
                    </select>
                  )}
                  <Link
                    to="/admin/departments"
                    className="text-xs font-medium text-civic hover:text-civic-hover px-2 py-1"
                  >
                    Directory →
                  </Link>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-line bg-canvas text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                      <th className="py-2.5 px-4">Department</th>
                      <th className="py-2.5 px-4">District</th>
                      <th className="py-2.5 px-4">Head</th>
                      <th className="py-2.5 px-4 text-right">Offices</th>
                      <th className="py-2.5 px-4">SLA</th>
                      <th className="py-2.5 px-4 text-right">AI %</th>
                      <th className="py-2.5 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line text-sm">
                    {loading ? (
                      <TableSkeleton rows={5} columns={7} />
                    ) : visibleDepts.length === 0 ? (
                      <tr>
                        <td colSpan={7}>
                          <EmptyState
                            icon="domain_disabled"
                            title="No departments found"
                            description={
                              search.trim() || districtFilter !== "all"
                                ? "Try clearing your search or district filter."
                                : "Add your first department to start tracking performance."
                            }
                          />
                        </td>
                      </tr>
                    ) : (
                      visibleDepts.map((dept) => {
                        const offices = dept.officesCount ?? 0;
                        const hasSla = typeof dept.slaCompliancePct === "number";
                        const slaVal = hasSla ? (dept.slaCompliancePct as number) : 0;
                        const hasAi = typeof dept.aiResolvedPct === "number";
                        return (
                          <tr
                            key={`${dept.districtCode || "ALL"}:${dept.deptCode}`}
                            className="hover:bg-canvas transition-colors duration-150"
                          >
                            <td className="py-3 px-4 max-w-[230px]">
                              <div className="font-medium text-ink truncate">{dept.deptName}</div>
                              <div className="font-mono text-[11px] text-ink-muted tabular-nums">
                                {dept.deptCode}
                              </div>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap text-xs text-ink-secondary">
                              {dept.districtName || dept.districtCode || "Statewide"}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <div className="flex items-center gap-2">
                                <span className="w-6 h-6 rounded-full bg-subtle border border-line text-ink-secondary flex items-center justify-center text-[10px] font-semibold shrink-0">
                                  {getInitials(dept.headName)}
                                </span>
                                <span className="text-xs text-ink-secondary">
                                  {dept.headName || "Pending Head"}
                                </span>
                              </div>
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                              <span className={offices === 0 ? "text-ink-dim" : "text-ink font-medium"}>
                                {offices}
                              </span>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              {hasSla ? (
                                <div className="flex items-center gap-2">
                                  <div className="w-16 h-1.5 bg-subtle rounded-full overflow-hidden">
                                    <div
                                      className={`h-full rounded-full ${
                                        slaVal < 75
                                          ? "bg-danger"
                                          : slaVal < 90
                                            ? "bg-warning"
                                            : "bg-civic"
                                      }`}
                                      style={{ width: `${Math.min(100, Math.max(0, slaVal))}%` }}
                                    />
                                  </div>
                                  <span
                                    className={`font-mono text-xs tabular-nums ${
                                      slaVal < 75 ? "text-danger font-medium" : "text-ink"
                                    }`}
                                  >
                                    {slaVal.toFixed(1)}%
                                  </span>
                                </div>
                              ) : (
                                <span className="font-mono text-xs text-ink-dim">—</span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                              {hasAi ? (
                                <span className="text-success font-medium">
                                  {Math.round(dept.aiResolvedPct as number)}%
                                </span>
                              ) : (
                                <span className="text-ink-dim">—</span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <Link
                                to={`/admin/departments/${encodeURIComponent(dept.deptCode)}${
                                  dept.districtCode
                                    ? `?districtCode=${encodeURIComponent(dept.districtCode)}`
                                    : ""
                                }`}
                                className="text-xs font-medium text-civic hover:text-civic-hover"
                              >
                                Inspect
                              </Link>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {!loading && filteredDepts.length > OVERVIEW_PAGE_SIZE && (
                <div className="px-4 py-2.5 border-t border-line bg-canvas flex items-center justify-between text-xs text-ink-muted">
                  <span className="tabular-nums">
                    Showing {(safePage - 1) * OVERVIEW_PAGE_SIZE + 1}–
                    {Math.min(safePage * OVERVIEW_PAGE_SIZE, filteredDepts.length)} of{" "}
                    {filteredDepts.length}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="civic-btn-secondary !py-1 !px-2 !text-xs disabled:opacity-40"
                    >
                      Prev
                    </button>
                    <span className="font-mono tabular-nums text-ink px-1">
                      {safePage}/{totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="civic-btn-secondary !py-1 !px-2 !text-xs disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Right: AI Monitor Live Summary */}
          {activeTab !== "sla" && (
            <div
              className={`${
                activeTab === "ai" ? "lg:col-span-12" : "lg:col-span-4"
              } civic-card p-5 flex flex-col justify-between min-w-0`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-sm font-semibold text-ink truncate">
                    AI Monitor Live Summary
                  </h2>
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-success shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-success" aria-hidden="true" />
                    Autonomous
                  </span>
                </div>
                <p className="text-xs text-ink-muted mt-1">
                  Continuous proof verification, routing, and anomaly quarantine.
                </p>

                {loading ? (
                  <div className="mt-4 space-y-2.5 animate-pulse">
                    {Array.from({ length: 3 }).map((_, idx) => (
                      <div key={idx} className="h-14 rounded-lg bg-subtle" />
                    ))}
                  </div>
                ) : (
                  <div className="mt-4 space-y-2.5">
                    <Link
                      to="/admin/ai-oversight"
                      className="p-3 rounded-lg bg-canvas border border-line hover:border-line-strong flex items-center justify-between gap-3 transition-colors duration-150"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-ink">
                          Low-Confidence Proof Flagged
                        </div>
                        <div className="text-[11px] text-ink-muted">Auto-quarantined for audit</div>
                      </div>
                      {(data?.aiSummary.proofFlagsCount ?? 0) > 0 ? (
                        <ActionPill tone="critical" dot={false}>
                          {data?.aiSummary.proofFlagsCount}
                        </ActionPill>
                      ) : (
                        <span className="font-mono text-sm font-semibold text-ink-dim tabular-nums">
                          0
                        </span>
                      )}
                    </Link>

                    <Link
                      to="/admin/ai-oversight"
                      className="p-3 rounded-lg bg-canvas border border-line hover:border-line-strong flex items-center justify-between gap-3 transition-colors duration-150"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-ink">
                          Social Media Escalations
                        </div>
                        <div className="text-[11px] text-ink-muted">Dispatched to district nodes</div>
                      </div>
                      <span
                        className={`font-mono text-sm font-semibold tabular-nums ${
                          (data?.aiSummary.socialEscalationsCount ?? 0) === 0
                            ? "text-ink-dim"
                            : "text-civic"
                        }`}
                      >
                        {data?.aiSummary.socialEscalationsCount ?? 0}
                      </span>
                    </Link>

                    <Link
                      to="/admin/ai-oversight"
                      className="p-3 rounded-lg bg-canvas border border-line hover:border-line-strong flex items-center justify-between gap-3 transition-colors duration-150"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-ink">Auto-Verified Closures</div>
                        <div className="text-[11px] text-ink-muted">
                          Geo-tagged &amp; citizen confirmed
                        </div>
                      </div>
                      <span className="font-mono text-sm font-semibold text-success tabular-nums">
                        {Math.round(data?.aiSummary.autoVerifiedPct ?? 0)}%
                      </span>
                    </Link>
                  </div>
                )}
              </div>

              <div className="mt-4 pt-3 border-t border-line flex items-center justify-between text-xs text-ink-muted">
                <span>{data?.aiSummary.lastCycleLabel || "Autonomous cycle active"}</span>
                <span className="font-mono text-success">
                  {data?.aiSummary.uptimeLabel || "Live"}
                </span>
              </div>
            </div>
          )}
        </section>

        {/* Bottom Row: SLA Distribution */}
        {activeTab !== "ai" && (
          <section className="civic-card p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="font-display text-sm font-semibold text-ink">
                  All Offices SLA Distribution
                </h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  Compliance across {data?.kpis.totalOffices ?? 0} offices grouped by department
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs text-ink-muted">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-civic" aria-hidden="true" />
                  SLA Compliance
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-0.5 bg-ink-dim" aria-hidden="true" />
                  90% Target
                </span>
              </div>
            </div>

            {loading ? (
              <div className="space-y-2.5 animate-pulse">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div key={idx} className="h-5 rounded bg-subtle" />
                ))}
              </div>
            ) : slaBars.length === 0 ? (
              <EmptyState
                icon="bar_chart"
                title="No SLA metrics recorded yet"
                description="Compliance distribution will populate as offices resolve issues in this time range."
              />
            ) : (
              <div className="space-y-2.5">
                {slaBars.map((bar) => {
                  const clamped = Math.min(100, Math.max(0, bar.slaPct));
                  const barColor =
                    clamped < 75 ? "bg-danger" : clamped < 90 ? "bg-warning" : "bg-civic";
                  return (
                    <div
                      key={bar.deptCode || bar.deptName}
                      className="grid grid-cols-12 items-center gap-2 sm:gap-4"
                    >
                      <div className="col-span-5 sm:col-span-3 text-xs font-medium text-ink-secondary truncate">
                        {bar.deptName}
                      </div>
                      <div className="col-span-5 sm:col-span-8 h-5 bg-subtle rounded-md overflow-hidden relative flex items-center">
                        <div
                          className={`h-full ${barColor} rounded-md transition-[width] duration-300 ease-civic-out`}
                          style={{ width: `${clamped}%` }}
                        />
                        <div
                          className="absolute top-0 bottom-0 border-l border-dashed border-ink-muted/60"
                          style={{ left: "90%" }}
                        />
                      </div>
                      <div className="col-span-2 sm:col-span-1 text-right font-mono text-xs tabular-nums text-ink">
                        {bar.slaPct.toFixed(1)}%
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </main>
    </AdminStitchLayout>
  );
}
