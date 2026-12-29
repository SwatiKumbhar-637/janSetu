import React, { useCallback, useEffect, useState } from "react";
import { DeptStitchLayout } from "./DeptStitchLayout";
import {
  getInitials,
  v2ApiClient,
  V2ApiError,
} from "../../services/v2ApiClient";
import type { DeptSettingsData } from "../../types/v2Api";

type SettingsTab = "profile" | "sla" | "notifications" | "security";

export const DeptSettingsPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<SettingsTab>("profile");
  const [initialData, setInitialData] = useState<DeptSettingsData | null>(null);
  const [form, setForm] = useState<DeptSettingsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2800);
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
    loadSettings();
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

  return (
    <DeptStitchLayout
      activeNav="settings"
      breadcrumbParent="Department"
      breadcrumbCurrent="Settings"
      searchPlaceholder="Search offices, policies..."
      showFooter
    >
      <main className="flex-1 bg-background p-4 sm:p-space-lg min-w-0">
        <div className="max-w-[960px] mx-auto">
          {/* Horizontal Underline Tabs */}
          <div className="border-b border-outline-variant/60 mb-6 overflow-x-auto">
            <nav aria-label="Settings Tabs" className="flex items-center gap-6">
              {(
                [
                  ["profile", "Profile & Jurisdiction"],
                  ["sla", "SLA Policies"],
                  ["notifications", "Notifications"],
                  ["security", "Security & Audit"],
                ] as Array<[SettingsTab, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveTab(key)}
                  className={`pb-3 border-b-2 font-label-lg text-label-lg whitespace-nowrap transition-colors ${
                    activeTab === key
                      ? "border-primary-container text-primary-container"
                      : "border-transparent text-on-surface-variant hover:text-on-surface"
                  }`}
                >
                  {label}
                </button>
              ))}
            </nav>
          </div>

          {error && (
            <div className="mb-4 rounded-xl bg-error-container/40 border border-error/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-error font-body-sm text-body-sm">
                <span className="material-symbols-outlined text-[18px]">error</span>
                <span>{error}</span>
              </div>
              <button
                type="button"
                onClick={loadSettings}
                className="px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-error/40 text-error font-label-md text-label-md hover:bg-error-container/60"
              >
                Retry
              </button>
            </div>
          )}

          {/* Centered White Form Card */}
          <section className="max-w-[680px] mx-auto bg-surface-container-lowest border border-outline-variant/70 rounded-xl p-5 sm:p-7">
            {loading || !form ? (
              <div className="space-y-4 animate-pulse">
                <div className="h-12 bg-surface-container-low rounded-lg" />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {Array.from({ length: 6 }).map((_, idx) => (
                    <div key={idx} className="h-14 bg-surface-container-low rounded-lg" />
                  ))}
                </div>
              </div>
            ) : (
              <form className="space-y-6" onSubmit={handleSave}>
                <div className="flex items-start gap-3 px-4 py-3 rounded-lg bg-primary-fixed/40 border border-primary-fixed-dim/50">
                  <span className="material-symbols-outlined text-[18px] text-primary-container mt-0.5 shrink-0">
                    info
                  </span>
                  <p className="font-body-sm text-body-sm text-on-primary-fixed-variant">
                    Changes to domain &amp; OTP policies apply to all{" "}
                    {form.totalOfficesCount ?? 0} offices under this department.
                  </p>
                </div>

                <div className="flex items-center gap-4">
                  <div className="w-14 h-14 rounded-full bg-primary-fixed text-on-primary-fixed-variant font-headline-sm text-headline-sm flex items-center justify-center shrink-0">
                    {getInitials(fullName)}
                  </div>
                  <div className="min-w-0">
                    <div className="font-headline-sm text-headline-sm text-on-surface truncate">
                      {fullName || form.email}
                    </div>
                    <div className="font-body-sm text-body-sm text-on-surface-variant truncate">
                      {form.designation}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="firstName"
                      className="block font-label-md text-label-md text-on-surface-variant mb-1.5"
                    >
                      First Name
                    </label>
                    <input
                      id="firstName"
                      type="text"
                      value={form.firstName}
                      onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                      className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant/80 rounded-lg font-body-md text-body-md text-on-surface focus:outline-none focus:border-primary-container focus:ring-2 focus:ring-primary-fixed transition-all"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="lastName"
                      className="block font-label-md text-label-md text-on-surface-variant mb-1.5"
                    >
                      Last Name
                    </label>
                    <input
                      id="lastName"
                      type="text"
                      value={form.lastName}
                      onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                      className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant/80 rounded-lg font-body-md text-body-md text-on-surface focus:outline-none focus:border-primary-container focus:ring-2 focus:ring-primary-fixed transition-all"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="designation"
                      className="block font-label-md text-label-md text-on-surface-variant mb-1.5"
                    >
                      Designation
                    </label>
                    <input
                      id="designation"
                      type="text"
                      value={form.designation}
                      onChange={(e) => setForm({ ...form, designation: e.target.value })}
                      className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant/80 rounded-lg font-body-md text-body-md text-on-surface focus:outline-none focus:border-primary-container focus:ring-2 focus:ring-primary-fixed transition-all"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="empId"
                      className="block font-label-md text-label-md text-on-surface-variant mb-1.5"
                    >
                      AIS / Emp ID
                    </label>
                    <input
                      id="empId"
                      type="text"
                      readOnly
                      value={form.aisId}
                      className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant/60 rounded-lg font-label-mono text-label-mono text-on-surface focus:outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-4">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="officialEmail"
                        className="block font-label-md text-label-md text-on-surface-variant"
                      >
                        Official Email
                      </label>
                      {form.emailVerified && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-tertiary-fixed/50 text-tertiary font-label-md text-label-md">
                          <span
                            className="material-symbols-outlined text-[13px]"
                            style={{ fontVariationSettings: "'FILL' 1" }}
                          >
                            verified
                          </span>
                          Verified
                        </span>
                      )}
                    </div>
                    <input
                      id="officialEmail"
                      type="email"
                      readOnly
                      value={form.email}
                      className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant/60 rounded-lg font-body-md text-body-md text-on-surface focus:outline-none"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="mobile"
                      className="block font-label-md text-label-md text-on-surface-variant mb-1.5"
                    >
                      Mobile
                    </label>
                    <input
                      id="mobile"
                      type="tel"
                      value={form.mobile}
                      onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                      className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant/80 rounded-lg font-body-md text-body-md text-on-surface focus:outline-none focus:border-primary-container focus:ring-2 focus:ring-primary-fixed transition-all"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="state"
                        className="block font-label-md text-label-md text-on-surface-variant mb-1.5"
                      >
                        State
                      </label>
                      <input
                        id="state"
                        type="text"
                        readOnly
                        value={form.state}
                        className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant/60 rounded-lg font-body-md text-body-md text-on-surface focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="district"
                        className="block font-label-md text-label-md text-on-surface-variant mb-1.5"
                      >
                        District
                      </label>
                      <input
                        id="district"
                        type="text"
                        readOnly
                        value={form.district}
                        className="w-full px-3 py-2 bg-surface-container-low border border-outline-variant/60 rounded-lg font-body-md text-body-md text-on-surface focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="departmentName"
                      className="block font-label-md text-label-md text-on-surface-variant mb-1.5"
                    >
                      Department Name
                    </label>
                    <input
                      id="departmentName"
                      type="text"
                      value={form.departmentName}
                      onChange={(e) => setForm({ ...form, departmentName: e.target.value })}
                      className="w-full px-3 py-2 bg-surface-container-lowest border border-outline-variant/80 rounded-lg font-body-md text-body-md text-on-surface focus:outline-none focus:border-primary-container focus:ring-2 focus:ring-primary-fixed transition-all"
                    />
                  </div>
                </div>

                <hr className="border-outline-variant/60" />

                {/* Security & Policy Toggles */}
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="font-label-lg text-label-lg text-on-surface">
                        Enforce .gov.in / .nic.in / nhai.org
                      </p>
                      <p className="font-body-sm text-body-sm text-on-surface-variant">
                        Restrict department portal access to allowlisted official domains.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={form.enforceGovEmail}
                      onClick={() => setForm({ ...form, enforceGovEmail: !form.enforceGovEmail })}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-primary-fixed ${
                        form.enforceGovEmail ? "bg-primary-container" : "bg-outline-variant"
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-on-primary shadow-sm ring-0 transition duration-150 mt-0.5 ml-0.5 ${
                          form.enforceGovEmail ? "translate-x-5" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="font-label-lg text-label-lg text-on-surface">
                        Require OTP on first login
                      </p>
                      <p className="font-body-sm text-body-sm text-on-surface-variant">
                        Mandate email OTP verification for newly onboarded office heads.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={form.requireOtpFirstLogin}
                      onClick={() =>
                        setForm({ ...form, requireOtpFirstLogin: !form.requireOtpFirstLogin })
                      }
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-primary-fixed ${
                        form.requireOtpFirstLogin ? "bg-primary-container" : "bg-outline-variant"
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-on-primary shadow-sm ring-0 transition duration-150 mt-0.5 ml-0.5 ${
                          form.requireOtpFirstLogin ? "translate-x-5" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="font-label-lg text-label-lg text-on-surface">
                        Auto-escalate overdue &gt;24h
                      </p>
                      <p className="font-body-sm text-body-sm text-on-surface-variant">
                        Automatically route SLA-breached grievances to the Department Head.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={form.autoEscalateOverdue24h}
                      onClick={() =>
                        setForm({ ...form, autoEscalateOverdue24h: !form.autoEscalateOverdue24h })
                      }
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-primary-fixed ${
                        form.autoEscalateOverdue24h ? "bg-primary-container" : "bg-outline-variant"
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-on-primary shadow-sm ring-0 transition duration-150 mt-0.5 ml-0.5 ${
                          form.autoEscalateOverdue24h ? "translate-x-5" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="font-label-lg text-label-lg text-on-surface">
                        Public Social Escalation Policy
                      </p>
                      <p className="font-body-sm text-body-sm text-on-surface-variant">
                        Allow automatic public escalation after 24h breach (subject to Admin global
                        kill-switch).
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={form.socialPolicyEnabled}
                      onClick={() =>
                        setForm({ ...form, socialPolicyEnabled: !form.socialPolicyEnabled })
                      }
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors duration-150 focus:outline-none focus:ring-2 focus:ring-primary-fixed ${
                        form.socialPolicyEnabled ? "bg-primary-container" : "bg-outline-variant"
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-on-primary shadow-sm ring-0 transition duration-150 mt-0.5 ml-0.5 ${
                          form.socialPolicyEnabled ? "translate-x-5" : "translate-x-0"
                        }`}
                      />
                    </button>
                  </div>
                </div>

                <div className="pt-2 flex items-center gap-4">
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 rounded-lg bg-primary-container text-on-primary font-label-lg text-label-lg hover:bg-primary transition-colors disabled:opacity-60"
                  >
                    {saving ? "Saving..." : "Save Changes"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm(initialData)}
                    className="px-2 py-2 font-label-lg text-label-lg text-on-surface-variant hover:text-on-surface transition-colors"
                  >
                    Discard
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      </main>

      {toast && (
        <div className="fixed bottom-6 right-6 flex items-center gap-2.5 px-4 py-3 rounded-lg bg-on-surface text-inverse-on-surface font-body-sm text-body-sm shadow-lg z-50">
          <span
            className="material-symbols-outlined text-[18px] text-tertiary-fixed-dim"
            style={{ fontVariationSettings: "'FILL' 1" }}
          >
            check_circle
          </span>
          <span>{toast}</span>
        </div>
      )}
    </DeptStitchLayout>
  );
};
