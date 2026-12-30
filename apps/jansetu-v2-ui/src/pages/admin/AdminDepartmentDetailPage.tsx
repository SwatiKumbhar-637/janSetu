import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import {
  V2ApiError,
  downloadCsvFile,
  getInitials,
  isAllowedGovEmail,
  v2ApiClient,
} from "../../services/v2ApiClient";
import type {
  AdminDepartmentAreaType,
  AdminDepartmentDetailData,
} from "../../types/v2Api";
import { AdminStitchLayout } from "./AdminStitchLayout";

const AREA_BADGE: Record<AdminDepartmentAreaType, string> = {
  BOTH: "bg-secondary-container text-on-secondary-container",
  RURAL: "bg-tertiary-fixed text-on-tertiary-fixed-variant",
  URBAN: "bg-primary-fixed text-on-primary-fixed-variant",
};

export function AdminDepartmentDetailPage() {
  const { deptId } = useParams<{ deptId: string }>();
  const [searchParams] = useSearchParams();
  const activeCode = (deptId || "").toUpperCase();
  const activeDistrict = (searchParams.get("districtCode") || "").toUpperCase();

  const [search, setSearch] = useState("");
  const [data, setData] = useState<AdminDepartmentDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Reassign Dept Head modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [headName, setHeadName] = useState("");
  const [headEmail, setHeadEmail] = useState("");
  const [headDesignation, setHeadDesignation] = useState("");
  const [headAisId, setHeadAisId] = useState("");
  const [headPhone, setHeadPhone] = useState("");
  const [reason, setReason] = useState("");
  const [reassigning, setReassigning] = useState(false);
  const [reassignError, setReassignError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const loadDetail = useCallback(async (signal?: AbortSignal) => {
    if (!activeCode) {
      setError("Department code is missing from route.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await v2ApiClient.admin.getDepartmentByCode(activeCode, signal, activeDistrict || undefined);
      setData(res);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setError(
        err instanceof V2ApiError
          ? err.message
          : `Failed to load details for department ${activeCode}.`
      );
    } finally {
      setLoading(false);
    }
  }, [activeCode, activeDistrict]);

  useEffect(() => {
    const controller = new AbortController();
    void loadDetail(controller.signal);
    return () => controller.abort();
  }, [loadDetail]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2800);
  };

  const offices = data?.offices ?? [];
  const filteredOffices = offices.filter((office) => {
    const q = search.toLowerCase().trim();
    if (!q) return true;
    return `${office.officeCode} ${office.officeName} ${office.headName} ${office.headEmail}`
      .toLowerCase()
      .includes(q);
  });

  const handleExportCsv = () => {
    if (offices.length === 0) {
      showToast("No offices available to export.");
      return;
    }
    downloadCsvFile(
      `${activeCode.toLowerCase()}-offices.csv`,
      ["Office Code", "Office Name", "Area Type", "Office Head", "Head Email", "Villages", "SLA %", "Status"],
      offices.map((o) => [
        o.officeCode,
        o.officeName,
        o.areaType,
        o.headName,
        o.headEmail,
        o.villagesCount,
        typeof o.slaCompliancePct === "number" ? o.slaCompliancePct.toFixed(1) : "",
        o.status,
      ])
    );
    showToast(`Exported ${offices.length} office(s) to CSV.`);
  };

  const handleOpenReassign = () => {
    setReassignError(null);
    setHeadName("");
    setHeadEmail("");
    setHeadDesignation("");
    setHeadAisId("");
    setHeadPhone("");
    setReason("");
    setModalOpen(true);
  };

  const handleReassignSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setReassignError(null);

    const normalizedEmail = headEmail.trim().toLowerCase();
    if (!headName.trim()) {
      setReassignError("New Department Head full name is required.");
      return;
    }
    if (!normalizedEmail || !isAllowedGovEmail(normalizedEmail)) {
      setReassignError(
        "Email must end in .gov.in, .nic.in, or allowlisted utility domain (e.g. nhai.org)."
      );
      return;
    }

    setReassigning(true);
    try {
      const updated = await v2ApiClient.admin.reassignDeptHead(activeCode, {
        stateCode: dept?.stateCode,
        districtCode: dept?.districtCode,
        fullName: headName.trim(),
        email: normalizedEmail,
        designation: headDesignation.trim() || undefined,
        aisId: headAisId.trim() || undefined,
        phone: headPhone.trim() || undefined,
        reason: reason.trim() || undefined,
      });
      setData(updated);
      setModalOpen(false);
      showToast(`Department Head reassigned to ${headName.trim()}.`);
    } catch (err) {
      setReassignError(
        err instanceof V2ApiError
          ? err.message
          : "Failed to reassign Department Head."
      );
    } finally {
      setReassigning(false);
    }
  };

  const dept = data?.department;

  return (
    <AdminStitchLayout
      activeKey="departments"
      breadcrumb={[
        { label: "Admin", to: "/admin/dashboard" },
        { label: "Departments", to: "/admin/departments" },
        { label: activeCode || "Detail", mono: true },
      ]}
      headerSearch={{
        placeholder: "Search offices, heads...",
        value: search,
        onChange: setSearch,
        widthClass: "w-72",
      }}
    >
      <main className="p-4 sm:p-6 space-y-6 flex-1 max-w-[1440px] w-full mx-auto">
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
              onClick={() => void loadDetail()}
              className="px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-outline-variant text-on-surface font-label-md text-label-md hover:bg-surface-container-low transition-colors"
            >
              Retry
            </button>
          </div>
        )}

        {/* Hero Header Card */}
        <section className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 sm:gap-6">
          {loading ? (
            <div className="space-y-3 animate-pulse w-full max-w-md">
              <div className="h-5 w-32 rounded bg-surface-container-high" />
              <div className="h-7 w-64 rounded bg-surface-container-high" />
              <div className="h-4 w-80 rounded bg-surface-container-high" />
            </div>
          ) : (
            <div className="space-y-2 min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="px-2.5 py-0.5 rounded bg-surface-container text-on-surface font-label-mono text-label-mono border border-outline-variant">
                  {dept?.deptCode || activeCode}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-label-md text-label-md ${
                    dept?.status === "ACTIVE"
                      ? "bg-tertiary-fixed text-on-tertiary-fixed-variant"
                      : "bg-error-container/60 text-on-error-container"
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      dept?.status === "ACTIVE" ? "bg-tertiary" : "bg-error"
                    }`}
                  />
                  {dept?.status || "UNKNOWN"}
                </span>
              </div>
              <h1 className="font-headline-md text-headline-md text-on-surface">
                {dept?.deptName || activeCode}
              </h1>
              <p className="font-body-md text-body-md text-on-surface-variant break-words">
                {dept?.districtName || dept?.districtCode || "All Districts"} • Managed by{" "}
                {dept?.headName || "Unassigned"}
                {dept?.headEmail ? (
                  <>
                    {" "}
                    (<span className="text-on-surface">{dept.headEmail}</span>)
                  </>
                ) : null}
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-surface-container-lowest border border-outline-variant text-on-surface hover:bg-surface-container-low transition-colors font-label-lg text-label-lg whitespace-nowrap"
            >
              <span className="material-symbols-outlined" style={{ fontSize: 18 }}>
                download
              </span>
              <span>Export Report</span>
            </button>
            <button
              type="button"
              onClick={handleOpenReassign}
              disabled={!dept}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-container text-on-primary hover:bg-primary transition-colors font-label-lg text-label-lg whitespace-nowrap disabled:opacity-60"
            >
              <span className="material-symbols-outlined" style={{ fontSize: 18 }}>
                manage_accounts
              </span>
              <span>Reassign Dept Head</span>
            </button>
          </div>
        </section>

        {/* 4 KPI Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {loading ? (
            Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 animate-pulse space-y-3"
              >
                <div className="h-4 w-28 rounded bg-surface-container-high" />
                <div className="h-8 w-16 rounded bg-surface-container-high" />
              </div>
            ))
          ) : (
            <>
              <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 flex flex-col justify-between">
                <div className="flex items-center justify-between text-on-surface-variant">
                  <span className="font-label-md text-label-md">Offices Under Dept</span>
                  <span className="material-symbols-outlined text-primary" style={{ fontSize: 20 }}>
                    apartment
                  </span>
                </div>
                <div className="mt-3 font-headline-lg text-headline-lg text-on-surface">
                  {data?.stats.officesCount ?? 0}
                </div>
              </div>

              <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 flex flex-col justify-between">
                <div className="flex items-center justify-between text-on-surface-variant">
                  <span className="font-label-md text-label-md">Villages Covered</span>
                  <span className="material-symbols-outlined text-primary" style={{ fontSize: 20 }}>
                    location_on
                  </span>
                </div>
                <div className="mt-3 font-headline-lg text-headline-lg text-on-surface">
                  {(data?.stats.villagesCovered ?? 0).toLocaleString()}
                </div>
              </div>

              <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 flex flex-col justify-between">
                <div className="flex items-center justify-between text-on-surface-variant">
                  <span className="font-label-md text-label-md">Avg SLA Compliance</span>
                  <span className="material-symbols-outlined text-tertiary" style={{ fontSize: 20 }}>
                    verified
                  </span>
                </div>
                <div className="mt-3 font-headline-lg text-headline-lg text-on-surface">
                  {typeof data?.stats.avgSlaPct === "number"
                    ? `${data.stats.avgSlaPct.toFixed(1)}%`
                    : "—"}
                </div>
              </div>

              <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 flex flex-col justify-between">
                <div className="flex items-center justify-between text-on-surface-variant">
                  <span className="font-label-md text-label-md">AI-Handled Issues (30d)</span>
                  <span className="material-symbols-outlined text-primary" style={{ fontSize: 20 }}>
                    auto_awesome
                  </span>
                </div>
                <div className="mt-3 font-headline-lg text-headline-lg text-on-surface">
                  {(data?.stats.aiHandled30d ?? 0).toLocaleString()}
                </div>
              </div>
            </>
          )}
        </section>

        {/* 8 / 4 Split */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Offices Table */}
          <div className="lg:col-span-8 bg-surface-container-lowest border border-outline-variant rounded-xl overflow-hidden min-w-0">
            <div className="px-4 sm:px-6 py-4 border-b border-outline-variant flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-headline-sm text-headline-sm text-on-surface">
                Offices Under This Department ({offices.length})
              </h2>
              <span className="font-label-md text-label-md text-on-surface-variant">
                Read-only monitoring
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[740px] text-left border-collapse">
                <thead>
                  <tr className="bg-surface-container-low border-b border-outline-variant text-on-surface-variant font-label-md text-label-md">
                    <th className="py-3 px-4">Office Code</th>
                    <th className="py-3 px-4">Office Name</th>
                    <th className="py-3 px-4">Area Type</th>
                    <th className="py-3 px-4">Office Head</th>
                    <th className="py-3 px-4 text-right">Villages</th>
                    <th className="py-3 px-4">SLA %</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant font-body-sm text-body-sm">
                  {loading ? (
                    Array.from({ length: 4 }).map((_, idx) => (
                      <tr key={idx} className="animate-pulse">
                        {Array.from({ length: 7 }).map((__, colIdx) => (
                          <td key={colIdx} className="py-3.5 px-4">
                            <div className="h-4 rounded bg-surface-container-high w-full max-w-[110px]" />
                          </td>
                        ))}
                      </tr>
                    ))
                  ) : filteredOffices.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 px-4 text-center text-on-surface-variant font-body-md text-body-md">
                        {search.trim()
                          ? `No offices match "${search.trim()}".`
                          : "No offices have been created under this department yet."}
                      </td>
                    </tr>
                  ) : (
                    filteredOffices.map((office) => (
                      <tr
                        key={office.officeId || office.officeCode}
                        className="hover:bg-surface-container-low transition-colors"
                      >
                        <td className="py-3.5 px-4 font-label-mono text-label-mono text-on-surface whitespace-nowrap">
                          {office.officeCode}
                        </td>
                        <td className="py-3.5 px-4 font-label-lg text-label-lg text-on-surface whitespace-nowrap">
                          {office.officeName}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded-full font-label-md text-label-md ${AREA_BADGE[office.areaType]}`}
                          >
                            {office.areaType}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="text-on-surface font-label-lg text-label-lg">
                            {office.headName || "Unassigned"}
                          </div>
                          <div className="text-on-surface-variant font-body-sm text-body-sm">
                            {office.headEmail || "—"}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right text-on-surface">
                          {office.villagesCount}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {typeof office.slaCompliancePct === "number" ? (
                            <div className="flex items-center gap-2">
                              <div className="w-16 h-1.5 rounded-full bg-surface-container-highest overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    office.slaCompliancePct >= 90
                                      ? "bg-tertiary"
                                      : "bg-primary-container"
                                  }`}
                                  style={{ width: `${Math.min(100, Math.max(0, office.slaCompliancePct))}%` }}
                                />
                              </div>
                              <span className="font-label-mono text-label-mono text-on-surface">
                                {Math.round(office.slaCompliancePct)}%
                              </span>
                            </div>
                          ) : (
                            <span className="font-label-mono text-label-mono text-on-surface-variant">
                              —
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {office.status === "ACTIVE" ? (
                            <span className="px-2.5 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-fixed-variant font-label-md text-label-md">
                              Active
                            </span>
                          ) : (
                            <span className="px-2.5 py-0.5 rounded-full bg-error-container text-on-error-container font-label-md text-label-md">
                              {office.status.replace(/_/g, " ")}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right Column Cards */}
          <div className="lg:col-span-4 space-y-6 min-w-0">
            <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-headline-sm text-headline-sm text-on-surface">
                  Department Head
                </h2>
                <span className="material-symbols-outlined text-on-surface-variant" style={{ fontSize: 20 }}>
                  badge
                </span>
              </div>
              {loading ? (
                <div className="space-y-3 animate-pulse">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-full bg-surface-container-high" />
                    <div className="space-y-2 flex-1">
                      <div className="h-4 w-32 rounded bg-surface-container-high" />
                      <div className="h-3 w-40 rounded bg-surface-container-high" />
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-3.5">
                    <div className="w-12 h-12 rounded-full bg-primary-fixed text-on-primary-fixed-variant flex items-center justify-center font-headline-sm text-headline-sm shrink-0">
                      {getInitials(dept?.headName || "DH")}
                    </div>
                    <div className="min-w-0">
                      <div className="font-label-lg text-label-lg text-on-surface">
                        {dept?.headName || "Unassigned"}
                      </div>
                      <div className="font-body-sm text-body-sm text-on-surface-variant">
                        {dept?.headDesignation || "Department Head"}
                      </div>
                    </div>
                  </div>
                  <div className="pt-3 border-t border-outline-variant space-y-3 font-body-sm text-body-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-on-surface-variant">AIS ID</span>
                      <span className="font-label-mono text-label-mono text-on-surface">
                        {dept?.aisId || "—"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-on-surface-variant shrink-0">Email</span>
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-on-surface truncate">
                          {dept?.headEmail || "—"}
                        </span>
                        {dept?.headEmail && dept?.status === "ACTIVE" && (
                          <span className="px-2 py-0.5 rounded-full bg-tertiary-fixed text-on-tertiary-fixed-variant font-label-md text-label-md shrink-0">
                            Verified
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-on-surface-variant">Mobile</span>
                      <span className="font-label-mono text-label-mono text-on-surface">
                        {dept?.headPhone || "—"}
                      </span>
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-headline-sm text-headline-sm text-on-surface">
                  Agentic AI Activity
                </h2>
                <span className="material-symbols-outlined text-primary" style={{ fontSize: 20 }}>
                  smart_toy
                </span>
              </div>
              <div className="space-y-3">
                <div className="flex items-center justify-between p-3 rounded-lg bg-surface-container-low">
                  <span className="font-body-md text-body-md text-on-surface-variant">
                    AI Flags caught
                  </span>
                  <span className="font-headline-sm text-headline-sm text-on-surface">
                    {data?.aiActivity.flagsCaught ?? 0}
                  </span>
                </div>
                <div className="flex items-center justify-between p-3 rounded-lg bg-surface-container-low">
                  <span className="font-body-md text-body-md text-on-surface-variant">
                    Social Escalations routed
                  </span>
                  <span className="font-headline-sm text-headline-sm text-on-surface">
                    {data?.aiActivity.socialEscalationsRouted ?? 0}
                  </span>
                </div>
                <div className="flex items-center justify-between p-3 rounded-lg bg-surface-container-low">
                  <span className="font-body-md text-body-md text-on-surface-variant">
                    Auto-verified
                  </span>
                  <span className="font-headline-sm text-headline-sm text-tertiary">
                    {typeof data?.aiActivity.autoVerifiedPct === "number"
                      ? `${Math.round(data.aiActivity.autoVerifiedPct)}%`
                      : "—"}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Reassign Dept Head Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-inverse-surface/40 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reassign-modal-title"
        >
          <div className="w-full max-w-md rounded-xl bg-surface-container-lowest border border-outline-variant shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-outline-variant flex items-center justify-between">
              <h2
                id="reassign-modal-title"
                className="font-headline-sm text-headline-sm text-on-surface"
              >
                Reassign Department Head
              </h2>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg text-on-surface-variant hover:bg-surface-container-low"
              >
                <span className="material-symbols-outlined" style={{ fontSize: 20 }}>
                  close
                </span>
              </button>
            </div>

            <form onSubmit={handleReassignSubmit} className="p-5 space-y-4">
              {reassignError && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-error-container/50 border border-error-container text-on-error-container font-body-sm text-body-sm"
                >
                  {reassignError}
                </div>
              )}

              <div>
                <label className="block font-label-md text-label-md text-on-surface mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={headName}
                  onChange={(e) => setHeadName(e.target.value)}
                  placeholder="Enter new Dept Head name"
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-lowest border border-outline-variant font-body-md text-body-md text-on-surface focus:outline-none focus:border-primary-container focus:ring-2 focus:ring-primary-fixed"
                />
              </div>

              <div>
                <label className="block font-label-md text-label-md text-on-surface mb-1">
                  Official Email *
                </label>
                <input
                  type="email"
                  required
                  value={headEmail}
                  onChange={(e) => setHeadEmail(e.target.value)}
                  placeholder="officer@gov.in or pd.weh@nhai.org"
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-lowest border border-outline-variant font-body-md text-body-md text-on-surface focus:outline-none focus:border-primary-container focus:ring-2 focus:ring-primary-fixed"
                />
                <p className="mt-1 font-body-sm text-body-sm text-on-surface-variant">
                  Allowed: .gov.in, .nic.in, nhai.org
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-label-md text-label-md text-on-surface mb-1">
                    Designation
                  </label>
                  <input
                    type="text"
                    value={headDesignation}
                    onChange={(e) => setHeadDesignation(e.target.value)}
                    placeholder="Optional"
                    className="w-full px-3 py-2 rounded-lg bg-surface-container-lowest border border-outline-variant font-body-md text-body-md text-on-surface focus:outline-none focus:border-primary-container focus:ring-2 focus:ring-primary-fixed"
                  />
                </div>
                <div>
                  <label className="block font-label-md text-label-md text-on-surface mb-1">
                    AIS ID
                  </label>
                  <input
                    type="text"
                    value={headAisId}
                    onChange={(e) => setHeadAisId(e.target.value)}
                    placeholder="Optional"
                    className="w-full px-3 py-2 rounded-lg bg-surface-container-lowest border border-outline-variant font-label-mono text-label-mono text-on-surface focus:outline-none focus:border-primary-container focus:ring-2 focus:ring-primary-fixed"
                  />
                </div>
              </div>

              <div>
                <label className="block font-label-md text-label-md text-on-surface mb-1">
                  Mobile Number
                </label>
                <input
                  type="tel"
                  value={headPhone}
                  onChange={(e) => setHeadPhone(e.target.value)}
                  placeholder="Optional"
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-lowest border border-outline-variant font-body-md text-body-md text-on-surface focus:outline-none focus:border-primary-container focus:ring-2 focus:ring-primary-fixed"
                />
              </div>

              <div>
                <label className="block font-label-md text-label-md text-on-surface mb-1">
                  Reason for Reassignment
                </label>
                <textarea
                  rows={2}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Transfer / administrative order reference"
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-lowest border border-outline-variant font-body-md text-body-md text-on-surface focus:outline-none focus:border-primary-container focus:ring-2 focus:ring-primary-fixed"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-surface-container-lowest border border-outline-variant text-on-surface font-label-lg text-label-lg hover:bg-surface-container-low"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={reassigning}
                  className="px-4 py-2 rounded-lg bg-primary-container text-on-primary font-label-lg text-label-lg hover:bg-primary disabled:opacity-60"
                >
                  {reassigning ? "Reassigning..." : "Confirm Reassignment"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-inverse-surface text-inverse-on-surface font-body-sm text-body-sm shadow-lg">
          <span className="material-symbols-outlined text-tertiary-fixed-dim" style={{ fontSize: 18 }}>
            check_circle
          </span>
          <span>{toast}</span>
        </div>
      )}
    </AdminStitchLayout>
  );
}
