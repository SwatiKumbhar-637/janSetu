import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { OfficeStitchLayout } from "./OfficeStitchLayout";
import { isApiConfigured } from "../../services/v2ApiClient";
import { officeApi } from "../../services/officeApi";
import {
  ActionPill,
  EmptyState,
  FilterToolbar,
  KpiStrip,
  PageHeader,
  ToastBanner,
} from "../../components/ui/Primitives";

interface DepCard {
  linkedTicketId: string;
  parentIssueId: string;
  requesterOfficeId: string;
  blockingOfficeId: string;
  blockerReason: string;
  slaPausedAt: string;
  depSlaDeadline: string;
  status: string;
}

export const OfficeTransfersPage: React.FC = () => {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<"WAITING" | "BLOCKING">("WAITING");
  const [waitingList, setWaitingList] = useState<DepCard[]>([]);
  const [blockingList, setBlockingList] = useState<DepCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [clearingId, setClearingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);

  const showToast = (msg: string) => {
    setNotice(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setNotice(null), 3200);
  };

  useEffect(() => {
    if (!isApiConfigured()) {
      setLoading(false);
      return;
    }
    setLoading(true);
    officeApi
      .listTransfersAndDependencies()
      .then((res) => {
        setWaitingList((res.blockedDependencies || []) as DepCard[]);
        setBlockingList((res.blockingOthers || []) as DepCard[]);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleClearBlocker = async (item: DepCard) => {
    setClearingId(item.linkedTicketId);
    try {
      if (isApiConfigured()) {
        await officeApi.unblockDependency(item.parentIssueId, {
          linkedTicketId: item.linkedTicketId,
          remarks: "Cleared by blocking office",
        });
      }
      setBlockingList((prev) => prev.filter((x) => x.linkedTicketId !== item.linkedTicketId));
      showToast(`Marked ${item.linkedTicketId} cleared and resumed parent SLA.`);
    } finally {
      setClearingId(null);
    }
  };

  return (
    <OfficeStitchLayout
      activeNav="transfers"
      breadcrumbParent="Office Head"
      breadcrumbCurrent="Blocked Dependencies"
      transfersLabel="Blocked Dependencies"
      transfersIcon="block"
    >
      <main className="p-4 sm:p-6 max-w-[1280px] w-full mx-auto space-y-5">
        <PageHeader
          title="Blocked Dependencies"
          subtitle="Track issues paused on another department and clear requests where other offices are waiting on you."
        />

        <KpiStrip
          className="lg:grid-cols-3"
          items={[
            {
              label: "Paused (Waiting on Others)",
              value: waitingList.length,
              tone: waitingList.length > 0 ? "civic" : "default",
            },
            {
              label: "Blocking Other Depts",
              value: blockingList.length,
              tone: blockingList.length > 0 ? "warning" : "default",
              hint: blockingList.length > 0 ? "Action required" : undefined,
            },
            {
              label: "Dependency SLA Window",
              value: "48h",
              hint: "Standard inter-dept turnaround",
            },
          ]}
        />

        <FilterToolbar<"WAITING" | "BLOCKING">
          activeTab={activeTab}
          onTabChange={setActiveTab}
          tabs={[
            { id: "WAITING", label: "Waiting on Others", count: waitingList.length },
            {
              id: "BLOCKING",
              label: "Blocking Others",
              count: blockingList.length,
              alert: blockingList.length > 0,
            },
          ]}
        />

        {loading ? (
          <div className="space-y-3 animate-pulse">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="civic-card p-5 h-24 bg-card" />
            ))}
          </div>
        ) : activeTab === "BLOCKING" ? (
          <section aria-label="Blocking Others" className="space-y-3">
            {blockingList.length === 0 ? (
              <div className="civic-card">
                <EmptyState
                  icon="check_circle"
                  title="No offices waiting on you"
                  description="All cross-department dependency requests assigned to your office are clear."
                />
              </div>
            ) : (
              blockingList.map((item) => (
                <article
                  key={item.linkedTicketId}
                  className="civic-card p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-semibold text-civic tabular-nums">
                        {item.parentIssueId}
                      </span>
                      <ActionPill tone="pending">{item.linkedTicketId}</ActionPill>
                    </div>
                    <p className="text-sm text-ink-secondary">
                      Requested by{" "}
                      <span className="font-medium text-ink">{item.requesterOfficeId}</span>
                      {" · "}
                      {item.blockerReason}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={clearingId === item.linkedTicketId}
                    onClick={() => void handleClearBlocker(item)}
                    className="civic-btn-primary shrink-0 disabled:opacity-60"
                  >
                    {clearingId === item.linkedTicketId ? "Clearing..." : "Mark Blocker Cleared"}
                  </button>
                </article>
              ))
            )}
          </section>
        ) : (
          <section aria-label="Waiting on Others" className="space-y-3">
            {waitingList.length === 0 ? (
              <div className="civic-card">
                <EmptyState
                  icon="hourglass_empty"
                  title="No paused issues"
                  description="None of your active issues are currently waiting on another department."
                />
              </div>
            ) : (
              waitingList.map((item) => (
                <article
                  key={item.linkedTicketId}
                  className="civic-card p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-semibold text-civic tabular-nums">
                        {item.parentIssueId}
                      </span>
                      <ActionPill tone="pending">Blocked Dependency</ActionPill>
                      <span className="font-mono text-xs text-ink-muted tabular-nums">
                        {item.status}
                      </span>
                    </div>
                    <p className="text-sm text-ink-secondary">
                      Waiting on{" "}
                      <span className="font-medium text-ink">{item.blockingOfficeId}</span>
                      {" · "}
                      Ticket{" "}
                      <span className="font-mono text-xs text-ink tabular-nums">
                        {item.linkedTicketId}
                      </span>
                      {" · "}
                      {item.blockerReason}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        showToast(
                          `Reminder ping sent to ${item.blockingOfficeId} for ${item.linkedTicketId}.`
                        )
                      }
                      className="civic-btn-secondary"
                    >
                      Send Reminder
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/office/issues/${item.parentIssueId}`)}
                      className="civic-btn-primary"
                    >
                      View Details
                    </button>
                  </div>
                </article>
              ))
            )}
          </section>
        )}
      </main>

      <ToastBanner message={notice} />
    </OfficeStitchLayout>
  );
};
