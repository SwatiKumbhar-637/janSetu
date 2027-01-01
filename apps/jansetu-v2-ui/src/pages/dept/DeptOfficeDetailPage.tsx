import React, { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { DeptStitchLayout } from "./DeptStitchLayout";
import { v2ApiClient, V2ApiError } from "../../services/v2ApiClient";
import type { DeptAreaType, DeptEscalationItem, DeptOfficeDetailData } from "../../types/v2Api";
import {
  ActionPill,
  Avatar,
  EmptyState,
  KpiStrip,
  ToastBanner,
} from "../../components/ui/Primitives";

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
        showToast(
          `Reminder notification sent to ${data.office.officeHeadName} (no overdue issues queued)`
        );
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

  const isPendingOtp = office?.status === "PENDING_OTP" || office?.status === "INVITED";
  const slaDisplay =
    (data?.stats.activeIssues ?? 0) === 0 && (data?.stats.slaCompliancePct ?? 0) === 0
      ? "—"
      : `${(data?.stats.slaCompliancePct ?? 0).toFixed(1)}%`;

  return (
    <DeptStitchLayout
      activeNav="offices"
      breadcrumbParent="Offices & Heads"
      breadcrumbParentTo="/dept/offices"
      breadcrumbCurrent={displayCode}
      searchPlaceholder="Filter issues or villages…"
      searchValue={searchQuery}
      onSearchChange={setSearchQuery}
      showFooter
    >
      <main className="flex-1 max-w-[1280px] w-full mx-auto px-4 sm:px-6 py-5 space-y-5 min-w-0">
        {error && (
          <div
            role="alert"
            className="rounded-lg bg-danger-soft border border-danger-border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-danger-dark"
          >
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                error
              </span>
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={loadOffice}
              className="px-2.5 py-1 rounded bg-card border border-danger-border font-medium hover:bg-danger-soft"
            >
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <div className="space-y-5 animate-pulse">
            <div className="h-24 rounded-lg bg-card border border-line" />
            <div className="h-20 rounded-lg bg-card border border-line" />
            <div className="h-64 rounded-lg bg-card border border-line" />
          </div>
        ) : !office ? (
          <div className="civic-card">
            <EmptyState
              icon="domain_disabled"
              title="Office record not found"
              description="This office may have been moved or removed from your department."
              action={
                <Link to="/dept/offices" className="civic-btn-primary">
                  Back to Offices
                </Link>
              }
            />
          </div>
        ) : (
          <>
            {/* Header Card */}
            <section className="civic-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-medium text-civic bg-civic-soft border border-civic-border px-2 py-0.5 rounded">
                    {office.officeId}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-subtle border border-line text-[11px] font-medium text-ink-secondary">
                    {office.areaType}
                  </span>
                  {isPendingOtp ? (
                    <ActionPill tone="pending">Pending OTP</ActionPill>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary">
                      <span className="w-1.5 h-1.5 rounded-full bg-success" aria-hidden="true" />
                      Active
                    </span>
                  )}
                  {office.is24x7 && (
                    <span className="px-2 py-0.5 rounded bg-civic-soft text-civic-deep text-[11px] font-medium">
                      24×7 Duty Squad
                    </span>
                  )}
                </div>
                <h1 className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-ink">
                  {office.officeName}
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={busyAction === "resend"}
                  onClick={handleResendInvite}
                  className="civic-btn-secondary disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    mail
                  </span>
                  {busyAction === "resend" ? "Sending…" : "Resend Invite"}
                </button>
                <button
                  type="button"
                  onClick={() => setEditOpen(true)}
                  className="civic-btn-primary"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    edit
                  </span>
                  Edit Office
                </button>
              </div>
            </section>

            {/* 4-Column Hairline KPI Strip */}
            <KpiStrip
              items={[
                {
                  label: "Assigned Villages",
                  value: data?.stats.assignedVillages ?? office.villagesCount,
                },
                {
                  label: "SLA Compliance",
                  value: slaDisplay,
                  tone: slaDisplay === "—" ? "default" : "success",
                },
                {
                  label: "Active Issues",
                  value: data?.stats.activeIssues ?? 0,
                  tone: (data?.stats.activeIssues ?? 0) > 0 ? "civic" : "default",
                },
                {
                  label: "Escalations",
                  value: data?.stats.escalations ?? 0,
                  tone: (data?.stats.escalations ?? 0) > 0 ? "danger" : "default",
                },
              ]}
            />

            {/* Main 8/4 Split */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-8 space-y-5 min-w-0">
                {/* Categories */}
                <div className="civic-card p-5">
                  <div className="flex items-center justify-between gap-2 mb-3.5">
                    <h2 className="font-display text-sm font-semibold text-ink">
                      Assigned Issue Categories{" "}
                      <span className="font-mono text-xs font-normal text-ink-muted tabular-nums">
                        ({office.categories?.length || 0})
                      </span>
                    </h2>
                    <button
                      type="button"
                      onClick={() => setEditOpen(true)}
                      className="text-xs font-medium text-civic hover:underline"
                    >
                      Edit Scope
                    </button>
                  </div>
                  {(office.categories || []).length === 0 ? (
                    <p className="text-xs text-ink-dim">No categories assigned yet.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {(office.categories || []).map((cat) => (
                        <span
                          key={cat}
                          className="px-2.5 py-1 rounded-md bg-subtle border border-line text-xs font-medium text-ink-secondary"
                        >
                          {cat}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Villages */}
                <div className="civic-card p-5">
                  <div className="flex items-center justify-between gap-2 mb-3.5">
                    <h2 className="font-display text-sm font-semibold text-ink">
                      Assigned Villages{" "}
                      <span className="font-mono text-xs font-normal text-ink-muted tabular-nums">
                        ({(office.villages || []).length || office.villagesCount})
                      </span>
                    </h2>
                    <span className="text-xs text-ink-muted">
                      {office.taluka || office.districtCode}
                    </span>
                  </div>
                  {filteredVillages.length === 0 ? (
                    <p className="text-xs text-ink-dim">
                      {q
                        ? `No villages match "${searchQuery.trim()}".`
                        : "No specific village tags recorded."}
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {filteredVillages.map((village) => (
                        <span
                          key={village}
                          className="px-2.5 py-1 rounded-md bg-card border border-line text-xs text-ink-secondary"
                        >
                          {village}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Office Issues Table */}
                <div className="civic-card overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-line flex items-center justify-between">
                    <h2 className="font-display text-sm font-semibold text-ink">
                      Office Issues{" "}
                      <span className="font-mono text-xs font-normal text-ink-muted tabular-nums">
                        ({data?.stats.activeIssues ?? data?.recentIssues?.length ?? 0})
                      </span>
                    </h2>
                    <span className="text-xs text-ink-muted">Office-level queue</span>
                  </div>

                  {filteredIssues.length === 0 ? (
                    <EmptyState
                      icon="inbox"
                      title={q ? "No matching issues" : "No issues reported"}
                      description={
                        q
                          ? `No office issues match "${searchQuery.trim()}".`
                          : "Issues reported under this office jurisdiction will appear here."
                      }
                    />
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[640px] text-left border-collapse">
                        <thead>
                          <tr className="bg-subtle/60 border-b border-line">
                            <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                              Issue &amp; Location
                            </th>
                            <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                              Age / SLA
                            </th>
                            <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                              Status
                            </th>
                            <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                              Action
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line">
                          {filteredIssues.map((issue) => (
                            <tr
                              key={issue.id}
                              className="hover:bg-subtle/50 transition-colors duration-150"
                            >
                              <td className="px-4 py-3">
                                <div className="text-sm font-medium text-ink leading-snug">
                                  {issue.category || issue.title}
                                </div>
                                <div className="mt-0.5 flex items-center gap-2 text-xs text-ink-muted">
                                  <span className="font-mono text-[11px] text-civic tabular-nums">
                                    {issue.semanticIssueId}
                                  </span>
                                  <span aria-hidden="true" className="text-ink-dim">•</span>
                                  <span>{issue.locationLabel || "—"}</span>
                                </div>
                              </td>
                              <td className="px-4 py-3 font-mono text-xs text-danger tabular-nums whitespace-nowrap">
                                {issue.overdueLabel}
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap">
                                <span className="text-xs font-medium text-ink-secondary">
                                  {issue.status.replace(/_/g, " ")}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => setSelectedIssue(issue)}
                                  className="text-xs font-medium text-civic hover:underline"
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
                <div className="civic-card p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-sm font-semibold text-ink">
                      Assigned Office Head
                    </h2>
                    <span className="px-2 py-0.5 rounded bg-subtle border border-line font-mono text-[10px] font-medium text-ink-muted">
                      PRIMARY
                    </span>
                  </div>

                  <div className="flex items-center gap-3">
                    <Avatar name={office.officeHeadName} size="lg" />
                    <div className="min-w-0">
                      <div className="font-display text-sm font-semibold text-ink truncate">
                        {office.officeHeadName}
                      </div>
                      <div className="text-xs text-ink-muted truncate">
                        {office.officeHeadDesignation || "Office Head"}
                      </div>
                    </div>
                  </div>

                  <dl className="pt-3.5 border-t border-line space-y-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-ink-muted">Officer ID</dt>
                      <dd className="font-mono text-ink bg-subtle px-2 py-0.5 rounded border border-line">
                        {office.aisId || "—"}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-ink-muted">Email</dt>
                      <dd className="text-ink-secondary truncate max-w-[200px]" title={office.officeHeadEmail}>
                        {office.officeHeadEmail}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-ink-muted">Phone</dt>
                      <dd className="font-mono text-ink tabular-nums">
                        {office.officeHeadPhone || "—"}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-ink-muted">Last Login</dt>
                      <dd className="text-ink-muted">{office.lastLoginAt || "Never"}</dd>
                    </div>
                  </dl>

                  <button
                    type="button"
                    disabled={busyAction === "nudge"}
                    onClick={handleNudgeHead}
                    className="civic-btn-primary w-full justify-center disabled:opacity-50"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      notifications_active
                    </span>
                    {busyAction === "nudge" ? "Sending Nudge…" : "Nudge Head"}
                  </button>
                </div>
              </div>
            </section>
          </>
        )}
      </main>

      {/* Issue Detail Modal */}
      {selectedIssue && office && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 backdrop-blur-[1px] p-4"
        >
          <div className="w-full max-w-lg civic-card shadow-popover p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="font-mono text-xs font-medium text-civic bg-civic-soft border border-civic-border px-2 py-0.5 rounded">
                  {selectedIssue.semanticIssueId}
                </span>
                <h2 className="font-display text-base font-semibold text-ink mt-2">
                  {selectedIssue.category || selectedIssue.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedIssue(null)}
                aria-label="Close modal"
                className="p-1 rounded-md text-ink-muted hover:bg-subtle hover:text-ink"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded-lg bg-subtle/70 border border-line p-3">
                <div className="text-ink-muted">Status</div>
                <div className="text-ink font-medium mt-0.5">{selectedIssue.status}</div>
              </div>
              <div className="rounded-lg bg-subtle/70 border border-line p-3">
                <div className="text-ink-muted">SLA Status</div>
                <div className="font-mono text-danger font-medium mt-0.5">
                  {selectedIssue.overdueLabel}
                </div>
              </div>
              <div className="col-span-2 rounded-lg bg-subtle/70 border border-line p-3">
                <div className="text-ink-muted">Location</div>
                <div className="text-ink mt-0.5">{selectedIssue.locationLabel || office.officeName}</div>
              </div>
              {selectedIssue.createdAt && (
                <div className="col-span-2 rounded-lg bg-subtle/70 border border-line p-3">
                  <div className="text-ink-muted">Reported At</div>
                  <div className="font-mono text-ink mt-0.5 tabular-nums">
                    {new Date(selectedIssue.createdAt).toLocaleString()}
                  </div>
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-line">
              <Link to="/dept/escalations" className="civic-btn-secondary">
                Escalation Queue
              </Link>
              <button
                type="button"
                disabled={busyAction === `nudge:${selectedIssue.semanticIssueId}`}
                onClick={() => void handleNudgeSingleIssue(selectedIssue)}
                className="civic-btn-primary disabled:opacity-50"
              >
                {busyAction === `nudge:${selectedIssue.semanticIssueId}`
                  ? "Sending…"
                  : "Nudge Office Head"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Office Modal */}
      {editOpen && office && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 backdrop-blur-[1px] p-4"
        >
          <form onSubmit={handleSaveEdit} className="w-full max-w-md civic-card shadow-popover p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-ink">Edit Office</h2>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                aria-label="Close modal"
                className="p-1 rounded-md text-ink-muted hover:bg-subtle hover:text-ink"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Office Name
              </label>
              <input
                type="text"
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full px-3 py-2 bg-card border border-line rounded-md text-sm text-ink focus:outline-none focus:border-civic focus-visible:ring-2 focus-visible:ring-civic/20"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Area Type
              </label>
              <select
                value={editAreaType}
                onChange={(e) => setEditAreaType(e.target.value as DeptAreaType)}
                className="w-full px-3 py-2 bg-card border border-line rounded-md text-sm text-ink focus:outline-none focus:border-civic focus-visible:ring-2 focus-visible:ring-civic/20"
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
                className="w-4 h-4 rounded border-line text-civic focus:ring-civic"
              />
              <span className="text-xs text-ink-secondary">
                24×7 Duty / Disaster Response Squad
              </span>
            </label>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-line">
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="civic-btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" disabled={savingEdit} className="civic-btn-primary disabled:opacity-50">
                {savingEdit ? "Saving…" : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      )}

      <ToastBanner message={toast} />
    </DeptStitchLayout>
  );
};
