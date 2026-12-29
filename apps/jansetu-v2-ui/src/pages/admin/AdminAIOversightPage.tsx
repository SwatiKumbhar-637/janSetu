import { useCallback, useEffect, useState } from "react";
import { V2ApiError, v2ApiClient } from "../../services/v2ApiClient";
import type { AdminAIActionType, AdminAIOversightData } from "../../types/v2Api";
import { AdminStitchLayout } from "./AdminStitchLayout";

const TYPE_LABEL: Record<AdminAIActionType, string> = {
  AI_FLAG: "AI FLAG",
  SOCIAL_ESCALATION: "SOCIAL ESCALATION",
  AUTO_CLOSE: "AUTO-CLOSE",
  AUTO_ROUTE: "AUTO-ROUTE",
};

const TYPE_BADGE_CLASS: Record<AdminAIActionType, string> = {
  AI_FLAG: "bg-error-container/70 text-on-error-container",
  SOCIAL_ESCALATION: "bg-primary-fixed text-on-primary-fixed-variant",
  AUTO_CLOSE: "bg-tertiary-fixed text-on-tertiary-fixed",
  AUTO_ROUTE: "bg-secondary-container text-on-secondary-container",
};

const FILTER_TABS: Array<{ id: "ALL" | AdminAIActionType; label: string }> = [
  { id: "ALL", label: "All Autonomous Actions" },
  { id: "AI_FLAG", label: "Proof Flags" },
  { id: "SOCIAL_ESCALATION", label: "Social Media Escalations" },
  { id: "AUTO_CLOSE", label: "Auto-Closures" },
  { id: "AUTO_ROUTE", label: "Audit Log" },
];

export function AdminAIOversightPage() {
  const [filter, setFilter] = useState<"ALL" | AdminAIActionType>("ALL");
  const [search, setSearch] = useState("");
  const [data, setData] = useState<AdminAIOversightData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOversight = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const res = await v2ApiClient.admin.getAIOversight(
        {
          outcome: filter !== "ALL" ? filter : undefined,
          q: search.trim() || undefined,
        },
        signal
      );
      setData(res);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setError(
        err instanceof V2ApiError
          ? err.message
          : "Failed to load Agentic AI oversight stream."
      );
    } finally {
      setLoading(false);
    }
  }, [filter, search]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void loadOversight(controller.signal);
    }, 150);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [loadOversight]);

  const rows = data?.rows ?? [];

  return (
    <AdminStitchLayout
      activeKey="ai-oversight"
      aiLiveBadge
      showStatePill={false}
      breadcrumb={[
        { label: "Admin", to: "/admin/dashboard" },
        { label: "Agentic AI Monitor" },
      ]}
      statusPill={
        <div className="hidden sm:flex items-center gap-2 rounded-full bg-tertiary-fixed/50 border border-tertiary-fixed-dim px-3 py-1 shrink-0">
          <span className="h-1.5 w-1.5 rounded-full bg-tertiary" />
          <span className="font-label-md text-label-md text-on-tertiary-fixed-variant whitespace-nowrap">
            Autonomous Engine {data?.engineVersion ? `• ${data.engineVersion}` : "• Active"}
          </span>
        </div>
      }
      headerSearch={{
        placeholder: "Search ticket ID, office...",
        value: search,
        onChange: setSearch,
        widthClass: "w-64",
      }}
    >
      <main className="flex-1 p-4 sm:p-6 space-y-6 max-w-[1440px] w-full mx-auto">
        {/* Subtle Top Banner */}
        <div className="flex items-center justify-between gap-4 rounded-xl border border-outline-variant bg-surface-container-lowest px-4 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-tertiary" />
            <p className="font-body-md text-body-md text-on-surface-variant">
              All legacy manual admin tasks (flagging, social media escalations, proof verification)
              are now handled autonomously by Agentic AI. This dashboard is read-only oversight.
            </p>
          </div>
          <span className="hidden lg:inline-flex items-center gap-1.5 rounded-full bg-surface-container-low px-2.5 py-1 font-label-mono text-label-mono text-on-surface-variant shrink-0">
            <span className="material-symbols-outlined" style={{ fontSize: 14 }}>
              lock
            </span>
            READ-ONLY
          </span>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-error-container bg-error-container/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-on-error-container"
          >
            <div className="flex items-center gap-2.5 font-body-md text-body-md">
              <span className="material-symbols-outlined shrink-0" style={{ fontSize: 18 }}>
                error
              </span>
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadOversight()}
              className="px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-outline-variant text-on-surface font-label-md text-label-md hover:bg-surface-container-low transition-colors"
            >
              Retry
            </button>
          </div>
        )}

        {/* 4 KPI Cards */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {loading ? (
            Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-outline-variant bg-surface-container-lowest p-5 animate-pulse space-y-3"
              >
                <div className="h-4 w-32 rounded bg-surface-container-high" />
                <div className="h-8 w-20 rounded bg-surface-container-high" />
              </div>
            ))
          ) : (
            <>
              <div className="rounded-xl border border-outline-variant bg-surface-container-lowest p-5">
                <div className="flex items-center justify-between">
                  <span className="font-label-md text-label-md text-on-surface-variant">
                    AI Flags Handled (30d)
                  </span>
                  <span className="material-symbols-outlined text-primary-container" style={{ fontSize: 18 }}>
                    flag
                  </span>
                </div>
                <div className="mt-3 flex items-baseline justify-between gap-2">
                  <span className="font-headline-lg text-headline-lg text-on-surface">
                    {data?.kpis.flagsHandled30d ?? 0}
                  </span>
                  <span className="rounded-full bg-tertiary-fixed/60 px-2 py-0.5 font-label-md text-label-md text-on-tertiary-fixed-variant">
                    100% Auto
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-outline-variant bg-surface-container-lowest p-5">
                <div className="flex items-center justify-between">
                  <span className="font-label-md text-label-md text-on-surface-variant">
                    Social Escalations Routed
                  </span>
                  <span className="material-symbols-outlined text-primary-container" style={{ fontSize: 18 }}>
                    share
                  </span>
                </div>
                <div className="mt-3 flex items-baseline justify-between gap-2">
                  <span className="font-headline-lg text-headline-lg text-on-surface">
                    {data?.kpis.socialEscalationsRouted ?? 0}
                  </span>
                  {data?.kpis.avgRoutingLabel && (
                    <span className="rounded-full bg-primary-fixed px-2 py-0.5 font-label-md text-label-md text-on-primary-fixed-variant">
                      {data.kpis.avgRoutingLabel}
                    </span>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-outline-variant bg-surface-container-lowest p-5">
                <div className="flex items-center justify-between">
                  <span className="font-label-md text-label-md text-on-surface-variant">
                    Auto-Verified Closures
                  </span>
                  <span className="material-symbols-outlined text-tertiary" style={{ fontSize: 18 }}>
                    verified
                  </span>
                </div>
                <div className="mt-3 flex items-baseline justify-between gap-2">
                  <span className="font-headline-lg text-headline-lg text-on-surface">
                    {Math.round(data?.kpis.autoVerifiedPct ?? 0)}%
                  </span>
                  {data?.kpis.autoVerifiedDelta && (
                    <span className="rounded-full bg-tertiary-fixed/60 px-2 py-0.5 font-label-md text-label-md text-on-tertiary-fixed-variant">
                      {data.kpis.autoVerifiedDelta}
                    </span>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-outline-variant bg-surface-container-lowest p-5">
                <div className="flex items-center justify-between">
                  <span className="font-label-md text-label-md text-on-surface-variant">
                    Human Overrides Needed
                  </span>
                  <span className="material-symbols-outlined text-on-surface-variant" style={{ fontSize: 18 }}>
                    supervisor_account
                  </span>
                </div>
                <div className="mt-3 flex items-baseline justify-between gap-2">
                  <span className="font-headline-lg text-headline-lg text-on-surface">
                    {data?.kpis.humanOverridesCount ?? 0}
                    {typeof data?.kpis.humanOverridesPct === "number" && (
                      <span className="font-body-lg text-body-lg text-on-surface-variant ml-1">
                        ({data.kpis.humanOverridesPct.toFixed(1)}%)
                      </span>
                    )}
                  </span>
                  <span className="rounded-full bg-surface-container-low px-2 py-0.5 font-label-md text-label-md text-on-surface-variant">
                    Audit
                  </span>
                </div>
              </div>
            </>
          )}
        </section>

        {/* Filter Tabs + Live Audit Table */}
        <section className="rounded-xl border border-outline-variant bg-surface-container-lowest overflow-hidden">
          {/* Underline Filter Tabs */}
          <div className="flex items-center justify-between border-b border-outline-variant px-4 sm:px-6 pt-3 gap-4">
            <div className="flex items-center gap-4 sm:gap-6 overflow-x-auto max-w-full">
              {FILTER_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`border-b-2 pb-3 font-label-lg text-label-lg transition-colors whitespace-nowrap ${
                    filter === tab.id
                      ? "border-primary-container text-primary-container"
                      : "border-transparent text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="hidden md:flex items-center gap-2 pb-3 font-label-md text-label-md text-on-surface-variant shrink-0">
              <span className="h-2 w-2 rounded-full bg-tertiary" />
              Live Stream
            </div>
          </div>

          {/* Read-Only Live Audit Table */}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-left border-collapse">
              <thead>
                <tr className="border-b border-outline-variant bg-surface-container-low/60">
                  <th className="px-6 py-3 font-label-md text-label-md text-on-surface-variant">
                    Timestamp
                  </th>
                  <th className="px-6 py-3 font-label-md text-label-md text-on-surface-variant">
                    Action Type
                  </th>
                  <th className="px-6 py-3 font-label-md text-label-md text-on-surface-variant">
                    Target Issue &amp; Office
                  </th>
                  <th className="px-6 py-3 font-label-md text-label-md text-on-surface-variant">
                    AI Confidence Score
                  </th>
                  <th className="px-6 py-3 font-label-md text-label-md text-on-surface-variant">
                    Autonomous Action Taken
                  </th>
                  <th className="px-6 py-3 font-label-md text-label-md text-on-surface-variant text-right">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant">
                {loading ? (
                  Array.from({ length: 5 }).map((_, idx) => (
                    <tr key={idx} className="animate-pulse">
                      {Array.from({ length: 6 }).map((__, colIdx) => (
                        <td key={colIdx} className="px-6 py-4">
                          <div className="h-4 rounded bg-surface-container-high w-full max-w-[140px]" />
                        </td>
                      ))}
                    </tr>
                  ))
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-10 text-center font-body-md text-body-md text-on-surface-variant">
                      {search.trim() || filter !== "ALL"
                        ? "No AI audit entries match the current filter."
                        : "No autonomous AI audit events recorded yet."}
                    </td>
                  </tr>
                ) : (
                  rows.map((row, idx) => (
                    <tr
                      key={row.id || `${row.timestamp}-${row.target}-${idx}`}
                      className="hover:bg-surface-container-low/50 transition-colors"
                    >
                      <td className="whitespace-nowrap px-6 py-4 font-label-mono text-label-mono text-on-surface-variant">
                        {row.timestamp || "—"}
                      </td>
                      <td className="whitespace-nowrap px-6 py-4">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-label-mono text-label-mono ${TYPE_BADGE_CLASS[row.type]}`}
                        >
                          {TYPE_LABEL[row.type]}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 font-label-mono text-label-mono text-on-surface">
                        {row.target}
                      </td>
                      <td className="whitespace-nowrap px-6 py-4">
                        <div className="flex items-center gap-2.5">
                          <span className="w-9 font-label-mono text-label-mono text-on-surface">
                            {Math.round(row.confidence)}%
                          </span>
                          <div className="h-1.5 w-20 overflow-hidden rounded-full bg-surface-container-high">
                            <div
                              className={`h-full rounded-full ${
                                row.confidence >= 85 ? "bg-tertiary" : "bg-error"
                              }`}
                              style={{ width: `${Math.min(100, Math.max(0, row.confidence))}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 font-body-md text-body-md text-on-surface">
                        {row.actionTaken}
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-right">
                        {row.status === "COMPLETED" ? (
                          <span className="inline-flex items-center rounded-full bg-tertiary-fixed px-2.5 py-0.5 font-label-md text-label-md text-on-tertiary-fixed">
                            COMPLETED
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-error-container px-2.5 py-0.5 font-label-md text-label-md text-on-error-container">
                            {row.status.replace(/_/g, " ")}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </AdminStitchLayout>
  );
}
