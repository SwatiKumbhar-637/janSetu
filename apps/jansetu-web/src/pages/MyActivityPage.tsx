import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { extractApiError } from "../config/apiClient";
import { fetchMyIssues, supportCivicIssue } from "../services/issueApi";
import type { AuthUser, IssueDetail, Locale } from "../types/api";
import { StitchHeader } from "../components/common/BrandHeader";
import { StatusBadge } from "../components/common/StatusBadge";

interface MyActivityPageProps {
  locale: Locale;
  onLocaleChange: (loc: Locale) => void;
  user: AuthUser | null;
  onOpenAuth: (reason?: string, tab?: "CITIZEN" | "OFFICER") => void;
  onApiError: (msg: string, code?: string, corrId?: string) => void;
  refreshSignal: number;
}

interface ActivityCardItem {
  semanticIssueId: string;
  subcategory: string;
  status: IssueDetail["status"];
  reportedAddress: string;
  supportCount: number;
  aiEstimatedHours: number;
  thumbnailUrl: string;
  hasCurrentUserSupported?: boolean;
}

const PAGE_SIZE = 20;

const ActivityThumb: React.FC<{ src: string; alt: string }> = ({ src, alt }) => {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div className="w-20 h-20 rounded-xl shrink-0 bg-subtle border border-line flex items-center justify-center text-ink-dim">
        <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
          image
        </span>
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      width={80}
      height={80}
      onError={() => setFailed(true)}
      className="w-20 h-20 rounded-xl object-cover shrink-0 bg-subtle border border-line"
    />
  );
};

function fromIssueDetail(i: IssueDetail): ActivityCardItem {
  return {
    semanticIssueId: i.semanticIssueId,
    subcategory: i.subcategory,
    status: i.status,
    reportedAddress: i.reportedAddress,
    supportCount: i.supportCount,
    aiEstimatedHours: i.aiEstimatedHours,
    thumbnailUrl: i.beforeMedia?.thumbnail || i.beforeMedia?.url || "",
    hasCurrentUserSupported: i.hasCurrentUserSupported,
  };
}

export const MyActivityPage: React.FC<MyActivityPageProps> = ({
  locale,
  onLocaleChange,
  user,
  onOpenAuth,
  onApiError,
  refreshSignal,
}) => {
  const navigate = useNavigate();
  const [issues, setIssues] = useState<IssueDetail[]>([]);
  const [tab, setTab] = useState<"reports" | "supported" | "resolved">("reports");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const loadActivity = useCallback(async () => {
    if (!user) {
      setIssues([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const mine = await fetchMyIssues();
      setIssues(mine);
    } catch (err) {
      const parsed = extractApiError(err);
      onApiError(parsed.message, parsed.code, parsed.correlationId);
    } finally {
      setLoading(false);
    }
  }, [user, onApiError]);

  useEffect(() => {
    void loadActivity();
  }, [loadActivity, refreshSignal]);

  useEffect(() => {
    setPage(1);
  }, [tab]);

  const activeReportsList = useMemo(
    () =>
      issues
        .filter(
          (i) =>
            i.isReportedByMe !== false &&
            i.status !== "CLOSED" &&
            i.status !== "DISCARDED"
        )
        .map(fromIssueDetail),
    [issues]
  );

  const supportedList = useMemo(
    () =>
      issues
        .filter((i) => i.hasCurrentUserSupported === true)
        .map(fromIssueDetail),
    [issues]
  );

  const verifyReadyList = useMemo(
    () =>
      issues
        .filter((i) => i.status === "PENDING_CITIZEN_VOTE")
        .map(fromIssueDetail),
    [issues]
  );

  const filtered = useMemo(() => {
    if (tab === "supported") return supportedList;
    if (tab === "resolved") return verifyReadyList;
    return activeReportsList;
  }, [tab, activeReportsList, supportedList, verifyReadyList]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const handleSupport = async (
    e: React.MouseEvent,
    semanticId: string
  ) => {
    e.stopPropagation();
    if (!user) {
      onOpenAuth("Verify your +91 mobile number to +1 Support this issue.");
      return;
    }
    try {
      await supportCivicIssue(semanticId);
      await loadActivity();
    } catch (err) {
      const parsed = extractApiError(err);
      onApiError(parsed.message, parsed.code, parsed.correlationId);
    }
  };

  return (
    <div className="bg-canvas text-ink min-h-[100dvh] flex flex-col">
      <StitchHeader
        variant="tab"
        title="JanSetu"
        subtitle="My Activity"
        locale={locale}
        onLocaleChange={onLocaleChange}
        user={user}
        onOpenAuth={() => onOpenAuth()}
      />

      <main className="w-full max-w-2xl mx-auto px-4 pt-20 pb-24 space-y-4">
        {/* Hairline KPI Strip — Click any cell to switch filter */}
        <section
          aria-label="Activity Summary"
          role="tablist"
          className="bg-card rounded-2xl border border-line shadow-card grid grid-cols-3 divide-x divide-line overflow-hidden"
        >
          {(
            [
              {
                id: "reports" as const,
                label: "Active Reports",
                count: activeReportsList.length,
                accent: "text-civic",
              },
              {
                id: "supported" as const,
                label: "Supported",
                count: supportedList.length,
                accent: "text-ink",
              },
              {
                id: "resolved" as const,
                label: "Verify Ready",
                count: verifyReadyList.length,
                accent: "text-tertiary",
              },
            ]
          ).map((item) => {
            const selected = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setTab(item.id)}
                className={`p-3.5 text-left transition-colors relative mobile-pressable ${
                  selected ? "bg-civic-soft/40" : "hover:bg-canvas"
                }`}
              >
                {selected && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-0.5 bg-civic"
                  />
                )}
                <div
                  className={`font-heading text-xl font-semibold tabular-nums leading-tight ${
                    item.count === 0 ? "text-ink-dim" : item.accent
                  }`}
                >
                  {item.count}
                </div>
                <div className="text-[11px] font-medium text-ink-muted mt-0.5 truncate">
                  {item.label}
                </div>
              </button>
            );
          })}
        </section>

        {/* Issue Cards */}
        <section className="flex flex-col gap-3 w-full">
          {!user ? (
            <div className="bg-card rounded-2xl border border-line p-6 text-center shadow-card space-y-3">
              <p className="text-sm font-medium text-ink">
                Sign in to view your reported issues.
              </p>
              <button
                type="button"
                onClick={() => onOpenAuth("Verify your mobile number to view your reported issues.")}
                className="min-h-[44px] px-5 rounded-xl bg-civic hover:bg-civic-hover text-white text-xs font-semibold mobile-pressable"
              >
                Sign In
              </button>
            </div>
          ) : loading ? (
            <div className="space-y-3 animate-pulse">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-28 rounded-2xl bg-subtle border border-line" />
              ))}
            </div>
          ) : paged.length === 0 ? (
            <div className="bg-card rounded-2xl border border-line p-6 text-center text-sm text-ink-muted shadow-card">
              {tab === "reports"
                ? "No active reports found."
                : tab === "supported"
                  ? "No issues with community support yet."
                  : "No issues awaiting citizen verification."}
            </div>
          ) : (
            <>
              {paged.map((issue) => (
                <article
                  key={issue.semanticIssueId}
                  onClick={() => navigate(`/issue/${issue.semanticIssueId}`)}
                  className="bg-card rounded-2xl border border-line p-3.5 sm:p-4 shadow-card flex gap-3.5 items-start cursor-pointer hover:border-line-strong transition-colors mobile-pressable"
                >
                  <ActivityThumb src={issue.thumbnailUrl} alt={issue.subcategory} />
                  <div className="flex flex-col flex-1 min-w-0 gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-medium text-ink-muted tracking-wide truncate tabular-nums">
                        {issue.semanticIssueId}
                      </span>
                      <StatusBadge status={issue.status} compact />
                    </div>

                    <h3 className="font-heading text-sm sm:text-base font-semibold text-ink truncate">
                      {issue.subcategory}
                    </h3>

                    <div className="flex items-center gap-1 text-ink-muted">
                      <span className="material-symbols-outlined text-[15px] shrink-0" aria-hidden="true">
                        location_on
                      </span>
                      <span className="text-xs truncate">{issue.reportedAddress}</span>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        disabled={issue.hasCurrentUserSupported}
                        onClick={(e) => handleSupport(e, issue.semanticIssueId)}
                        className={`inline-flex items-center gap-1.5 min-h-[34px] px-2.5 rounded-lg text-xs font-semibold transition-colors ${
                          issue.hasCurrentUserSupported
                            ? "bg-civic-soft text-civic-deep"
                            : "bg-subtle text-ink-secondary hover:bg-civic-soft hover:text-civic-deep"
                        }`}
                      >
                        <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                          arrow_upward
                        </span>
                        <span className="tabular-nums">
                          {issue.supportCount} supporters
                        </span>
                      </button>

                      {issue.status === "PENDING_CITIZEN_VOTE" ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate(`/vote/${issue.semanticIssueId}`);
                          }}
                          className="min-h-[34px] px-3 rounded-lg bg-civic hover:bg-civic-hover text-white text-xs font-semibold transition-colors mobile-pressable"
                        >
                          Verify &amp; Vote
                        </button>
                      ) : (
                        <span className="text-[11px] font-mono text-ink-muted tabular-nums">
                          SLA {issue.aiEstimatedHours}h
                        </span>
                      )}
                    </div>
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
        </section>
      </main>
    </div>
  );
};
