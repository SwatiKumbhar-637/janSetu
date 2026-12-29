import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { DeptStitchLayout } from "./DeptStitchLayout";
import {
  getInitials,
  v2ApiClient,
  V2ApiError,
} from "../../services/v2ApiClient";
import type { DeptEscalationItem, DeptEscalationsData } from "../../types/v2Api";

type FilterTier = "ALL" | "4H_UNACK" | "12H_WARNING" | "24H_BREACH" | "UNCLAIMED";

export const DeptEscalationsPage: React.FC = () => {
  const navigate = useNavigate();
  const [filterTier, setFilterTier] = useState<FilterTier>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [data, setData] = useState<DeptEscalationsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nudgingId, setNudgingId] = useState<string | null>(null);
  const [assigningItem, setAssigningItem] = useState<DeptEscalationItem | null>(null);
  const [selectedOfficeId, setSelectedOfficeId] = useState("");
  const [assignSubmitting, setAssignSubmitting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  };

  const loadEscalations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await v2ApiClient.dept.getEscalations({
        tier: filterTier !== "ALL" ? filterTier : undefined,
        q: searchQuery.trim() || undefined,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof V2ApiError ? err.message : "Failed to load escalations queue.");
    } finally {
      setLoading(false);
    }
  }, [filterTier, searchQuery]);

  useEffect(() => {
    loadEscalations();
  }, [loadEscalations]);

  const handleNudge = async (item: DeptEscalationItem) => {
    setNudgingId(item.id);
    try {
      await v2ApiClient.dept.nudgeEscalation(item.id);
      showToast(`Nudge sent to ${item.officeHeadName || item.officeId || "Office Head"}`);
    } catch (err) {
      showToast(err instanceof V2ApiError ? err.message : "Failed to send nudge.");
    } finally {
      setNudgingId(null);
    }
  };

  const handleConfirmAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assigningItem || !selectedOfficeId) return;
    setAssignSubmitting(true);
    try {
      await v2ApiClient.dept.assignUnclaimedOffice(assigningItem.semanticIssueId, selectedOfficeId);
      showToast(`Assigned ${assigningItem.semanticIssueId} to ${selectedOfficeId}`);
      setAssigningItem(null);
      setSelectedOfficeId("");
      loadEscalations();
    } catch (err) {
      showToast(err instanceof V2ApiError ? err.message : "Failed to assign office.");
    } finally {
      setAssignSubmitting(false);
    }
  };

  const counts = data?.counts || { all: 0, unack4h: 0, warning12h: 0, breach24h: 0, unclaimed: 0 };
  const items = data?.items || [];

  const subHeader = (
    <div className="bg-surface-container-lowest border-b border-outline-variant/70">
      <div className="px-4 sm:px-6 flex items-center gap-4 sm:gap-6 overflow-x-auto">
        {(
          [
            ["ALL", `ALL (${counts.all})`],
            ["4H_UNACK", `4h Unack (${counts.unack4h})`],
            ["12H_WARNING", `12h Warning (${counts.warning12h})`],
            ["24H_BREACH", `24h Breach (${counts.breach24h})`],
            ["UNCLAIMED", `Unclaimed (${counts.unclaimed})`],
          ] as Array<[FilterTier, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilterTier(key)}
            className={`py-2.5 border-b-2 font-label-lg text-label-lg whitespace-nowrap transition-colors ${
              filterTier === key
                ? "border-primary-container text-primary-container font-medium"
                : "border-transparent text-on-surface-variant hover:text-on-surface"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="px-4 sm:px-6 py-2.5 bg-surface-container-low/50 border-t border-outline-variant/40 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {filterTier !== "ALL" && (
            <button
              type="button"
              onClick={() => setFilterTier("ALL")}
              className="font-label-md text-label-md text-primary-container hover:underline px-2 py-1"
            >
              Clear filter
            </button>
          )}
        </div>
        <div className="font-label-md text-label-md text-on-surface-variant tabular-nums">
          Showing {items.length} active escalations
        </div>
      </div>
    </div>
  );

  return (
    <DeptStitchLayout
      activeNav="escalations"
      breadcrumbParent="Department"
      breadcrumbCurrent="Escalations & SLA Alerts"
      escalationsCount={counts.all}
      searchPlaceholder="Search offices, heads, IDs..."
      searchValue={searchQuery}
      onSearchChange={setSearchQuery}
      subHeader={subHeader}
    >
      <main className="flex-1 p-4 sm:p-6 space-y-6 min-w-0">
        {error && (
          <div className="rounded-xl bg-error-container/40 border border-error/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-error font-body-sm text-body-sm">
              <span className="material-symbols-outlined text-[18px]">error</span>
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={loadEscalations}
              className="px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-error/40 text-error font-label-md text-label-md hover:bg-error-container/60"
            >
              Retry
            </button>
          </div>
        )}

        {/* Top Row: 3 KPI Cards */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {loading ? (
            Array.from({ length: 3 }).map((_, idx) => (
              <div
                key={idx}
                className="h-28 rounded-xl bg-surface-container-lowest border border-outline-variant/70 animate-pulse"
              />
            ))
          ) : (
            <>
              <div className="bg-surface-container-lowest border border-outline-variant/70 rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_4px_12px_rgba(15,23,42,0.03)] flex items-start justify-between">
                <div>
                  <div className="font-label-md text-label-md text-on-surface-variant">
                    Critical SLA Breaches
                  </div>
                  <div className="mt-1.5 font-headline-lg text-headline-lg text-on-surface tabular-nums">
                    {data?.kpis.criticalBreaches ?? 0}
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 font-body-sm text-body-sm text-error">
                    <span className="w-1.5 h-1.5 rounded-full bg-error" />
                    <span>
                      {(data?.kpis.criticalBreaches ?? 0) > 0
                        ? "Requires immediate action"
                        : "No breaches"}
                    </span>
                  </div>
                </div>
                <div className="w-9 h-9 rounded-lg bg-error-container/60 text-error flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[20px]">error</span>
                </div>
              </div>

              <div className="bg-surface-container-lowest border border-outline-variant/70 rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_4px_12px_rgba(15,23,42,0.03)] flex items-start justify-between">
                <div>
                  <div className="font-label-md text-label-md text-on-surface-variant">
                    Avg Response
                  </div>
                  <div className="mt-1.5 font-headline-lg text-headline-lg text-on-surface tabular-nums">
                    {data?.kpis.avgResponseLabel || "—"}
                  </div>
                  <div className="mt-1 font-body-sm text-body-sm text-on-surface-variant">
                    {data?.kpis.targetSlaLabel || "Target SLA: < 4h 00m"}
                  </div>
                </div>
                <div className="w-9 h-9 rounded-lg bg-primary-fixed/60 text-primary-container flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[20px]">schedule</span>
                </div>
              </div>

              <div className="bg-surface-container-lowest border border-outline-variant/70 rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_4px_12px_rgba(15,23,42,0.03)] flex items-start justify-between">
                <div>
                  <div className="font-label-md text-label-md text-on-surface-variant">
                    Resolved (30d)
                  </div>
                  <div className="mt-1.5 font-headline-lg text-headline-lg text-on-surface tabular-nums">
                    {data?.kpis.resolved30d ?? 0}
                  </div>
                  <div className="mt-1 font-body-sm text-body-sm text-tertiary">
                    {`${(data?.kpis.withinSlaPct ?? 0).toFixed(1)}% within SLA window`}
                  </div>
                </div>
                <div className="w-9 h-9 rounded-lg bg-tertiary-fixed/60 text-tertiary flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[20px]">check_circle</span>
                </div>
              </div>
            </>
          )}
        </section>

        {/* Escalation Rows */}
        <section className="space-y-5">
          <div className="bg-surface-container-lowest border border-outline-variant/70 rounded-xl overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.04),0_4px_12px_rgba(15,23,42,0.03)]">
            {loading ? (
              <div className="p-5 space-y-3 animate-pulse">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div key={idx} className="h-14 bg-surface-container-low rounded-lg" />
                ))}
              </div>
            ) : items.length === 0 ? (
              <div className="p-10 text-center font-body-md text-body-md text-on-surface-variant">
                No escalations match the selected SLA tier.
              </div>
            ) : (
              <div className="divide-y divide-outline-variant/50">
                {items.map((item) => {
                  const isUnclaimed = item.tier === "UNCLAIMED" || !item.officeId;
                  return (
                    <div
                      key={item.id}
                      className="px-4 py-3.5 flex flex-wrap lg:flex-nowrap items-center justify-between gap-4 hover:bg-surface-container-low/40 transition-colors"
                    >
                      <div className="flex items-start sm:items-center gap-3 sm:gap-4 min-w-0 flex-1 w-full lg:w-auto">
                        <span className="font-label-mono text-label-mono text-on-surface-variant bg-surface-container-low px-2 py-1 rounded border border-outline-variant/60 shrink-0">
                          {item.semanticIssueId}
                        </span>
                        <div className="min-w-0">
                          <div className="font-body-md text-body-md font-medium text-on-surface">
                            {item.title}
                            {item.locationLabel && (
                              <span className="text-on-surface-variant font-normal">
                                {" "}
                                • {item.locationLabel}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 font-body-sm text-body-sm text-on-surface-variant">
                            <span className="px-1.5 py-0.5 rounded bg-surface-container-low font-label-mono text-[11px]">
                              {item.tier}
                            </span>
                            {item.officeId && (
                              <>
                                <span className="font-label-mono text-label-mono">
                                  {item.officeId}
                                </span>
                                <span>•</span>
                                <span>{item.officeName}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 lg:w-56 shrink-0">
                        {isUnclaimed ? (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-error-container/60 text-error font-label-md text-label-md">
                            Unassigned Office
                          </span>
                        ) : (
                          <>
                            <div className="w-7 h-7 rounded-full bg-primary-fixed text-on-primary-fixed font-label-md text-label-md flex items-center justify-center font-semibold shrink-0">
                              {getInitials(item.officeHeadName)}
                            </div>
                            <div className="min-w-0">
                              <div className="font-label-md text-label-md text-on-surface truncate">
                                {item.officeHeadName || "Office Head"}
                              </div>
                              <div className="font-body-sm text-body-sm text-on-surface-variant truncate">
                                {item.officeHeadEmail || ""}
                              </div>
                            </div>
                          </>
                        )}
                      </div>

                      <div className="lg:w-32 shrink-0">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-label-md text-label-md tabular-nums ${
                            item.severity === "CRITICAL" || isUnclaimed
                              ? "bg-error-container/70 text-on-error-container"
                              : "bg-secondary-fixed/80 text-on-secondary-fixed"
                          }`}
                        >
                          <span className="material-symbols-outlined text-[14px]">timer</span>
                          {item.overdueLabel}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {isUnclaimed ? (
                          <button
                            type="button"
                            onClick={() => {
                              setAssigningItem(item);
                              setSelectedOfficeId(data?.availableOffices?.[0]?.officeId || "");
                            }}
                            className="px-3 py-1.5 rounded-lg bg-primary-container text-on-primary font-label-md text-label-md hover:bg-primary transition-colors"
                          >
                            Assign Office
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => navigate(`/dept/offices/${item.officeId}`)}
                              className="px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-outline-variant/80 font-label-md text-label-md text-on-surface hover:bg-surface-container-low transition-colors"
                            >
                              View Office
                            </button>
                            <button
                              type="button"
                              disabled={nudgingId === item.id}
                              onClick={() => handleNudge(item)}
                              className="px-3 py-1.5 rounded-lg bg-primary-container text-on-primary font-label-md text-label-md hover:bg-primary transition-colors disabled:opacity-60"
                            >
                              {nudgingId === item.id ? "Sending..." : "Nudge Head"}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </main>

      {/* Assign Office Modal for Unclaimed Issues */}
      {assigningItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-inverse-surface/40 backdrop-blur-[1px] p-4">
          <form
            onSubmit={handleConfirmAssign}
            className="w-full max-w-md bg-surface-container-lowest border border-outline-variant rounded-xl shadow-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-headline-sm text-headline-sm text-on-surface">
                Assign Unclaimed Issue
              </h2>
              <button
                type="button"
                onClick={() => setAssigningItem(null)}
                className="p-1 rounded-lg text-on-surface-variant hover:bg-surface-container-low"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>
            <p className="font-body-sm text-body-sm text-on-surface-variant">
              Route <span className="font-label-mono text-on-surface">{assigningItem.semanticIssueId}</span>{" "}
              ({assigningItem.title}) to a responsible office:
            </p>
            <div>
              <label className="block font-label-md text-label-md text-on-surface-variant mb-1">
                Target Office
              </label>
              <select
                required
                value={selectedOfficeId}
                onChange={(e) => setSelectedOfficeId(e.target.value)}
                className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg font-body-md text-body-md text-on-surface focus:outline-none focus:border-primary-container"
              >
                <option value="">Select office...</option>
                {(data?.availableOffices || []).map((o) => (
                  <option key={o.officeId} value={o.officeId}>
                    {o.officeId} — {o.officeName}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setAssigningItem(null)}
                className="px-4 py-2 rounded-lg border border-outline-variant font-label-lg text-label-lg text-on-surface"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={assignSubmitting || !selectedOfficeId}
                className="px-4 py-2 rounded-lg bg-primary-container text-on-primary font-label-lg text-label-lg hover:bg-primary disabled:opacity-60"
              >
                {assignSubmitting ? "Assigning..." : "Assign Office"}
              </button>
            </div>
          </form>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-2.5 rounded-lg bg-inverse-surface text-inverse-on-surface font-body-sm text-body-sm shadow-lg">
          <span className="material-symbols-outlined text-[16px] text-tertiary-fixed-dim">
            check_circle
          </span>
          <span>{toast}</span>
        </div>
      )}
    </DeptStitchLayout>
  );
};
