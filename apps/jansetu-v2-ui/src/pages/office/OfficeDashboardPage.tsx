import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { OfficeStitchLayout } from "./OfficeStitchLayout";
import { isApiConfigured } from "../../services/v2ApiClient";
import { officeApi, OfficeDashboardRes } from "../../services/officeApi";
import {
  ActionPill,
  EmptyState,
  KpiStrip,
  PageHeader,
  TableSkeleton,
  ToastBanner,
} from "../../components/ui/Primitives";

function formatStatusLabel(status: string): string {
  return status.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

function renderIssueStatus(status: string) {
  if (status === "REPORTED") {
    return <ActionPill tone="pending">Reported</ActionPill>;
  }
  if (status === "BLOCKED_DEPENDENCY" || status === "REOPENED") {
    return <ActionPill tone="critical">{formatStatusLabel(status)}</ActionPill>;
  }
  if (status === "PENDING_CITIZEN_VOTE") {
    return <ActionPill tone="ai-flagged">Pending Vote</ActionPill>;
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary">
      <span
        aria-hidden="true"
        className={`w-1.5 h-1.5 rounded-full ${
          status === "CLOSED_AI_VERIFIED" || status === "CLOSED"
            ? "bg-success"
            : "bg-civic"
        }`}
      />
      {formatStatusLabel(status)}
    </span>
  );
}

export const OfficeDashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const [liveData, setLiveData] = useState<OfficeDashboardRes | null>(null);
  const [loadError, setLoadError] = useState<string>("");
  const [ackingId, setAckingId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  };

  const loadDashboard = () => {
    if (!isApiConfigured()) return;
    setLoadError("");
    officeApi
      .getDashboard()
      .then((res) => setLiveData(res))
      .catch((err) => {
        setLoadError(err instanceof Error ? err.message : "Failed to load office dashboard.");
      });
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  const handleAcknowledge = async (id: string) => {
    if (isApiConfigured()) {
      setAckingId(id);
      try {
        await officeApi.acknowledgeIssue(id);
        showToast(`Issue ${id} acknowledged.`);
        loadDashboard();
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : "Failed to acknowledge issue.");
      } finally {
        setAckingId(null);
      }
    } else {
      navigate(`/office/issues/${id}`);
    }
  };

  const kpis = liveData?.kpis || {
    openReported: 0,
    inProgress: 0,
    aiClosed30d: 0,
    pendingVoteDispute: 0,
    slaBreachRisk: 0,
  };

  const profileLabel = liveData?.office?.officeHeadName
    ? `${liveData.office.officeHeadName} • Office Head`
    : "Office Head";

  const officeTitle = liveData?.office?.officeName || "Office Overview";
  const priorityQueue = liveData?.priorityQueue || [];

  return (
    <OfficeStitchLayout
      activeNav="dashboard"
      breadcrumbParent="Office Dashboard"
      breadcrumbCurrent="Overview"
      profileLabel={profileLabel}
      showHeaderSearch
    >
      <main className="max-w-[1360px] w-full mx-auto px-4 sm:px-6 py-5 space-y-5 min-w-0">
        <PageHeader
          title={officeTitle}
          subtitle="Live triage queue, SLA risk monitor, and Junior Engineer dispatch."
          actions={
            <>
              <button
                type="button"
                onClick={() => navigate("/office/officers")}
                className="civic-btn-secondary"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  engineering
                </span>
                Field JEs
              </button>
              <button
                type="button"
                onClick={() => navigate("/office/issues")}
                className="civic-btn-primary"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  assignment
                </span>
                Full Issues Queue
              </button>
            </>
          }
        />

        {loadError && (
          <div
            role="alert"
            className="rounded-lg border border-danger-border bg-danger-soft px-4 py-3 flex items-center justify-between gap-3 text-xs text-danger-dark"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="material-symbols-outlined text-[16px] shrink-0" aria-hidden="true">
                error
              </span>
              <span className="truncate">{loadError}</span>
            </div>
            <button
              type="button"
              onClick={loadDashboard}
              className="px-2.5 py-1 rounded bg-card border border-danger-border text-danger-dark font-medium hover:bg-danger-soft shrink-0"
            >
              Retry
            </button>
          </div>
        )}

        {/* Hairline KPI Strip */}
        <section aria-label="Key Performance Indicators">
          <KpiStrip
            items={[
              {
                label: "Open / Reported",
                value: kpis.openReported,
                hint: "Awaiting triage",
                tone: kpis.openReported > 0 ? "civic" : "default",
              },
              {
                label: "In Progress",
                value: kpis.inProgress,
                hint: "Assigned to JE",
                tone: "default",
              },
              {
                label: "Pending Vote / Dispute",
                value: kpis.pendingVoteDispute,
                hint: "Needs review",
                tone: kpis.pendingVoteDispute > 0 ? "warning" : "default",
              },
              {
                label: "SLA Breach Risk",
                value: kpis.slaBreachRisk,
                hint: "Overdue / critical",
                tone: kpis.slaBreachRisk > 0 ? "danger" : "default",
              },
            ]}
          />
        </section>

        {/* Priority Triage Queue */}
        <section className="civic-card overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-line flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-display text-sm font-semibold text-ink">
                Priority Issues Requiring Triage
              </h2>
              <p className="text-xs text-ink-muted mt-0.5 tabular-nums">
                {liveData ? `${priorityQueue.length} active items ordered by SLA urgency` : "Syncing live office queue…"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate("/office/issues")}
              className="civic-btn-secondary shrink-0"
            >
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                filter_list
              </span>
              Filter Queue
            </button>
          </div>

          <div className="w-full overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-left">
              <thead>
                <tr className="border-b border-line bg-subtle/60">
                  <th scope="col" className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Issue &amp; Location
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Track
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    SLA Deadline
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {!liveData && !loadError ? (
                  <TableSkeleton rows={5} columns={5} />
                ) : priorityQueue.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-0">
                      <EmptyState
                        icon="task_alt"
                        title="No open issues in this office"
                        description="All reported civic issues for your jurisdiction are cleared or handled."
                      />
                    </td>
                  </tr>
                ) : (
                  priorityQueue.map((item) => (
                    <tr
                      key={item.semanticIssueId}
                      className="hover:bg-subtle/50 transition-colors duration-150"
                    >
                      <td className="px-4 py-3">
                        <div className="text-sm font-medium text-ink leading-snug">
                          {item.category}
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-xs text-ink-muted">
                          <span className="font-mono text-[11px] tabular-nums text-civic">
                            {item.semanticIssueId}
                          </span>
                          <span aria-hidden="true" className="text-ink-dim">•</span>
                          <span className={item.villageOrCity ? "text-ink-muted" : "text-ink-dim"}>
                            {item.villageOrCity || "Location unspecified"}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-ink-secondary whitespace-nowrap">
                        {item.executionTrack || "Routine"}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {renderIssueStatus(item.status)}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-ink-secondary tabular-nums whitespace-nowrap">
                        {item.slaDeadlineAt
                          ? new Date(item.slaDeadlineAt).toLocaleDateString()
                          : "24h"}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {item.status === "REPORTED" && (
                            <button
                              type="button"
                              disabled={ackingId === item.semanticIssueId}
                              onClick={() => handleAcknowledge(item.semanticIssueId)}
                              className="civic-btn-secondary !py-1 !px-2.5 !text-xs disabled:opacity-50"
                            >
                              {ackingId === item.semanticIssueId ? "Saving…" : "Acknowledge"}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => navigate(`/office/issues/${item.semanticIssueId}`)}
                            className={
                              item.assignedJeId
                                ? "civic-btn-secondary !py-1 !px-2.5 !text-xs"
                                : "civic-btn-primary !py-1 !px-2.5 !text-xs"
                            }
                          >
                            {item.assignedJeId ? "Open" : "Assign JE"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>
      <ToastBanner message={toast} />
    </OfficeStitchLayout>
  );
};
