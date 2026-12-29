import React, { useEffect, useState } from "react";
import { OfficeStitchLayout } from "./OfficeStitchLayout";
import { isApiConfigured } from "../../services/v2ApiClient";
import { officeApi } from "../../services/officeApi";

interface ReportState {
  kpis: {
    overallSlaCompliance: number;
    resolvedCount: number;
    totalIssues: number;
  };
  trackBreakdown: {
    TRACK_A_ROUTINE: number;
    TRACK_B_DLP: number;
    TRACK_C_TENDER: number;
  };
  officerLeaderboard: Array<{
    employeeId: string;
    fullName: string;
    activeIssuesCount: number;
    aiPassRate: number;
  }>;
}

interface IssueSummaryRow {
  category: string;
  status: string;
}

export const OfficeReportsPage: React.FC = () => {
  const [report, setReport] = useState<ReportState | null>(null);
  const [issues, setIssues] = useState<IssueSummaryRow[]>([]);
  const [officeId, setOfficeId] = useState("Office");

  useEffect(() => {
    if (!isApiConfigured()) return;
    Promise.all([officeApi.getReports(), officeApi.listIssues(), officeApi.getDashboard()])
      .then(([repRes, issRes, dashRes]) => {
        setReport(repRes as unknown as ReportState);
        setIssues((issRes.items || []) as IssueSummaryRow[]);
        if (dashRes.office?.officeId) setOfficeId(dashRes.office.officeId);
      })
      .catch(() => {});
  }, []);

  const kpis = report?.kpis ?? { overallSlaCompliance: 0, resolvedCount: 0, totalIssues: 0 };
  const tracks = report?.trackBreakdown ?? { TRACK_A_ROUTINE: 0, TRACK_B_DLP: 0, TRACK_C_TENDER: 0 };

  // Group issues dynamically by category
  const byCategory = issues.reduce<Record<string, { total: number; resolved: number }>>((acc, item) => {
    const cat = item.category || "OTHER";
    if (!acc[cat]) acc[cat] = { total: 0, resolved: 0 };
    acc[cat].total += 1;
    if (["CLOSED", "CLOSED_AI_VERIFIED"].includes(item.status)) {
      acc[cat].resolved += 1;
    }
    return acc;
  }, {});

  const categoryRows = Object.entries(byCategory);

  return (
    <OfficeStitchLayout
      activeNav="reports"
      breadcrumbParent="Office Head"
      breadcrumbCurrent="Reports & SLA"
      sidebarBorderClass="border-outline-variant"
    >
      <main className="p-gutter-xl flex flex-col gap-gutter-xl">
        {/* Page Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-headline text-headline-lg text-on-surface">
              Reports &amp; SLA Compliance
            </h1>
            <p className="font-body text-body-md text-on-surface-variant">
              Live resolution turnaround, SLA adherence, and category performance for {officeId}.
            </p>
          </div>
        </div>

        {/* 4 Live KPI Cards */}
        <section
          aria-label="SLA Key Metrics"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-lg items-stretch"
        >
          <article className="rounded-lg border border-outline-variant bg-surface-container-lowest p-gutter-lg flex flex-col justify-between gap-gutter-sm">
            <span className="font-label text-label-md text-on-surface-variant">
              Overall SLA Compliance
            </span>
            <span className="font-headline text-headline-lg text-on-success-container tabular-nums">
              {kpis.overallSlaCompliance}%
            </span>
          </article>

          <article className="rounded-lg border border-outline-variant bg-surface-container-lowest p-gutter-lg flex flex-col justify-between gap-gutter-sm">
            <span className="font-label text-label-md text-on-surface-variant">
              Total Issues
            </span>
            <span className="font-headline text-headline-lg text-on-surface tabular-nums">
              {kpis.totalIssues}
            </span>
          </article>

          <article className="rounded-lg border border-outline-variant bg-surface-container-lowest p-gutter-lg flex flex-col justify-between gap-gutter-sm">
            <span className="font-label text-label-md text-on-surface-variant">
              Resolved / AI Closed
            </span>
            <span className="font-headline text-headline-lg text-primary tabular-nums">
              {kpis.resolvedCount}
            </span>
          </article>

          <article className="rounded-lg border border-outline-variant bg-surface-container-lowest p-gutter-lg flex flex-col justify-between gap-gutter-sm">
            <span className="font-label text-label-md text-on-surface-variant">
              Open / Active
            </span>
            <span className="font-headline text-headline-lg text-on-surface tabular-nums">
              {Math.max(0, kpis.totalIssues - kpis.resolvedCount)}
            </span>
          </article>
        </section>

        {/* 2-Column Breakdown */}
        <section className="grid grid-cols-12 gap-gutter-xl items-stretch">
          <div className="col-span-12 lg:col-span-8 rounded-lg border border-outline-variant bg-surface-container-lowest flex flex-col overflow-hidden min-w-0">
            <div className="border-b border-outline-variant px-4 sm:px-gutter-xl py-gutter-lg">
              <h2 className="font-title text-title-lg text-on-surface">
                SLA Performance by Issue Category
              </h2>
            </div>
            <div className="w-full overflow-x-auto">
              <table className="w-full min-w-[500px] border-collapse text-left">
                <thead className="border-b border-outline-variant bg-surface-container-low">
                  <tr>
                    <th className="px-4 py-3 font-label text-label-md text-on-surface-variant">Category</th>
                    <th className="px-4 py-3 font-label text-label-md text-on-surface-variant">Total</th>
                    <th className="px-4 py-3 font-label text-label-md text-on-surface-variant">Resolved</th>
                    <th className="px-4 py-3 text-right font-label text-label-md text-on-surface-variant">Compliance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant">
                  {categoryRows.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center font-body text-body-md text-on-surface-variant">
                        No issues recorded yet.
                      </td>
                    </tr>
                  ) : (
                    categoryRows.map(([cat, stats]) => (
                      <tr key={cat} className="hover:bg-surface-container-low">
                        <td className="px-4 py-3 font-title text-title-md text-on-surface">{cat}</td>
                        <td className="px-4 py-3 font-body text-body-md text-on-surface tabular-nums">{stats.total}</td>
                        <td className="px-4 py-3 font-body text-body-md text-on-surface tabular-nums">{stats.resolved}</td>
                        <td className="px-4 py-3 text-right font-label text-label-md text-on-success-container tabular-nums">
                          {stats.total ? Math.round((stats.resolved / stats.total) * 100) : 0}%
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="col-span-12 lg:col-span-4 rounded-lg border border-outline-variant bg-surface-container-lowest p-4 sm:p-gutter-xl flex flex-col gap-gutter-md">
            <h2 className="font-title text-title-lg text-on-surface">Resolution by Track</h2>
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between rounded border border-outline-variant p-3">
                <span className="font-body text-body-md text-on-surface">Track A: Routine O&amp;M</span>
                <span className="font-headline text-headline-sm text-on-surface tabular-nums">{tracks.TRACK_A_ROUTINE}</span>
              </div>
              <div className="flex items-center justify-between rounded border border-outline-variant p-3">
                <span className="font-body text-body-md text-on-surface">Track B: DLP Warranty</span>
                <span className="font-headline text-headline-sm text-on-surface tabular-nums">{tracks.TRACK_B_DLP}</span>
              </div>
              <div className="flex items-center justify-between rounded border border-outline-variant p-3">
                <span className="font-body text-body-md text-on-surface">Track C: Estimate / Tender</span>
                <span className="font-headline text-headline-sm text-on-surface tabular-nums">{tracks.TRACK_C_TENDER}</span>
              </div>
            </div>
          </div>
        </section>
      </main>
    </OfficeStitchLayout>
  );
};
