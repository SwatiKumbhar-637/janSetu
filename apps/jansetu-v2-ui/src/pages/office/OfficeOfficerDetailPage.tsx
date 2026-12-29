import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { OfficeStitchLayout } from "./OfficeStitchLayout";
import { isApiConfigured } from "../../services/v2ApiClient";
import { officeApi } from "../../services/officeApi";

interface OfficerDetailData {
  officer: {
    employeeId: string;
    fullName: string;
    designation: string;
    role: string;
    officialEmail: string;
    mobileNumber: string;
    trackingEnabled: boolean;
    liveStatus: string;
  };
  kpis: {
    assignedActive: number;
    closed30d: number;
    aiPassRate: number;
    rejectedProofs: number;
  };
  assignedIssues: Array<{
    semanticIssueId: string;
    category: string;
    villageOrCity?: string;
    status: string;
    slaDeadlineAt?: string;
  }>;
  aiVerificationHistory: Array<{
    semanticIssueId: string;
    timestamp?: string;
    distanceMeters: number;
    sceneMatchScore?: number | null;
    fixConfidenceScore?: number | null;
    decision: string;
  }>;
}

export const OfficeOfficerDetailPage: React.FC = () => {
  const navigate = useNavigate();
  const { officerId = "" } = useParams<{ officerId: string }>();
  const [data, setData] = useState<OfficerDetailData | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isApiConfigured() || !officerId) return;
    setLoading(true);
    officeApi
      .getOfficerDetail(officerId)
      .then((res) => setData(res as unknown as OfficerDetailData))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [officerId]);

  const officer = data?.officer;
  const kpis = data?.kpis ?? { assignedActive: 0, closed30d: 0, aiPassRate: 100, rejectedProofs: 0 };
  const assignedIssues = data?.assignedIssues ?? [];
  const aiHistory = data?.aiVerificationHistory ?? [];

  return (
    <OfficeStitchLayout
      activeNav="officers"
      breadcrumbParent="Field Officers"
      breadcrumbParentTo="/office/officers"
      breadcrumbCurrent={officer?.fullName || officerId}
    >
      <main className="p-gutter-xl flex flex-col gap-gutter-lg">
        {/* Top Profile Header Card */}
        <section className="rounded-lg border border-outline-variant bg-surface-container-lowest p-4 sm:p-gutter-xl flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-gutter-lg min-w-0">
            <span className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-primary-container font-headline text-headline-md text-on-primary-container">
              {(officer?.fullName || officerId || "JE").slice(0, 2).toUpperCase()}
            </span>
            <div className="flex flex-col gap-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-headline text-headline-md text-on-surface">
                  {officer?.fullName || (loading ? "Loading..." : officerId)}
                </h1>
                <span className="inline-flex items-center rounded-full bg-primary-container px-2.5 py-0.5 font-label text-label-sm text-on-primary-container">
                  {officer?.role || "FIELD_JE"}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-success-container px-2.5 py-0.5 font-label text-label-sm text-on-success-container">
                  <span className="inline-block h-2 w-2 rounded-full bg-success" />
                  {officer?.trackingEnabled ? "Online • Tracking Active" : "Tracking Off"}
                </span>
              </div>
              <p className="font-body text-body-sm text-on-surface-variant break-words">
                <span className="font-mono text-mono-sm text-on-surface">{officer?.employeeId || officerId}</span> •{" "}
                {officer?.designation || "Junior Engineer"} • {officer?.mobileNumber || "—"} •{" "}
                {officer?.officialEmail || "—"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-gutter-md shrink-0">
            <button
              type="button"
              onClick={() => navigate("/office/issues")}
              className="rounded bg-primary px-4 py-2 font-label text-label-lg text-on-primary hover:opacity-95"
            >
              Assign New Issue
            </button>
          </div>
        </section>

        {/* 3 KPI Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-lg items-stretch">
          <article className="rounded-lg border border-outline-variant bg-surface-container-lowest p-gutter-lg flex flex-col gap-1">
            <span className="font-label text-label-md text-on-surface-variant">Assigned Active</span>
            <span className="font-headline text-headline-lg text-on-surface tabular-nums">
              {kpis.assignedActive}
            </span>
          </article>
          <article className="rounded-lg border border-outline-variant bg-surface-container-lowest p-gutter-lg flex flex-col gap-1">
            <span className="font-label text-label-md text-on-surface-variant">Closed (30d)</span>
            <span className="font-headline text-headline-lg text-on-surface tabular-nums">
              {kpis.closed30d}
            </span>
          </article>
          <article className="rounded-lg border border-outline-variant bg-surface-container-lowest p-gutter-lg flex flex-col gap-1">
            <span className="font-label text-label-md text-on-surface-variant">Rejected Proofs</span>
            <span className="font-headline text-headline-lg text-error tabular-nums">
              {kpis.rejectedProofs}
            </span>
          </article>
        </section>

        {/* Assigned Issues */}
        <section className="grid grid-cols-12 gap-gutter-xl items-stretch">
          <div className="col-span-12 rounded-lg border border-outline-variant bg-surface-container-lowest flex flex-col overflow-hidden">
            <div className="border-b border-outline-variant px-4 sm:px-gutter-xl py-gutter-lg flex items-center justify-between gap-2">
              <h2 className="font-title text-title-lg text-on-surface">Assigned Issues</h2>
              <span className="font-label text-label-sm text-on-surface-variant tabular-nums">
                {assignedIssues.length} assigned
              </span>
            </div>
            <div className="divide-y divide-outline-variant">
              {assignedIssues.length === 0 ? (
                <div className="px-4 sm:px-gutter-xl py-6 text-center font-body text-body-md text-on-surface-variant">
                  No issues assigned to this Field JE yet.
                </div>
              ) : (
                assignedIssues.map((iss) => (
                  <div
                    key={iss.semanticIssueId}
                    className="px-4 sm:px-gutter-xl py-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <p className="font-mono text-mono-md text-on-surface">{iss.semanticIssueId}</p>
                      <p className="font-body text-body-sm text-on-surface-variant">
                        {iss.category} • {iss.villageOrCity || "—"}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="rounded-full bg-primary-container px-2.5 py-0.5 font-label text-label-sm text-on-primary-container">
                        {iss.status}
                      </span>
                      <span className="font-body text-body-sm text-on-surface tabular-nums">
                        {iss.slaDeadlineAt ? new Date(iss.slaDeadlineAt).toLocaleDateString() : "24h"}
                      </span>
                      <Link
                        to={`/office/issues/${iss.semanticIssueId}`}
                        className="font-label text-label-md text-primary hover:underline"
                      >
                        View
                      </Link>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>

        {/* Recent AI Verification History */}
        <section className="rounded-lg border border-outline-variant bg-surface-container-lowest overflow-hidden">
          <div className="border-b border-outline-variant px-4 sm:px-gutter-xl py-gutter-lg">
            <h2 className="font-title text-title-lg text-on-surface">
              Recent AI Verification History
            </h2>
          </div>
          <div className="w-full overflow-x-auto">
            <table className="w-full min-w-[700px] border-collapse text-left">
              <thead className="border-b border-outline-variant bg-surface-container-low">
                <tr>
                  <th className="px-4 py-3 font-label text-label-md text-on-surface-variant">Issue ID</th>
                  <th className="px-4 py-3 font-label text-label-md text-on-surface-variant">GPS Distance</th>
                  <th className="px-4 py-3 font-label text-label-md text-on-surface-variant">Scene Match %</th>
                  <th className="px-4 py-3 font-label text-label-md text-on-surface-variant">Fix Confidence %</th>
                  <th className="px-4 py-3 font-label text-label-md text-on-surface-variant">Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant">
                {aiHistory.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center font-body text-body-md text-on-surface-variant">
                      No AI verification submissions yet.
                    </td>
                  </tr>
                ) : (
                  aiHistory.map((row) => (
                    <tr key={row.semanticIssueId} className="hover:bg-surface-container-low">
                      <td className="px-4 py-3 font-mono text-mono-sm text-on-surface">{row.semanticIssueId}</td>
                      <td className="px-4 py-3 font-body text-body-md text-on-surface tabular-nums">{row.distanceMeters}m</td>
                      <td className="px-4 py-3 font-body text-body-md text-on-surface tabular-nums">{row.sceneMatchScore ?? "—"}%</td>
                      <td className="px-4 py-3 font-body text-body-md text-on-surface tabular-nums">{row.fixConfidenceScore ?? "—"}%</td>
                      <td className="px-4 py-3 font-label text-label-sm text-on-surface">{row.decision}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </OfficeStitchLayout>
  );
};
