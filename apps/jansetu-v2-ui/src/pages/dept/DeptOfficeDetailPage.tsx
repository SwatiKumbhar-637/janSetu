import React, { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { DeptStitchLayout } from "./DeptStitchLayout";
import {
  getInitials,
  v2ApiClient,
  V2ApiError,
} from "../../services/v2ApiClient";
import type { DeptAreaType, DeptEscalationItem, DeptOfficeDetailData } from "../../types/v2Api";

export const DeptOfficeDetailPage: React.FC = () => {
  const { officeId } = useParams<{ officeId: string }>();
  const resolvedId = officeId || "";

  const [data, setData] = useState<DeptOfficeDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedIssue, setSelectedIssue] = useState<DeptEscalationItem | null>(null);

  // Edit modal state
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState("");
  const [editAreaType, setEditAreaType] = useState<DeptAreaType>("BOTH");
  const [editIs24x7, setEditIs24x7] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2800);
  };

  const loadOffice = useCallback(async () => {
    if (!resolvedId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await v2ApiClient.dept.getOfficeById(resolvedId);
      setData(res);
      setEditName(res.office.officeName);
      setEditAreaType(res.office.areaType);
      setEditIs24x7(Boolean(res.office.is24x7));
    } catch (err) {
      setError(err instanceof V2ApiError ? err.message : "Failed to load office details.");
    } finally {
      setLoading(false);
    }
  }, [resolvedId]);

  useEffect(() => {
    loadOffice();
  }, [loadOffice]);

  const handleResendInvite = async () => {
    if (!data) return;
    setBusyAction("resend");
    try {
      await v2ApiClient.dept.resendOfficeOtp(data.office.officeId);
      showToast(`Invitation resent to ${data.office.officeHeadEmail}`);
    } catch (err) {
      showToast(err instanceof V2ApiError ? err.message : "Failed to resend invitation.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleNudgeHead = async () => {
    if (!data) return;
    setBusyAction("nudge");
    try {
      const targetIssueId = data.recentIssues?.[0]?.semanticIssueId;
      if (targetIssueId) {
        await v2ApiClient.dept.nudgeEscalation(targetIssueId);
        showToast(`SLA escalation nudge sent to ${data.office.officeHeadName} for ${targetIssueId}`);
      } else {
        await v2ApiClient.dept.resendOfficeOtp(data.office.officeId);
        showToast(`Reminder notification sent to ${data.office.officeHeadName} (no overdue issues queued)`);
      }
    } catch (err) {
      showToast(err instanceof V2ApiError ? err.message : "Failed to send nudge notification.");
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) return;
    setSavingEdit(true);
    try {
      const updated = await v2ApiClient.dept.updateOffice(data.office.officeId, {
        officeName: editName.trim(),
        areaType: editAreaType,
        is24x7: editIs24x7,
      });
      setData(updated);
      setEditOpen(false);
      showToast("Office details updated successfully.");
    } catch (err) {
      showToast(err instanceof V2ApiError ? err.message : "Failed to update office.");
    } finally {
      setSavingEdit(false);
    }
  };

  const office = data?.office;
  const displayCode = office?.officeId || resolvedId;
  const q = searchQuery.trim().toLowerCase();
  const filteredVillages = (office?.villages || []).filter((v) =>
    q ? v.toLowerCase().includes(q) : true
  );
  const filteredIssues = (data?.recentIssues || []).filter((issue) =>
    q
      ? `${issue.semanticIssueId} ${issue.category || ""} ${issue.title} ${issue.locationLabel || ""} ${issue.status}`
          .toLowerCase()
          .includes(q)
      : true
  );

  const handleNudgeSingleIssue = async (issue: DeptEscalationItem) => {
    if (!office) return;
    setBusyAction(`nudge:${issue.semanticIssueId}`);
    try {
      await v2ApiClient.dept.nudgeEscalation(issue.semanticIssueId);
      showToast(`Escalation nudge sent to ${office.officeHeadName} for ${issue.semanticIssueId}`);
    } catch (err) {
      showToast(err instanceof V2ApiError ? err.message : "Failed to send nudge.");
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <DeptStitchLayout
      activeNav="offices"
      breadcrumbParent="Offices & Heads"
      breadcrumbParentTo="/dept/offices"
      breadcrumbCurrent={displayCode}
      searchPlaceholder="Filter issues or villages..."
      searchValue={searchQuery}
      onSearchChange={setSearchQuery}
      showFooter
    >
      <main className="flex-1 p-4 sm:p-6 max-w-[1200px] w-full mx-auto space-y-6 min-w-0">
        {error && (
          <div className="rounded-xl bg-error-container/40 border border-error/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-error font-body-sm text-body-sm">
              <span className="material-symbols-outlined text-[18px]">error</span>
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={loadOffice}
              className="px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-error/40 text-error font-label-md text-label-md hover:bg-error-container/60"
            >
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <div className="space-y-6 animate-pulse">
            <div className="h-28 rounded-xl bg-surface-container-lowest border border-outline-variant" />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-24 rounded-xl bg-surface-container-lowest border border-outline-variant"
                />
              ))}
            </div>
            <div className="h-64 rounded-xl bg-surface-container-lowest border border-outline-variant" />
          </div>
        ) : !office ? (
          <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-10 text-center space-y-3">
            <p className="font-body-md text-body-md text-on-surface-variant">
              Office record not found.
            </p>
            <Link
              to="/dept/offices"
              className="inline-flex items-center px-4 py-2 rounded-lg bg-primary-container text-on-primary font-label-lg text-label-lg"
            >
              Back to Offices
            </Link>
          </div>
        ) : (
          <>
            {/* Header Card */}
            <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="px-2.5 py-0.5 rounded bg-surface-container-low border border-outline-variant font-label-mono text-label-mono text-on-surface">
                    {office.officeId}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-fixed-variant font-label-md text-label-md">
                    {office.areaType}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-label-md text-label-md ${
                      office.status === "PENDING_OTP" || office.status === "INVITED"
                        ? "bg-error-container text-error"
                        : "bg-tertiary-fixed text-on-tertiary-fixed-variant"
                    }`}
                  >
                    <span
                      className="material-symbols-outlined text-[14px]"
                      style={{ fontVariationSettings: "'FILL' 1" }}
                    >
                      {office.status === "PENDING_OTP" || office.status === "INVITED"
                        ? "schedule"
                        : "verified"}
                    </span>
                    {office.status}
                  </span>
                  {office.is24x7 && (
                    <span className="px-2.5 py-0.5 rounded-full bg-primary-fixed text-primary font-label-md text-label-md">
                      24x7 Duty Squad
                    </span>
                  )}
                </div>
                <h1 className="font-headline-md text-headline-md text-on-surface">
                  {office.officeName}
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={busyAction === "resend"}
                  onClick={handleResendInvite}
                  className="px-3.5 py-2 rounded-lg bg-surface-container-lowest border border-outline-variant font-label-lg text-label-lg text-on-surface hover:bg-surface-container-low transition-colors duration-150 inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <span className="material-symbols-outlined text-[18px] text-on-surface-variant">
                    mail
                  </span>
                  {busyAction === "resend" ? "Sending..." : "Resend Invite"}
                </button>
                <button
                  type="button"
                  onClick={() => setEditOpen(true)}
                  className="px-4 py-2 rounded-lg bg-primary-container text-on-primary font-label-lg text-label-lg hover:bg-primary transition-colors duration-150 inline-flex items-center gap-1.5"
                >
                  <span className="material-symbols-outlined text-[18px]">edit</span>
                  Edit Office
                </button>
              </div>
            </section>

            {/* 4 KPI Cards */}
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5">
                <div className="flex items-center justify-between">
                  <span className="font-label-md text-label-md text-on-surface-variant">
                    Assigned Villages
                  </span>
                  <span className="material-symbols-outlined text-[18px] text-outline">
                    holiday_village
                  </span>
                </div>
                <div className="mt-2 font-headline-md text-headline-md text-on-surface tabular-nums">
                  {data?.stats.assignedVillages ?? office.villagesCount}
                </div>
              </div>

              <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5">
                <div className="flex items-center justify-between">
                  <span className="font-label-md text-label-md text-on-surface-variant">
                    SLA Compliance
                  </span>
                  <span className="material-symbols-outlined text-[18px] text-tertiary">
                    verified_user
                  </span>
                </div>
                <div className="mt-2 font-headline-md text-headline-md text-tertiary tabular-nums">
                  {(data?.stats.activeIssues ?? 0) === 0 && (data?.stats.slaCompliancePct ?? 0) === 0
                    ? "—"
                    : `${(data?.stats.slaCompliancePct ?? 0).toFixed(1)}%`}
                </div>
              </div>

              <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5">
                <div className="flex items-center justify-between">
                  <span className="font-label-md text-label-md text-on-surface-variant">
                    Active Issues
                  </span>
                  <span className="material-symbols-outlined text-[18px] text-primary">
                    pending_actions
                  </span>
                </div>
                <div className="mt-2 font-headline-md text-headline-md text-on-surface tabular-nums">
                  {data?.stats.activeIssues ?? 0}
                </div>
              </div>

              <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5">
                <div className="flex items-center justify-between">
                  <span className="font-label-md text-label-md text-on-surface-variant">
                    Escalations
                  </span>
                  <span className="material-symbols-outlined text-[18px] text-error">warning</span>
                </div>
                <div className="mt-2 font-headline-md text-headline-md text-error tabular-nums">
                  {data?.stats.escalations ?? 0}
                </div>
              </div>
            </section>

            {/* Main 8/4 Split */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-8 space-y-6 min-w-0">
                {/* Categories */}
                <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 sm:p-6">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="font-headline-sm text-headline-sm text-on-surface">
                      Assigned Issue Categories ({office.categories?.length || 0})
                    </h2>
                    <button
                      type="button"
                      onClick={() => setEditOpen(true)}
                      className="font-label-lg text-label-lg text-primary hover:underline"
                    >
                      Edit Scope
                    </button>
                  </div>
                  {(office.categories || []).length === 0 ? (
                    <p className="font-body-sm text-body-sm text-on-surface-variant">
                      No categories assigned yet.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {(office.categories || []).map((cat) => (
                        <span
                          key={cat}
                          className="px-3 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant font-label-md text-label-md text-on-surface"
                        >
                          {cat}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Villages */}
                <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 sm:p-6">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="font-headline-sm text-headline-sm text-on-surface">
                      Assigned Villages ({(office.villages || []).length || office.villagesCount})
                    </h2>
                    <span className="font-label-md text-label-md text-on-surface-variant">
                      {office.taluka || office.districtCode}
                    </span>
                  </div>
                  {filteredVillages.length === 0 ? (
                    <p className="font-body-sm text-body-sm text-on-surface-variant">
                      {q ? `No villages match "${searchQuery.trim()}".` : "No specific village tags recorded."}
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {filteredVillages.map((village) => (
                        <span
                          key={village}
                          className="px-2.5 py-1 rounded-md bg-surface-container-lowest border border-outline-variant font-body-sm text-body-sm text-on-surface"
                        >
                          {village}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Recent Escalated Issues Table */}
                <div className="bg-surface-container-lowest border border-outline-variant rounded-xl overflow-hidden">
                  <div className="px-5 sm:px-6 py-4 border-b border-outline-variant flex items-center justify-between">
                    <h2 className="font-headline-sm text-headline-sm text-on-surface">
                      Office Issues ({data?.stats.activeIssues ?? data?.recentIssues?.length ?? 0})
                    </h2>
                    <span className="font-label-md text-label-md text-on-surface-variant">
                      Office-level queue
                    </span>
                  </div>
                  {filteredIssues.length === 0 ? (
                    <div className="p-8 text-center font-body-sm text-body-sm text-on-surface-variant">
                      {q
                        ? `No office issues match "${searchQuery.trim()}".`
                        : "No issues reported for this office yet."}
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[660px] text-left border-collapse">
                        <thead>
                          <tr className="bg-surface-container-low border-b border-outline-variant">
                            <th className="px-6 py-3 font-label-md text-label-md text-on-surface-variant">
                              Issue ID
                            </th>
                            <th className="px-6 py-3 font-label-md text-label-md text-on-surface-variant">
                              Category
                            </th>
                            <th className="px-6 py-3 font-label-md text-label-md text-on-surface-variant">
                              Location
                            </th>
                            <th className="px-6 py-3 font-label-md text-label-md text-on-surface-variant">
                              Age / SLA
                            </th>
                            <th className="px-6 py-3 font-label-md text-label-md text-on-surface-variant">
                              Status
                            </th>
                            <th className="px-6 py-3 font-label-md text-label-md text-on-surface-variant text-right">
                              Action
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-outline-variant">
                          {filteredIssues.map((issue) => (
                            <tr
                              key={issue.id}
                              className="hover:bg-surface-container-low/60 transition-colors duration-150"
                            >
                              <td className="px-6 py-3.5 font-label-mono text-label-mono text-on-surface">
                                {issue.semanticIssueId}
                              </td>
                              <td className="px-6 py-3.5 font-body-sm text-body-sm text-on-surface">
                                {issue.category || issue.title}
                              </td>
                              <td className="px-6 py-3.5 font-body-sm text-body-sm text-on-surface-variant">
                                {issue.locationLabel || "—"}
                              </td>
                              <td className="px-6 py-3.5 font-label-mono text-label-mono text-error">
                                {issue.overdueLabel}
                              </td>
                              <td className="px-6 py-3.5">
                                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-surface-container-high text-on-surface font-label-md text-label-md">
                                  {issue.status}
                                </span>
                              </td>
                              <td className="px-6 py-3.5 text-right">
                                <button
                                  type="button"
                                  onClick={() => setSelectedIssue(issue)}
                                  className="font-label-lg text-label-lg text-primary hover:underline"
                                >
                                  Inspect
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>

              {/* Right Card: Assigned Office Head */}
              <div className="lg:col-span-4 min-w-0">
                <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 sm:p-6 space-y-5">
                  <div className="flex items-center justify-between">
                    <h2 className="font-headline-sm text-headline-sm text-on-surface">
                      Assigned Office Head
                    </h2>
                    <span className="px-2 py-0.5 rounded bg-surface-container-low border border-outline-variant font-label-mono text-label-mono text-on-surface-variant">
                      PRIMARY
                    </span>
                  </div>

                  <div className="flex items-center gap-3.5">
                    <div className="w-12 h-12 rounded-full bg-primary-fixed text-on-primary-fixed font-headline-sm text-headline-sm flex items-center justify-center border border-primary-fixed-dim shrink-0">
                      {getInitials(office.officeHeadName)}
                    </div>
                    <div className="min-w-0">
                      <div className="font-headline-sm text-headline-sm text-on-surface">
                        {office.officeHeadName}
                      </div>
                      <div className="font-body-sm text-body-sm text-on-surface-variant">
                        {office.officeHeadDesignation || "Office Head"}
                      </div>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-outline-variant space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-label-md text-label-md text-on-surface-variant">
                        Officer ID
                      </span>
                      <span className="font-label-mono text-label-mono text-on-surface bg-surface-container-low px-2 py-0.5 rounded border border-outline-variant">
                        {office.aisId || "—"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-label-md text-label-md text-on-surface-variant">
                        Email
                      </span>
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-body-sm text-body-sm text-on-surface truncate">
                          {office.officeHeadEmail}
                        </span>
                        <span
                          className="material-symbols-outlined text-[16px] text-tertiary shrink-0"
                          style={{ fontVariationSettings: "'FILL' 1" }}
                          title="Verified"
                        >
                          verified
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-label-md text-label-md text-on-surface-variant">
                        Phone
                      </span>
                      <span className="font-label-mono text-label-mono text-on-surface">
                        {office.officeHeadPhone || "—"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-label-md text-label-md text-on-surface-variant">
                        Last Login
                      </span>
                      <span className="font-body-sm text-body-sm text-on-surface-variant">
                        {office.lastLoginAt || "Never"}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={busyAction === "nudge"}
                    onClick={handleNudgeHead}
                    className="w-full py-2.5 px-4 rounded-lg bg-primary-container text-on-primary font-label-lg text-label-lg hover:bg-primary transition-colors duration-150 inline-flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      notifications_active
                    </span>
                    {busyAction === "nudge" ? "Sending Nudge..." : "Nudge Head"}
                  </button>
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      {/* Issue Detail Modal */}
      {selectedIssue && office && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-inverse-surface/40 backdrop-blur-[1px] p-4">
          <div className="w-full max-w-lg bg-surface-container-lowest border border-outline-variant rounded-xl shadow-xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="font-label-mono text-label-mono text-primary bg-primary-fixed px-2 py-0.5 rounded">
                  {selectedIssue.semanticIssueId}
                </span>
                <h2 className="font-headline-sm text-headline-sm text-on-surface mt-2">
                  {selectedIssue.category || selectedIssue.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedIssue(null)}
                className="p-1 rounded-lg text-on-surface-variant hover:bg-surface-container-low"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-body-sm font-body-sm">
              <div className="rounded-lg bg-surface-container-low p-3">
                <div className="font-label-md text-label-md text-on-surface-variant">Status</div>
                <div className="text-on-surface font-medium mt-0.5">{selectedIssue.status}</div>
              </div>
              <div className="rounded-lg bg-surface-container-low p-3">
                <div className="font-label-md text-label-md text-on-surface-variant">SLA Status</div>
                <div className="font-label-mono text-label-mono text-error mt-0.5">{selectedIssue.overdueLabel}</div>
              </div>
              <div className="col-span-2 rounded-lg bg-surface-container-low p-3">
                <div className="font-label-md text-label-md text-on-surface-variant">Location</div>
                <div className="text-on-surface mt-0.5">{selectedIssue.locationLabel || office.officeName}</div>
              </div>
              {selectedIssue.createdAt && (
                <div className="col-span-2 rounded-lg bg-surface-container-low p-3">
                  <div className="font-label-md text-label-md text-on-surface-variant">Reported At</div>
                  <div className="font-label-mono text-label-mono text-on-surface mt-0.5">
                    {new Date(selectedIssue.createdAt).toLocaleString()}
                  </div>
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-outline-variant">
              <Link
                to="/dept/escalations"
                className="px-3.5 py-2 rounded-lg bg-surface-container-lowest border border-outline-variant font-label-lg text-label-lg text-on-surface hover:bg-surface-container-low"
              >
                Escalation Queue
              </Link>
              <button
                type="button"
                disabled={busyAction === `nudge:${selectedIssue.semanticIssueId}`}
                onClick={() => void handleNudgeSingleIssue(selectedIssue)}
                className="px-4 py-2 rounded-lg bg-primary-container text-on-primary font-label-lg text-label-lg hover:bg-primary disabled:opacity-60"
              >
                {busyAction === `nudge:${selectedIssue.semanticIssueId}` ? "Sending..." : "Nudge Office Head"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Office Modal */}
      {editOpen && office && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-inverse-surface/40 backdrop-blur-[1px] p-4">
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-md bg-surface-container-lowest border border-outline-variant rounded-xl shadow-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-headline-sm text-headline-sm text-on-surface">Edit Office</h2>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="p-1 rounded-lg text-on-surface-variant hover:bg-surface-container-low"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>
            <div>
              <label className="block font-label-md text-label-md text-on-surface-variant mb-1">
                Office Name
              </label>
              <input
                type="text"
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg font-body-md text-body-md text-on-surface focus:outline-none focus:border-primary-container"
              />
            </div>
            <div>
              <label className="block font-label-md text-label-md text-on-surface-variant mb-1">
                Area Type
              </label>
              <select
                value={editAreaType}
                onChange={(e) => setEditAreaType(e.target.value as DeptAreaType)}
                className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant rounded-lg font-body-md text-body-md text-on-surface focus:outline-none focus:border-primary-container"
              >
                <option value="URBAN">URBAN</option>
                <option value="RURAL">RURAL</option>
                <option value="BOTH">BOTH</option>
              </select>
            </div>
            <label className="flex items-center gap-2.5 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={editIs24x7}
                onChange={(e) => setEditIs24x7(e.target.checked)}
                className="w-4 h-4 rounded border-outline-variant text-primary-container"
              />
              <span className="font-body-sm text-body-sm text-on-surface">
                24x7 Duty / Disaster Response Squad
              </span>
            </label>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="px-4 py-2 rounded-lg border border-outline-variant font-label-lg text-label-lg text-on-surface"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-4 py-2 rounded-lg bg-primary-container text-on-primary font-label-lg text-label-lg hover:bg-primary disabled:opacity-60"
              >
                {savingEdit ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2.5 px-4 py-3 rounded-lg bg-inverse-surface text-inverse-on-surface font-body-sm text-body-sm shadow-lg">
          <span className="material-symbols-outlined text-[18px] text-tertiary-fixed">
            check_circle
          </span>
          <span>{toast}</span>
        </div>
      )}
    </DeptStitchLayout>
  );
};
