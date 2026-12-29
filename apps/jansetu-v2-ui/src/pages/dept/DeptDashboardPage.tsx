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

const DONUT_CIRCUMFERENCE = 2 * Math.PI * 14; // ~87.96

const AREA_BADGE_CLASS: Record<string, string> = {
  BOTH: "bg-primary-fixed text-primary",
  RURAL: "bg-tertiary-fixed/50 text-tertiary",
  URBAN: "bg-secondary-container text-on-secondary-container",
};

const AVATAR_CLASSES = [
  "bg-secondary-fixed text-on-secondary-fixed",
  "bg-primary-fixed text-primary",
  "bg-error-container text-on-error-container",
];

export const DeptDashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const [activeSubTab, setActiveSubTab] = useState<"overview" | "onboarding" | "sla">("overview");
  const [range, setRange] = useState<"7d" | "30d" | "90d">("30d");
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
  const ruralLen = totalDist > 0 ? ((data?.areaDistribution.rural || 0) / totalDist) * DONUT_CIRCUMFERENCE : 0;
  const urbanLen = totalDist > 0 ? ((data?.areaDistribution.urban || 0) / totalDist) * DONUT_CIRCUMFERENCE : 0;
  const bothLen = totalDist > 0 ? ((data?.areaDistribution.both || 0) / totalDist) * DONUT_CIRCUMFERENCE : 0;

  const onboardingTotal = data?.onboardingProgress.totalCount || 0;
  const onboardingVerified = data?.onboardingProgress.verifiedCount || 0;
  const onboardingPct = onboardingTotal > 0 ? Math.min(100, (onboardingVerified / onboardingTotal) * 100) : 0;
  const pendingCount = Math.max(0, onboardingTotal - onboardingVerified);

  const rangeLabel = range === "7d" ? "Last 7 Days" : range === "90d" ? "Last 90 Days" : "Last 30 Days";

  const subHeader = (
    <div className="bg-surface-container-lowest border-b border-outline-variant/60 px-4 sm:px-6 flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-4 sm:gap-6 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveSubTab("overview")}
          className={`py-3 border-b-2 font-label-lg text-label-lg whitespace-nowrap transition-colors ${
            activeSubTab === "overview"
              ? "border-primary-container text-primary-container"
              : "border-transparent text-on-surface-variant hover:text-on-surface"
          }`}
        >
          Overview
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab("onboarding")}
          className={`py-3 border-b-2 font-label-lg text-label-lg whitespace-nowrap transition-colors ${
            activeSubTab === "onboarding"
              ? "border-primary-container text-primary-container"
              : "border-transparent text-on-surface-variant hover:text-on-surface"
          }`}
        >
          Onboarding
        </button>
        <button
          type="button"
          onClick={() => setActiveSubTab("sla")}
          className={`py-3 border-b-2 font-label-lg text-label-lg whitespace-nowrap transition-colors ${
            activeSubTab === "sla"
              ? "border-primary-container text-primary-container"
              : "border-transparent text-on-surface-variant hover:text-on-surface"
          }`}
        >
          SLA Summary
        </button>
      </div>
      <div className="flex items-center gap-2 sm:gap-3 py-2">
        <select
          aria-label="Date range"
          value={range}
          onChange={(e) => setRange(e.target.value as "7d" | "30d" | "90d")}
          className="px-3 py-1.5 rounded-full bg-surface-container-low border border-outline-variant/60 text-on-surface-variant font-label-md text-label-md hover:bg-surface-container transition-colors focus:outline-none focus:border-primary-container"
        >
          <option value="7d">Last 7 Days</option>
          <option value="30d">Last 30 Days</option>
          <option value="90d">Last 90 Days</option>
        </select>
        <Link
          to="/dept/offices/new"
          className="px-3.5 py-1.5 rounded-lg bg-primary-container text-on-primary font-label-lg text-label-lg flex items-center gap-1.5 hover:bg-primary transition-colors shadow-[0_1px_2px_0_rgba(15,23,42,0.04)] whitespace-nowrap"
        >
          <span>+ Add New Office</span>
        </Link>
      </div>
    </div>
  );

  return (
    <DeptStitchLayout
      activeNav="dashboard"
      breadcrumbParent="Department"
      breadcrumbCurrent="Overview"
      districtPill={data?.districtLabel}
      officesCount={data?.badges?.officesCount ?? data?.kpis.totalOffices}
      escalationsCount={data?.badges?.escalationsCount ?? data?.kpis.escalatedCount}
      searchPlaceholder="Search offices, heads, codes..."
      subHeader={subHeader}
    >
      <main className="p-4 sm:p-6 space-y-4 flex-1 min-w-0">
        {error && (
          <div className="rounded-xl bg-error-container/40 border border-error/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-error font-body-sm text-body-sm">
              <span className="material-symbols-outlined text-[18px]">error</span>
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => loadDashboard(range)}
              className="px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-error/40 text-error font-label-md text-label-md hover:bg-error-container/60 transition-colors"
            >
              Retry
            </button>
          </div>
        )}

        {/* Top Row: 5 KPI Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
          {loading ? (
            Array.from({ length: 5 }).map((_, idx) => (
              <div
                key={idx}
                className="bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-4 h-[106px] animate-pulse"
              >
                <div className="h-3 w-24 bg-surface-container-high rounded mb-4" />
                <div className="h-7 w-16 bg-surface-container-high rounded mb-2" />
                <div className="h-3 w-28 bg-surface-container-high rounded" />
              </div>
            ))
          ) : (
            <>
              <div className="bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-4 shadow-[0_1px_2px_0_rgba(15,23,42,0.04)]">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-label-md text-label-md text-on-surface-variant">
                    Total Offices
                  </span>
                  <span className="material-symbols-outlined text-[18px] text-primary-container">
                    corporate_fare
                  </span>
                </div>
                <div className="font-headline-md text-headline-md text-on-surface tabular-nums">
                  {data?.kpis.totalOffices ?? 0}
                </div>
                <div className="mt-1 font-body-sm text-body-sm text-tertiary">
                  {data?.kpis.totalOfficesDelta || rangeLabel}
                </div>
              </div>

              <div className="bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-4 shadow-[0_1px_2px_0_rgba(15,23,42,0.04)]">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-label-md text-label-md text-on-surface-variant">
                    Active Heads
                  </span>
                  <span className="material-symbols-outlined text-[18px] text-tertiary">
                    verified_user
                  </span>
                </div>
                <div className="font-headline-md text-headline-md text-on-surface tabular-nums">
                  {data?.kpis.activeHeads ?? 0}
                </div>
                <div className="mt-1 font-body-sm text-body-sm text-on-surface-variant">
                  {data?.kpis.pendingVerificationCount ?? 0} pending verification
                </div>
              </div>

              <div className="bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-4 shadow-[0_1px_2px_0_rgba(15,23,42,0.04)]">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-label-md text-label-md text-on-surface-variant">
                    Villages Covered
                  </span>
                  <span className="material-symbols-outlined text-[18px] text-primary-container">
                    location_on
                  </span>
                </div>
                <div className="font-headline-md text-headline-md text-on-surface tabular-nums">
                  {data?.kpis.villagesCovered ?? 0}
                </div>
                <div className="mt-1 font-body-sm text-body-sm text-tertiary">
                  {data?.kpis.villagesCoverageLabel || "Mapped jurisdictions"}
                </div>
              </div>

              <div className="bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-4 shadow-[0_1px_2px_0_rgba(15,23,42,0.04)]">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-label-md text-label-md text-on-surface-variant">
                    Avg SLA
                  </span>
                  <span className="material-symbols-outlined text-[18px] text-tertiary">speed</span>
                </div>
                <div className="font-headline-md text-headline-md text-on-surface tabular-nums">
                  {data ? `${data.kpis.avgSlaPct.toFixed(1)}%` : "0.0%"}
                </div>
                <div className="mt-1 font-body-sm text-body-sm text-tertiary">
                  {data?.kpis.avgSlaDelta || rangeLabel}
                </div>
              </div>

              <div className="bg-error-container/15 border border-error/40 rounded-xl p-4 shadow-[0_1px_2px_0_rgba(15,23,42,0.04)] sm:col-span-2 xl:col-span-1">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-label-md text-label-md text-error">Escalated</span>
                  <span className="material-symbols-outlined text-[18px] text-error">error</span>
                </div>
                <div className="font-headline-md text-headline-md text-error tabular-nums">
                  {data?.kpis.escalatedCount ?? 0}
                </div>
                <div className="mt-1 font-body-sm text-body-sm text-on-error-container">
                  {(data?.kpis.escalatedCount ?? 0) > 0
                    ? "Requires immediate review"
                    : "All clear"}
                </div>
              </div>
            </>
          )}
        </section>

        {/* Middle Row: 65% / 35% */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left (8 cols): Offices Under Department Table */}
          <div className="lg:col-span-8 bg-surface-container-lowest border border-outline-variant/60 rounded-xl shadow-[0_1px_2px_0_rgba(15,23,42,0.04)] flex flex-col min-w-0">
            <div className="px-4 sm:px-5 py-4 border-b border-outline-variant/50 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="font-headline-sm text-headline-sm text-on-surface">
                  Offices Under Department
                </h2>
                <p className="font-body-sm text-body-sm text-on-surface-variant">
                  {data?.departmentName || "Active district offices"}
                </p>
              </div>
              <Link
                to="/dept/offices"
                className="font-label-lg text-label-lg text-primary-container hover:text-primary transition-colors whitespace-nowrap shrink-0"
              >
                See All →
              </Link>
            </div>
            <div className="overflow-x-auto flex-1">
              {loading ? (
                <div className="p-5 space-y-3">
                  {Array.from({ length: 4 }).map((_, idx) => (
                    <div key={idx} className="h-11 bg-surface-container-low rounded-lg animate-pulse" />
                  ))}
                </div>
              ) : !data || data.offices.length === 0 ? (
                <div className="p-10 text-center space-y-3">
                  <p className="font-body-md text-body-md text-on-surface-variant">
                    No offices have been onboarded under this department yet.
                  </p>
                  <Link
                    to="/dept/offices/new"
                    className="inline-flex items-center px-3.5 py-1.5 rounded-lg bg-primary-container text-on-primary font-label-lg text-label-lg hover:bg-primary transition-colors"
                  >
                    + Add New Office
                  </Link>
                </div>
              ) : (
                <table className="w-full min-w-[700px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-outline-variant/50 bg-surface-container-low/50">
                      <th className="py-2.5 pl-5 pr-2 w-8">
                        <input
                          type="checkbox"
                          aria-label="Select all offices"
                          className="w-4 h-4 rounded border-outline-variant text-primary-container focus:ring-primary-fixed"
                        />
                      </th>
                      <th className="py-2.5 px-3 font-label-md text-label-md text-on-surface-variant">
                        Office Code
                      </th>
                      <th className="py-2.5 px-3 font-label-md text-label-md text-on-surface-variant">
                        Office Name
                      </th>
                      <th className="py-2.5 px-3 font-label-md text-label-md text-on-surface-variant">
                        Area Type
                      </th>
                      <th className="py-2.5 px-3 font-label-md text-label-md text-on-surface-variant">
                        Villages
                      </th>
                      <th className="py-2.5 px-3 font-label-md text-label-md text-on-surface-variant">
                        Office Head
                      </th>
                      <th className="py-2.5 px-3 font-label-md text-label-md text-on-surface-variant">
                        Status
                      </th>
                      <th className="py-2.5 pl-3 pr-5 text-right font-label-md text-label-md text-on-surface-variant">
                        Action
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline-variant/40">
                    {data.offices.map((office, idx) => {
                      const isPending =
                        office.status === "PENDING_OTP" || office.status === "INVITED";
                      return (
                        <tr
                          key={office.officeId}
                          className="hover:bg-surface-container-low/50 transition-colors"
                        >
                          <td className="py-3 pl-5 pr-2">
                            <input
                              type="checkbox"
                              aria-label={`Select ${office.officeName}`}
                              className="w-4 h-4 rounded border-outline-variant text-primary-container focus:ring-primary-fixed"
                            />
                          </td>
                          <td className="py-3 px-3 font-label-mono text-label-mono text-on-surface">
                            {office.officeId}
                          </td>
                          <td className="py-3 px-3 font-label-lg text-label-lg text-on-surface">
                            {office.officeName}
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`px-2.5 py-0.5 rounded-full font-label-md text-label-md ${
                                AREA_BADGE_CLASS[office.areaType] || AREA_BADGE_CLASS.BOTH
                              }`}
                            >
                              {office.areaType}
                            </span>
                          </td>
                          <td className="py-3 px-3 font-body-md text-body-md text-on-surface tabular-nums">
                            {office.villagesCount}
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-2">
                              <span
                                className={`w-6 h-6 rounded-full font-label-md text-[11px] flex items-center justify-center shrink-0 ${
                                  AVATAR_CLASSES[idx % AVATAR_CLASSES.length]
                                }`}
                              >
                                {getInitials(office.officeHeadName)}
                              </span>
                              <span className="font-body-md text-body-md text-on-surface">
                                {office.officeHeadName}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`px-2.5 py-0.5 rounded-full font-label-md text-label-md ${
                                isPending
                                  ? "bg-error-container text-error"
                                  : "bg-tertiary-fixed/50 text-tertiary"
                              }`}
                            >
                              {isPending ? "Pending" : "Active"}
                            </span>
                          </td>
                          <td className="py-3 pl-3 pr-5 text-right">
                            <button
                              type="button"
                              onClick={() => navigate(`/dept/offices/${office.officeId}`)}
                              className="px-2.5 py-1 rounded-lg border border-outline-variant/70 bg-surface-container-lowest hover:bg-surface-container-low font-label-md text-label-md text-on-surface transition-colors"
                            >
                              Manage
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {/* Right (4 cols): Stacked Bento Cards */}
          <div className="lg:col-span-4 flex flex-col gap-4 min-w-0">
            <div className="bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-5 shadow-[0_1px_2px_0_rgba(15,23,42,0.04)]">
              <h2 className="font-headline-sm text-headline-sm text-on-surface mb-4">
                Area Type Distribution
              </h2>
              {loading ? (
                <div className="h-28 bg-surface-container-low rounded-lg animate-pulse" />
              ) : (
                <div className="flex items-center gap-6">
                  <div className="relative w-28 h-28 shrink-0">
                    <svg className="w-full h-full -rotate-90" viewBox="0 0 36 36">
                      <circle cx="18" cy="18" fill="none" r="14" stroke="#e0e3e5" strokeWidth="4.5" />
                      {ruralLen > 0 && (
                        <circle
                          cx="18"
                          cy="18"
                          fill="none"
                          r="14"
                          stroke="#006243"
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
                          stroke="#2563eb"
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
                          stroke="#565e74"
                          strokeDasharray={`${bothLen} ${DONUT_CIRCUMFERENCE}`}
                          strokeDashoffset={`${-(ruralLen + urbanLen)}`}
                          strokeWidth="4.5"
                        />
                      )}
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="font-headline-sm text-headline-sm text-on-surface tabular-nums">
                        {totalDist}
                      </span>
                      <span className="font-label-md text-label-md text-on-surface-variant">
                        Total
                      </span>
                    </div>
                  </div>
                  <div className="flex-1 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-2 font-body-md text-body-md text-on-surface">
                        <span className="w-2.5 h-2.5 rounded-full bg-tertiary" />
                        <span>Rural</span>
                      </span>
                      <span className="font-label-mono text-label-mono text-on-surface tabular-nums">
                        {data?.areaDistribution.rural ?? 0}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-2 font-body-md text-body-md text-on-surface">
                        <span className="w-2.5 h-2.5 rounded-full bg-primary-container" />
                        <span>Urban</span>
                      </span>
                      <span className="font-label-mono text-label-mono text-on-surface tabular-nums">
                        {data?.areaDistribution.urban ?? 0}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-2 font-body-md text-body-md text-on-surface">
                        <span className="w-2.5 h-2.5 rounded-full bg-secondary" />
                        <span>Both</span>
                      </span>
                      <span className="font-label-mono text-label-mono text-on-surface tabular-nums">
                        {data?.areaDistribution.both ?? 0}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="bg-surface-container-lowest border border-outline-variant/60 rounded-xl p-5 shadow-[0_1px_2px_0_rgba(15,23,42,0.04)] flex-1 flex flex-col justify-between">
              {loading ? (
                <div className="space-y-3 animate-pulse">
                  <div className="h-4 w-40 bg-surface-container-high rounded" />
                  <div className="h-3 w-full bg-surface-container-high rounded" />
                  <div className="h-2 w-full bg-surface-container-high rounded-full" />
                </div>
              ) : (
                <>
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <h2 className="font-headline-sm text-headline-sm text-on-surface">
                        Onboarding Progress
                      </h2>
                      <span className="font-label-mono text-label-mono text-primary-container tabular-nums">
                        {onboardingVerified}/{onboardingTotal} verified
                      </span>
                    </div>
                    <p className="font-body-sm text-body-sm text-on-surface-variant mb-4">
                      {pendingCount > 0
                        ? `${pendingCount} office head${pendingCount > 1 ? "s" : ""} pending OTP & verification setup.`
                        : "All onboarded office heads are verified."}
                    </p>
                    <div className="w-full h-2 rounded-full bg-surface-container-high overflow-hidden">
                      <div
                        className="h-full bg-primary-container rounded-full transition-all"
                        style={{ width: `${onboardingPct.toFixed(1)}%` }}
                      />
                    </div>
                  </div>
                  <div className="mt-4 pt-3 border-t border-outline-variant/40 flex items-center justify-between gap-2">
                    {data?.onboardingProgress.pendingOffice ? (
                      <>
                        <span className="font-body-sm text-body-sm text-on-surface-variant truncate">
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
                          className="font-label-md text-label-md text-primary-container hover:text-primary transition-colors whitespace-nowrap disabled:opacity-50"
                        >
                          {remindingId === data.onboardingProgress.pendingOffice.officeId
                            ? "Sending..."
                            : "Send Reminder →"}
                        </button>
                      </>
                    ) : (
                      <span className="font-body-sm text-body-sm text-tertiary">
                        100% onboarding completed
                      </span>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </section>

        {/* Bottom Row: Recent Escalations & Alerts */}
        <section className="bg-surface-container-lowest border border-outline-variant/60 rounded-xl shadow-[0_1px_2px_0_rgba(15,23,42,0.04)]">
          <div className="px-4 sm:px-5 py-4 border-b border-outline-variant/50 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <h2 className="font-headline-sm text-headline-sm text-on-surface truncate">
                Recent Escalations &amp; Alerts
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-error-container text-error font-label-mono text-label-mono tabular-nums shrink-0">
                {data?.recentEscalations.length ?? 0}
              </span>
            </div>
            <Link
              to="/dept/escalations"
              className="font-label-lg text-label-lg text-primary-container hover:text-primary transition-colors whitespace-nowrap shrink-0"
            >
              View All Escalations →
            </Link>
          </div>
          {loading ? (
            <div className="p-5 space-y-3">
              {Array.from({ length: 3 }).map((_, idx) => (
                <div key={idx} className="h-12 bg-surface-container-low rounded-lg animate-pulse" />
              ))}
            </div>
          ) : !data || data.recentEscalations.length === 0 ? (
            <div className="px-5 py-8 text-center font-body-sm text-body-sm text-on-surface-variant">
              No active escalations in this time window.
            </div>
          ) : (
            <div className="divide-y divide-outline-variant/40">
              {data.recentEscalations.map((esc) => (
                <div
                  key={esc.id}
                  className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-surface-container-low/50 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        esc.severity === "CRITICAL" ? "bg-error" : "bg-primary-container"
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="font-label-lg text-label-lg text-on-surface">
                        {esc.title}
                      </div>
                      <div className="font-body-sm text-body-sm text-on-surface-variant">
                        {[esc.officeId, esc.officeName, `Ticket #${esc.semanticIssueId}`]
                          .filter(Boolean)
                          .join(" • ")}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate("/dept/escalations")}
                    className="px-3 py-1.5 rounded-lg border border-outline-variant/70 bg-surface-container-lowest hover:bg-surface-container-low font-label-md text-label-md text-on-surface transition-colors shrink-0"
                  >
                    Review
                  </button>
                </div>
              ))}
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
