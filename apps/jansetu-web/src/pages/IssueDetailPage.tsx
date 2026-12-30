import React, { useCallback, useEffect, useState } from "react";
import L from "leaflet";
import { MapContainer, TileLayer, useMap } from "react-leaflet";
import { useNavigate, useParams } from "react-router-dom";
import { extractApiError } from "../config/apiClient";
import { CIVIC_CATEGORIES } from "../constants/categories";
import {
  approveAiVerifiedClosure,
  fetchIssueDetails,
  supportCivicIssue,
} from "../services/issueApi";
import type { AuthUser, IssueDetail, Locale } from "../types/api";
import { StitchHeader } from "../components/common/BrandHeader";
import { SeverityBadge, StatusBadge } from "../components/common/StatusBadge";

interface IssueDetailPageProps {
  locale: Locale;
  onLocaleChange: (loc: Locale) => void;
  user: AuthUser | null;
  onOpenAuth: (reason?: string, tab?: "CITIZEN" | "OFFICER") => void;
  onOpenAddEvidence: (
    semanticId: string,
    ctx?: { beforeImageUrl?: string; category?: string; lat?: number; lng?: number }
  ) => void;
  onDataChanged: () => void;
  onApiError: (msg: string, code?: string, corrId?: string) => void;
}

const MiniMapPin: React.FC<{ lat: number; lng: number }> = ({ lat, lng }) => {
  const map = useMap();
  useEffect(() => {
    const icon = L.divIcon({
      html: `<div style="width:32px;height:32px;border-radius:9999px;background:#ba1a1a;color:#fff;border:2px solid #fff;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 12px rgba(0,0,0,0.3);"><span class="material-symbols-outlined" style="font-size:18px;font-variation-settings:'FILL' 1;">location_on</span></div>`,
      className: "jansetu-pin-icon",
      iconSize: [32, 32],
      iconAnchor: [16, 16],
    });
    const m = L.marker([lat, lng], { icon, interactive: false }).addTo(map);
    return () => {
      map.removeLayer(m);
    };
  }, [map, lat, lng]);
  return null;
};

export const IssueDetailPage: React.FC<IssueDetailPageProps> = ({
  locale,
  onLocaleChange,
  user,
  onOpenAuth,
  onOpenAddEvidence,
  onDataChanged,
  onApiError,
}) => {
  const { semanticId = "" } = useParams<{
    semanticId: string;
  }>();
  const navigate = useNavigate();

  const [issue, setIssue] = useState<IssueDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [supporting, setSupporting] = useState(false);
  const [approvingFix, setApprovingFix] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);

  const handleApproveFix = async () => {
    if (!issue) return;
    if (!user) {
      onOpenAuth(
        "Verify your +91 mobile number to approve the AI-verified fix.",
        "CITIZEN"
      );
      return;
    }
    setApprovingFix(true);
    try {
      await approveAiVerifiedClosure(issue.semanticIssueId);
      setIssue((prev) => (prev ? { ...prev, status: "CLOSED" } : prev));
      onDataChanged();
    } catch (err) {
      const parsed = extractApiError(err);
      onApiError(parsed.message, parsed.code, parsed.correlationId);
    } finally {
      setApprovingFix(false);
    }
  };

  const loadIssue = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchIssueDetails(semanticId);
      setIssue(data);
    } catch (err) {
      const parsed = extractApiError(err);
      onApiError(parsed.message, parsed.code, parsed.correlationId);
    } finally {
      setLoading(false);
    }
  }, [semanticId, onApiError]);

  useEffect(() => {
    loadIssue();
  }, [loadIssue]);

  useEffect(() => {
    if (!semanticId) return;
    const timer = window.setInterval(() => {
      fetchIssueDetails(semanticId)
        .then((data) => setIssue(data))
        .catch(() => undefined);
    }, 10000);
    return () => window.clearInterval(timer);
  }, [semanticId]);

  const handleSupport = async () => {
    if (!issue) return;
    if (!user) {
      onOpenAuth("Verify your +91 mobile number to +1 Support this issue.");
      return;
    }
    setSupporting(true);
    try {
      const res = await supportCivicIssue(issue.semanticIssueId);
      setIssue((prev) =>
        prev
          ? {
              ...prev,
              supportCount: res.updatedSupportCount,
              hasCurrentUserSupported: true,
              severity: res.isPriorityBumped ? "CRITICAL" : prev.severity,
            }
          : prev
      );
      onDataChanged();
    } catch (err) {
      const parsed = extractApiError(err);
      onApiError(parsed.message, parsed.code, parsed.correlationId);
    } finally {
      setSupporting(false);
    }
  };

  const handleShare = () => {
    const shareUrl = `${window.location.origin}/issue/${semanticId}`;
    navigator.clipboard?.writeText(shareUrl).catch(() => undefined);
    setCopiedShare(true);
    setTimeout(() => setCopiedShare(false), 1800);
  };

  const statusStr = String(issue?.status || "");
  const timeline = issue?.timeline ?? [];
  const findTimeline = (...statuses: string[]) =>
    [...timeline].reverse().find((t) => statuses.includes(t.status));
  const ackEntry = findTimeline("ACKNOWLEDGED");
  const assignedEntry = findTimeline("WORK_ASSIGNED", "WORK_IN_PROGRESS", "BLOCKED_DEPENDENCY", "ESTIMATE_PENDING", "BUDGET_APPROVED");
  const resolvedEntry = findTimeline("CLOSED_AI_VERIFIED", "PENDING_CITIZEN_VOTE", "CLOSED");

  const isPostReport = Boolean(issue && statusStr !== "REPORTED");
  const isWorkActiveOrDone = Boolean(
    issue &&
      [
        "WORK_ASSIGNED",
        "WORK_IN_PROGRESS",
        "BLOCKED_DEPENDENCY",
        "ESTIMATE_PENDING",
        "BUDGET_APPROVED",
        "REOPENED",
        "CLOSED_AI_VERIFIED",
        "PENDING_CITIZEN_VOTE",
        "CLOSED",
      ].includes(statusStr)
  );
  const isProofSubmitted = Boolean(
    issue &&
      (issue.afterMedia ||
        statusStr === "CLOSED_AI_VERIFIED" ||
        statusStr === "PENDING_CITIZEN_VOTE" ||
        statusStr === "CLOSED")
  );
  const isClosed = Boolean(issue && (statusStr === "CLOSED" || statusStr === "CLOSED_AI_VERIFIED"));

  const lifecycleSteps = issue
    ? [
        {
          label: "Reported",
          detail: `${new Date(issue.createdAt).toLocaleDateString()} · Citizen live camera`,
          done: true,
        },
        {
          label: "AI Analysed",
          detail: `Confidence ${Math.round(issue.aiConfidenceScore * 100)}% · AI Target ${issue.aiEstimatedHours}h`,
          done: true,
        },
        {
          label: `Routed to ${issue.responsibleOffice}`,
          detail: `${issue.hierarchyType} · ${issue.resolutionSource}`,
          done: true,
        },
        {
          label:
            ackEntry || issue.viewedAt || isPostReport
              ? "Acknowledged by Office"
              : "Acknowledged (Pending)",
          detail: ackEntry
            ? `${ackEntry.note || "Acknowledged"} · ${new Date(ackEntry.timestamp).toLocaleString()}`
            : issue.viewedAt || isPostReport
            ? "Office Head reviewed & queued for action"
            : "Awaiting Department / Office Head sign-off",
          done: Boolean(ackEntry || issue.viewedAt || isPostReport),
          active: !ackEntry && !issue.viewedAt && statusStr === "REPORTED",
        },
        {
          label:
            statusStr === "BLOCKED_DEPENDENCY"
              ? "Blocked on Inter-Dept Dependency"
              : statusStr === "ESTIMATE_PENDING"
              ? "Estimate / Tender Pending"
              : statusStr === "BUDGET_APPROVED"
              ? "Budget Approved · Work Ready"
              : statusStr === "REOPENED"
              ? "Reopened by Citizen"
              : "Work Assigned / In Progress",
          detail: assignedEntry
            ? `${assignedEntry.note || assignedEntry.status} · ${new Date(assignedEntry.timestamp).toLocaleString()}`
            : issue.delegatedToName
            ? `Delegated to ${issue.delegatedToName}`
            : "Pending JE assignment",
          done:
            statusStr === "WORK_IN_PROGRESS" ||
            statusStr === "BUDGET_APPROVED" ||
            statusStr === "CLOSED_AI_VERIFIED" ||
            statusStr === "PENDING_CITIZEN_VOTE" ||
            statusStr === "CLOSED",
          active:
            statusStr === "WORK_ASSIGNED" ||
            statusStr === "WORK_IN_PROGRESS" ||
            statusStr === "BLOCKED_DEPENDENCY" ||
            statusStr === "ESTIMATE_PENDING" ||
            statusStr === "REOPENED",
        },
        {
          label: "Resolution Submitted",
          detail: resolvedEntry
            ? `${resolvedEntry.note || "After-repair proof verified"} · ${new Date(resolvedEntry.timestamp).toLocaleString()}`
            : issue.afterMedia
            ? `Geofenced ${issue.afterMedia.geofenceDistanceMeters ?? 1.2}m proof uploaded`
            : "Awaiting ≤30m geofenced After media",
          done: isProofSubmitted,
          active: isWorkActiveOrDone && !isProofSubmitted,
        },
        {
          label:
            statusStr === "CLOSED_AI_VERIFIED"
              ? "AI Verified · 48h Citizen Dispute Window"
              : "Citizen Verification (>50% Vote)",
          detail: issue.voting
            ? `${issue.voting.currentApprovalRate}% approval (${issue.voting.votesYes} Yes / ${issue.voting.votesNo} No)`
            : statusStr === "CLOSED_AI_VERIFIED"
            ? "Approve or Dispute with live photo within 48h"
            : "48h Democratic ballot opens after repair",
          done: statusStr === "CLOSED",
          active:
            statusStr === "PENDING_CITIZEN_VOTE" ||
            statusStr === "CLOSED_AI_VERIFIED",
        },
        {
          label: "Resolved & Closed",
          detail: isClosed
            ? "Verified & closed"
            : "Removed permanently from active map",
          done: isClosed,
        },
      ]
    : [];

  const completedSteps = lifecycleSteps.filter((s) => s.done).length;

  return (
    <div className="bg-surface text-on-surface min-h-screen flex flex-col">
      {/* Stitch Stack Header (matching issue_details.jpg & officer_red_flag_workflow.png) */}
      <StitchHeader
        variant="stack"
        title="Issue Details"
        locale={locale}
        onLocaleChange={onLocaleChange}
        user={user}
        onBack={() => navigate("/")}
        onOpenAuth={() => onOpenAuth()}
        rightSlot={
          issue && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleShare}
                title="Copy tracking URL"
                className="w-8 h-8 rounded-full bg-surface-container-lowest border border-outline-variant/50 flex items-center justify-center text-on-surface-variant hover:text-primary"
              >
                <span className="material-symbols-outlined text-[17px]">
                  {copiedShare ? "check" : "share"}
                </span>
              </button>

              {issue.status === "RED_FLAGGED" && (
                <div className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-fraud-crimson text-white shadow-sm text-xs font-bold animate-pulse">
                  <span>🚩</span>
                  <span>Flagged</span>
                </div>
              )}
            </div>
          )
        }
      />

      <main className="w-full max-w-2xl mx-auto px-4 pt-20 pb-28 space-y-4">
        {loading || !issue ? (
          <div className="space-y-4 animate-pulse">
            <div className="h-56 rounded-xl bg-surface-container" />
            <div className="h-32 rounded-xl bg-surface-container" />
            <div className="h-44 rounded-xl bg-surface-container" />
          </div>
        ) : (
          <>
            {/* Top Complaint Photograph / Video & Status Overlay (Stitch issue_details.jpg) */}
            <div className="relative w-full h-56 sm:h-64 rounded-xl overflow-hidden shadow-md bg-surface-container">
              {issue.beforeMedia.type === "VIDEO" ? (
                <video
                  src={issue.beforeMedia.url}
                  poster={issue.beforeMedia.thumbnail}
                  controls
                  className="w-full h-full object-cover"
                />
              ) : (
                <img
                  src={issue.beforeMedia.url}
                  alt={issue.subcategory}
                  className="w-full h-full object-cover"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-primary/85 via-primary/20 to-transparent pointer-events-none" />

              <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5">
                <StatusBadge status={issue.status} />
                <SeverityBadge severity={issue.severity} />
              </div>

              <div className="absolute bottom-3 left-3 right-3">
                <span className="font-mono text-[11px] font-semibold text-primary-fixed uppercase tracking-wider">
                  {issue.semanticIssueId} · Reported{" "}
                  {new Date(issue.createdAt).toLocaleDateString()}
                </span>
                <h2 className="font-heading text-xl font-bold text-on-primary line-clamp-2 leading-tight mt-0.5">
                  {issue.subcategory} — {issue.reportedAddress}
                </h2>
              </div>
            </div>

            {/* State B Crimson Red Flag Banner (Stitch officer_red_flag_workflow.png) */}
            {issue.status === "RED_FLAGGED" && (
              <div className="rounded-xl bg-gradient-to-r from-fraud-crimson to-fraud-crimson-dark p-3.5 text-white shadow-sm flex items-center gap-3">
                <span className="w-7 h-7 rounded-full bg-white/20 flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[18px]">
                    warning
                  </span>
                </span>
                <div className="text-xs leading-snug">
                  <p className="font-bold">
                    🚩 Marked as Suspected Fake by Department — Under Admin Review
                  </p>
                  {issue.redFlag && (
                    <p className="text-rose-100 mt-0.5">
                      {issue.redFlag.flaggedByOfficerName}: {issue.redFlag.explanation}
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* DLP Recurrence & Tier-4 X Escalation Badges */}
            {issue.dlpFlagged && (
              <div className="rounded-xl bg-tertiary-fixed px-3.5 py-2.5 text-on-tertiary-fixed text-xs font-semibold flex items-center gap-2">
                <span className="material-symbols-outlined text-[18px]">
                  replay
                </span>
                <span>
                  Reopened Recurring Defect (Previous repair{" "}
                  <strong className="font-mono">{issue.previousClosedId}</strong> — DLP Flagged)
                </span>
              </div>
            )}

            {issue.socialMediaPostUrl && (
              <a
                href={issue.socialMediaPostUrl}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container transition-colors"
              >
                <span>Tier-4 Publicly Escalated on X / Twitter</span>
                <span className="text-primary-fixed font-bold">View Post</span>
              </a>
            )}

            {/* Category & Routed Department Tags */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-3 py-1.5 rounded-lg bg-surface-container-high text-on-surface text-xs font-semibold">
                {CIVIC_CATEGORIES[issue.departmentCode].fullName}
              </span>

              <span className="px-3 py-1.5 rounded-lg bg-secondary-container text-on-secondary-container text-xs font-semibold">
                {issue.responsibleOffice}
              </span>

              <span className="px-3 py-1.5 rounded-lg bg-tertiary-fixed text-on-tertiary-fixed text-xs font-semibold">
                Target SLA: {issue.aiEstimatedHours} Hours
              </span>
            </div>

            {/* Location Mini-Map Preview Card (Exact Stitch layout) */}
            <div className="w-full rounded-xl bg-surface-container-lowest shadow-card overflow-hidden flex flex-col">
              <div className="w-full h-36 relative">
                <MapContainer
                  center={[issue.latitude, issue.longitude]}
                  zoom={16}
                  zoomControl={false}
                  dragging={false}
                  scrollWheelZoom={false}
                  className="w-full h-full"
                >
                  <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                  <MiniMapPin lat={issue.latitude} lng={issue.longitude} />
                </MapContainer>
              </div>
              <div className="p-4 flex items-center justify-between gap-3 bg-surface-container-lowest">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-surface-container-low flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-[20px] text-primary">
                      my_location
                    </span>
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="font-mono text-xs font-semibold text-on-surface truncate tabular-nums">
                      {issue.latitude.toFixed(4)}° N,{" "}
                      {issue.longitude.toFixed(4)}° E
                    </span>
                    <span className="text-xs text-on-surface-variant truncate">
                      {issue.reportedAddress}
                    </span>
                  </div>
                </div>
                <a
                  href={`https://maps.google.com/?q=${issue.latitude},${issue.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-2 rounded-lg bg-surface-container-low text-primary text-xs font-semibold shrink-0 hover:bg-surface-container transition-colors"
                >
                  Directions
                </a>
              </div>
            </div>

            {/* Prominent Community Participation Card (Exact Stitch layout) */}
            <div className="w-full rounded-xl bg-surface-container-lowest shadow-md p-4 flex flex-col gap-3.5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-heading text-base font-semibold text-on-surface">
                    Community Support
                  </h3>
                  <p className="text-xs text-on-surface-variant">
                    Higher support prioritizes ward dispatch
                  </p>
                </div>
                <div className="w-10 h-10 rounded-full bg-secondary-container text-on-secondary-container flex items-center justify-center">
                  <span
                    className="material-symbols-outlined text-[20px]"
                    style={{ fontVariationSettings: "'FILL' 1" }}
                  >
                    groups
                  </span>
                </div>
              </div>

              <button
                type="button"
                disabled={supporting || issue.hasCurrentUserSupported}
                onClick={handleSupport}
                className={`w-full min-h-[48px] px-4 py-3 rounded-lg font-semibold text-sm shadow-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-all ${
                  issue.hasCurrentUserSupported
                    ? "bg-secondary-container text-on-secondary-container"
                    : "bg-secondary text-on-secondary hover:bg-on-secondary-fixed-variant"
                }`}
              >
                <span className="material-symbols-outlined text-[20px]">
                  thumb_up
                </span>
                <span>
                  {issue.hasCurrentUserSupported
                    ? `Supported (+1) • ${issue.supportCount}`
                    : "+1 Support This Issue"}
                </span>
              </button>

              <div className="grid grid-cols-3 gap-2">
                <div className="p-2.5 rounded-lg bg-surface-container-low flex flex-col items-center text-center">
                  <span className="font-heading text-lg font-bold text-primary tabular-nums">
                    {issue.supportCount}
                  </span>
                  <span className="text-[11px] font-medium text-on-surface-variant">
                    Unique Supporters
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-surface-container-low flex flex-col items-center text-center">
                  <span className="font-heading text-lg font-bold text-primary tabular-nums">
                    {issue.evidenceCount}
                  </span>
                  <span className="text-[11px] font-medium text-on-surface-variant">
                    Evidence Clips
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-surface-container-low flex flex-col items-center text-center">
                  <span className="font-heading text-lg font-bold text-primary tabular-nums">
                    {issue.mergedDuplicatesCount}
                  </span>
                  <span className="text-[11px] font-medium text-on-surface-variant">
                    Consolidated
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (!user) {
                      onOpenAuth(
                        "Verify your +91 mobile number to attach live camera evidence."
                      );
                      return;
                    }
                    onOpenAddEvidence(issue.semanticIssueId);
                  }}
                  className="min-h-[44px] px-2 rounded-lg bg-surface-container-low text-primary text-xs font-semibold flex items-center justify-center gap-1 hover:bg-surface-container"
                >
                  <span className="material-symbols-outlined text-[16px]">
                    add_a_photo
                  </span>
                  <span>Evidence</span>
                </button>
                <button
                  type="button"
                  onClick={handleShare}
                  className="min-h-[44px] px-2 rounded-lg bg-surface-container-low text-primary text-xs font-semibold flex items-center justify-center gap-1 hover:bg-surface-container"
                >
                  <span className="material-symbols-outlined text-[16px]">
                    share
                  </span>
                  <span>{copiedShare ? "Copied" : "Share"}</span>
                </button>
              </div>
            </div>

            {/* Vertical 8-Step Resolution Timeline (Exact Stitch layout, Zero Citizen PII) */}
            <div className="w-full rounded-xl bg-surface-container-lowest shadow-sm p-4 flex flex-col gap-3.5">
              <div className="flex items-center justify-between">
                <h3 className="font-heading text-base font-semibold text-on-surface">
                  Resolution Timeline
                </h3>
                <span className="px-2.5 py-1 rounded-full bg-surface-container-low text-on-surface-variant text-[11px] font-semibold">
                  Step {completedSteps} of {lifecycleSteps.length}
                </span>
              </div>

              <div className="flex flex-col">
                {lifecycleSteps.map((st, idx) => (
                  <div key={st.label} className="flex gap-3">
                    <div className="flex flex-col items-center">
                      {st.done ? (
                        <div className="w-6 h-6 rounded-full bg-secondary text-on-secondary flex items-center justify-center shrink-0">
                          <span className="material-symbols-outlined text-[14px]">
                            check
                          </span>
                        </div>
                      ) : st.active ? (
                        <div className="w-6 h-6 rounded-full bg-tertiary-fixed text-on-tertiary-fixed flex items-center justify-center shrink-0">
                          <span className="w-2.5 h-2.5 rounded-full bg-on-tertiary-fixed animate-pulse" />
                        </div>
                      ) : (
                        <div className="w-6 h-6 rounded-full bg-surface-container text-on-surface-variant flex items-center justify-center shrink-0 text-[11px] font-semibold">
                          {idx + 1}
                        </div>
                      )}
                      {idx < lifecycleSteps.length - 1 && (
                        <div
                          className={`w-0.5 h-7 ${
                            st.done ? "bg-secondary" : "bg-surface-container-high"
                          }`}
                        />
                      )}
                    </div>
                    <div className="pb-2 min-w-0">
                      <div
                        className={`text-sm font-semibold ${
                          st.active
                            ? "text-on-tertiary-fixed"
                            : st.done
                            ? "text-on-surface"
                            : "text-on-surface-variant"
                        }`}
                      >
                        {st.label}
                      </div>
                      <div className="text-xs text-on-surface-variant">
                        {st.detail}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Compact Before / After Resolution Preview Card (Exact Stitch issue_details_with_flag + Vote CTA) */}
            <div className="w-full rounded-xl bg-surface-container-low p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[18px] text-secondary">
                    compare
                  </span>
                  <span className="font-semibold text-sm text-on-surface">
                    Before / After Resolution
                  </span>
                </div>
                <span className="text-[11px] font-medium text-on-surface-variant">
                  Citizen Verification
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="relative h-28 rounded-lg overflow-hidden bg-surface-container">
                  <img
                    src={issue.beforeMedia.thumbnail}
                    alt="Before repair"
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded bg-primary/80 text-on-primary text-[11px] font-semibold">
                    Before
                  </span>
                </div>

                {issue.afterMedia ? (
                  <div className="relative h-28 rounded-lg overflow-hidden bg-surface-container">
                    <img
                      src={issue.afterMedia.thumbnail}
                      alt="After repair"
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded bg-secondary/90 text-on-secondary text-[11px] font-semibold">
                      After ({issue.afterMedia.geofenceDistanceMeters ?? 1.2}m)
                    </span>
                  </div>
                ) : (
                  <div className="relative h-28 rounded-lg overflow-hidden bg-surface-container flex flex-col items-center justify-center text-center p-2">
                    <span className="material-symbols-outlined text-[24px] text-on-surface-variant mb-1">
                      hourglass_empty
                    </span>
                    <span className="text-[11px] font-medium text-on-surface-variant">
                      Awaiting Repair Photo
                    </span>
                  </div>
                )}
              </div>

              {issue.status === "CLOSED_AI_VERIFIED" && (
                <div className="rounded-xl border border-emerald-300 bg-emerald-50/70 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-emerald-900">
                      <span className="material-symbols-outlined text-[20px]">
                        verified
                      </span>
                      <span className="text-sm font-bold">
                        AI Verified Fix — 48h Citizen Dispute Window
                      </span>
                    </div>
                    {issue.citizenVotingDeadline && (
                      <span className="text-[11px] font-mono font-semibold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full">
                        Auto-closes{" "}
                        {new Date(issue.citizenVotingDeadline).toLocaleString()}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-emerald-900/90 leading-relaxed">
                    All 3 AI verification gates confirmed the repair. Compare the
                    Before &amp; After photos above: approve to finalize closure,
                    or capture a live 30m reopen photo if the issue is still
                    unresolved.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={approvingFix}
                      onClick={handleApproveFix}
                      className="min-h-[44px] rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 shadow-sm px-3"
                    >
                      <span className="material-symbols-outlined text-[18px]">
                        thumb_up
                      </span>
                      <span>
                        {approvingFix ? "Finalizing..." : "Approve Fix"}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenAddEvidence(issue.semanticIssueId, {
                          beforeImageUrl: issue.beforeMedia.url,
                          category: issue.category,
                          lat: issue.latitude,
                          lng: issue.longitude,
                        })
                      }
                      className="min-h-[44px] rounded-lg border border-error text-error bg-white hover:bg-error-container/30 text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 px-3"
                    >
                      <span className="material-symbols-outlined text-[18px]">
                        photo_camera
                      </span>
                      <span>Disagree (Upload Live Reopen Photo)</span>
                    </button>
                  </div>
                </div>
              )}

              {issue.status === "PENDING_CITIZEN_VOTE" && (
                <button
                  type="button"
                  onClick={() => navigate(`/vote/${issue.semanticIssueId}`)}
                  className="w-full min-h-[48px] rounded-lg bg-secondary hover:bg-on-secondary-fixed-variant text-on-secondary text-sm font-bold flex items-center justify-center gap-2 shadow-sm"
                >
                  <span className="material-symbols-outlined text-[20px]">
                    how_to_vote
                  </span>
                  <span>Verify Repair &amp; Vote Now</span>
                </button>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
};
