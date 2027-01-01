import React, { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { OfficeStitchLayout } from "./OfficeStitchLayout";
import { isApiConfigured } from "../../services/v2ApiClient";
import { officeApi } from "../../services/officeApi";
import { ActionPill, Avatar, ToastBanner } from "../../components/ui/Primitives";

interface TimelineEntry {
  status: string;
  actor: string;
  timestamp: string;
  note?: string;
}

interface IssueDetailData {
  issue: {
    semanticIssueId: string;
    title?: string;
    category: string;
    deptCode: string;
    officeId: string;
    villageOrCity?: string;
    status: string;
    priority?: string;
    executionTrack?: string;
    beforeLat: number;
    beforeLng: number;
    createdAt: string;
    acknowledgedAt?: string;
    assignedJeId?: string;
    assignedJeName?: string;
    supportersCount?: number;
    aiVerificationResult?: {
      decision: string;
      distanceMeters: number;
      sceneMatchScore?: number | null;
      fixConfidenceScore?: number | null;
      reasoning: string;
    };
  };
  beforePhotoUrl?: string;
  afterPhotoUrl?: string;
  timeline: TimelineEntry[];
  assignedJe?: {
    employeeId: string;
    fullName: string;
    liveStatus: string;
    lastPingAt?: string;
  } | null;
}

interface OfficerOption {
  employeeId: string;
  fullName: string;
  activeIssuesCount: number;
}

const FALLBACK_BEFORE =
  "https://images.unsplash.com/photo-1515162816999-a0c47dc192f7?w=600&q=80";

const STATUS_ORDER: Record<string, number> = {
  REPORTED: 1,
  ACKNOWLEDGED: 2,
  WORK_ASSIGNED: 3,
  WORK_IN_PROGRESS: 4,
  ESTIMATE_PENDING: 4,
  BLOCKED_DEPENDENCY: 4,
  PENDING_CITIZEN_VOTE: 5,
  CLOSED_AI_VERIFIED: 6,
  CLOSED: 6,
  REOPENED: 3,
};

function formatStatusLabel(status: string): string {
  return status.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

export const OfficeIssueDetailPage: React.FC = () => {
  const navigate = useNavigate();
  const { issueId = "" } = useParams<{ issueId: string }>();
  const [detail, setDetail] = useState<IssueDetailData | null>(null);
  const [officers, setOfficers] = useState<OfficerOption[]>([]);
  const [selectedJeId, setSelectedJeId] = useState("");
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [actionMsg, setActionMsg] = useState("");
  const [actionIsError, setActionIsError] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Clean modal for BLOCKED_DEPENDENCY (replaces browser window.prompt)
  const [blockModalOpen, setBlockModalOpen] = useState(false);
  const [blockingOfficeId, setBlockingOfficeId] = useState("");
  const [blockerReason, setBlockerReason] = useState("");

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  };

  const loadAll = useCallback(() => {
    if (!isApiConfigured()) return;
    setLoading(true);
    Promise.all([officeApi.getIssueDetail(issueId), officeApi.listOfficers()])
      .then(([detRes, offRes]) => {
        const d = detRes as unknown as IssueDetailData;
        setDetail(d);
        const list = (offRes.items || []) as OfficerOption[];
        setOfficers(list);
        setSelectedJeId(d.issue.assignedJeId || list[0]?.employeeId || "");
      })
      .catch((err) => {
        setActionIsError(true);
        setActionMsg(err instanceof Error ? err.message : "Failed to load issue.");
      })
      .finally(() => setLoading(false));
  }, [issueId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleAcknowledge = async () => {
    if (!isApiConfigured()) return;
    setBusyAction(true);
    setActionIsError(false);
    try {
      await officeApi.acknowledgeIssue(issueId);
      setActionMsg("Issue acknowledged.");
      showToast(`Issue ${issueId} acknowledged.`);
      loadAll();
    } catch (err) {
      setActionIsError(true);
      setActionMsg(err instanceof Error ? err.message : "Failed to acknowledge issue.");
    } finally {
      setBusyAction(false);
    }
  };

  const handleAssign = async () => {
    if (!isApiConfigured() || !selectedJeId) return;
    setBusyAction(true);
    setActionIsError(false);
    try {
      await officeApi.assignIssues([issueId], selectedJeId);
      setActionMsg(`Assigned ${issueId} to ${selectedJeId}.`);
      showToast(`Assigned to ${selectedJeId}.`);
      loadAll();
    } catch (err) {
      setActionIsError(true);
      setActionMsg(err instanceof Error ? err.message : "Failed to assign Field JE.");
    } finally {
      setBusyAction(false);
    }
  };

  const handleOpenBlockModal = () => {
    if (!isApiConfigured()) {
      navigate("/office/transfers");
      return;
    }
    setBlockingOfficeId("");
    setBlockerReason("");
    setBlockModalOpen(true);
  };

  const handleSubmitBlockDep = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetOffice = blockingOfficeId.trim();
    if (!targetOffice) return;
    setBusyAction(true);
    setActionIsError(false);
    try {
      await officeApi.blockDependency(issueId, {
        blockingOfficeId: targetOffice,
        blockingDeptCode: targetOffice.split("_")[0] || "WS",
        blockerReason: blockerReason.trim() || "Blocked by prerequisite department",
      });
      setBlockModalOpen(false);
      setActionMsg(`Marked ${issueId} as BLOCKED_DEPENDENCY (waiting on ${targetOffice}).`);
      showToast(`Dependency logged on ${targetOffice}.`);
      loadAll();
    } catch (err) {
      setActionIsError(true);
      setActionMsg(err instanceof Error ? err.message : "Failed to mark dependency.");
    } finally {
      setBusyAction(false);
    }
  };

  const issue = detail?.issue;
  const currentStep = issue ? STATUS_ORDER[issue.status] || 1 : 1;
  const timeline = detail?.timeline || [];

  const steps = [
    {
      num: 1,
      title: "Reported",
      desc: issue
        ? `${new Date(issue.createdAt).toLocaleString()} • Citizen live camera`
        : "Citizen live camera",
      done: currentStep >= 1,
      active: currentStep === 1,
    },
    {
      num: 2,
      title: "Acknowledged",
      desc: issue?.acknowledgedAt
        ? `${new Date(issue.acknowledgedAt).toLocaleString()} • Office Head`
        : "Awaiting Office Head sign-off",
      done: currentStep >= 2,
      active: currentStep === 2,
    },
    {
      num: 3,
      title: "Work Assigned",
      desc: issue?.assignedJeName
        ? `Assigned to ${issue.assignedJeName} (${issue.assignedJeId})`
        : "Pending JE assignment",
      done: currentStep >= 3 && Boolean(issue?.assignedJeId),
      active: currentStep === 3,
    },
    {
      num: 4,
      title: issue?.status === "BLOCKED_DEPENDENCY" ? "Blocked Dependency" : "In Progress",
      desc:
        issue?.status === "BLOCKED_DEPENDENCY"
          ? "SLA paused waiting on prerequisite office"
          : issue?.status === "WORK_IN_PROGRESS"
            ? "Field JE work in progress"
            : issue?.executionTrack || "Awaiting Field JE execution",
      done: currentStep >= 4 && issue?.status !== "BLOCKED_DEPENDENCY",
      active: issue?.status === "BLOCKED_DEPENDENCY",
    },
    {
      num: 5,
      title: "AI / Citizen Verification",
      desc: issue?.aiVerificationResult
        ? `${issue.aiVerificationResult.decision} (${issue.aiVerificationResult.distanceMeters}m)`
        : "Awaiting ≤30m geofenced After media",
      done: currentStep >= 6,
      active: currentStep === 5,
    },
    {
      num: 6,
      title: "Resolved & Closed",
      desc: currentStep >= 6 ? "Closed & removed from active SLA queue" : "Pending final closure",
      done: currentStep >= 6,
      active: false,
    },
  ];

  const statusTone =
    issue?.status === "BLOCKED_DEPENDENCY" || issue?.status === "REOPENED"
      ? "critical"
      : issue?.status === "REPORTED"
        ? "pending"
        : issue?.status === "PENDING_CITIZEN_VOTE"
          ? "ai-flagged"
          : "neutral";

  return (
    <OfficeStitchLayout
      activeNav="issues"
      breadcrumbParent="Issues"
      breadcrumbParentTo="/office/issues"
      breadcrumbCurrent={issueId}
      breadcrumbCurrentMono
    >
      <main className="max-w-[1360px] w-full mx-auto px-4 sm:px-6 py-5 grid grid-cols-12 gap-5 items-start min-w-0">
        {/* Left Column */}
        <div className="col-span-12 lg:col-span-8 flex flex-col gap-5 min-w-0">
          {/* 1. Header Card */}
          <section className="civic-card p-5 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-medium text-civic bg-civic-soft border border-civic-border px-2 py-0.5 rounded tabular-nums">
                    {issueId}
                  </span>
                  <ActionPill tone={statusTone}>
                    {formatStatusLabel(issue?.status || "REPORTED")}
                  </ActionPill>
                  {issue?.executionTrack && (
                    <span className="px-2 py-0.5 rounded bg-subtle border border-line text-[11px] font-medium text-ink-secondary">
                      {issue.executionTrack}
                    </span>
                  )}
                  {issue?.priority && (
                    <ActionPill
                      tone={issue.priority === "CRITICAL" ? "critical" : "pending"}
                      dot={false}
                    >
                      {issue.priority}
                    </ActionPill>
                  )}
                </div>
                <h1 className="font-display text-lg sm:text-xl font-semibold tracking-tight text-ink">
                  {issue?.title || (loading ? "Loading issue…" : issue?.category || "Civic Issue")}
                </h1>
              </div>

              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-civic-soft border border-civic-border text-xs font-medium text-civic-deep tabular-nums shrink-0">
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                  thumb_up
                </span>
                +{issue?.supportersCount ?? 1} Citizens
              </div>
            </div>

            <div className="pt-2.5 border-t border-line flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-muted">
              <span>
                Area: <strong className="font-medium text-ink-secondary">{issue?.villageOrCity || "—"}</strong>
              </span>
              <span>
                Category: <strong className="font-medium text-ink-secondary">{issue?.category || "—"}</strong>
              </span>
              <span>
                Office:{" "}
                <span className="font-mono text-ink-secondary">{issue?.officeId || "—"}</span>
              </span>
              <span>
                GPS:{" "}
                <span className="font-mono text-ink-secondary tabular-nums">
                  {issue ? `${issue.beforeLat}, ${issue.beforeLng}` : "—"}
                </span>
              </span>
            </div>
          </section>

          {/* 2. Before & After Evidence Card */}
          <section className="civic-card p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-sm font-semibold text-ink">
                Before &amp; After Evidence
              </h2>
              {issue?.aiVerificationResult && (
                <ActionPill tone="ai-flagged">
                  AI: {issue.aiVerificationResult.decision}
                </ActionPill>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <figure className="relative overflow-hidden rounded-lg border border-line bg-subtle">
                <img
                  src={detail?.beforePhotoUrl || FALLBACK_BEFORE}
                  alt="Before photo"
                  width={600}
                  height={224}
                  decoding="async"
                  onError={(e) => {
                    e.currentTarget.src = FALLBACK_BEFORE;
                  }}
                  className="h-56 w-full object-cover"
                />
                <figcaption className="absolute bottom-2 left-2 right-2 rounded-md bg-ink/85 backdrop-blur-[2px] px-3 py-1.5 text-[11px] font-medium text-white flex items-center justify-between">
                  <span>Before (Citizen Live)</span>
                  <span className="font-mono tabular-nums text-white/80">
                    {issue ? new Date(issue.createdAt).toLocaleDateString() : "—"}
                  </span>
                </figcaption>
              </figure>

              {detail?.afterPhotoUrl ? (
                <figure className="relative overflow-hidden rounded-lg border border-success-border bg-subtle">
                  <img
                    src={detail.afterPhotoUrl}
                    alt="After repair proof"
                    width={600}
                    height={224}
                    decoding="async"
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                    }}
                    className="h-56 w-full object-cover"
                  />
                  <figcaption className="absolute bottom-2 left-2 right-2 rounded-md bg-ink/85 backdrop-blur-[2px] px-3 py-1.5 text-[11px] font-medium text-white flex items-center justify-between gap-2">
                    <span className="font-mono tabular-nums">
                      After • {issue?.aiVerificationResult?.distanceMeters ?? 0}m from pin
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-success text-white text-[10px]">
                      {issue?.aiVerificationResult?.decision || "Submitted"}
                    </span>
                  </figcaption>
                </figure>
              ) : (
                <div className="h-56 rounded-lg border border-dashed border-line-strong bg-subtle/50 flex flex-col items-center justify-center p-4 text-center">
                  <span
                    className="material-symbols-outlined text-[24px] text-ink-muted mb-1.5"
                    aria-hidden="true"
                  >
                    photo_camera
                  </span>
                  <p className="text-xs font-semibold text-ink">Awaiting Live After Photo</p>
                  <p className="text-xs text-ink-muted mt-0.5 max-w-[220px]">
                    Field JE must capture geofenced proof within ≤30m of pin.
                  </p>
                </div>
              )}
            </div>
          </section>

          {/* 3. Resolution Timeline */}
          <section className="civic-card p-5 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <h2 className="font-display text-sm font-semibold text-ink">Resolution Timeline</h2>
              <span className="font-mono text-xs text-ink-muted bg-subtle border border-line px-2 py-0.5 rounded tabular-nums">
                Step {currentStep} / 6
              </span>
            </div>

            <ol className="flex flex-col">
              {steps.map((step, idx) => (
                <li
                  key={step.num}
                  className={`relative flex gap-3.5 ${idx < steps.length - 1 ? "pb-4" : ""}`}
                >
                  {idx < steps.length - 1 && (
                    <span
                      className={`absolute left-[13px] top-7 bottom-0 w-0.5 ${
                        step.done ? "bg-success" : "bg-line"
                      }`}
                      aria-hidden="true"
                    />
                  )}
                  {step.done ? (
                    <span className="relative z-10 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-success text-white">
                      <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                        check
                      </span>
                    </span>
                  ) : step.active ? (
                    <span className="relative z-10 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-civic-soft border-2 border-civic">
                      <span className="h-2 w-2 rounded-full bg-civic" />
                    </span>
                  ) : (
                    <span className="relative z-10 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-subtle border border-line font-mono text-[11px] text-ink-muted tabular-nums">
                      {step.num}
                    </span>
                  )}
                  <div className="flex flex-col gap-0.5 pt-0.5 min-w-0">
                    <span
                      className={`text-sm font-medium ${
                        step.done || step.active ? "text-ink" : "text-ink-muted"
                      }`}
                    >
                      {step.title}
                    </span>
                    <span className="text-xs text-ink-muted">{step.desc}</span>
                  </div>
                </li>
              ))}
            </ol>

            {timeline.length > 0 && (
              <div className="border-t border-line pt-4 space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Activity Log ({timeline.length})
                </h3>
                <div className="space-y-1.5">
                  {timeline.map((ev, i) => (
                    <div
                      key={i}
                      className="rounded-md border border-line bg-subtle/50 px-3 py-2 text-xs text-ink-secondary"
                    >
                      <span className="font-mono font-medium text-ink">{ev.status}</span>{" "}
                      <span className="text-ink-muted">
                        • {new Date(ev.timestamp).toLocaleString()} • {ev.actor}
                        {ev.note ? ` — ${ev.note}` : ""}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Right Column */}
        <div className="col-span-12 lg:col-span-4 flex flex-col gap-5 min-w-0 lg:sticky lg:top-20">
          {/* 1. Office Head Triage & Actions */}
          <section className="civic-card p-5 space-y-4">
            <h2 className="font-display text-sm font-semibold text-ink">
              Office Head Triage &amp; Actions
            </h2>

            {actionMsg && (
              <p
                role="status"
                className={`rounded-md border px-3 py-2 text-xs ${
                  actionIsError
                    ? "border-danger-border bg-danger-soft text-danger-dark"
                    : "border-civic-border bg-civic-soft text-civic-deep"
                }`}
              >
                {actionMsg}
              </p>
            )}

            <div className="space-y-1.5">
              <label htmlFor="assigned-je" className="block text-xs font-medium text-ink-secondary">
                Assigned Junior Engineer
              </label>
              <select
                id="assigned-je"
                value={selectedJeId}
                onChange={(e) => setSelectedJeId(e.target.value)}
                className="w-full rounded-md border border-line bg-card px-3 py-2 text-xs text-ink focus:border-civic focus:outline-none focus-visible:ring-2 focus-visible:ring-civic/20"
              >
                {officers.length === 0 ? (
                  <option value="">No Field JEs added yet</option>
                ) : (
                  officers.map((o) => (
                    <option key={o.employeeId} value={o.employeeId}>
                      {o.fullName} ({o.employeeId}) • {o.activeIssuesCount} active
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="flex flex-col gap-2 pt-1">
              {issue?.status === "REPORTED" && (
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={handleAcknowledge}
                  className="civic-btn-secondary w-full justify-center !border-civic !text-civic hover:!bg-civic-soft disabled:opacity-50"
                >
                  Acknowledge Issue
                </button>
              )}
              <button
                type="button"
                disabled={busyAction || !selectedJeId}
                onClick={handleAssign}
                className="civic-btn-primary w-full justify-center disabled:opacity-50"
              >
                {busyAction ? "Updating…" : "Assign / Reassign Field JE"}
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={handleOpenBlockModal}
                className="civic-btn-secondary w-full justify-center disabled:opacity-50"
              >
                Mark Blocked Dependency
              </button>
            </div>
          </section>

          {/* 2. Live JE Tracking Card */}
          <section className="civic-card p-5 space-y-3">
            <h2 className="font-display text-sm font-semibold text-ink">Live JE Tracking</h2>
            {issue?.assignedJeId ? (
              <div className="flex items-center gap-3">
                <Avatar name={issue.assignedJeName || issue.assignedJeId} size="md" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink truncate">
                    {issue.assignedJeName || issue.assignedJeId}
                  </p>
                  <p className="font-mono text-[11px] text-ink-muted">{issue.assignedJeId}</p>
                  <p className="mt-1 text-xs text-success flex items-center gap-1.5">
                    <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-success" />
                    <span className="truncate">
                      {detail?.assignedJe?.lastPingAt
                        ? `Last seen ${new Date(detail.assignedJe.lastPingAt).toLocaleTimeString()}`
                        : "Assigned • Live tracking active"}
                    </span>
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-xs text-ink-muted leading-relaxed">
                No Field JE assigned yet. Add a Field JE under Field Officers and assign above.
              </p>
            )}
          </section>
        </div>
      </main>

      {/* Block Dependency Modal */}
      {blockModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 backdrop-blur-[1px] p-4"
        >
          <form
            onSubmit={handleSubmitBlockDep}
            className="w-full max-w-md civic-card shadow-popover p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-ink">
                Mark Blocked Dependency
              </h2>
              <button
                type="button"
                onClick={() => setBlockModalOpen(false)}
                aria-label="Close modal"
                className="p-1 rounded-md text-ink-muted hover:bg-subtle hover:text-ink"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Blocking Office ID
              </label>
              <input
                type="text"
                required
                placeholder="e.g. WS_PUN_01"
                value={blockingOfficeId}
                onChange={(e) => setBlockingOfficeId(e.target.value)}
                className="w-full px-3 py-2 bg-card border border-line rounded-md font-mono text-xs text-ink focus:outline-none focus:border-civic focus-visible:ring-2 focus-visible:ring-civic/20"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Blocker Reason
              </label>
              <textarea
                rows={3}
                placeholder="Explain prerequisite work required before this office can proceed…"
                value={blockerReason}
                onChange={(e) => setBlockerReason(e.target.value)}
                className="w-full px-3 py-2 bg-card border border-line rounded-md text-xs text-ink focus:outline-none focus:border-civic focus-visible:ring-2 focus-visible:ring-civic/20"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-line">
              <button
                type="button"
                onClick={() => setBlockModalOpen(false)}
                className="civic-btn-secondary"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyAction || !blockingOfficeId.trim()}
                className="civic-btn-primary disabled:opacity-50"
              >
                {busyAction ? "Saving…" : "Confirm Dependency"}
              </button>
            </div>
          </form>
        </div>
      )}

      <ToastBanner message={toast} />
    </OfficeStitchLayout>
  );
};
