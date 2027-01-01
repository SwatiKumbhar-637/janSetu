import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { OfficeStitchLayout } from "./OfficeStitchLayout";
import { downloadCsvFile, isApiConfigured } from "../../services/v2ApiClient";
import { officeApi } from "../../services/officeApi";
import {
  ActionPill,
  EmptyState,
  FilterToolbar,
  PageHeader,
  TableSkeleton,
} from "../../components/ui/Primitives";

interface QueueIssueItem {
  semanticIssueId: string;
  title?: string;
  category: string;
  villageOrCity?: string;
  executionTrack?: string;
  status: string;
  assignedJeId?: string;
  assignedJeName?: string;
  slaDeadlineAt?: string;
  supportersCount?: number;
}

const STATUS_TABS = [
  { key: "ALL", label: "All" },
  { key: "REPORTED", label: "Reported", alert: true },
  { key: "ACKNOWLEDGED", label: "Acknowledged" },
  { key: "WORK_ASSIGNED", label: "Assigned" },
  { key: "BLOCKED_DEPENDENCY", label: "Blocked", alert: true },
  { key: "CLOSED_AI_VERIFIED", label: "AI Closed" },
  { key: "REOPENED", label: "Reopened", alert: true },
] as const;

const PAGE_SIZE = 20;

function formatStatusLabel(status: string): string {
  return status.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

function renderStatusCell(status: string) {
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
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary whitespace-nowrap">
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

export const OfficeIssuesQueuePage: React.FC = () => {
  const navigate = useNavigate();
  const [activeStatus, setActiveStatus] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [items, setItems] = useState<QueueIssueItem[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [activeStatus, searchQuery]);

  useEffect(() => {
    if (!isApiConfigured()) return;
    setLoading(true);
    officeApi
      .listIssues({
        status: activeStatus,
        q: searchQuery || undefined,
      })
      .then((res) => {
        setItems((res.items || []) as QueueIssueItem[]);
        setCounts(res.countsByStatus || {});
      })
      .catch(() => {
        setItems([]);
      })
      .finally(() => setLoading(false));
  }, [activeStatus, searchQuery]);

  const totalCount = counts.ALL ?? items.length;
  const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedItems = items.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const handleExport = () => {
    if (items.length === 0) return;
    downloadCsvFile(
      `office-issues-${activeStatus.toLowerCase()}.csv`,
      ["Issue ID", "Category", "Area", "Track", "Status", "Assigned JE", "SLA Deadline", "Supporters"],
      items.map((item) => [
        item.semanticIssueId,
        item.title || item.category,
        item.villageOrCity || "",
        item.executionTrack || "",
        item.status,
        item.assignedJeName || item.assignedJeId || "Unassigned",
        item.slaDeadlineAt || "",
        item.supportersCount ?? 0,
      ])
    );
  };

  return (
    <OfficeStitchLayout
      activeNav="issues"
      breadcrumbParent="Office Head"
      breadcrumbCurrent="Issues Queue"
    >
      <main className="max-w-[1360px] w-full mx-auto px-4 sm:px-6 py-5 space-y-4 min-w-0">
        <PageHeader
          title="Issues Queue"
          subtitle={`${totalCount.toLocaleString()} total issues across your office jurisdiction.`}
          actions={
            <button
              type="button"
              disabled={items.length === 0}
              onClick={handleExport}
              className="civic-btn-secondary disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                download
              </span>
              Export CSV
            </button>
          }
        />

        {/* Single Flattened Toolbar */}
        <FilterToolbar
          tabs={STATUS_TABS.map((t) => ({
            id: t.key,
            label: t.label,
            count: counts[t.key] ?? 0,
            alert: "alert" in t ? t.alert : false,
          }))}
          activeTab={activeStatus}
          onTabChange={setActiveStatus}
          actions={
            <div className="relative w-full sm:w-64">
              <span
                className="material-symbols-outlined text-[16px] text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              >
                search
              </span>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search ID, title, village…"
                aria-label="Search issues"
                className="w-full rounded-md border border-line bg-canvas pl-8 pr-3 py-1.5 text-xs text-ink placeholder:text-ink-dim focus:border-civic focus:bg-card focus:outline-none focus-visible:ring-2 focus-visible:ring-civic/20"
              />
            </div>
          }
        />

        {/* Issues Data Table */}
        <div className="civic-card overflow-hidden">
          <div className="w-full overflow-x-auto">
            <table className="w-full min-w-[880px] border-collapse text-left">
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
                    Assigned JE
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    SLA
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Support
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {loading ? (
                  <TableSkeleton rows={6} columns={7} />
                ) : paginatedItems.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-0">
                      <EmptyState
                        icon="assignment_turned_in"
                        title="No matching issues"
                        description={
                          searchQuery || activeStatus !== "ALL"
                            ? "Try switching status tabs or clearing your search filter."
                            : "No issues have been reported to this office yet."
                        }
                        action={
                          searchQuery || activeStatus !== "ALL" ? (
                            <button
                              type="button"
                              onClick={() => {
                                setActiveStatus("ALL");
                                setSearchQuery("");
                              }}
                              className="civic-btn-secondary"
                            >
                              Reset Filters
                            </button>
                          ) : undefined
                        }
                      />
                    </td>
                  </tr>
                ) : (
                  paginatedItems.map((item) => {
                    const supporters = item.supportersCount ?? 0;
                    const assignee = item.assignedJeName || item.assignedJeId;
                    return (
                      <tr
                        key={item.semanticIssueId}
                        className="hover:bg-subtle/50 transition-colors duration-150"
                      >
                        <td className="px-4 py-3">
                          <div className="text-sm font-medium text-ink leading-snug">
                            {item.title || item.category}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-muted">
                            <span className="font-mono text-[11px] tabular-nums text-civic">
                              {item.semanticIssueId}
                            </span>
                            <span aria-hidden="true" className="text-ink-dim">•</span>
                            <span>{item.category}</span>
                            {item.villageOrCity && (
                              <>
                                <span aria-hidden="true" className="text-ink-dim">•</span>
                                <span>{item.villageOrCity}</span>
                              </>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="inline-flex items-center px-2 py-0.5 rounded bg-subtle border border-line text-[11px] font-medium text-ink-secondary">
                            {item.executionTrack || "Routine"}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {renderStatusCell(item.status)}
                        </td>
                        <td className="px-4 py-3 text-xs whitespace-nowrap">
                          <span className={assignee ? "text-ink-secondary font-medium" : "text-ink-dim"}>
                            {assignee || "Unassigned"}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-ink-secondary tabular-nums whitespace-nowrap">
                          {item.slaDeadlineAt
                            ? new Date(item.slaDeadlineAt).toLocaleDateString()
                            : "24h"}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                          <span className={supporters > 0 ? "font-medium text-civic" : "text-ink-dim"}>
                            {supporters > 0 ? `+${supporters}` : "0"}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => navigate(`/office/issues/${item.semanticIssueId}`)}
                            className="civic-btn-secondary !py-1 !px-2.5 !text-xs"
                          >
                            Open
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          <div className="px-4 py-2.5 border-t border-line bg-subtle/40 flex flex-wrap items-center justify-between gap-3 text-xs text-ink-muted tabular-nums">
            <span>
              Showing {items.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1}–
              {Math.min(safePage * PAGE_SIZE, items.length)} of {items.length} filtered ({totalCount} total)
            </span>
            {totalPages > 1 && (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="civic-btn-secondary !py-1 !px-2.5 !text-xs disabled:opacity-40"
                >
                  Previous
                </button>
                <span className="px-2 font-mono text-[11px] text-ink-secondary">
                  {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="civic-btn-secondary !py-1 !px-2.5 !text-xs disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        </div>
      </main>
    </OfficeStitchLayout>
  );
};
