import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  V2ApiError,
  getInitials,
  saveAdminBadges,
  v2ApiClient,
} from "../../services/v2ApiClient";
import type { AdminDashboardData } from "../../types/v2Api";
import { AdminStitchLayout } from "./AdminStitchLayout";

const RANGE_OPTIONS: Array<{ value: "7d" | "30d" | "90d"; label: string }> = [
  { value: "7d", label: "Last 7 Days" },
  { value: "30d", label: "Last 30 Days" },
  { value: "90d", label: "Last 90 Days" },
];

const HEAD_BG_CLASSES = [
  "bg-primary-fixed text-on-primary-fixed-variant",
  "bg-secondary-container text-on-secondary-fixed-variant",
  "bg-tertiary-fixed text-on-tertiary-fixed-variant",
];

export function AdminDashboardPage() {
  const [activeTab, setActiveTab] = useState<"overview" | "ai" | "sla">("overview");
  const [range, setRange] = useState<"7d" | "30d" | "90d">("30d");
  const [districtFilter, setDistrictFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async (signal?: AbortSignal) => {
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
  }, [range]);

  useEffect(() => {
    const controller = new AbortController();
    void loadDashboard(controller.signal);
    return () => controller.abort();
  }, [loadDashboard]);

  const departments = data?.departments ?? [];
  const districtOptions = Array.from(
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
    .sort((a, b) => a.label.localeCompare(b.label));

  const filteredDepts = departments.filter((dept) => {
    if (
      districtFilter !== "all" &&
      (dept.districtCode || "").toUpperCase() !== districtFilter
    ) {
      return false;
    }
    const q = search.toLowerCase().trim();
    if (!q) return true;
    return `${dept.deptCode} ${dept.deptName} ${dept.headName} ${dept.districtCode || ""} ${dept.districtName || ""}`
      .toLowerCase()
      .includes(q);
  });

  const slaBars = data?.slaDistribution ?? [];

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
        widthClass: "w-72",
      }}
    >
      {/* Sub-toolbar */}
      <div className="bg-surface-container-lowest border-b border-outline-variant px-4 sm:px-6 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-4 sm:gap-6 overflow-x-auto max-w-full" role="tablist">
          {(
            [
              { id: "overview", label: "Executive Overview" },
              { id: "ai", label: "AI Automation" },
              { id: "sla", label: "SLA Summary" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`py-3 border-b-2 font-label-lg text-label-lg transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? "border-primary-container text-primary"
                  : "border-transparent text-on-surface-variant hover:text-on-surface"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3 py-2">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-container-low border border-outline-variant">
            <span className="material-symbols-outlined text-on-surface-variant" style={{ fontSize: 15 }}>
              calendar_today
            </span>
            <select
              aria-label="Date range"
              value={range}
              onChange={(e) => setRange(e.target.value as "7d" | "30d" | "90d")}
              className="bg-transparent font-label-md text-label-md text-on-surface focus:outline-none cursor-pointer"
            >
              {RANGE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <Link
            to="/admin/departments/new"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-primary-container hover:bg-primary text-on-primary font-label-lg text-label-lg transition-colors shadow-sm whitespace-nowrap"
          >
            <span>+ Add Department</span>
          </Link>
        </div>
      </div>

      {/* Main Bento Grid Canvas */}
      <main className="p-4 sm:p-6 space-y-4 max-w-[1440px] w-full mx-auto">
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
              onClick={() => void loadDashboard()}
              className="px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-outline-variant text-on-surface font-label-md text-label-md hover:bg-surface-container-low transition-colors"
            >
              Retry
            </button>
          </div>
        )}

        {/* Top Row: 5 KPI Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {loading ? (
            Array.from({ length: 5 }).map((_, idx) => (
              <div
                key={idx}
                className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 animate-pulse space-y-3"
              >
                <div className="h-3.5 w-24 rounded bg-surface-container-high" />
                <div className="h-8 w-16 rounded bg-surface-container-high" />
              </div>
            ))
          ) : (
            <>
              <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="font-label-md text-label-md text-on-surface-variant">
                    Total Departments
                  </span>
                  <span className="material-symbols-outlined text-outline" style={{ fontSize: 18 }}>
                    domain
                  </span>
                </div>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="font-headline-lg text-headline-lg text-on-surface">
                    {data?.kpis.totalDepartments ?? 0}
                  </span>
                  <span className="font-body-sm text-body-sm text-on-surface-variant">
                    {data?.kpis.activeDepartments ?? 0} Active
                  </span>
                </div>
              </div>

              <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="font-label-md text-label-md text-on-surface-variant">
                    Total Offices
                  </span>
                  <span className="material-symbols-outlined text-outline" style={{ fontSize: 18 }}>
                    apartment
                  </span>
                </div>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="font-headline-lg text-headline-lg text-on-surface">
                    {data?.kpis.totalOffices ?? 0}
                  </span>
                  {data?.kpis.officesDelta && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-fixed-variant font-label-md text-label-md">
                      {data.kpis.officesDelta}
                    </span>
                  )}
                </div>
              </div>

              <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="font-label-md text-label-md text-on-surface-variant">
                    Villages Covered
                  </span>
                  <span className="material-symbols-outlined text-outline" style={{ fontSize: 18 }}>
                    location_on
                  </span>
                </div>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="font-headline-lg text-headline-lg text-on-surface">
                    {(data?.kpis.villagesCovered ?? 0).toLocaleString()}
                  </span>
                  {typeof data?.kpis.districtsCount === "number" && (
                    <span className="font-body-sm text-body-sm text-on-surface-variant">
                      {data.kpis.districtsCount} Districts
                    </span>
                  )}
                </div>
              </div>

              <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="font-label-md text-label-md text-on-surface-variant">
                    Avg State SLA
                  </span>
                  <span className="material-symbols-outlined text-outline" style={{ fontSize: 18 }}>
                    verified
                  </span>
                </div>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="font-headline-lg text-headline-lg text-on-surface">
                    {(data?.kpis.avgStateSlaPct ?? 0).toFixed(1)}%
                  </span>
                  {data?.kpis.slaStatusLabel && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-primary-fixed text-on-primary-fixed-variant font-label-md text-label-md">
                      {data.kpis.slaStatusLabel}
                    </span>
                  )}
                </div>
              </div>

              <div className="bg-primary-fixed/40 border border-primary-fixed-dim rounded-xl p-4 flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="font-label-md text-label-md text-on-primary-fixed-variant">
                    AI Auto-Handled ({range})
                  </span>
                  <span
                    className="material-symbols-outlined text-primary-container"
                    style={{ fontSize: 18, fontVariationSettings: "'FILL' 1, 'wght' 400, 'GRAD' 0, 'opsz' 20" }}
                  >
                    auto_awesome
                  </span>
                </div>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="font-headline-lg text-headline-lg text-on-primary-fixed">
                    {(data?.kpis.aiAutoHandledCount ?? 0).toLocaleString()}
                  </span>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-fixed-variant font-label-md text-label-md">
                    {Math.round(data?.kpis.aiAutoHandledPct ?? 0)}% auto
                  </span>
                </div>
              </div>
            </>
          )}
        </section>

        {/* Middle Row: 65% / 35% Split */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left (65% -> 8 cols, or full-width in SLA tab): Departments Performance Overview */}
          {activeTab !== "ai" && (
          <div className={`${activeTab === "sla" ? "lg:col-span-12" : "lg:col-span-8"} bg-surface-container-lowest border border-outline-variant rounded-xl overflow-hidden flex flex-col min-w-0`}>
            <div className="px-4 sm:px-5 py-4 border-b border-outline-variant flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-headline-sm text-headline-sm text-on-surface">
                  Departments Performance Overview
                </h2>
                <p className="font-body-sm text-body-sm text-on-surface-variant mt-0.5">
                  Real-time SLA compliance and autonomous AI resolution across districts &amp; departments
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {districtOptions.length > 0 && (
                  <select
                    aria-label="Filter departments by district"
                    value={districtFilter}
                    onChange={(e) => setDistrictFilter(e.target.value)}
                    className="bg-surface-container-low border border-outline-variant rounded-full px-2.5 py-1 font-label-md text-label-md text-on-surface focus:outline-none focus:border-primary-container cursor-pointer"
                  >
                    <option value="all">All Districts ({districtOptions.length})</option>
                    {districtOptions.map((dist) => (
                      <option key={dist.code} value={dist.code}>
                        {dist.label} ({dist.code})
                      </option>
                    ))}
                  </select>
                )}
                <span className="font-label-md text-label-md text-on-surface-variant bg-surface-container-low px-2.5 py-1 rounded-full border border-outline-variant">
                  {filteredDepts.length} Departments
                </span>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left border-collapse">
                <thead>
                  <tr className="border-b border-outline-variant bg-surface-container-low/60">
                    <th className="py-2.5 px-4 font-label-md text-label-md text-on-surface-variant">
                      District
                    </th>
                    <th className="py-2.5 px-4 font-label-md text-label-md text-on-surface-variant">
                      Dept Code
                    </th>
                    <th className="py-2.5 px-4 font-label-md text-label-md text-on-surface-variant">
                      Department Name
                    </th>
                    <th className="py-2.5 px-4 font-label-md text-label-md text-on-surface-variant">
                      Offices
                    </th>
                    <th className="py-2.5 px-4 font-label-md text-label-md text-on-surface-variant">
                      Dept Head
                    </th>
                    <th className="py-2.5 px-4 font-label-md text-label-md text-on-surface-variant">
                      SLA %
                    </th>
                    <th className="py-2.5 px-4 font-label-md text-label-md text-on-surface-variant">
                      AI-Resolved %
                    </th>
                    <th className="py-2.5 px-4 font-label-md text-label-md text-on-surface-variant text-right">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/60">
                  {loading ? (
                    Array.from({ length: 4 }).map((_, idx) => (
                      <tr key={idx} className="animate-pulse">
                        {Array.from({ length: 8 }).map((__, colIdx) => (
                          <td key={colIdx} className="py-3.5 px-4">
                            <div className="h-4 rounded bg-surface-container-high w-full max-w-[120px]" />
                          </td>
                        ))}
                      </tr>
                    ))
                  ) : filteredDepts.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 px-4 text-center">
                        <p className="font-body-md text-body-md text-on-surface-variant">
                          {search.trim() || districtFilter !== "all"
                            ? "No departments match the current filters."
                            : "No departments onboarded yet."}
                        </p>
                        {!search.trim() && districtFilter === "all" && (
                          <Link
                            to="/admin/departments/new"
                            className="inline-flex items-center gap-1.5 mt-3 px-3.5 py-1.5 rounded-lg bg-primary-container text-on-primary font-label-md text-label-md hover:bg-primary transition-colors"
                          >
                            + Add Department
                          </Link>
                        )}
                      </td>
                    </tr>
                  ) : (
                    filteredDepts.map((dept, idx) => (
                      <tr
                        key={`${dept.districtCode || "ALL"}:${dept.deptCode}`}
                        className="hover:bg-surface-container-low/60 transition-colors"
                      >
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-surface-container-low border border-outline-variant/70 font-label-md text-label-md text-on-surface">
                            {dept.districtName || dept.districtCode || "Statewide"}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-label-mono text-label-mono text-on-surface-variant whitespace-nowrap">
                          {dept.deptCode}
                        </td>
                        <td className="py-3 px-4 font-body-md text-body-md text-on-surface font-medium whitespace-nowrap">
                          {dept.deptName}
                        </td>
                        <td className="py-3 px-4 font-body-md text-body-md text-on-surface">
                          {dept.officesCount}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span
                              className={`w-6 h-6 rounded-full flex items-center justify-center font-label-md text-label-md shrink-0 ${
                                HEAD_BG_CLASSES[idx % HEAD_BG_CLASSES.length]
                              }`}
                            >
                              {getInitials(dept.headName)}
                            </span>
                            <span className="font-body-md text-body-md text-on-surface">
                              {dept.headName || "Pending Head"}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {typeof dept.slaCompliancePct === "number" ? (
                            <div className="flex items-center gap-2.5">
                              <div className="w-20 h-1.5 bg-surface-container-high rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-primary-container rounded-full"
                                  style={{ width: `${Math.min(100, Math.max(0, dept.slaCompliancePct))}%` }}
                                />
                              </div>
                              <span className="font-label-mono text-label-mono text-on-surface">
                                {dept.slaCompliancePct.toFixed(1)}%
                              </span>
                            </div>
                          ) : (
                            <span className="font-label-mono text-label-mono text-on-surface-variant">
                              —
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {typeof dept.aiResolvedPct === "number" ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-fixed-variant font-label-mono text-label-mono">
                              {Math.round(dept.aiResolvedPct)}%
                            </span>
                          ) : (
                            <span className="font-label-mono text-label-mono text-on-surface-variant">
                              —
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <Link
                            to={`/admin/departments/${encodeURIComponent(dept.deptCode)}${dept.districtCode ? `?districtCode=${encodeURIComponent(dept.districtCode)}` : ""}`}
                            className="font-label-md text-label-md text-primary hover:underline"
                          >
                            View →
                          </Link>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
          )}

          {/* Right (35% -> 4 cols, or full-width in AI tab): Agentic AI Live Summary */}
          {activeTab !== "sla" && (
          <div className={`${activeTab === "ai" ? "lg:col-span-12" : "lg:col-span-4"} bg-surface-container-lowest border border-outline-variant rounded-xl p-5 flex flex-col justify-between min-w-0`}>
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="material-symbols-outlined text-primary-container shrink-0"
                    style={{ fontSize: 18, fontVariationSettings: "'FILL' 1, 'wght' 400, 'GRAD' 0, 'opsz' 20" }}
                  >
                    smart_toy
                  </span>
                  <h2 className="font-headline-sm text-headline-sm text-on-surface truncate">
                    Agentic AI Live Summary
                  </h2>
                </div>
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-fixed-variant font-label-md text-label-md shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-tertiary-container animate-pulse" />
                  Autonomous
                </span>
              </div>
              <p className="font-body-sm text-body-sm text-on-surface-variant mt-1">
                Zero-touch verification, routing, and anomaly detection running continuously.
              </p>
              {loading ? (
                <div className="mt-5 space-y-3 animate-pulse">
                  {Array.from({ length: 3 }).map((_, idx) => (
                    <div key={idx} className="h-16 rounded-lg bg-surface-container-high" />
                  ))}
                </div>
              ) : (
                <div className="mt-5 space-y-3">
                  <Link
                    to="/admin/ai-oversight"
                    className="p-3.5 rounded-lg bg-surface-container-low border border-outline-variant flex items-center justify-between gap-3 hover:border-outline transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-error-container/60 text-on-error-container flex items-center justify-center shrink-0">
                        <span className="material-symbols-outlined" style={{ fontSize: 18 }}>
                          gpp_maybe
                        </span>
                      </div>
                      <div className="min-w-0">
                        <div className="font-label-lg text-label-lg text-on-surface">
                          Fake/Low Proof Flagged by AI
                        </div>
                        <div className="font-body-sm text-body-sm text-on-surface-variant">
                          Auto-quarantined for audit
                        </div>
                      </div>
                    </div>
                    <span className="font-headline-md text-headline-md text-on-surface shrink-0">
                      {data?.aiSummary.proofFlagsCount ?? 0}
                    </span>
                  </Link>

                  <Link
                    to="/admin/ai-oversight"
                    className="p-3.5 rounded-lg bg-surface-container-low border border-outline-variant flex items-center justify-between gap-3 hover:border-outline transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-primary-fixed text-on-primary-fixed-variant flex items-center justify-center shrink-0">
                        <span className="material-symbols-outlined" style={{ fontSize: 18 }}>
                          share
                        </span>
                      </div>
                      <div className="min-w-0">
                        <div className="font-label-lg text-label-lg text-on-surface">
                          Social Media Escalations Routed
                        </div>
                        <div className="font-body-sm text-body-sm text-on-surface-variant">
                          Dispatched to district nodes
                        </div>
                      </div>
                    </div>
                    <span className="font-headline-md text-headline-md text-on-surface shrink-0">
                      {data?.aiSummary.socialEscalationsCount ?? 0}
                    </span>
                  </Link>

                  <Link
                    to="/admin/ai-oversight"
                    className="p-3.5 rounded-lg bg-surface-container-low border border-outline-variant flex items-center justify-between gap-3 hover:border-outline transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-tertiary-fixed text-on-tertiary-fixed-variant flex items-center justify-center shrink-0">
                        <span className="material-symbols-outlined" style={{ fontSize: 18 }}>
                          task_alt
                        </span>
                      </div>
                      <div className="min-w-0">
                        <div className="font-label-lg text-label-lg text-on-surface">
                          Auto-Verified Closures
                        </div>
                        <div className="font-body-sm text-body-sm text-on-surface-variant">
                          Geo-tagged &amp; citizen confirmed
                        </div>
                      </div>
                    </div>
                    <span className="font-headline-md text-headline-md text-tertiary shrink-0">
                      {Math.round(data?.aiSummary.autoVerifiedPct ?? 0)}%
                    </span>
                  </Link>
                </div>
              )}
            </div>
            <div className="mt-4 pt-3 border-t border-outline-variant flex items-center justify-between font-body-sm text-body-sm text-on-surface-variant">
              <span>{data?.aiSummary.lastCycleLabel || "Autonomous cycle active"}</span>
              <span className="font-label-mono text-label-mono text-tertiary">
                {data?.aiSummary.uptimeLabel || "Live"}
              </span>
            </div>
          </div>
          )}
        </section>

        {/* Bottom Row: All Offices SLA Distribution */}
        {activeTab !== "ai" && (
        <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="font-headline-sm text-headline-sm text-on-surface">
                All Offices SLA Distribution
              </h2>
              <p className="font-body-sm text-body-sm text-on-surface-variant mt-0.5">
                Comparative SLA compliance across {data?.kpis.totalOffices ?? 0} offices grouped by department
              </p>
            </div>
            <div className="flex items-center gap-4 font-label-md text-label-md text-on-surface-variant">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-primary-container" />
                SLA Compliance %
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-surface-container-highest" />
                Target (90%)
              </span>
            </div>
          </div>

          {loading ? (
            <div className="space-y-3 animate-pulse">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div key={idx} className="h-6 rounded-lg bg-surface-container-high" />
              ))}
            </div>
          ) : slaBars.length === 0 ? (
            <div className="py-8 text-center font-body-md text-body-md text-on-surface-variant">
              No SLA distribution metrics recorded for this range yet.
            </div>
          ) : (
            <div className="space-y-3">
              {slaBars.map((bar) => {
                const clamped = Math.min(100, Math.max(0, bar.slaPct));
                const barClass =
                  clamped >= 90 ? "bg-primary-container" : "bg-primary-container/75";
                return (
                  <div
                    key={bar.deptCode || bar.deptName}
                    className="grid grid-cols-12 items-center gap-2 sm:gap-4"
                  >
                    <div className="col-span-5 sm:col-span-3 font-label-lg text-label-lg text-on-surface truncate">
                      {bar.deptName}
                    </div>
                    <div className="col-span-5 sm:col-span-8 h-6 bg-surface-container-low rounded-lg overflow-hidden relative flex items-center">
                      <div
                        className={`h-full ${barClass} rounded-lg transition-all duration-500`}
                        style={{ width: `${clamped}%` }}
                      />
                      <div
                        className="absolute top-0 bottom-0 border-l-2 border-dashed border-outline"
                        style={{ left: "90%" }}
                      />
                    </div>
                    <div className="col-span-2 sm:col-span-1 text-right font-label-mono text-label-mono text-on-surface">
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
