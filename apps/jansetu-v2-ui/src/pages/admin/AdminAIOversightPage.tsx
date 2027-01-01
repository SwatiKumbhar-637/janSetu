import { useCallback, useEffect, useState } from "react";
import { V2ApiError, v2ApiClient } from "../../services/v2ApiClient";
import type { AdminAIActionType, AdminAIOversightData } from "../../types/v2Api";
import {
  ActionPill,
  EmptyState,
  FilterToolbar,
  KpiStrip,
  TableSkeleton,
} from "../../components/ui/Primitives";
import { AdminStitchLayout } from "./AdminStitchLayout";

const TYPE_LABEL: Record<AdminAIActionType, string> = {
  AI_FLAG: "AI Flagged",
  SOCIAL_ESCALATION: "Social Escalation",
  AUTO_CLOSE: "Auto-Closed",
  AUTO_ROUTE: "Auto-Routed",
};

const FILTER_TABS: Array<{ id: "ALL" | AdminAIActionType; label: string }> = [
  { id: "ALL", label: "All Actions" },
  { id: "AI_FLAG", label: "Proof Flags" },
  { id: "SOCIAL_ESCALATION", label: "Social Escalations" },
  { id: "AUTO_CLOSE", label: "Auto-Closures" },
  { id: "AUTO_ROUTE", label: "Audit Log" },
];

export function AdminAIOversightPage() {
  const [filter, setFilter] = useState<"ALL" | AdminAIActionType>("ALL");
  const [search, setSearch] = useState("");
  const [data, setData] = useState<AdminAIOversightData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOversight = useCallback(
    async (signal?: AbortSignal) => {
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
    },
    [filter, search]
  );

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
        { label: "AI Monitor" },
      ]}
      statusPill={
        <span className="hidden sm:inline-flex items-center gap-1.5 pl-3 ml-1 border-l border-line text-xs text-ink-muted whitespace-nowrap shrink-0">
          <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
          Autonomous Engine {data?.engineVersion ? `· ${data.engineVersion}` : "· Live"}
        </span>
      }
      headerSearch={{
        placeholder: "Search ticket ID, office...",
        value: search,
        onChange: setSearch,
        widthClass: "w-64",
      }}
    >
      <main className="flex-1 px-4 sm:px-6 py-5 space-y-4 max-w-[1440px] w-full mx-auto">
        {/* Compact Read-Only Oversight Note */}
        <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-card border border-line text-xs text-ink-secondary">
          <div className="flex items-center gap-2 min-w-0">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-success" aria-hidden="true" />
            <span className="truncate">
              Read-only audit stream — flagging, social escalations, and proof verification run autonomously.
            </span>
          </div>
          <span className="hidden sm:inline-flex items-center gap-1 font-mono text-[11px] text-ink-muted shrink-0">
            <span className="material-symbols-outlined" style={{ fontSize: 13 }} aria-hidden="true">
              lock
            </span>
            READ-ONLY
          </span>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-danger-border bg-danger-soft px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-danger-dark"
          >
            <div className="flex items-center gap-2 text-sm">
              <span className="material-symbols-outlined shrink-0" style={{ fontSize: 18 }} aria-hidden="true">
                error
              </span>
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadOversight()}
              className="civic-btn-secondary !py-1 !px-3 !text-xs"
            >
              Retry
            </button>
          </div>
        )}

        {/* 4-Metric Hairline KPI Strip */}
        <KpiStrip
          items={[
            {
              label: "AI Flags Handled (30d)",
              value: loading ? "—" : data?.kpis.flagsHandled30d ?? 0,
              hint: "100% auto",
              tone: "civic",
            },
            {
              label: "Social Escalations Routed",
              value: loading ? "—" : data?.kpis.socialEscalationsRouted ?? 0,
              hint: data?.kpis.avgRoutingLabel,
            },
            {
              label: "Auto-Verified Closures",
              value: loading ? "—" : `${Math.round(data?.kpis.autoVerifiedPct ?? 0)}%`,
              hint: data?.kpis.autoVerifiedDelta,
              tone: "success",
            },
            {
              label: "Human Overrides Needed",
              value: loading ? "—" : data?.kpis.humanOverridesCount ?? 0,
              hint:
                typeof data?.kpis.humanOverridesPct === "number"
                  ? `${data.kpis.humanOverridesPct.toFixed(1)}% rate`
                  : undefined,
              tone: (data?.kpis.humanOverridesCount ?? 0) > 0 ? "warning" : "default",
            },
          ]}
        />

        {/* Single Flattened Filter Toolbar */}
        <FilterToolbar
          activeTab={filter}
          onTabChange={setFilter}
          tabs={FILTER_TABS}
          actions={
            <span className="hidden md:inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted px-2">
              <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
              Live Stream
            </span>
          }
        />

        {/* Live Audit Table */}
        <section className="civic-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[840px] text-left border-collapse">
              <thead>
                <tr className="border-b border-line bg-canvas text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  <th className="px-4 py-2.5">Timestamp</th>
                  <th className="px-4 py-2.5">Action Type</th>
                  <th className="px-4 py-2.5">Target Issue &amp; Office</th>
                  <th className="px-4 py-2.5">Confidence</th>
                  <th className="px-4 py-2.5">Autonomous Action</th>
                  <th className="px-4 py-2.5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-sm">
                {loading ? (
                  <TableSkeleton rows={5} columns={6} />
                ) : rows.length === 0 ? (
                  <tr>
                    <td colSpan={6}>
                      <EmptyState
                        icon="smart_toy"
                        title="No AI audit events"
                        description={
                          search.trim() || filter !== "ALL"
                            ? "No autonomous entries match the current filter."
                            : "Autonomous AI audit actions will stream here in real time."
                        }
                      />
                    </td>
                  </tr>
                ) : (
                  rows.map((row, idx) => (
                    <tr
                      key={row.id || `${row.timestamp}-${row.target}-${idx}`}
                      className="hover:bg-canvas transition-colors duration-150"
                    >
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-ink-muted tabular-nums">
                        {row.timestamp || "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {row.type === "AI_FLAG" ? (
                          <ActionPill tone="critical">{TYPE_LABEL[row.type]}</ActionPill>
                        ) : row.type === "SOCIAL_ESCALATION" ? (
                          <ActionPill tone="ai-flagged">{TYPE_LABEL[row.type]}</ActionPill>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded bg-subtle border border-line text-[11px] font-medium text-ink-secondary">
                            {TYPE_LABEL[row.type]}
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-medium text-ink">
                        {row.target}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="w-8 font-mono text-xs tabular-nums text-ink">
                            {Math.round(row.confidence)}%
                          </span>
                          <div className="h-1.5 w-16 overflow-hidden rounded-full bg-subtle">
                            <div
                              className={`h-full rounded-full ${
                                row.confidence >= 85 ? "bg-success" : "bg-danger"
                              }`}
                              style={{ width: `${Math.min(100, Math.max(0, row.confidence))}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-ink-secondary max-w-md">
                        {row.actionTaken}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        {row.status === "COMPLETED" ? (
                          <span className="text-xs font-medium text-success">Completed</span>
                        ) : (
                          <ActionPill tone="critical">
                            {row.status.replace(/_/g, " ")}
                          </ActionPill>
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
