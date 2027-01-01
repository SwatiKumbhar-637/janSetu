import React, { useCallback, useEffect, useRef, useState } from "react";
import { DeptStitchLayout } from "./DeptStitchLayout";
import { v2ApiClient, V2ApiError } from "../../services/v2ApiClient";
import type { DeptSettingsData } from "../../types/v2Api";
import { Avatar, PageHeader, ToastBanner } from "../../components/ui/Primitives";

export const DeptSettingsPage: React.FC = () => {
  const [initialData, setInitialData] = useState<DeptSettingsData | null>(null);
  const [form, setForm] = useState<DeptSettingsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2800);
  };

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await v2ApiClient.dept.getSettings();
      setInitialData(res);
      setForm(res);
    } catch (err) {
      setError(err instanceof V2ApiError ? err.message : "Failed to load department settings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await v2ApiClient.dept.updateSettings(form);
      setInitialData(updated);
      setForm(updated);
      showToast("Department profile & policy settings saved.");
    } catch (err) {
      setError(err instanceof V2ApiError ? err.message : "Failed to save settings.");
    } finally {
      setSaving(false);
    }
  };

  const fullName = form ? `${form.firstName} ${form.lastName}`.trim() : "";

  const inputClass =
    "w-full h-10 px-3 bg-card border border-line rounded-lg text-sm text-ink placeholder:text-ink-dim focus:outline-none focus:border-civic focus:ring-2 focus:ring-civic-soft transition-colors";
  const readonlyClass =
    "w-full h-10 px-3 bg-subtle border border-line rounded-lg text-sm text-ink-secondary focus:outline-none cursor-default";

  return (
    <DeptStitchLayout
      activeNav="settings"
      breadcrumbParent="Department"
      breadcrumbCurrent="Settings"
      showFooter
    >
      <main className="flex-1 bg-canvas p-4 sm:p-6 min-w-0">
        <div className="max-w-[760px] mx-auto space-y-5">
          <PageHeader
            title="Profile & Jurisdiction Settings"
            subtitle="Manage department head profile details and office-level escalation policies."
          />

          {error && (
            <div
              role="alert"
              className="rounded-xl bg-danger-soft border border-danger-border px-4 py-3 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2 text-danger-dark text-sm">
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  error
                </span>
                <span>{error}</span>
              </div>
              <button type="button" onClick={() => void loadSettings()} className="civic-btn-secondary">
                Retry
              </button>
            </div>
          )}

          <section className="civic-card p-5 sm:p-7">
            {loading || !form ? (
              <div className="space-y-4 animate-pulse">
                <div className="h-12 bg-subtle rounded-lg" />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {Array.from({ length: 6 }).map((_, idx) => (
                    <div key={idx} className="h-14 bg-subtle rounded-lg" />
                  ))}
                </div>
              </div>
            ) : (
              <form className="space-y-6" onSubmit={handleSave}>
                <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-lg bg-civic-soft/60 border border-civic-border text-xs text-civic-deep">
                  <span
                    className="material-symbols-outlined text-[16px] text-civic mt-0.5 shrink-0"
                    aria-hidden="true"
                  >
                    info
                  </span>
                  <p>
                    Changes to domain &amp; OTP policies apply to all{" "}
                    <span className="font-mono font-semibold tabular-nums">
                      {form.totalOfficesCount ?? 0}
                    </span>{" "}
                    offices under this department.
                  </p>
                </div>

                <div className="flex items-center gap-3.5 pb-4 border-b border-line">
                  <Avatar
                    name={fullName || form.email}
                    size="lg"
                    color="bg-civic-soft text-civic-deep border-civic-border"
                  />
                  <div className="min-w-0">
                    <div className="font-display text-base font-semibold text-ink truncate">
                      {fullName || form.email}
                    </div>
                    <div className="text-xs text-ink-muted truncate">
                      {form.designation || "Department Head"} · {form.email}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="firstName"
                      className="block text-xs font-medium text-ink-secondary mb-1.5"
                    >
                      First Name
                    </label>
                    <input
                      id="firstName"
                      type="text"
                      value={form.firstName}
                      onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="lastName"
                      className="block text-xs font-medium text-ink-secondary mb-1.5"
                    >
                      Last Name
                    </label>
                    <input
                      id="lastName"
                      type="text"
                      value={form.lastName}
                      onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="designation"
                      className="block text-xs font-medium text-ink-secondary mb-1.5"
                    >
                      Designation
                    </label>
                    <input
                      id="designation"
                      type="text"
                      value={form.designation}
                      onChange={(e) => setForm({ ...form, designation: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="empId"
                      className="block text-xs font-medium text-ink-secondary mb-1.5"
                    >
                      AIS / Emp ID
                    </label>
                    <input
                      id="empId"
                      type="text"
                      readOnly
                      value={form.aisId}
                      className={`${readonlyClass} font-mono tabular-nums`}
                    />
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="officialEmail"
                        className="block text-xs font-medium text-ink-secondary"
                      >
                        Official Email
                      </label>
                      {form.emailVerified && (
                        <span className="text-xs text-ink-muted">Verified government domain</span>
                      )}
                    </div>
                    <input
                      id="officialEmail"
                      type="email"
                      readOnly
                      value={form.email}
                      className={readonlyClass}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="mobile"
                      className="block text-xs font-medium text-ink-secondary mb-1.5"
                    >
                      Mobile
                    </label>
                    <input
                      id="mobile"
                      type="tel"
                      inputMode="tel"
                      value={form.mobile}
                      onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                      className={`${inputClass} tabular-nums`}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="state"
                        className="block text-xs font-medium text-ink-secondary mb-1.5"
                      >
                        State
                      </label>
                      <input
                        id="state"
                        type="text"
                        readOnly
                        value={form.state}
                        className={readonlyClass}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="district"
                        className="block text-xs font-medium text-ink-secondary mb-1.5"
                      >
                        District
                      </label>
                      <input
                        id="district"
                        type="text"
                        readOnly
                        value={form.district}
                        className={readonlyClass}
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="departmentName"
                      className="block text-xs font-medium text-ink-secondary mb-1.5"
                    >
                      Department Name
                    </label>
                    <input
                      id="departmentName"
                      type="text"
                      value={form.departmentName}
                      onChange={(e) => setForm({ ...form, departmentName: e.target.value })}
                      className={inputClass}
                    />
                  </div>
                </div>

                {/* Security & Policy Toggles */}
                <div className="pt-5 border-t border-line space-y-4">
                  <h2 className="font-display text-sm font-semibold text-ink">
                    Security &amp; Escalation Policies
                  </h2>

                  {[
                    {
                      key: "enforceGovEmail" as const,
                      title: "Enforce .gov.in / .nic.in / nhai.org",
                      desc: "Restrict department portal access to allowlisted official domains.",
                      checked: form.enforceGovEmail,
                    },
                    {
                      key: "requireOtpFirstLogin" as const,
                      title: "Require OTP on first login",
                      desc: "Mandate email OTP verification for newly onboarded office heads.",
                      checked: form.requireOtpFirstLogin,
                    },
                    {
                      key: "autoEscalateOverdue24h" as const,
                      title: "Auto-escalate overdue >24h",
                      desc: "Automatically route SLA-breached grievances to the Department Head.",
                      checked: form.autoEscalateOverdue24h,
                    },
                    {
                      key: "socialPolicyEnabled" as const,
                      title: "Public Social Escalation Policy",
                      desc: "Allow automatic public escalation after 24h breach (subject to Admin global kill-switch).",
                      checked: form.socialPolicyEnabled,
                    },
                  ].map((item) => (
                    <div key={item.key} className="flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-ink">{item.title}</p>
                        <p className="text-xs text-ink-muted">{item.desc}</p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={item.checked}
                        onClick={() => setForm({ ...form, [item.key]: !item.checked })}
                        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors duration-150 ${
                          item.checked ? "bg-civic" : "bg-line-strong"
                        }`}
                      >
                        <span
                          className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-card shadow-sm transition-transform duration-150 mt-0.5 ml-0.5 ${
                            item.checked ? "translate-x-5" : "translate-x-0"
                          }`}
                        />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="pt-4 border-t border-line flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setForm(initialData)}
                    className="civic-btn-secondary"
                  >
                    Discard
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="civic-btn-primary disabled:opacity-60"
                  >
                    {saving ? "Saving..." : "Save Changes"}
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      </main>

      <ToastBanner message={toast} />
    </DeptStitchLayout>
  );
};
