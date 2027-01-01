import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { DeptStitchLayout } from "./DeptStitchLayout";
import {
  getInitials,
  saveDeptBadges,
  v2ApiClient,
  V2ApiError,
} from "../../services/v2ApiClient";
import type { DeptDashboardData } from "../../types/v2Api";
import {
  ActionPill,
  EmptyState,
  FilterToolbar,
  TableSkeleton,
  ToastBanner,
} from "../../components/ui/Primitives";

const DONUT_CIRCUMFERENCE = 2 * Math.PI * 14;

export const DeptDashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const [range, setRange] = useState<"7d" | "30d" | "90d">("30d");
  const [searchQuery, setSearchQuery] = useState("");
  const [data, setData] = useState<DeptDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [remindingId, setRemindingId] = useState<string | null>(null);

  const triggerToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2800);
  };

  const loadDashboard = useCallback(async (selectedRange: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await v2ApiClient.dept.getDashboard(selectedRange);
      setData(res);
      saveDeptBadges({
        officesCount: res.badges?.officesCount ?? res.kpis.totalOffices,
        escalationsCount: res.badges?.escalationsCount ?? res.kpis.escalatedCount,
      });
    } catch (err) {
      setError(
        err instanceof V2ApiError ? err.message : "Failed to load department dashboard."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard(range);
  }, [loadDashboard, range]);

  const handleSendReminder = async (officeId: string, headName: string) => {
    setRemindingId(officeId);
    try {
      await v2ApiClient.dept.resendOfficeOtp(officeId);
      triggerToast(`Reminder OTP sent to ${headName} (${officeId})`);
    } catch (err) {
      triggerToast(err instanceof V2ApiError ? err.message : "Failed to send reminder OTP.");
    } finally {
      setRemindingId(null);
    }
  };

  const totalDist = data?.areaDistribution.total || 0;
  const ruralLen =
    totalDist > 0 ? ((data?.areaDistribution.rural || 0) / totalDist) * DONUT_CIRCUMFERENCE : 0;
  const urbanLen =
    totalDist > 0 ? ((data?.areaDistribution.urban || 0) / totalDist) * DONUT_CIRCUMFERENCE : 0;
  const bothLen =
    totalDist > 0 ? ((data?.areaDistribution.both || 0) / totalDist) * DONUT_CIRCUMFERENCE : 0;

  const onboardingTotal = data?.onboardingProgress.totalCount || 0;
  const onboardingVerified = data?.onboardingProgress.verifiedCount || 0;
  const onboardingPct =
    onboardingTotal > 0 ? Math.min(100, (onboardingVerified / onboardingTotal) * 100) : 0;
  const pendingCount = Math.max(0, onboardingTotal - onboardingVerified);

  const rangeLabel =
    range === "7d" ? "Last 7 Days" : range === "90d" ? "Last 90 Days" : "Last 30 Days";
  const q = searchQuery.trim().toLowerCase();
  const filteredOffices = (data?.offices || []).filter((office) =>
    q
      ? `${office.officeId} ${office.officeCode} ${office.officeName} ${office.officeHeadName} ${office.areaType}`
          .toLowerCase()
          .includes(q)
      : true
  );

  const escalatedCount = data?.kpis.escalatedCount ?? 0;

  return (
    <DeptStitchLayout
      activeNav="dashboard"
      breadcrumbParent="Department"
      breadcrumbCurrent="Overview"
      districtPill={data?.districtLabel}
      officesCount={data?.badges?.officesCount ?? data?.kpis.totalOffices}
      escalationsCount={data?.badges?.escalationsCount ?? data?.kpis.escalatedCount}
      searchPlaceholder="Search offices, heads, codes..."
      searchValue={searchQuery}
      onSearchChange={setSearchQuery}
    >
      <main className="px-4 sm:px-6 py-5 space-y-4 flex-1 min-w-0 max-w-[1440px] w-full mx-auto">
        {/* Single Flattened Toolbar */}
        <FilterToolbar
          activeTab={range}
          onTabChange={setRange}
          tabs={[
            { id: "7d", label: "7 Days" },
            { id: "30d", label: "30 Days" },
            { id: "90d", label: "90 Days" },
          ]}
          actions={
            <Link to="/dept/offices/new" className="civic-btn-primary h-8 !px-3">
              <span className="material-symbols-outlined" style={{ fontSize: 15 }} aria-hidden="true">
                add
              </span>
              <span>Add Office</span>
            </Link>
          }
        />

        {error && (
          <div
            role="alert"
            className="rounded-lg bg-danger-soft border border-danger-border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-danger-dark"
          >
            <div className="flex items-center gap-2 text-sm">
              <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">
                error
              </span>
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => loadDashboard(range)}
              className="civic-btn-secondary !py-1 !px-3 !text-xs"
            >
              Retry
            </button>
          </div>
        )}

        {/* 5-Column Hairline KPI Strip */}
        <section className="civic-card grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-line overflow-hidden">
          {loading ? (
            Array.from({ length: 5 }).map((_, idx) => (
              <div key={idx} className="px-4 py-3.5 animate-pulse space-y-2">
                <div className="h-3 w-20 rounded bg-subtle" />
                <div className="h-7 w-14 rounded bg-subtle" />
              </div>
            ))
          ) : (
            <>
              <div className="px-4 py-3.5">
                <div className="text-xs font-medium text-ink-muted">Total Offices</div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="font-display text-2xl font-semibold text-ink tabular-nums">
                    {data?.kpis.totalOffices ?? 0}
                  </span>
                  <span className="text-xs text-ink-muted truncate">
                    {data?.kpis.totalOfficesDelta || rangeLabel}
                  </span>
                </div>
              </div>

              <div className="px-4 py-3.5">
                <div className="text-xs font-medium text-ink-muted">Active Heads</div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="font-display text-2xl font-semibold text-ink tabular-nums">
                    {data?.kpis.activeHeads ?? 0}
                  </span>
                  <span className="text-xs text-ink-muted tabular-nums">
                    {data?.kpis.pendingVerificationCount ?? 0} pending
                  </span>
                </div>
              </div>

              <div className="px-4 py-3.5">
                <div className="text-xs font-medium text-ink-muted">Villages Covered</div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="font-display text-2xl font-semibold text-ink tabular-nums">
                    {data?.kpis.villagesCovered ?? 0}
                  </span>
                  <span className="text-xs text-ink-muted truncate">
                    {data?.kpis.villagesCoverageLabel || "Mapped"}
                  </span>
                </div>
              </div>

              <div className="px-4 py-3.5">
                <div className="text-xs font-medium text-ink-muted">Avg SLA</div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span
                    className={`font-display text-2xl font-semibold tabular-nums ${
                      (data?.kpis.avgSlaPct ?? 0) < 75 ? "text-danger" : "text-success"
                    }`}
                  >
                    {data ? `${data.kpis.avgSlaPct.toFixed(1)}%` : "0.0%"}
                  </span>
                  <span className="text-xs text-ink-muted truncate">
                    {data?.kpis.avgSlaDelta || rangeLabel}
                  </span>
                </div>
              </div>

              <div className={`px-4 py-3.5 ${escalatedCount > 0 ? "bg-danger-soft/50" : ""}`}>
                <div
                  className={`text-xs font-medium ${
                    escalatedCount > 0 ? "text-danger-dark" : "text-ink-muted"
                  }`}
                >
                  Escalated
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span
                    className={`font-display text-2xl font-semibold tabular-nums ${
                      escalatedCount > 0 ? "text-danger" : "text-ink-dim"
                    }`}
                  >
                    {escalatedCount}
                  </span>
                  <span className="text-xs text-ink-muted truncate">
                    {escalatedCount > 0 ? "Needs review" : "All clear"}
                  </span>
                </div>
              </div>
            </>
          )}
        </section>

        {/* Middle Row: 8 / 4 Split */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left: Offices Table */}
          <div className="lg:col-span-8 civic-card overflow-hidden flex flex-col min-w-0">
            <div className="px-4 sm:px-5 py-3.5 border-b border-line flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="font-display text-sm font-semibold text-ink">
                  Offices Under Department
                </h2>
                <p className="text-xs text-ink-muted truncate">
                  {data?.departmentName || "Active district offices"}
                </p>
              </div>
              <Link
                to="/dept/offices"
                className="text-xs font-medium text-civic hover:text-civic-hover whitespace-nowrap shrink-0"
              >
                All Offices →
              </Link>
            </div>

            <div className="overflow-x-auto flex-1">
              <table className="w-full min-w-[600px] text-left border-collapse">
                <thead>
                  <tr className="border-b border-line bg-canvas text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    <th className="py-2.5 px-4">Office</th>
                    <th className="py-2.5 px-3">Coverage</th>
                    <th className="py-2.5 px-3 text-right">Villages</th>
                    <th className="py-2.5 px-3">Office Head</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line text-sm">
                  {loading ? (
                    <TableSkeleton rows={5} columns={6} />
                  ) : !data || filteredOffices.length === 0 ? (
                    <tr>
                      <td colSpan={6}>
                        <EmptyState
                          icon="corporate_fare"
                          title={q ? "No matching offices" : "No offices onboarded yet"}
                          description={
                            q
                              ? `No offices match "${searchQuery.trim()}".`
                              : "Add your first office under this department to begin routing."
                          }
                          action={
                            !q ? (
                              <Link to="/dept/offices/new" className="civic-btn-primary">
                                + Add Office
                              </Link>
                            ) : undefined
                          }
                        />
                      </td>
                    </tr>
                  ) : (
                    filteredOffices.map((office) => {
                      const isPending =
                        office.status === "PENDING_OTP" || office.status === "INVITED";
                      const villages = office.villagesCount ?? 0;
                      return (
                        <tr
                          key={office.officeId}
                          className="hover:bg-canvas transition-colors duration-150"
                        >
                          <td className="py-3 px-4 max-w-[230px]">
                            <div className="font-medium text-ink truncate">{office.officeName}</div>
                            <div className="font-mono text-[11px] text-ink-muted tabular-nums">
                              {office.officeId}
                            </div>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <span className="inline-flex items-center px-2 py-0.5 rounded bg-subtle border border-line text-[11px] font-medium text-ink-secondary">
                              {office.areaType}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-xs tabular-nums">
                            <span className={villages === 0 ? "text-ink-dim" : "text-ink font-medium"}>
                              {villages}
                            </span>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <span className="w-6 h-6 rounded-full bg-subtle border border-line text-ink-secondary text-[10px] font-semibold flex items-center justify-center shrink-0">
                                {getInitials(office.officeHeadName)}
                              </span>
                              <span className="text-xs text-ink-secondary">
                                {office.officeHeadName}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            {isPending ? (
                              <ActionPill tone="pending">Pending OTP</ActionPill>
                            ) : (
                              <span className="text-xs font-medium text-success">Active</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => navigate(`/dept/offices/${office.officeId}`)}
                              className="civic-btn-secondary !py-1 !px-2.5 !text-xs"
                            >
                              Manage
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right: Area Distribution + Onboarding */}
          <div className="lg:col-span-4 flex flex-col gap-4 min-w-0">
            <div className="civic-card p-5">
              <h2 className="font-display text-sm font-semibold text-ink mb-4">
                Area Coverage Distribution
              </h2>
              {loading ? (
                <div className="h-24 bg-subtle rounded-lg animate-pulse" />
              ) : (
                <div className="flex items-center gap-5">
                  <div className="relative w-24 h-24 shrink-0">
                    <svg className="w-full h-full -rotate-90" viewBox="0 0 36 36">
                      <circle cx="18" cy="18" fill="none" r="14" stroke="#E2E8F0" strokeWidth="4.5" />
                      {ruralLen > 0 && (
                        <circle
                          cx="18"
                          cy="18"
                          fill="none"
                          r="14"
                          stroke="#047857"
                          strokeDasharray={`${ruralLen} ${DONUT_CIRCUMFERENCE}`}
                          strokeDashoffset="0"
                          strokeWidth="4.5"
                        />
                      )}
                      {urbanLen > 0 && (
                        <circle
                          cx="18"
                          cy="18"
                          fill="none"
                          r="14"
                          stroke="#0369A1"
                          strokeDasharray={`${urbanLen} ${DONUT_CIRCUMFERENCE}`}
                          strokeDashoffset={`${-ruralLen}`}
                          strokeWidth="4.5"
                        />
                      )}
                      {bothLen > 0 && (
                        <circle
                          cx="18"
                          cy="18"
                          fill="none"
                          r="14"
                          stroke="#64748B"
                          strokeDasharray={`${bothLen} ${DONUT_CIRCUMFERENCE}`}
                          strokeDashoffset={`${-(ruralLen + urbanLen)}`}
                          strokeWidth="4.5"
                        />
                      )}
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="font-display text-base font-semibold text-ink tabular-nums">
                        {totalDist}
                      </span>
                      <span className="text-[10px] text-ink-muted">Total</span>
                    </div>
                  </div>
                  <div className="flex-1 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-2 text-ink-secondary">
                        <span className="w-2 h-2 rounded-full bg-success" aria-hidden="true" />
                        Rural
                      </span>
                      <span className="font-mono font-medium text-ink tabular-nums">
                        {data?.areaDistribution.rural ?? 0}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-2 text-ink-secondary">
                        <span className="w-2 h-2 rounded-full bg-civic" aria-hidden="true" />
                        Urban
                      </span>
                      <span className="font-mono font-medium text-ink tabular-nums">
                        {data?.areaDistribution.urban ?? 0}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-2 text-ink-secondary">
                        <span className="w-2 h-2 rounded-full bg-ink-muted" aria-hidden="true" />
                        Both
                      </span>
                      <span className="font-mono font-medium text-ink tabular-nums">
                        {data?.areaDistribution.both ?? 0}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="civic-card p-5 flex-1 flex flex-col justify-between">
              {loading ? (
                <div className="space-y-3 animate-pulse">
                  <div className="h-4 w-36 bg-subtle rounded" />
                  <div className="h-3 w-full bg-subtle rounded" />
                  <div className="h-2 w-full bg-subtle rounded-full" />
                </div>
              ) : (
                <>
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <h2 className="font-display text-sm font-semibold text-ink">
                        Onboarding Progress
                      </h2>
                      <span className="font-mono text-xs font-medium text-civic tabular-nums">
                        {onboardingVerified}/{onboardingTotal} verified
                      </span>
                    </div>
                    <p className="text-xs text-ink-muted mb-3">
                      {pendingCount > 0
                        ? `${pendingCount} office head${pendingCount > 1 ? "s" : ""} pending OTP setup.`
                        : "All onboarded office heads are verified."}
                    </p>
                    <div className="w-full h-1.5 rounded-full bg-subtle overflow-hidden">
                      <div
                        className="h-full bg-civic rounded-full transition-[width] duration-300 ease-civic-out"
                        style={{ width: `${onboardingPct.toFixed(1)}%` }}
                      />
                    </div>
                  </div>
                  <div className="mt-4 pt-3 border-t border-line flex items-center justify-between gap-2 text-xs">
                    {data?.onboardingProgress.pendingOffice ? (
                      <>
                        <span className="text-ink-muted truncate">
                          {data.onboardingProgress.pendingOffice.officeName}
                        </span>
                        <button
                          type="button"
                          disabled={remindingId === data.onboardingProgress.pendingOffice.officeId}
                          onClick={() =>
                            handleSendReminder(
                              data.onboardingProgress.pendingOffice!.officeId,
                              data.onboardingProgress.pendingOffice!.headName
                            )
                          }
                          className="font-medium text-civic hover:text-civic-hover whitespace-nowrap disabled:opacity-50"
                        >
                          {remindingId === data.onboardingProgress.pendingOffice.officeId
                            ? "Sending..."
                            : "Send Reminder →"}
                        </button>
                      </>
                    ) : (
                      <span className="text-success font-medium">100% onboarding completed</span>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </section>

        {/* Bottom Row: Recent Escalations */}
        <section className="civic-card overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-line flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="font-display text-sm font-semibold text-ink truncate">
                Recent Escalations &amp; Alerts
              </h2>
              {(data?.recentEscalations.length ?? 0) > 0 && (
                <ActionPill tone="critical" dot={false}>
                  {data?.recentEscalations.length}
                </ActionPill>
              )}
            </div>
            <Link
              to="/dept/escalations"
              className="text-xs font-medium text-civic hover:text-civic-hover whitespace-nowrap shrink-0"
            >
              All Escalations →
            </Link>
          </div>
          {loading ? (
            <div className="p-4 space-y-2.5 animate-pulse">
              {Array.from({ length: 3 }).map((_, idx) => (
                <div key={idx} className="h-11 bg-subtle rounded-lg" />
              ))}
            </div>
          ) : !data || data.recentEscalations.length === 0 ? (
            <EmptyState
              icon="check_circle"
              title="No active escalations"
              description="All offices are within SLA thresholds for this time range."
            />
          ) : (
            <div className="divide-y divide-line">
              {data.recentEscalations.map((esc) => (
                <div
                  key={esc.id}
                  className="px-4 sm:px-5 py-3 flex items-center justify-between gap-4 hover:bg-canvas transition-colors duration-150"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        esc.severity === "CRITICAL" ? "bg-danger" : "bg-civic"
                      }`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-ink truncate">{esc.title}</div>
                      <div className="text-xs text-ink-muted truncate">
                        {[esc.officeId, esc.officeName, `Ticket #${esc.semanticIssueId}`]
                          .filter(Boolean)
                          .join(" · ")}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate("/dept/escalations")}
                    className="civic-btn-secondary !py-1 !px-2.5 !text-xs shrink-0"
                  >
                    Review
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      <ToastBanner message={toast} />
    </DeptStitchLayout>
  );
};
