import React, { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { OfficeStitchLayout } from "./OfficeStitchLayout";
import { isApiConfigured } from "../../services/v2ApiClient";
import { officeApi } from "../../services/officeApi";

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

export const OfficeIssueDetailPage: React.FC = () => {
  const navigate = useNavigate();
  const { issueId = "RD-SAN-0142" } = useParams<{ issueId: string }>();
  const [detail, setDetail] = useState<IssueDetailData | null>(null);
  const [officers, setOfficers] = useState<OfficerOption[]>([]);
  const [selectedJeId, setSelectedJeId] = useState("");
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [actionMsg, setActionMsg] = useState("");
  const [actionIsError, setActionIsError] = useState(false);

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
      loadAll();
    } catch (err) {
      setActionIsError(true);
      setActionMsg(err instanceof Error ? err.message : "Failed to assign Field JE.");
    } finally {
      setBusyAction(false);
    }
  };

  const handleBlockDep = async () => {
    if (!isApiConfigured()) {
      navigate("/office/transfers");
      return;
    }
    const blockingOfficeId = window.prompt("Enter blocking Office ID (e.g. WS_SAN_MIR):", "WS_SAN_MIR");
    if (!blockingOfficeId) return;
    const blockerReason = window.prompt("Enter blocker reason:", "Underground pipe leak preventing repair") || "Blocked by external dept";
    setBusyAction(true);
    setActionIsError(false);
    try {
      await officeApi.blockDependency(issueId, {
        blockingOfficeId,
        blockingDeptCode: blockingOfficeId.split("_")[0] || "WS",
        blockerReason,
      });
      setActionMsg(`Marked ${issueId} as BLOCKED_DEPENDENCY (waiting on ${blockingOfficeId}).`);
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
      desc: issue ? `${new Date(issue.createdAt).toLocaleString()} • Citizen live camera` : "Citizen live camera",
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

  return (
    <OfficeStitchLayout
      activeNav="issues"
      breadcrumbParent="Issues"
      breadcrumbParentTo="/office/issues"
      breadcrumbCurrent={issueId}
      breadcrumbCurrentMono
    >
      <main className="p-gutter-xl grid grid-cols-12 gap-gutter-xl items-start">
        {/* Left Column */}
        <div className="col-span-12 lg:col-span-8 flex flex-col gap-gutter-lg min-w-0">
          {/* 1. Header Card */}
          <section className="rounded-lg border border-outline-variant bg-surface-container-lowest p-4 sm:p-gutter-xl flex flex-col gap-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="font-headline text-headline-md text-on-surface">
                {issueId} • {issue?.title || (loading ? "Loading..." : "Civic Issue")}
              </h1>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center rounded-full bg-primary-container px-2.5 py-0.5 font-label text-label-sm text-on-primary-container">
                  {issue?.status || "REPORTED"}
                </span>
                {issue?.executionTrack && (
                  <span className="inline-flex items-center rounded-full bg-secondary-container px-2.5 py-0.5 font-label text-label-sm text-on-secondary-container">
                    {issue.executionTrack}
                  </span>
                )}
                {issue?.priority && (
                  <span className="inline-flex items-center rounded-full bg-error-container px-2.5 py-0.5 font-label text-label-sm text-on-error-container">
                    Priority: {issue.priority}
                  </span>
                )}
              </div>
            </div>
            <p className="font-body text-body-md text-on-surface-variant">
              {issue?.villageOrCity || "—"} • Office:{" "}
              <span className="font-mono text-mono-sm">{issue?.officeId || "—"}</span> • GPS:{" "}
              <span className="font-mono text-mono-sm tabular-nums">
                {issue ? `${issue.beforeLat}, ${issue.beforeLng}` : "—"}
              </span>{" "}
              • Category: {issue?.category || "—"} •{" "}
              <span className="font-label text-label-md text-primary">
                +{issue?.supportersCount ?? 1} Citizen Support
              </span>
            </p>
          </section>

          {/* 2. Before & After Evidence Card */}
          <section className="rounded-lg border border-outline-variant bg-surface-container-lowest p-4 sm:p-gutter-xl flex flex-col gap-gutter-md">
            <h2 className="font-title text-title-lg text-on-surface">
              Before &amp; After Evidence
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-lg">
              <figure className="relative overflow-hidden rounded border border-outline-variant">
                <img
                  src={detail?.beforePhotoUrl || FALLBACK_BEFORE}
                  alt="Before photo"
                  className="h-56 w-full object-cover"
                />
                <figcaption className="absolute bottom-2 left-2 right-2 rounded bg-sidebar/90 px-3 py-1.5 font-label text-label-sm text-on-sidebar">
                  Before (Citizen Live) •{" "}
                  {issue ? new Date(issue.createdAt).toLocaleDateString() : "—"}
                </figcaption>
              </figure>
              {detail?.afterPhotoUrl ? (
                <figure className="relative overflow-hidden rounded border border-success">
                  <img
                    src={detail.afterPhotoUrl}
                    alt="After repair proof"
                    className="h-56 w-full object-cover"
                  />
                  <figcaption className="absolute bottom-2 left-2 right-2 rounded bg-sidebar/90 px-3 py-1.5 font-label text-label-sm text-on-sidebar flex items-center justify-between gap-1">
                    <span>
                      After ({issue?.aiVerificationResult?.distanceMeters ?? 0}m from pin)
                    </span>
                    <span className="rounded-full bg-success-container px-2 py-0.5 text-on-success-container">
                      {issue?.aiVerificationResult?.decision || "Submitted"}
                    </span>
                  </figcaption>
                </figure>
              ) : (
                <div className="h-56 rounded border border-dashed border-outline-variant bg-surface-container-low flex flex-col items-center justify-center p-4 text-center">
                  <span className="material-symbols-outlined text-[28px] text-on-surface-variant mb-1">
                    photo_camera
                  </span>
                  <p className="font-label text-label-md text-on-surface">
                    Awaiting Live After Photo
                  </p>
                  <p className="font-body text-body-sm text-on-surface-variant">
                    Field JE must capture live proof within ≤30m of pin
                  </p>
                </div>
              )}
            </div>
          </section>

          {/* 3. Live Resolution Timeline */}
          <section className="rounded-lg border border-outline-variant bg-surface-container-lowest p-4 sm:p-gutter-xl flex flex-col gap-gutter-lg">
            <div className="flex items-center justify-between gap-4">
              <h2 className="font-title text-title-lg text-on-surface">Resolution Timeline</h2>
              <span className="inline-flex items-center rounded-full bg-secondary-container px-3 py-1 font-label text-label-sm text-on-secondary-container tabular-nums">
                Step {currentStep} of 6
              </span>
            </div>

            <ol className="flex flex-col">
              {steps.map((step, idx) => (
                <li key={step.num} className={`relative flex gap-3.5 ${idx < steps.length - 1 ? "pb-5" : ""}`}>
                  {idx < steps.length - 1 && (
                    <span
                      className={`absolute left-3 top-7 bottom-0 w-0.5 ${
                        step.done ? "bg-success" : "bg-outline-variant"
                      }`}
                      aria-hidden="true"
                    />
                  )}
                  {step.done ? (
                    <span className="relative z-10 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-success text-on-primary">
                      <span className="material-symbols-outlined text-[16px]">check</span>
                    </span>
                  ) : step.active ? (
                    <span className="relative z-10 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-warning-container">
                      <span className="h-2.5 w-2.5 rounded-full bg-on-surface" />
                    </span>
                  ) : (
                    <span className="relative z-10 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-secondary-container font-label text-label-sm text-on-surface-variant tabular-nums">
                      {step.num}
                    </span>
                  )}
                  <div className="flex flex-col gap-0.5 pt-0.5">
                    <span className={`font-title text-title-md ${step.done || step.active ? "text-on-surface" : "text-on-surface-variant"}`}>
                      {step.title}
                    </span>
                    <span className="font-body text-body-sm text-on-surface-variant">{step.desc}</span>
                  </div>
                </li>
              ))}
            </ol>

            {timeline.length > 0 && (
              <div className="border-t border-outline-variant pt-4 flex flex-col gap-2">
                <h3 className="font-label text-label-md text-on-surface-variant">
                  Activity Log ({timeline.length})
                </h3>
                {timeline.map((ev, i) => (
                  <div key={i} className="rounded border border-outline-variant bg-surface-container-low px-3 py-2 text-body-sm">
                    <span className="font-mono text-mono-sm font-medium text-on-surface">{ev.status}</span>{" "}
                    <span className="text-on-surface-variant">
                      • {new Date(ev.timestamp).toLocaleString()} • {ev.actor}
                      {ev.note ? ` — ${ev.note}` : ""}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right Column */}
        <div className="col-span-12 lg:col-span-4 flex flex-col gap-gutter-lg min-w-0">
          {/* 1. Office Head Triage & Actions */}
          <section className="rounded-lg border border-outline-variant bg-surface-container-lowest p-4 sm:p-gutter-xl flex flex-col gap-gutter-md">
            <h2 className="font-title text-title-lg text-on-surface">
              Office Head Triage &amp; Actions
            </h2>

            {actionMsg && (
              <p
                className={`rounded border px-3 py-2 font-body text-body-sm ${
                  actionIsError
                    ? "border-error bg-error-container/50 text-on-error-container"
                    : "border-primary bg-primary-container/30 text-on-surface"
                }`}
              >
                {actionMsg}
              </p>
            )}

            <div className="flex flex-col gap-1.5">
              <label htmlFor="assigned-je" className="font-label text-label-md text-on-surface-variant">
                Assigned Junior Engineer
              </label>
              <select
                id="assigned-je"
                value={selectedJeId}
                onChange={(e) => setSelectedJeId(e.target.value)}
                className="w-full rounded border border-outline-variant bg-surface-container-lowest px-3 py-2 font-body text-body-md text-on-surface focus:border-primary focus:outline-none"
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

            <div className="flex flex-col gap-gutter-sm pt-1">
              {issue?.status === "REPORTED" && (
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={handleAcknowledge}
                  className="w-full rounded border border-primary bg-surface-container-lowest px-4 py-2 font-label text-label-lg text-primary hover:bg-primary-container/20 disabled:opacity-50"
                >
                  Acknowledge Issue
                </button>
              )}
              <button
                type="button"
                disabled={busyAction || !selectedJeId}
                onClick={handleAssign}
                className="w-full rounded bg-primary px-4 py-2 font-label text-label-lg text-on-primary hover:opacity-95 disabled:opacity-50"
              >
                {busyAction ? "Updating..." : "Assign / Reassign Field JE"}
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={handleBlockDep}
                className="w-full rounded border border-outline-variant bg-surface-container-lowest px-4 py-2 font-label text-label-lg text-on-surface hover:bg-surface-container-low disabled:opacity-50"
              >
                Mark BLOCKED_DEPENDENCY
              </button>
            </div>
          </section>

          {/* 2. Live JE Tracking Card */}
          <section className="rounded-lg border border-outline-variant bg-surface-container-lowest p-4 sm:p-gutter-xl flex flex-col gap-gutter-md">
            <h2 className="font-title text-title-lg text-on-surface">Live JE Tracking</h2>
            {issue?.assignedJeId ? (
              <div className="flex items-center gap-3">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-container font-label text-label-lg text-on-primary-container">
                  {(issue.assignedJeName || issue.assignedJeId).slice(0, 2).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="font-title text-title-md text-on-surface">
                    {issue.assignedJeName || issue.assignedJeId} ({issue.assignedJeId})
                  </p>
                  <p className="font-body text-body-sm text-on-success-container flex items-center gap-1.5">
                    <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-success" />
                    <span>
                      {detail?.assignedJe?.lastPingAt
                        ? `Last seen ${new Date(detail.assignedJe.lastPingAt).toLocaleTimeString()}`
                        : "Assigned • Live tracking active"}
                    </span>
                  </p>
                </div>
              </div>
            ) : (
              <p className="font-body text-body-sm text-on-surface-variant">
                No Field JE assigned to this issue yet. Add a Field JE under Field Officers and assign above.
              </p>
            )}
          </section>
        </div>
      </main>
    </OfficeStitchLayout>
  );
};
