import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { OfficeStitchLayout } from "./OfficeStitchLayout";
import { isApiConfigured } from "../../services/v2ApiClient";
import { officeApi } from "../../services/officeApi";
import {
  Avatar,
  EmptyState,
  FilterToolbar,
  PageHeader,
  TableSkeleton,
} from "../../components/ui/Primitives";

interface LiveOfficerRow {
  employeeId: string;
  fullName: string;
  officialEmail: string;
  designation: string;
  mobileNumber: string;
  assignedScope: string[];
  activeIssuesCount: number;
  aiPassRate: number;
  trackingEnabled: boolean;
}

const PAGE_SIZE = 20;

export const OfficeOfficersPage: React.FC = () => {
  const navigate = useNavigate();
  const [liveItems, setLiveItems] = useState<LiveOfficerRow[] | null>(null);
  const [kpis, setKpis] = useState<{
    total: number;
    onlineTracking: number;
    totalActiveCaseload: number;
  } | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [trackingFilter, setTrackingFilter] = useState<"ALL" | "ON" | "OFF">("ALL");
  const [areaFilter, setAreaFilter] = useState("ALL");
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, trackingFilter, areaFilter]);

  useEffect(() => {
    if (!isApiConfigured()) {
      setLiveItems([]);
      return;
    }
    officeApi
      .listOfficers()
      .then((res) => {
        setLiveItems((res.items || []) as LiveOfficerRow[]);
        setKpis({
          total: res.kpis?.total ?? 0,
          onlineTracking: res.kpis?.onlineTracking ?? 0,
          totalActiveCaseload: res.kpis?.totalActiveCaseload ?? 0,
        });
      })
      .catch(() => {
        setLiveItems([]);
      });
  }, []);

  const allAreas = Array.from(
    new Set((liveItems || []).flatMap((o) => o.assignedScope || []).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  const filteredItems = (liveItems || []).filter((o) => {
    if (trackingFilter === "ON" && !o.trackingEnabled) return false;
    if (trackingFilter === "OFF" && o.trackingEnabled) return false;
    if (areaFilter !== "ALL" && !(o.assignedScope || []).includes(areaFilter)) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return `${o.fullName} ${o.employeeId} ${o.designation} ${o.officialEmail}`
      .toLowerCase()
      .includes(q);
  });

  const onlineCount = (liveItems || []).filter((o) => o.trackingEnabled).length;
  const offlineCount = (liveItems || []).length - onlineCount;
  const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedItems = filteredItems.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  return (
    <OfficeStitchLayout
      activeNav="officers"
      breadcrumbParent="Office Head"
      breadcrumbCurrent="Field Officers"
    >
      <main className="max-w-[1360px] w-full mx-auto px-4 sm:px-6 py-5 space-y-5 min-w-0">
        <PageHeader
          title="Field Officers"
          subtitle="Manage Junior Engineers (FIELD_JE), territory scopes, and live tracking status."
          actions={
            <button
              type="button"
              onClick={() => navigate("/office/officers/new")}
              className="civic-btn-primary"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                add
              </span>
              Add Field JE
            </button>
          }
        />

        {/* 3-Column Hairline KPI Strip */}
        <section
          aria-label="Field Officer Metrics"
          className="civic-card grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-line overflow-hidden"
        >
          <div className="px-4 py-3.5">
            <div className="text-xs font-medium text-ink-muted">Total Field JEs</div>
            <div
              className={`mt-1 font-display text-xl font-semibold tabular-nums ${
                (kpis?.total ?? 0) === 0 ? "text-ink-dim" : "text-ink"
              }`}
            >
              {kpis ? kpis.total : 0}
            </div>
          </div>
          <div className="px-4 py-3.5">
            <div className="text-xs font-medium text-ink-muted">Online / Active Tracking</div>
            <div
              className={`mt-1 font-display text-xl font-semibold tabular-nums ${
                (kpis?.onlineTracking ?? 0) === 0 ? "text-ink-dim" : "text-success"
              }`}
            >
              {kpis ? kpis.onlineTracking : 0}
            </div>
          </div>
          <div className="px-4 py-3.5">
            <div className="text-xs font-medium text-ink-muted">Total Active Caseload</div>
            <div
              className={`mt-1 font-display text-xl font-semibold tabular-nums ${
                (kpis?.totalActiveCaseload ?? 0) === 0 ? "text-ink-dim" : "text-civic"
              }`}
            >
              {kpis ? kpis.totalActiveCaseload : 0}
            </div>
          </div>
        </section>

        {/* Single Flattened Toolbar */}
        <FilterToolbar<"ALL" | "ON" | "OFF">
          tabs={[
            { id: "ALL", label: "All", count: (liveItems || []).length },
            { id: "ON", label: "Online", count: onlineCount },
            { id: "OFF", label: "Offline", count: offlineCount },
          ]}
          activeTab={trackingFilter}
          onTabChange={setTrackingFilter}
          filters={
            <select
              aria-label="Assigned Area"
              value={areaFilter}
              onChange={(e) => setAreaFilter(e.target.value)}
              className="rounded-md border border-line bg-card px-2.5 py-1.5 text-xs text-ink focus:border-civic focus:outline-none focus-visible:ring-2 focus-visible:ring-civic/20"
            >
              <option value="ALL">All Areas</option>
              {allAreas.map((area) => (
                <option key={area} value={area}>
                  {area}
                </option>
              ))}
            </select>
          }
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
                placeholder="Search name, ID, email…"
                aria-label="Search officers"
                className="w-full rounded-md border border-line bg-canvas pl-8 pr-3 py-1.5 text-xs text-ink placeholder:text-ink-dim focus:border-civic focus:bg-card focus:outline-none focus-visible:ring-2 focus-visible:ring-civic/20"
              />
            </div>
          }
        />

        {/* Officers Table */}
        <div className="civic-card overflow-hidden">
          <div className="w-full overflow-x-auto">
            <table className="w-full min-w-[880px] border-collapse text-left">
              <thead>
                <tr className="border-b border-line bg-subtle/60">
                  <th scope="col" className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Officer
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Role &amp; Contact
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Assigned Scope
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Active Issues
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    AI Pass Rate
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Tracking
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {liveItems === null ? (
                  <TableSkeleton rows={5} columns={7} />
                ) : paginatedItems.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-0">
                      <EmptyState
                        icon="engineering"
                        title={
                          liveItems.length === 0
                            ? "No Field JEs added yet"
                            : "No matching Field JEs"
                        }
                        description={
                          liveItems.length === 0
                            ? "Add a Junior Engineer to assign field inspections and track live repairs."
                            : "Try clearing your search or area filter."
                        }
                        action={
                          liveItems.length === 0 ? (
                            <button
                              type="button"
                              onClick={() => navigate("/office/officers/new")}
                              className="civic-btn-primary"
                            >
                              Add Field JE
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setSearchQuery("");
                                setTrackingFilter("ALL");
                                setAreaFilter("ALL");
                              }}
                              className="civic-btn-secondary"
                            >
                              Reset Filters
                            </button>
                          )
                        }
                      />
                    </td>
                  </tr>
                ) : (
                  paginatedItems.map((o) => {
                    const scopes = o.assignedScope || [];
                    const visibleScopes = scopes.slice(0, 3);
                    const overflowCount = Math.max(0, scopes.length - visibleScopes.length);
                    return (
                      <tr
                        key={o.employeeId}
                        className="hover:bg-subtle/50 transition-colors duration-150"
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Avatar name={o.fullName} size="sm" />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-medium text-ink truncate">
                                  {o.fullName}
                                </span>
                                <span className="font-mono text-[11px] text-ink-muted shrink-0">
                                  {o.employeeId}
                                </span>
                              </div>
                              <div className="text-xs text-ink-muted truncate">
                                {o.officialEmail}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-xs font-medium text-ink-secondary">
                            {o.designation}
                          </div>
                          <div className="text-xs font-mono text-ink-muted tabular-nums mt-0.5">
                            {o.mobileNumber || "—"}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {scopes.length === 0 ? (
                            <span className="text-xs text-ink-dim">Unassigned</span>
                          ) : (
                            <div className="flex flex-wrap gap-1">
                              {visibleScopes.map((s) => (
                                <span
                                  key={s}
                                  className="px-2 py-0.5 rounded bg-subtle border border-line text-[11px] font-medium text-ink-secondary"
                                >
                                  {s}
                                </span>
                              ))}
                              {overflowCount > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-subtle text-[11px] font-mono text-ink-muted">
                                  +{overflowCount}
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                          <span
                            className={
                              o.activeIssuesCount > 0
                                ? "font-semibold text-ink"
                                : "text-ink-dim"
                            }
                          >
                            {o.activeIssuesCount}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                          <span
                            className={
                              o.aiPassRate > 0
                                ? "font-medium text-success"
                                : "text-ink-dim"
                            }
                          >
                            {o.aiPassRate > 0 ? `${o.aiPassRate}%` : "—"}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium">
                            <span
                              aria-hidden="true"
                              className={`w-2 h-2 rounded-full ${
                                o.trackingEnabled ? "bg-success" : "bg-ink-dim"
                              }`}
                            />
                            <span className={o.trackingEnabled ? "text-ink" : "text-ink-muted"}>
                              {o.trackingEnabled ? "Online" : "Offline"}
                            </span>
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => navigate(`/office/officers/${o.employeeId}`)}
                            className="civic-btn-secondary !py-1 !px-2.5 !text-xs"
                          >
                            View
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="px-4 py-2.5 border-t border-line bg-subtle/40 flex items-center justify-between text-xs text-ink-muted tabular-nums">
              <span>
                Showing {(safePage - 1) * PAGE_SIZE + 1}–
                {Math.min(safePage * PAGE_SIZE, filteredItems.length)} of {filteredItems.length} officers
              </span>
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
            </div>
          )}
        </div>
      </main>
    </OfficeStitchLayout>
  );
};
