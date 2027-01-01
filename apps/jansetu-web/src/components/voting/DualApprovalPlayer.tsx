import React, { useEffect, useRef, useState } from "react";
import type { BallotDetails } from "../../types/api";

interface DualApprovalPlayerProps {
  ballot: BallotDetails;
  isCitizen: boolean;
  isAuthenticated: boolean;
  submitting: boolean;
  onRequireCitizenAuth: () => void;
  onCastVote: (
    vote: "YES_FIXED" | "STILL_BROKEN",
    feedback: string
  ) => Promise<void>;
  onAttachBrokenPhoto?: () => void;
}

export const DualApprovalPlayer: React.FC<DualApprovalPlayerProps> = ({
  ballot,
  isCitizen,
  isAuthenticated,
  submitting,
  onRequireCitizenAuth,
  onCastVote,
  onAttachBrokenPhoto,
}) => {
  const [sliderPct, setSliderPct] = useState(50);
  const [feedback, setFeedback] = useState("");
  const [showStillBrokenPrompt, setShowStillBrokenPrompt] = useState(false);
  const [playingSynced, setPlayingSynced] = useState(false);
  const [beforeImgErr, setBeforeImgErr] = useState(false);
  const [afterImgErr, setAfterImgErr] = useState(false);

  const beforeVidRef = useRef<HTMLVideoElement | null>(null);
  const afterVidRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    setBeforeImgErr(false);
    setAfterImgErr(false);
  }, [ballot.beforeVisual.url, ballot.afterVisual.url]);

  const hasVideo =
    ballot.beforeVisual.mediaType === "VIDEO" ||
    ballot.afterVisual.mediaType === "VIDEO";

  const toggleSyncPlay = () => {
    if (playingSynced) {
      beforeVidRef.current?.pause();
      afterVidRef.current?.pause();
      setPlayingSynced(false);
    } else {
      beforeVidRef.current?.play().catch(() => undefined);
      afterVidRef.current?.play().catch(() => undefined);
      setPlayingSynced(true);
    }
  };

  const approvalPct = ballot.tally.approvalRate;
  const isVotingOpen = ballot.votingActive && ballot.remainingSeconds > 0;

  return (
    <div className="space-y-4">
      {/* Synchronized Before vs. After Comparator */}
      <section className="bg-card rounded-2xl border border-line shadow-card overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-line flex items-center justify-between gap-2">
          <span className="font-heading text-sm font-semibold text-ink">
            Before and After Comparison
          </span>
          {hasVideo && (
            <button
              type="button"
              onClick={toggleSyncPlay}
              className="min-h-[36px] px-3.5 rounded-lg bg-civic hover:bg-civic-hover text-white text-xs font-semibold mobile-pressable"
            >
              {playingSynced ? "Pause Sync" : "Sync Play"}
            </button>
          )}
        </div>

        <div className="relative w-full aspect-[16/10] bg-ink select-none overflow-hidden">
          {ballot.afterVisual.mediaType === "VIDEO" ? (
            <video
              ref={afterVidRef}
              src={ballot.afterVisual.url}
              poster={ballot.afterVisual.thumbnail}
              loop
              muted
              playsInline
              className="absolute inset-0 w-full h-full object-cover"
            />
          ) : ballot.afterVisual.url && !afterImgErr ? (
            <img
              src={ballot.afterVisual.url}
              alt="After repair"
              width={800}
              height={500}
              onError={() => setAfterImgErr(true)}
              className="absolute inset-0 w-full h-full object-cover"
            />
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 text-xs text-ink-dim bg-ink">
              <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
                broken_image
              </span>
              <span>After-repair image unavailable</span>
            </div>
          )}

          <div
            className="absolute inset-0 overflow-hidden"
            style={{ clipPath: `inset(0 ${100 - sliderPct}% 0 0)` }}
          >
            {ballot.beforeVisual.mediaType === "VIDEO" ? (
              <video
                ref={beforeVidRef}
                src={ballot.beforeVisual.url}
                poster={ballot.beforeVisual.thumbnail}
                loop
                muted
                playsInline
                className="w-full h-full object-cover"
              />
            ) : ballot.beforeVisual.url && !beforeImgErr ? (
              <img
                src={ballot.beforeVisual.url}
                alt="Before repair"
                width={800}
                height={500}
                onError={() => setBeforeImgErr(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-xs text-ink-dim bg-slate-950">
                <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
                  broken_image
                </span>
                <span>Before image unavailable</span>
              </div>
            )}
          </div>

          <span className="absolute top-3 left-3 px-2.5 py-1 rounded-md bg-ink/80 backdrop-blur-sm text-white text-[11px] font-semibold tracking-wide uppercase">
            Before
          </span>
          <span className="absolute top-3 right-3 px-2.5 py-1 rounded-md bg-civic/90 backdrop-blur-sm text-white text-[11px] font-semibold tracking-wide uppercase">
            After
          </span>

          <div
            className="absolute top-0 bottom-0 w-0.5 bg-white shadow-lg pointer-events-none"
            style={{ left: `${sliderPct}%` }}
          >
            <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white text-ink shadow-float flex items-center justify-center border border-line-strong text-xs font-bold">
              ↔
            </div>
          </div>

          <input
            type="range"
            min={5}
            max={95}
            value={sliderPct}
            aria-label="Compare before and after repair"
            onChange={(e) => setSliderPct(Number(e.target.value))}
            style={{ touchAction: "pan-y" }}
            className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize"
          />

          <div className="absolute bottom-3 left-3 right-3 pointer-events-none">
            <div className="inline-flex items-center px-3 py-1.5 rounded-lg bg-ink/80 backdrop-blur-md text-white text-xs font-medium tabular-nums">
              Verified {Math.round(ballot.afterVisual.geofenceDistanceMeters)}m from site ·{" "}
              {ballot.afterVisual.submittedBy}
            </div>
          </div>
        </div>

        {ballot.afterVisual.resolutionNotes && (
          <div className="px-4 sm:px-5 py-3.5 bg-canvas text-xs text-ink-secondary border-t border-line">
            <span className="font-semibold text-ink">Officer Note:</span>{" "}
            {ballot.afterVisual.resolutionNotes}
          </div>
        )}
      </section>

      {/* Citizen Verification Tally */}
      <section className="bg-card rounded-2xl border border-line p-4 sm:p-5 shadow-card space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-heading text-base font-semibold text-ink">
              Citizen Verification
            </h3>
            <p className="text-xs text-ink-muted mt-0.5 tabular-nums">
              {ballot.tally.totalVotes} {ballot.tally.totalVotes === 1 ? "vote" : "votes"} cast
            </p>
          </div>
          <span
            className={`font-mono text-xl font-semibold tabular-nums ${
              ballot.tally.totalVotes === 0
                ? "text-ink-dim"
                : approvalPct > 50
                  ? "text-tertiary"
                  : "text-error"
            }`}
          >
            {approvalPct.toFixed(1)}%
          </span>
        </div>

        <div className="relative pt-2 pb-4">
          <div className="w-full h-2.5 rounded-full bg-subtle overflow-hidden">
            <div
              className={`h-full transition-[width] duration-300 ${
                approvalPct > 50 ? "bg-civic" : "bg-error"
              }`}
              style={{
                width: `${Math.min(100, Math.max(0, approvalPct))}%`,
              }}
            />
          </div>
          <div
            className="absolute top-0 bottom-0 flex flex-col items-center pointer-events-none"
            style={{ left: "50%" }}
            title="50% Approval Threshold"
          >
            <div className="w-0.5 h-5 bg-ink" />
            <span className="mt-1 px-1.5 py-0.5 rounded bg-ink text-white font-mono text-[10px] font-semibold tabular-nums">
              50%
            </span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 pt-1 text-[11px] font-medium text-center">
          <div className="p-2.5 rounded-xl bg-canvas text-ink-muted border border-line">
            ≤50%: Reopen Photo Required
          </div>
          <div className="p-2.5 rounded-xl bg-canvas text-ink-muted border border-line">
            &gt;50%: Closed
          </div>
          <div className="p-2.5 rounded-xl bg-canvas text-ink-muted border border-line">
            0 votes at 48h: Auto-closed
          </div>
        </div>
      </section>

      {/* Citizen Ballot Actions */}
      {ballot.hasCurrentUserVoted ? (
        <div className="rounded-2xl bg-civic-soft border border-civic-border p-4 text-xs text-civic-deep space-y-1">
          <p className="font-semibold text-sm">Your vote has been recorded</p>
          <p>
            Choice:{" "}
            <strong>
              {ballot.userVoteChoice === "YES_FIXED"
                ? "Yes, Fixed Properly"
                : "Still Broken"}
            </strong>{" "}
            · Receipt: <span className="font-mono tabular-nums">{ballot.receiptHash}</span>
          </p>
        </div>
      ) : !isVotingOpen ? (
        <div className="rounded-2xl bg-canvas border border-line p-4 text-xs font-medium text-ink-muted">
          The citizen verification voting window for this issue has closed.
        </div>
      ) : isAuthenticated && !isCitizen ? (
        <div className="rounded-2xl bg-tertiary-fixed border border-tertiary/25 p-4 text-xs font-medium text-on-tertiary-fixed">
          Voting is reserved for verified citizens. Department officers cannot vote on their own repairs.
        </div>
      ) : (
        <div className="bg-card rounded-2xl border border-line p-4 sm:p-5 shadow-card space-y-3.5">
          <input
            type="text"
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder="Optional feedback note..."
            className="w-full min-h-[44px] px-3.5 rounded-xl border border-line bg-canvas text-xs text-ink placeholder:text-ink-dim focus:bg-card focus:border-civic focus:outline-none focus:ring-2 focus:ring-civic-soft"
          />

          {showStillBrokenPrompt && onAttachBrokenPhoto && (
            <div className="p-3 rounded-xl bg-error-container border border-error/30 flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-on-error-container">
                Reopening requires a live 30m site photo showing the defect still exists.
              </span>
              <button
                type="button"
                onClick={onAttachBrokenPhoto}
                className="min-h-[36px] px-3 rounded-lg bg-error text-white font-semibold shrink-0 mobile-pressable"
              >
                Upload Reopen Photo
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                if (!isAuthenticated) {
                  onRequireCitizenAuth();
                  return;
                }
                setShowStillBrokenPrompt(true);
                void onCastVote("STILL_BROKEN", feedback);
              }}
              className="min-h-[48px] rounded-xl bg-error hover:bg-red-700 disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center mobile-pressable"
            >
              Still Broken
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                if (!isAuthenticated) {
                  onRequireCitizenAuth();
                  return;
                }
                void onCastVote("YES_FIXED", feedback);
              }}
              className="min-h-[48px] rounded-xl bg-civic hover:bg-civic-hover disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center mobile-pressable"
            >
              Yes, Fixed Properly
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
