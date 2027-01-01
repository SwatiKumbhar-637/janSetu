import React, { useCallback, useEffect, useState } from "react";
import L from "leaflet";
import { MapContainer, TileLayer, useMap } from "react-leaflet";
import { useNavigate, useParams } from "react-router-dom";
import { motion } from "motion/react";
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
      html: `<div style="width:32px;height:32px;border-radius:9999px;background:#DC2626;color:#fff;border:2px solid #fff;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 12px rgba(15,23,42,0.28);"><span class="material-symbols-outlined" style="font-size:18px;font-variation-settings:'FILL' 1;">location_on</span></div>`,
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
  const [heroErr, setHeroErr] = useState(false);
  const [beforeThumbErr, setBeforeThumbErr] = useState(false);
  const [afterThumbErr, setAfterThumbErr] = useState(false);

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
      setHeroErr(false);
      setBeforeThumbErr(false);
      setAfterThumbErr(false);
    } catch (err) {
      const parsed = extractApiError(err);
      onApiError(parsed.message, parsed.code, parsed.correlationId);
    } finally {
      setLoading(false);
    }
  }, [semanticId, onApiError]);

  useEffect(() => {
    void loadIssue();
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
  const assignedEntry = findTimeline(
    "WORK_ASSIGNED",
    "WORK_IN_PROGRESS",
    "BLOCKED_DEPENDENCY",
    "ESTIMATE_PENDING",
    "BUDGET_APPROVED"
  );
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
          detail: isClosed ? "Verified & closed" : "Removed permanently from active map",
          done: isClosed,
        },
      ]
    : [];

  const completedSteps = lifecycleSteps.filter((s) => s.done).length;

  return (
    <div className="bg-canvas text-ink min-h-[100dvh] flex flex-col">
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
                aria-label="Copy tracking URL"
                className="w-10 h-10 rounded-full bg-card border border-line flex items-center justify-center text-ink-secondary hover:text-ink mobile-pressable"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  {copiedShare ? "check" : "share"}
                </span>
              </button>

              {issue.status === "RED_FLAGGED" && (
                <div className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-error text-white text-xs font-semibold">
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
            <div className="aspect-[16/10] rounded-2xl bg-subtle border border-line" />
            <div className="h-32 rounded-2xl bg-subtle border border-line" />
            <div className="h-44 rounded-2xl bg-subtle border border-line" />
          </div>
        ) : (
          <>
            {/* Hero Complaint Photo / Video */}
            <div className="relative w-full aspect-[16/10] rounded-2xl overflow-hidden shadow-card border border-line bg-ink">
              {issue.beforeMedia.type === "VIDEO" ? (
                <video
                  src={issue.beforeMedia.url}
                  poster={issue.beforeMedia.thumbnail}
                  controls
                  playsInline
                  className="w-full h-full object-cover"
                />
              ) : !heroErr && issue.beforeMedia.url ? (
                <img
                  src={issue.beforeMedia.url}
                  alt={issue.subcategory}
                  width={800}
                  height={500}
                  onError={() => setHeroErr(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-xs text-ink-dim">
                  <span className="material-symbols-outlined text-[28px]" aria-hidden="true">
                    broken_image
                  </span>
                  <span>Complaint image unavailable</span>
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-ink/85 via-ink/20 to-transparent pointer-events-none" />

              <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5">
                <StatusBadge status={issue.status} />
                <SeverityBadge severity={issue.severity} />
              </div>

              <div className="absolute bottom-3 left-3 right-3">
                <span className="font-mono text-[11px] font-semibold text-civic-soft uppercase tracking-wider tabular-nums">
                  {issue.semanticIssueId} · Reported{" "}
                  {new Date(issue.createdAt).toLocaleDateString()}
                </span>
                <h2 className="font-heading text-lg sm:text-xl font-bold text-white line-clamp-2 leading-tight mt-0.5">
                  {issue.subcategory} — {issue.reportedAddress}
                </h2>
              </div>
            </div>

            {issue.status === "RED_FLAGGED" && (
              <div className="rounded-2xl bg-error p-3.5 text-white shadow-card flex items-center gap-3">
                <span className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    warning
                  </span>
                </span>
                <div className="text-xs leading-snug">
                  <p className="font-semibold">
                    Marked as Suspected Fake by Department — Under Admin Review
                  </p>
                  {issue.redFlag && (
                    <p className="text-rose-100 mt-0.5">
                      {issue.redFlag.flaggedByOfficerName}: {issue.redFlag.explanation}
                    </p>
                  )}
                </div>
              </div>
            )}

            {issue.dlpFlagged && (
              <div className="rounded-2xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-amber-900 text-xs font-medium flex items-center gap-2">
                <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">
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
                className="flex items-center justify-between px-4 py-3 rounded-2xl bg-ink text-white text-xs font-semibold hover:opacity-95 transition-opacity"
              >
                <span>Tier-4 Publicly Escalated on X / Twitter</span>
                <span className="text-civic-soft font-semibold">View Post ↗</span>
              </a>
            )}

            {/* Category & Routed Department Metadata */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-3 py-1.5 rounded-lg bg-card border border-line text-ink text-xs font-medium">
                {CIVIC_CATEGORIES[issue.departmentCode].fullName}
              </span>
              <span className="px-3 py-1.5 rounded-lg bg-civic-soft border border-civic-border text-civic-deep text-xs font-medium">
                {issue.responsibleOffice}
              </span>
              <span className="px-3 py-1.5 rounded-lg bg-subtle border border-line text-ink-secondary text-xs font-mono tabular-nums">
                Target SLA: {issue.aiEstimatedHours}h
              </span>
            </div>

            {/* Location Mini-Map Preview */}
            <div className="w-full rounded-2xl bg-card border border-line shadow-card overflow-hidden flex flex-col">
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
              <div className="p-3.5 sm:p-4 flex items-center justify-between gap-3 border-t border-line">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-subtle border border-line flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-[19px] text-civic" aria-hidden="true">
                      my_location
                    </span>
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="font-mono text-xs font-semibold text-ink truncate tabular-nums">
                      {issue.latitude.toFixed(4)}° N, {issue.longitude.toFixed(4)}° E
                    </span>
                    <span className="text-xs text-ink-muted truncate">
                      {issue.reportedAddress}
                    </span>
                  </div>
                </div>
                <a
                  href={`https://maps.google.com/?q=${issue.latitude},${issue.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                  className="min-h-[38px] px-3 rounded-lg bg-subtle border border-line text-ink text-xs font-semibold shrink-0 flex items-center hover:bg-canvas transition-colors mobile-pressable"
                >
                  Directions
                </a>
              </div>
            </div>

            {/* Community Participation Card with Hairline KPI Strip */}
            <div className="w-full rounded-2xl bg-card border border-line shadow-card p-4 sm:p-5 flex flex-col gap-3.5">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-heading text-base font-semibold text-ink">
                    Community Support
                  </h3>
                  <p className="text-xs text-ink-muted">
                    Higher support prioritizes ward dispatch
                  </p>
                </div>
                <div className="w-10 h-10 rounded-full bg-civic-soft text-civic flex items-center justify-center">
                  <span
                    className="material-symbols-outlined text-[20px]"
                    style={{ fontVariationSettings: "'FILL' 1" }}
                    aria-hidden="true"
                  >
                    groups
                  </span>
                </div>
              </div>

              <motion.button
                type="button"
                disabled={supporting || issue.hasCurrentUserSupported}
                onClick={handleSupport}
                whileTap={issue.hasCurrentUserSupported ? undefined : { scale: 0.97 }}
                transition={{ type: "spring", duration: 0.22, bounce: 0.2 }}
                className={`w-full min-h-[48px] px-4 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition-colors ${
                  issue.hasCurrentUserSupported
                    ? "bg-civic-soft text-civic-deep border border-civic-border"
                    : "bg-civic hover:bg-civic-hover text-white"
                }`}
              >
                <motion.span
                  key={issue.hasCurrentUserSupported ? "supported" : "idle"}
                  initial={issue.hasCurrentUserSupported ? { scale: 0.65, rotate: -14 } : false}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ type: "spring", duration: 0.36, bounce: 0.32 }}
                  className="material-symbols-outlined text-[19px]"
                  aria-hidden="true"
                >
                  thumb_up
                </motion.span>
                <span className="tabular-nums">
                  {issue.hasCurrentUserSupported
                    ? `Supported (+1) · ${issue.supportCount}`
                    : "+1 Support This Issue"}
                </span>
              </motion.button>

              <div className="grid grid-cols-3 divide-x divide-line rounded-xl border border-line bg-canvas overflow-hidden">
                {[
                  { label: "Supporters", val: issue.supportCount },
                  { label: "Evidence Clips", val: issue.evidenceCount },
                  { label: "Consolidated", val: issue.mergedDuplicatesCount },
                ].map((stat) => (
                  <div key={stat.label} className="p-2.5 flex flex-col items-center text-center">
                    <span
                      className={`font-heading text-lg font-semibold tabular-nums ${
                        stat.val === 0 ? "text-ink-dim" : "text-ink"
                      }`}
                    >
                      {stat.val}
                    </span>
                    <span className="text-[11px] font-medium text-ink-muted">{stat.label}</span>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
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
                  className="min-h-[44px] px-3 rounded-xl bg-subtle border border-line text-ink text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-canvas mobile-pressable"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    add_a_photo
                  </span>
                  <span>Add Evidence</span>
                </button>
                <button
                  type="button"
                  onClick={handleShare}
                  className="min-h-[44px] px-3 rounded-xl bg-subtle border border-line text-ink text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-canvas mobile-pressable"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    share
                  </span>
                  <span>{copiedShare ? "Link Copied" : "Share Issue"}</span>
                </button>
              </div>
            </div>

            {/* Vertical 8-Step Resolution Timeline */}
            <div className="w-full rounded-2xl bg-card border border-line shadow-card p-4 sm:p-5 flex flex-col gap-3.5">
              <div className="flex items-center justify-between">
                <h3 className="font-heading text-base font-semibold text-ink">
                  Resolution Timeline
                </h3>
                <span className="px-2.5 py-1 rounded-full bg-subtle border border-line text-ink-secondary font-mono text-[11px] font-medium tabular-nums">
                  Step {completedSteps} / {lifecycleSteps.length}
                </span>
              </div>

              <div className="flex flex-col">
                {lifecycleSteps.map((st, idx) => (
                  <div key={st.label} className="flex gap-3">
                    <div className="flex flex-col items-center">
                      {st.done ? (
                        <div className="w-6 h-6 rounded-full bg-civic text-white flex items-center justify-center shrink-0">
                          <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                            check
                          </span>
                        </div>
                      ) : st.active ? (
                        <div className="w-6 h-6 rounded-full bg-civic-soft border border-civic-border flex items-center justify-center shrink-0">
                          <span className="w-2.5 h-2.5 rounded-full bg-civic" />
                        </div>
                      ) : (
                        <div className="w-6 h-6 rounded-full bg-subtle border border-line text-ink-muted flex items-center justify-center shrink-0 text-[11px] font-mono font-semibold">
                          {idx + 1}
                        </div>
                      )}
                      {idx < lifecycleSteps.length - 1 && (
                        <div
                          className={`w-0.5 h-7 ${
                            st.done ? "bg-civic" : "bg-line"
                          }`}
                        />
                      )}
                    </div>
                    <div className="pb-2 min-w-0">
                      <div
                        className={`text-sm font-semibold ${
                          st.active
                            ? "text-civic-deep"
                            : st.done
                              ? "text-ink"
                              : "text-ink-muted"
                        }`}
                      >
                        {st.label}
                      </div>
                      <div className="text-xs text-ink-muted">{st.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Before / After Resolution Preview Card */}
            <div className="w-full rounded-2xl bg-card border border-line shadow-card p-4 sm:p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[18px] text-civic" aria-hidden="true">
                    compare
                  </span>
                  <span className="font-heading font-semibold text-sm text-ink">
                    Before / After Resolution
                  </span>
                </div>
                <span className="text-[11px] font-medium text-ink-muted">
                  Citizen Verification
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="relative aspect-[4/3] rounded-xl overflow-hidden bg-subtle border border-line">
                  {!beforeThumbErr && issue.beforeMedia.thumbnail ? (
                    <img
                      src={issue.beforeMedia.thumbnail}
                      alt="Before repair"
                      width={320}
                      height={240}
                      onError={() => setBeforeThumbErr(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-ink-dim">
                      <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
                        broken_image
                      </span>
                    </div>
                  )}
                  <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded-md bg-ink/80 text-white text-[11px] font-semibold">
                    Before
                  </span>
                </div>

                {issue.afterMedia ? (
                  <div className="relative aspect-[4/3] rounded-xl overflow-hidden bg-subtle border border-line">
                    {!afterThumbErr && issue.afterMedia.thumbnail ? (
                      <img
                        src={issue.afterMedia.thumbnail}
                        alt="After repair"
                        width={320}
                        height={240}
                        onError={() => setAfterThumbErr(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-ink-dim">
                        <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
                          broken_image
                        </span>
                      </div>
                    )}
                    <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded-md bg-civic/90 text-white text-[11px] font-semibold tabular-nums">
                      After ({issue.afterMedia.geofenceDistanceMeters ?? 1.2}m)
                    </span>
                  </div>
                ) : (
                  <div className="relative aspect-[4/3] rounded-xl overflow-hidden bg-canvas border border-dashed border-line-strong flex flex-col items-center justify-center text-center p-2">
                    <span className="material-symbols-outlined text-[22px] text-ink-dim mb-1" aria-hidden="true">
                      hourglass_empty
                    </span>
                    <span className="text-[11px] font-medium text-ink-muted">
                      Awaiting Repair Photo
                    </span>
                  </div>
                )}
              </div>

              {issue.status === "CLOSED_AI_VERIFIED" && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-emerald-900">
                      <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
                        verified
                      </span>
                      <span className="text-sm font-semibold">
                        AI Verified Fix — 48h Citizen Dispute Window
                      </span>
                    </div>
                    {issue.citizenVotingDeadline && (
                      <span className="text-[11px] font-mono font-semibold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full tabular-nums">
                        Auto-closes {new Date(issue.citizenVotingDeadline).toLocaleString()}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-emerald-900/90 leading-relaxed">
                    All 3 AI verification gates confirmed the repair. Compare the Before &amp;
                    After photos above: approve to finalize closure, or capture a live 30m reopen
                    photo if the issue is still unresolved.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={approvingFix}
                      onClick={handleApproveFix}
                      className="min-h-[44px] rounded-xl bg-tertiary hover:opacity-95 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 px-3 mobile-pressable"
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        thumb_up
                      </span>
                      <span>{approvingFix ? "Finalizing..." : "Approve Fix"}</span>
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
                      className="min-h-[44px] rounded-xl border border-error text-error bg-card hover:bg-error-container/50 text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 px-3 mobile-pressable"
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        photo_camera
                      </span>
                      <span>Disagree (Reopen Photo)</span>
                    </button>
                  </div>
                </div>
              )}

              {issue.status === "PENDING_CITIZEN_VOTE" && (
                <button
                  type="button"
                  onClick={() => navigate(`/vote/${issue.semanticIssueId}`)}
                  className="w-full min-h-[48px] rounded-xl bg-civic hover:bg-civic-hover text-white text-sm font-semibold flex items-center justify-center gap-2 mobile-pressable"
                >
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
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
