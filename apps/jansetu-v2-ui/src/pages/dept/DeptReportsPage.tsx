import React, { useCallback, useEffect, useState } from "react";
import { DeptStitchLayout } from "./DeptStitchLayout";
import {
  downloadCsvFile,
  getInitials,
  v2ApiClient,
  V2ApiError,
} from "../../services/v2ApiClient";
import type { DeptReportsData } from "../../types/v2Api";

export const DeptReportsPage: React.FC = () => {
  const [range, setRange] = useState<"7d" | "30d" | "90d">("30d");
  const [data, setData] = useState<DeptReportsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  };

  const loadReports = useCallback(async (selectedRange: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await v2ApiClient.dept.getReports(selectedRange);
      setData(res);
    } catch (err) {
      setError(err instanceof V2ApiError ? err.message : "Failed to load SLA reports.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReports(range);
  }, [loadReports, range]);

  const handleExportCsv = () => {
    const rows = data?.leaderboard || [];
    if (rows.length === 0) {
      showToast("No report rows available to export.");
      return;
    }
    downloadCsvFile(
      `jansetu-dept-sla-report-${range}-${new Date().toISOString().slice(0, 10)}.csv`,
      ["Office Code", "Office Name", "Office Head", "Closed Issues", "Avg SLA (hrs)", "Compliance %"],
      rows.map((r) => [
        r.officeCode,
        r.officeName,
        r.officeHeadName,
        r.closedCount,
        r.avgSlaHours.toFixed(1),
        `${r.compliancePct.toFixed(1)}%`,
      ])
    );
    showToast(`Exported ${rows.length} offices to CSV`);
  };

  // Compute dynamic SVG polyline coordinates for SLA Trend
  const trend = data?.slaTrend || [];
  const chartMinY = 20;
  const chartMaxY = 185;
  const chartStartX = 60;
  const chartEndX = 560;
  const trendPoints = trend.map((pt, idx) => {
    const x =
      trend.length <= 1
        ? (chartStartX + chartEndX) / 2
        : chartStartX + (idx / (trend.length - 1)) * (chartEndX - chartStartX);
    const clampedPct = Math.max(60, Math.min(100, pt.slaPct));
    const y = chartMaxY - ((clampedPct - 60) / 40) * (chartMaxY - chartMinY);
    return { x, y, month: pt.month, slaPct: pt.slaPct };
  });

  const linePath =
    trendPoints.length > 0
      ? trendPoints.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ")
      : "";
  const areaPath =
    trendPoints.length > 1
      ? `${linePath} L ${trendPoints[trendPoints.length - 1].x.toFixed(1)} ${chartMaxY} L ${trendPoints[0].x.toFixed(1)} ${chartMaxY} Z`
      : "";

  const subHeader = (
    <div className="bg-surface-container-lowest border-b border-outline-variant px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 className="text-headline-md font-headline-md text-on-surface">
          Reports, Analytics &amp; SLA
        </h1>
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        <select
          aria-label="Report period"
          value={range}
          onChange={(e) => setRange(e.target.value as "7d" | "30d" | "90d")}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-outline-variant bg-surface-container-low text-label-md font-label-md text-on-surface hover:bg-surface-container transition-colors duration-150 focus:outline-none"
        >
          <option value="7d">Last 7 Days</option>
          <option value="30d">Last 30 Days</option>
          <option value="90d">Last 90 Days</option>
        </select>
        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-outline-variant bg-surface-container-lowest text-label-lg font-label-lg text-on-surface hover:bg-surface-container-low transition-colors duration-150"
        >
          <span className="material-symbols-outlined text-[18px] text-on-surface-variant">
            table_view
          </span>
          <span>Export CSV</span>
        </button>
      </div>
    </div>
  );

  return (
    <DeptStitchLayout
      activeNav="reports"
      breadcrumbParent="Department"
      breadcrumbCurrent="Reports & SLA"
      searchPlaceholder="Search offices, reports..."
      subHeader={subHeader}
      showFooter
    >
      <main className="p-4 sm:p-6 space-y-4 max-w-[1440px] w-full mx-auto min-w-0 flex-1">
        {error && (
          <div className="rounded-xl bg-error-container/40 border border-error/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-error font-body-sm text-body-sm">
              <span className="material-symbols-outlined text-[18px]">error</span>
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => loadReports(range)}
              className="px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-error/40 text-error font-label-md text-label-md hover:bg-error-container/60"
            >
              Retry
            </button>
          </div>
        )}

        {/* Top Row: 4 Equal KPI Cards */}
        <section
          aria-label="Key Performance Indicators"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
        >
          {loading ? (
            Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="h-28 rounded-xl bg-surface-container-lowest border border-outline-variant animate-pulse"
              />
            ))
          ) : (
            <>
              <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 flex flex-col justify-between">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-label-md font-label-md text-on-surface-variant">
                    Avg Resolution
                  </span>
                  <span className="w-8 h-8 rounded-lg bg-surface-container-low flex items-center justify-center text-primary-container">
                    <span className="material-symbols-outlined text-[18px]">schedule</span>
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-headline-lg font-headline-lg text-on-surface tabular-nums">
                    {`${(data?.kpis.avgResolutionHours ?? 0).toFixed(1)} hrs`}
                  </span>
                  {data?.kpis.avgResolutionDelta && (
                    <span className="px-2 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-fixed-variant text-label-md font-label-md">
                      {data.kpis.avgResolutionDelta}
                    </span>
                  )}
                </div>
              </div>

              <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 flex flex-col justify-between">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-label-md font-label-md text-on-surface-variant">
                    On-Time SLA
                  </span>
                  <span className="w-8 h-8 rounded-lg bg-surface-container-low flex items-center justify-center text-primary-container">
                    <span className="material-symbols-outlined text-[18px]">verified</span>
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-headline-lg font-headline-lg text-on-surface tabular-nums">
                    {`${(data?.kpis.onTimeSlaPct ?? 0).toFixed(1)}%`}
                  </span>
                  {data?.kpis.onTimeSlaDelta && (
                    <span className="px-2 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-fixed-variant text-label-md font-label-md">
                      {data.kpis.onTimeSlaDelta}
                    </span>
                  )}
                </div>
              </div>

              <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 flex flex-col justify-between">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-label-md font-label-md text-on-surface-variant">
                    Total Closed
                  </span>
                  <span className="w-8 h-8 rounded-lg bg-surface-container-low flex items-center justify-center text-primary-container">
                    <span className="material-symbols-outlined text-[18px]">task_alt</span>
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-headline-lg font-headline-lg text-on-surface tabular-nums">
                    {data?.kpis.totalClosed ?? 0}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-primary-fixed text-on-primary-fixed-variant text-label-md font-label-md">
                    {range}
                  </span>
                </div>
              </div>

              <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 flex flex-col justify-between">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-label-md font-label-md text-on-surface-variant">
                    AI-Verified
                  </span>
                  <span className="w-8 h-8 rounded-lg bg-surface-container-low flex items-center justify-center text-primary-container">
                    <span className="material-symbols-outlined text-[18px]">auto_awesome</span>
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-headline-lg font-headline-lg text-on-surface tabular-nums">
                    {`${Math.round(data?.kpis.aiVerifiedPct ?? 0)}%`}
                  </span>
                  {data?.kpis.aiVerifiedDelta && (
                    <span className="px-2 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-fixed-variant text-label-md font-label-md">
                      {data.kpis.aiVerifiedDelta}
                    </span>
                  )}
                </div>
              </div>
            </>
          )}
        </section>

        {/* Middle Row: 60% / 40% Split */}
        <section aria-label="Analytics Charts" className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left 60% Card: SLA Compliance Trend */}
          <div className="lg:col-span-7 bg-surface-container-lowest border border-outline-variant rounded-xl p-5 sm:p-6 flex flex-col justify-between min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-headline-sm font-headline-sm text-on-surface">
                  SLA Compliance Trend
                </h2>
                <p className="text-body-sm font-body-sm text-on-surface-variant">
                  Monthly on-time resolution rate across all offices
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-primary-fixed text-on-primary-fixed-variant text-label-md font-label-md shrink-0">
                Target: 90%
              </span>
            </div>

            <div className="w-full pt-2 overflow-x-auto">
              {loading ? (
                <div className="h-52 bg-surface-container-low rounded-lg animate-pulse" />
              ) : trendPoints.length === 0 ? (
                <div className="h-52 flex items-center justify-center font-body-sm text-body-sm text-on-surface-variant">
                  No trend data available for this range.
                </div>
              ) : (
                <svg
                  aria-label="SLA Compliance Trend Line Chart"
                  className="w-full min-w-[360px] h-52 overflow-visible"
                  role="img"
                  viewBox="0 0 600 220"
                >
                  <defs>
                    <linearGradient id="slaAreaGradient" x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0%" stopColor="#2563eb" stopOpacity="0.18" />
                      <stop offset="100%" stopColor="#2563eb" stopOpacity="0.0" />
                    </linearGradient>
                  </defs>
                  <line stroke="#e0e3e5" strokeWidth="1" x1="40" x2="580" y1="20" y2="20" />
                  <line stroke="#e0e3e5" strokeWidth="1" x1="40" x2="580" y1="61" y2="61" />
                  <line stroke="#e0e3e5" strokeWidth="1" x1="40" x2="580" y1="102" y2="102" />
                  <line stroke="#e0e3e5" strokeWidth="1" x1="40" x2="580" y1="144" y2="144" />
                  <line stroke="#c3c6d7" strokeWidth="1" x1="40" x2="580" y1="185" y2="185" />
                  <text className="fill-on-surface-variant text-[11px] font-label-mono" textAnchor="end" x="30" y="24">100%</text>
                  <text className="fill-on-surface-variant text-[11px] font-label-mono" textAnchor="end" x="30" y="65">90%</text>
                  <text className="fill-on-surface-variant text-[11px] font-label-mono" textAnchor="end" x="30" y="106">80%</text>
                  <text className="fill-on-surface-variant text-[11px] font-label-mono" textAnchor="end" x="30" y="148">70%</text>
                  {areaPath && <path d={areaPath} fill="url(#slaAreaGradient)" />}
                  {linePath && (
                    <path
                      d={linePath}
                      fill="none"
                      stroke="#2563eb"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2.5"
                    />
                  )}
                  {trendPoints.map((pt, idx) => (
                    <g key={pt.month}>
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        fill={idx === trendPoints.length - 1 ? "#2563eb" : "#ffffff"}
                        r={idx === trendPoints.length - 1 ? 4.5 : 4}
                        stroke={idx === trendPoints.length - 1 ? "#ffffff" : "#2563eb"}
                        strokeWidth={idx === trendPoints.length - 1 ? 2 : 2.5}
                      />
                      <text
                        className="fill-on-surface-variant text-[12px] font-label-md"
                        textAnchor="middle"
                        x={pt.x}
                        y="206"
                      >
                        {pt.month}
                      </text>
                    </g>
                  ))}
                </svg>
              )}
            </div>
          </div>

          {/* Right 40% Card: Compliance by Area Type */}
          <div className="lg:col-span-5 bg-surface-container-lowest border border-outline-variant rounded-xl p-5 sm:p-6 flex flex-col justify-between min-w-0">
            <div className="mb-4">
              <h2 className="text-headline-sm font-headline-sm text-on-surface">
                Compliance by Area Type
              </h2>
              <p className="text-body-sm font-body-sm text-on-surface-variant">
                SLA adherence segmented by jurisdiction
              </p>
            </div>
            {loading ? (
              <div className="h-44 bg-surface-container-low rounded-lg animate-pulse" />
            ) : (data?.complianceByAreaType || []).length === 0 ? (
              <div className="h-44 flex items-center justify-center font-body-sm text-body-sm text-on-surface-variant">
                No jurisdiction breakdown available.
              </div>
            ) : (
              <>
                <div className="flex-1 flex items-end justify-around gap-4 sm:gap-6 pt-4 pb-2 px-4 border-b border-outline-variant min-h-[180px]">
                  {data!.complianceByAreaType.map((bar, idx) => (
                    <div key={bar.areaType} className="flex flex-col items-center gap-2 w-20">
                      <span className="text-label-mono font-label-mono text-on-surface tabular-nums">
                        {`${Math.round(bar.slaPct)}%`}
                      </span>
                      <div className="w-12 bg-surface-container-low rounded-t-lg h-36 flex items-end overflow-hidden">
                        <div
                          className={`w-full rounded-t-lg ${
                            idx === 0
                              ? "bg-primary-container"
                              : idx === 1
                              ? "bg-primary-fixed-dim"
                              : "bg-primary"
                          }`}
                          style={{ height: `${Math.max(4, Math.min(100, bar.slaPct))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-around px-4 pt-3">
                  {data!.complianceByAreaType.map((bar) => (
                    <span
                      key={bar.areaType}
                      className="text-label-md font-label-md text-on-surface-variant w-20 text-center"
                    >
                      {bar.areaType}
                    </span>
                  ))}
                </div>
              </>
            )}
          </div>
        </section>

        {/* Bottom Card: Office Performance Leaderboard */}
        <section
          aria-label="Office Performance Leaderboard"
          className="bg-surface-container-lowest border border-outline-variant rounded-xl overflow-hidden"
        >
          <div className="px-5 sm:px-6 py-4 border-b border-outline-variant flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-headline-sm font-headline-sm text-on-surface">
                Office Performance Leaderboard
              </h2>
              <p className="text-body-sm font-body-sm text-on-surface-variant">
                Ranked by SLA compliance across department offices
              </p>
            </div>
            <span className="text-label-md font-label-md text-on-surface-variant">
              {(data?.leaderboard || []).length} offices
            </span>
          </div>

          {loading ? (
            <div className="p-5 space-y-3 animate-pulse">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div key={idx} className="h-11 bg-surface-container-low rounded-lg" />
              ))}
            </div>
          ) : (data?.leaderboard || []).length === 0 ? (
            <div className="p-10 text-center font-body-sm text-body-sm text-on-surface-variant">
              No performance records available for the selected range.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left border-collapse">
                <thead>
                  <tr className="border-b border-outline-variant bg-surface-container-low">
                    <th className="px-6 py-3 text-label-md font-label-md text-on-surface-variant">
                      Office Code
                    </th>
                    <th className="px-6 py-3 text-label-md font-label-md text-on-surface-variant">
                      Name
                    </th>
                    <th className="px-6 py-3 text-label-md font-label-md text-on-surface-variant">
                      Office Head
                    </th>
                    <th className="px-6 py-3 text-label-md font-label-md text-on-surface-variant text-right">
                      Closed
                    </th>
                    <th className="px-6 py-3 text-label-md font-label-md text-on-surface-variant text-right">
                      Avg SLA
                    </th>
                    <th className="px-6 py-3 text-label-md font-label-md text-on-surface-variant w-56">
                      Compliance %
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant">
                  {data!.leaderboard.map((row) => (
                    <tr
                      key={row.officeId}
                      className="hover:bg-surface-container-low transition-colors duration-150"
                    >
                      <td className="px-6 py-3.5 text-label-mono font-label-mono text-primary">
                        {row.officeId}
                      </td>
                      <td className="px-6 py-3.5 text-body-md font-body-md text-on-surface font-medium">
                        {row.officeName}
                      </td>
                      <td className="px-6 py-3.5">
                        <div className="flex items-center gap-2.5">
                          <span className="w-7 h-7 rounded-full bg-primary-fixed text-on-primary-fixed-variant text-label-md font-label-md flex items-center justify-center shrink-0">
                            {getInitials(row.officeHeadName)}
                          </span>
                          <span className="text-body-md font-body-md text-on-surface">
                            {row.officeHeadName}
                          </span>
                        </div>
                      </td>
                      <td className="px-6 py-3.5 text-body-md font-label-mono text-on-surface text-right tabular-nums">
                        {row.closedCount}
                      </td>
                      <td className="px-6 py-3.5 text-body-md font-label-mono text-on-surface-variant text-right tabular-nums">
                        {`${row.avgSlaHours.toFixed(1)} hrs`}
                      </td>
                      <td className="px-6 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="flex-1 h-2 bg-surface-container rounded-full overflow-hidden">
                            <div
                              className="h-full bg-primary-container rounded-full"
                              style={{ width: `${Math.min(100, row.compliancePct)}%` }}
                            />
                          </div>
                          <span className="text-label-mono font-label-mono text-on-surface w-12 text-right tabular-nums">
                            {`${row.compliancePct.toFixed(1)}%`}
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>

      {toast && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2.5 px-4 py-3 rounded-lg bg-inverse-surface text-inverse-on-surface font-body-sm text-body-sm shadow-lg">
          <span className="material-symbols-outlined text-[18px] text-tertiary-fixed">
            check_circle
          </span>
          <span>{toast}</span>
        </div>
      )}
    </DeptStitchLayout>
  );
};
