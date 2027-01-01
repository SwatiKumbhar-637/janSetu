import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { fetchActiveMapPins } from "../services/publicApi";
import type { AuthUser, GeoJsonPinFeature, Locale } from "../types/api";
import { StitchHeader } from "../components/common/BrandHeader";

interface NotificationsPageProps {
  locale: Locale;
  onLocaleChange: (loc: Locale) => void;
  user: AuthUser | null;
  onOpenAuth: (reason?: string, tab?: "CITIZEN" | "OFFICER") => void;
}

const PAGE_SIZE = 20;

export const NotificationsPage: React.FC<NotificationsPageProps> = ({
  locale,
  onLocaleChange,
  user,
  onOpenAuth,
}) => {
  const navigate = useNavigate();
  const [filter, setFilter] = useState<"all" | "action" | "updates">("all");
  const [page, setPage] = useState(1);
  const [markedRead, setMarkedRead] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [pins, setPins] = useState<GeoJsonPinFeature[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetchActiveMapPins({
      minLat: 6.0,
      maxLat: 37.5,
      minLng: 68.0,
      maxLng: 98.0,
      zoom: 14,
    })
      .then((res) => {
        if (active) {
          const sorted = [...(res.features || [])].sort((a, b) =>
            String(b.properties.createdAt || "").localeCompare(String(a.properties.createdAt || ""))
          );
          setPins(sorted);
        }
      })
      .catch(() => {
        if (active) setPins([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setPage(1);
  }, [filter]);

  const triggerToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(null), 2400);
  };

  const notifications = pins.map((pin) => {
    const p = pin.properties;
    const isVote = p.status === "PENDING_CITIZEN_VOTE";
    const isReopened = p.status === "REOPENED";
    const isWork =
      p.status === "WORK_ASSIGNED" ||
      p.status === "WORK_IN_PROGRESS" ||
      p.status === "REDIRECTED";
    return {
      id: p.semanticIssueId,
      category: isVote ? ("action" as const) : ("updates" as const),
      statusLabel: isVote
        ? "Action Needed"
        : isReopened
          ? "Reopened"
          : isWork
            ? "In Progress"
            : "Routed",
      dotColor: isVote
        ? "bg-civic"
        : isReopened
          ? "bg-error"
          : isWork
            ? "bg-tertiary"
            : "bg-ink-dim",
      badgeTextColor: isVote
        ? "text-civic"
        : isReopened
          ? "text-error"
          : isWork
            ? "text-tertiary"
            : "text-ink-muted",
      iconBg: isVote
        ? "bg-civic-soft"
        : isReopened
          ? "bg-error-container"
          : isWork
            ? "bg-tertiary-fixed"
            : "bg-subtle",
      iconColor: isVote
        ? "text-civic-deep"
        : isReopened
          ? "text-on-error-container"
          : isWork
            ? "text-on-tertiary-fixed-variant"
            : "text-ink-secondary",
      icon: isVote
        ? "verified"
        : isReopened
          ? "replay"
          : isWork
            ? "engineering"
            : "alt_route",
      time: new Date(p.createdAt).toLocaleDateString(),
      title: isVote
        ? `Resolution Evidence Uploaded for ${p.semanticIssueId}`
        : `${p.subcategory} · ${p.semanticIssueId}`,
      body: isVote
        ? `Verify repair at ${p.reportedAddress} and cast your democratic vote.`
        : `Assigned to ${p.responsibleOffice} (${p.reportedAddress}).`,
      semanticId: p.semanticIssueId,
      isVerifyAction: isVote,
    };
  });

  const actionCount = notifications.filter((n) => n.category === "action").length;
  const visibleCards = notifications.filter((n) =>
    filter === "all" ? true : n.category === filter
  );
  const totalPages = Math.max(1, Math.ceil(visibleCards.length / PAGE_SIZE));
  const pagedCards = visibleCards.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <div className="bg-canvas text-ink min-h-[100dvh] flex flex-col">
      <StitchHeader
        variant="tab"
        title="JanSetu"
        subtitle="Notifications"
        locale={locale}
        onLocaleChange={onLocaleChange}
        user={user}
        onOpenAuth={() => onOpenAuth()}
      />

      <main className="w-full max-w-2xl mx-auto px-4 pt-20 pb-24 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {[
              { id: "all", label: `All (${notifications.length})` },
              { id: "action", label: `Action Needed (${actionCount})` },
              { id: "updates", label: "Updates" },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id as "all" | "action" | "updates")}
                className={`min-h-[36px] px-3.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors mobile-pressable tabular-nums ${
                  filter === f.id
                    ? "bg-ink text-white"
                    : "bg-card border border-line text-ink-secondary hover:text-ink"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              setMarkedRead(true);
              triggerToast("All notifications marked as read");
            }}
            className="flex items-center gap-1 text-civic text-xs font-semibold shrink-0 min-h-[36px] px-2.5 rounded-lg hover:bg-civic-soft/50 mobile-pressable"
          >
            <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
              done_all
            </span>
            <span>Mark read</span>
          </button>
        </div>

        <div className="flex flex-col gap-3">
          {loading ? (
            <div className="space-y-3 animate-pulse">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-24 rounded-2xl bg-subtle border border-line" />
              ))}
            </div>
          ) : pagedCards.length === 0 ? (
            <div className="rounded-2xl bg-card border border-line p-6 text-center space-y-1 shadow-card">
              <p className="text-sm font-semibold text-ink">No notifications yet</p>
              <p className="text-xs text-ink-muted">
                Updates on issues you report or follow will appear here.
              </p>
            </div>
          ) : (
            <>
              {pagedCards.map((card) => (
                <article
                  key={card.id}
                  onClick={() => navigate(`/issue/${card.semanticId}`)}
                  className={`rounded-2xl border p-4 flex gap-3 items-start cursor-pointer transition-colors mobile-pressable ${
                    markedRead
                      ? "bg-canvas border-line"
                      : card.isVerifyAction
                        ? "bg-card border-civic-border shadow-card"
                        : "bg-card border-line shadow-card"
                  }`}
                >
                  <div
                    className={`w-10 h-10 rounded-full ${card.iconBg} flex items-center justify-center shrink-0 mt-0.5`}
                  >
                    <span
                      className={`material-symbols-outlined text-[20px] ${card.iconColor}`}
                      style={
                        card.isVerifyAction
                          ? { fontVariationSettings: "'FILL' 1" }
                          : undefined
                      }
                      aria-hidden="true"
                    >
                      {card.icon}
                    </span>
                  </div>

                  <div className="flex flex-col flex-1 min-w-0 gap-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`w-2 h-2 rounded-full ${card.dotColor} shrink-0`}
                          aria-hidden="true"
                        />
                        <span
                          className={`text-[11px] font-semibold uppercase tracking-wide ${card.badgeTextColor}`}
                        >
                          {card.statusLabel}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-ink-dim shrink-0 tabular-nums">
                        {card.time}
                      </span>
                    </div>

                    <h3 className="font-heading text-sm sm:text-base font-semibold text-ink leading-snug">
                      {card.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-ink-muted">{card.body}</p>

                    {card.isVerifyAction && (
                      <div className="pt-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate(`/vote/${card.semanticId}`);
                          }}
                          className="inline-flex items-center gap-1.5 bg-civic hover:bg-civic-hover text-white min-h-[38px] px-4 rounded-lg text-xs font-semibold transition-colors mobile-pressable"
                        >
                          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                            fact_check
                          </span>
                          <span>Verify Now</span>
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              ))}

              {totalPages > 1 && (
                <div className="flex items-center justify-between pt-2 text-xs text-ink-muted">
                  <span className="tabular-nums">
                    Page {page} of {totalPages}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="min-h-[36px] px-3 rounded-lg bg-card border border-line text-ink font-medium disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="min-h-[36px] px-3 rounded-lg bg-card border border-line text-ink font-medium disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          <div className="mt-2 bg-card border border-line rounded-2xl p-4 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-full bg-civic-soft text-civic flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                check
              </span>
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-sm font-semibold text-ink">
                You&apos;re all caught up
              </span>
              <span className="text-xs text-ink-muted">
                We&apos;ll send SMS &amp; PWA alerts whenever your local civic office updates your tickets.
              </span>
            </div>
          </div>
        </div>
      </main>

      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 bg-ink text-white px-4 py-2 rounded-full shadow-float text-xs font-semibold whitespace-nowrap"
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
};
