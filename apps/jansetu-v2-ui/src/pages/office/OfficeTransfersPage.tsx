import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { OfficeStitchLayout } from "./OfficeStitchLayout";
import { isApiConfigured } from "../../services/v2ApiClient";
import { officeApi } from "../../services/officeApi";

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

const DEFAULT_WAITING: DepCard[] = [
  {
    linkedTicketId: "DEP-WS-0136",
    parentIssueId: "RD-SAN-0136",
    requesterOfficeId: "RD_SAN_MIR",
    blockingOfficeId: "WS_SAN_MIR",
    blockerReason: "Underground pipe leak preventing road resurfacing",
    slaPausedAt: "18h",
    depSlaDeadline: "48h",
    status: "IN_PROGRESS",
  },
  {
    linkedTicketId: "DEP-PWD-0130",
    parentIssueId: "RD-SAN-0130",
    requesterOfficeId: "RD_SAN_MIR",
    blockingOfficeId: "PWD_SAN_DIV",
    blockerReason: "Structural clearance required • Paused 1d 4h",
    slaPausedAt: "1d 4h",
    depSlaDeadline: "6h",
    status: "WAITING_ACK",
  },
];

const DEFAULT_BLOCKING: DepCard[] = [
  {
    linkedTicketId: "DEP-RD-0143",
    parentIssueId: "ED-SAN-0143",
    requesterOfficeId: "ED_SAN_MIR",
    blockingOfficeId: "RD_SAN_MIR",
    blockerReason: "Asphalt restoration required after underground cable ducting",
    slaPausedAt: "10h",
    depSlaDeadline: "14h",
    status: "WAITING_ACK",
  },
];

export const OfficeTransfersPage: React.FC = () => {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<"WAITING" | "BLOCKING">("WAITING");
  const [waitingList, setWaitingList] = useState<DepCard[]>(isApiConfigured() ? [] : DEFAULT_WAITING);
  const [blockingList, setBlockingList] = useState<DepCard[]>(isApiConfigured() ? [] : DEFAULT_BLOCKING);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!isApiConfigured()) return;
    officeApi
      .listTransfersAndDependencies()
      .then((res) => {
        setWaitingList((res.blockedDependencies || []) as DepCard[]);
        setBlockingList((res.blockingOthers || []) as DepCard[]);
      })
      .catch(() => {});
  }, []);

  const handleClearBlocker = async (item: DepCard) => {
    if (isApiConfigured()) {
      await officeApi.unblockDependency(item.parentIssueId, {
        linkedTicketId: item.linkedTicketId,
        remarks: "Cleared by blocking office",
      });
    }
    setBlockingList((prev) => prev.filter((x) => x.linkedTicketId !== item.linkedTicketId));
    setNotice(`Marked ${item.linkedTicketId} cleared and resumed parent SLA.`);
  };

  return (
    <OfficeStitchLayout
      activeNav="transfers"
      breadcrumbParent="Office Head"
      breadcrumbCurrent="Blocked Dependencies"
      transfersLabel="Blocked Dependencies"
      transfersIcon="block"
    >
      {/* Main Workspace */}
      <main className="p-gutter-xl flex flex-col gap-gutter-xl">
        {/* Header & 2-Tab Bar */}
        <div className="flex flex-col gap-gutter-md">
          <div>
            <h1 className="font-headline text-headline-lg text-on-surface">
              Blocked Dependencies
            </h1>
            <p className="font-body text-body-md text-on-surface-variant mt-1">
              Track issues paused on another department and clear requests where other offices are
              waiting on you.
            </p>
          </div>

          <div className="border-b border-outline-variant flex items-center gap-6 lg:gap-gutter-xl overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveTab("WAITING")}
              className={`border-b-2 pb-3 font-label text-label-lg whitespace-nowrap ${
                activeTab === "WAITING"
                  ? "border-primary text-primary"
                  : "border-transparent text-on-surface-variant hover:text-on-surface"
              }`}
            >
              Waiting on Others ({waitingList.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("BLOCKING")}
              className={`border-b-2 pb-3 font-label text-label-lg inline-flex items-center gap-2 whitespace-nowrap ${
                activeTab === "BLOCKING"
                  ? "border-primary text-primary"
                  : "border-transparent text-on-surface-variant hover:text-on-surface"
              }`}
            >
              <span>Blocking Others</span>
              <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-warning-container px-2 py-0.5 font-label text-label-sm text-on-warning-container tabular-nums">
                {blockingList.length}
              </span>
            </button>
          </div>
          {notice && (
            <p className="rounded border border-success bg-success-container/30 px-3 py-2 font-body text-body-sm text-on-success-container">
              {notice}
            </p>
          )}
        </div>

        {/* Summary Strip of 3 Cards */}
        <section
          aria-label="Dependency Summary"
          className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-lg items-stretch"
        >
          <article className="rounded-lg border border-outline-variant bg-surface-container-lowest p-gutter-lg flex items-center justify-between gap-4">
            <span className="font-label text-label-md text-on-surface-variant">
              Paused (Waiting)
            </span>
            <span className="font-headline text-headline-lg text-on-surface tabular-nums">
              {waitingList.length}
            </span>
          </article>
          <article className="rounded-lg border border-outline-variant bg-surface-container-lowest p-gutter-lg flex items-center justify-between gap-4">
            <span className="font-label text-label-md text-on-surface-variant">
              Blocking Other Depts
            </span>
            <span className="font-headline text-headline-lg text-on-warning-container tabular-nums">
              {blockingList.length}
            </span>
          </article>
          <article className="rounded-lg border border-outline-variant bg-surface-container-lowest p-gutter-lg flex items-center justify-between gap-4">
            <span className="font-label text-label-md text-on-surface-variant">
              Dependency SLA
            </span>
            <span className="font-headline text-headline-lg text-on-surface tabular-nums">
              48h
            </span>
          </article>
        </section>

        {activeTab === "BLOCKING" ? (
          <section aria-label="Blocking Others" className="flex flex-col gap-gutter-md">
            {blockingList.length === 0 ? (
              <div className="rounded-lg border border-outline-variant bg-surface-container-lowest p-8 text-center font-body text-body-md text-on-surface-variant">
                No other offices are currently waiting on your office.
              </div>
            ) : (
              blockingList.map((item) => (
                <article
                  key={item.linkedTicketId}
                  className="rounded-lg border border-outline-variant bg-surface-container-lowest p-4 sm:p-gutter-xl flex flex-col lg:flex-row lg:items-center justify-between gap-gutter-lg"
                >
                  <div className="flex flex-col gap-2 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-mono-md text-primary">{item.parentIssueId}</span>
                      <span className="rounded-full bg-warning-container px-2.5 py-0.5 font-label text-label-sm text-on-warning-container">
                        {item.linkedTicketId}
                      </span>
                    </div>
                    <p className="font-body text-body-md text-on-surface-variant">
                      Requested by: <span className="text-on-surface font-medium">{item.requesterOfficeId}</span> •{" "}
                      {item.blockerReason}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleClearBlocker(item)}
                    className="rounded bg-primary px-4 py-2 font-label text-label-md text-on-primary hover:opacity-95 shrink-0"
                  >
                    Mark Blocker Cleared
                  </button>
                </article>
              ))
            )}
          </section>
        ) : (
          <section aria-label="Waiting on Others" className="flex flex-col gap-gutter-md">
            {waitingList.length === 0 ? (
              <div className="rounded-lg border border-outline-variant bg-surface-container-lowest p-8 text-center font-body text-body-md text-on-surface-variant">
                No issues are currently paused on another department.
              </div>
            ) : (
              waitingList.map((item) => (
                <article
                  key={item.linkedTicketId}
                  className="rounded-lg border border-outline-variant bg-surface-container-lowest p-4 sm:p-gutter-xl flex flex-col lg:flex-row lg:items-center justify-between gap-gutter-lg lg:gap-gutter-xl"
                >
                  <div className="flex flex-col gap-2 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-mono-md text-primary">{item.parentIssueId}</span>
                      <span className="rounded-full bg-warning-container px-2.5 py-0.5 font-label text-label-sm text-on-warning-container">
                        BLOCKED_DEPENDENCY
                      </span>
                      <span className="rounded-full bg-secondary-container px-2.5 py-0.5 font-label text-label-sm text-on-secondary-container tabular-nums">
                        {item.status}
                      </span>
                    </div>
                    <p className="font-body text-body-md text-on-surface-variant">
                      Waiting on:{" "}
                      <span className="font-label text-label-md text-on-surface">
                        {item.blockingOfficeId}
                      </span>{" "}
                      • Linked Ticket:{" "}
                      <span className="font-mono text-mono-sm text-on-surface">{item.linkedTicketId}</span>{" "}
                      • Reason: {item.blockerReason}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setNotice(`Reminder ping sent to ${item.blockingOfficeId} for ${item.linkedTicketId}.`)}
                      className="rounded border border-primary bg-surface-container-lowest px-4 py-2 font-label text-label-md text-primary hover:bg-primary-container/30"
                    >
                      Send Reminder (Ping)
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate(`/office/issues/${item.parentIssueId}`)}
                      className="rounded border border-outline-variant bg-surface-container-lowest px-4 py-2 font-label text-label-md text-on-surface hover:bg-surface-container-low"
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
    </OfficeStitchLayout>
  );
};
