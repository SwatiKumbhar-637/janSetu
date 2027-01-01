import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { OfficeStitchLayout } from "./OfficeStitchLayout";
import { downloadCsvFile, isApiConfigured } from "../../services/v2ApiClient";
import { officeApi } from "../../services/officeApi";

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
  { key: "REPORTED", label: "Reported" },
  { key: "ACKNOWLEDGED", label: "Acknowledged" },
  { key: "WORK_ASSIGNED", label: "Work Assigned" },
  { key: "BLOCKED_DEPENDENCY", label: "Blocked Dependency" },
  { key: "CLOSED_AI_VERIFIED", label: "AI Closed" },
  { key: "REOPENED", label: "Reopened" },
];

export const OfficeIssuesQueuePage: React.FC = () => {
  const navigate = useNavigate();
  const [activeStatus, setActiveStatus] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [items, setItems] = useState<QueueIssueItem[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(false);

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

  return (
    <OfficeStitchLayout
      activeNav="issues"
      breadcrumbParent="Office Head"
      breadcrumbCurrent="Issues Queue"
    >
      <main className="p-gutter-xl flex flex-col gap-gutter-lg">
        {/* Page Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="font-headline text-headline-lg text-on-surface tabular-nums">
            Issues Queue ({totalCount})
          </h1>
          <div className="flex items-center gap-gutter-md">
            <button
              type="button"
              disabled={items.length === 0}
              onClick={() => {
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
              }}
              className="inline-flex items-center gap-2 rounded border border-outline-variant bg-surface-container-lowest px-4 py-2 font-label text-label-lg text-on-surface hover:bg-surface-container-low disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                download
              </span>
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {/* Horizontal Status Tabs */}
        <div className="border-b border-outline-variant flex items-center gap-6 lg:gap-gutter-xl overflow-x-auto">
          {STATUS_TABS.map((tab) => {
            const isActive = activeStatus === tab.key;
            const count = counts[tab.key] ?? 0;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveStatus(tab.key)}
                className={`border-b-2 pb-3 font-label text-label-lg whitespace-nowrap ${
                  isActive
                    ? "border-primary text-primary"
                    : "border-transparent text-on-surface-variant hover:text-on-surface"
                }`}
              >
                {tab.label} ({count})
              </button>
            );
          })}
        </div>

        {/* Filter Toolbar */}
        <div className="rounded-lg border border-outline-variant bg-surface-container-lowest p-gutter-md flex flex-wrap items-center gap-gutter-md">
          <div className="relative flex-1 min-w-[200px]">
            <span
              className="material-symbols-outlined text-[18px] text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            >
              search
            </span>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search ID, title, village..."
              aria-label="Search issues"
              className="w-full rounded border border-outline-variant bg-surface-container-low pl-9 pr-3 py-1.5 font-body text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:bg-surface-container-lowest focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            />
          </div>
        </div>

        {/* Data Table */}
        <div className="w-full overflow-x-auto rounded-lg border border-outline-variant bg-surface-container-lowest">
          <table className="w-full min-w-[920px] border-collapse text-left">
            <thead className="border-b border-outline-variant bg-surface-container-low">
              <tr>
                <th scope="col" className="px-4 py-3 font-label text-label-md text-on-surface-variant">
                  Issue ID
                </th>
                <th scope="col" className="px-4 py-3 font-label text-label-md text-on-surface-variant">
                  Title &amp; Location
                </th>
                <th scope="col" className="px-4 py-3 font-label text-label-md text-on-surface-variant">
                  Category
                </th>
                <th scope="col" className="px-4 py-3 font-label text-label-md text-on-surface-variant">
                  Track
                </th>
                <th scope="col" className="px-4 py-3 font-label text-label-md text-on-surface-variant">
                  Status
                </th>
                <th scope="col" className="px-4 py-3 font-label text-label-md text-on-surface-variant">
                  Assigned JE
                </th>
                <th scope="col" className="px-4 py-3 font-label text-label-md text-on-surface-variant">
                  SLA
                </th>
                <th scope="col" className="px-4 py-3 font-label text-label-md text-on-surface-variant">
                  Support
                </th>
                <th scope="col" className="px-4 py-3 text-right font-label text-label-md text-on-surface-variant">
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {loading ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center font-body text-body-md text-on-surface-variant">
                    Loading issues...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center font-body text-body-md text-on-surface-variant">
                    No issues found. Seed an office &amp; issues via POST /dev/seed-office.
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr
                    key={item.semanticIssueId}
                    className="hover:bg-surface-container-low transition-colors duration-state-change"
                  >
                    <td className="px-4 py-3 font-mono text-mono-md text-on-surface tabular-nums whitespace-nowrap">
                      {item.semanticIssueId}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-title text-title-md text-on-surface">
                        {item.title || item.category}
                      </div>
                      <div className="font-body text-body-sm text-on-surface-variant">
                        {item.villageOrCity || "—"}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-body text-body-md text-on-surface">
                      {item.category}
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center rounded bg-secondary-container px-2 py-0.5 font-label text-label-sm text-on-secondary-container">
                        {item.executionTrack || "Routine"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center rounded-full bg-primary-container px-2.5 py-0.5 font-label text-label-sm text-on-primary-container">
                        {item.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-body text-body-md text-on-surface-variant whitespace-nowrap">
                      {item.assignedJeName || item.assignedJeId || "Unassigned"}
                    </td>
                    <td className="px-4 py-3 font-body text-body-md text-on-surface tabular-nums whitespace-nowrap">
                      {item.slaDeadlineAt ? new Date(item.slaDeadlineAt).toLocaleDateString() : "24h"}
                    </td>
                    <td className="px-4 py-3 font-label text-label-md text-primary tabular-nums whitespace-nowrap">
                      +{item.supportersCount ?? 1}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => navigate(`/office/issues/${item.semanticIssueId}`)}
                        className="rounded border border-outline-variant bg-surface-container-lowest px-3 py-1 font-label text-label-md text-on-surface hover:bg-surface-container-low"
                      >
                        Open
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Bottom Count Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
          <p className="font-body text-body-sm text-on-surface-variant tabular-nums">
            Showing {items.length} of {totalCount} issues
          </p>
        </div>
      </main>
    </OfficeStitchLayout>
  );
};
