import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  V2ApiError,
  downloadCsvFile,
  getInitials,
  v2ApiClient,
} from "../../services/v2ApiClient";
import type {
  AdminDepartmentAreaType,
  AdminDepartmentSummary,
  AdminDepartmentsListData,
} from "../../types/v2Api";
import { AdminStitchLayout } from "./AdminStitchLayout";

const COVERAGE_BADGE: Record<AdminDepartmentAreaType, string> = {
  BOTH: "bg-primary-fixed/50 text-on-primary-fixed-variant",
  URBAN: "bg-secondary-container text-on-secondary-fixed-variant",
  RURAL: "bg-surface-container-high text-on-surface-variant",
};

function getRowKey(row: Pick<AdminDepartmentSummary, "districtCode" | "deptCode">): string {
  return `${(row.districtCode || "ALL").toUpperCase()}:${row.deptCode.toUpperCase()}`;
}

function getDistrictLabel(row: Pick<AdminDepartmentSummary, "districtCode" | "districtName">): string {
  if (row.districtName) return row.districtName;
  if (row.districtCode) return row.districtCode;
  return "Statewide";
}

export function AdminDepartmentsPage() {
  const [activeTab, setActiveTab] = useState<"all" | "active" | "pending">("all");
  const [areaFilter, setAreaFilter] = useState<"all" | AdminDepartmentAreaType>("all");
  const [districtFilter, setDistrictFilter] = useState<string>("all");
  const [groupByDistrict, setGroupByDistrict] = useState<boolean>(true);
  const [knownDistricts, setKnownDistricts] = useState<Array<{ code: string; label: string }>>([]);
  const [search, setSearch] = useState("");
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [resentKey, setResentKey] = useState<string | null>(null);
  const [resendingKey, setResendingKey] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [data, setData] = useState<AdminDepartmentsListData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDepartments = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const statusParam =
        activeTab === "active"
          ? "ACTIVE"
          : activeTab === "pending"
          ? "PENDING_OTP"
          : undefined;
      const res = await v2ApiClient.admin.getDepartments(
        {
          status: statusParam,
          areaType: areaFilter !== "all" ? areaFilter : undefined,
          districtCode: districtFilter !== "all" ? districtFilter : undefined,
          q: search.trim() || undefined,
        },
        signal
      );
      setData(res);
      setKnownDistricts((prev) => {
        const map = new Map(prev.map((d) => [d.code, d.label]));
        for (const dept of res.departments) {
          if (dept.districtCode) {
            const code = dept.districtCode.toUpperCase();
            map.set(code, dept.districtName || map.get(code) || code);
          }
        }
        return Array.from(map.entries())
          .map(([code, label]) => ({ code, label }))
          .sort((a, b) => a.label.localeCompare(b.label));
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setError(
        err instanceof V2ApiError
          ? err.message
          : "Failed to load departments directory."
      );
    } finally {
      setLoading(false);
    }
  }, [activeTab, areaFilter, districtFilter, search]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void loadDepartments(controller.signal);
    }, 150);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [loadDepartments]);

  const allRows = useMemo(() => {
    const raw = data?.departments ?? [];
    const needle = search.trim().toLowerCase();
    return raw.filter((d) => {
      if (
        districtFilter !== "all" &&
        (d.districtCode || "").toUpperCase() !== districtFilter.toUpperCase()
      ) {
        return false;
      }
      if (
        areaFilter !== "all" &&
        (d.areaType || "BOTH").toUpperCase() !== areaFilter.toUpperCase()
      ) {
        return false;
      }
      if (needle) {
        const haystack = [
          d.deptCode,
          d.deptName,
          d.districtCode,
          d.districtName,
          d.headName,
          d.headEmail,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(needle)) return false;
      }
      return true;
    });
  }, [areaFilter, data?.departments, districtFilter, search]);
  const activeRows = useMemo(
    () => allRows.filter((d) => d.status === "ACTIVE"),
    [allRows]
  );
  const pendingRows = useMemo(
    () => allRows.filter((d) => d.status === "PENDING_OTP" || d.status === "INVITED"),
    [allRows]
  );

  const groupedByDistrict = useMemo(() => {
    const groups = new Map<
      string,
      { districtCode: string; districtLabel: string; active: AdminDepartmentSummary[]; pending: AdminDepartmentSummary[] }
    >();
    const filteredByTab =
      activeTab === "active"
        ? activeRows
        : activeTab === "pending"
        ? pendingRows
        : allRows;

    for (const row of filteredByTab) {
      const code = (row.districtCode || "STATEWIDE").toUpperCase();
      const label = getDistrictLabel(row);
      const existing = groups.get(code) ?? {
        districtCode: code,
        districtLabel: label,
        active: [],
        pending: [],
      };
      if (row.status === "ACTIVE") {
        existing.active.push(row);
      } else {
        existing.pending.push(row);
      }
      groups.set(code, existing);
    }
    return Array.from(groups.values()).sort((a, b) =>
      a.districtLabel.localeCompare(b.districtLabel)
    );
  }, [activeRows, activeTab, allRows, pendingRows]);

  const toggleSelect = (key: string) => {
    setSelectedKeys((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  const toggleSelectAll = (rows: AdminDepartmentSummary[]) => {
    const keys = rows.map(getRowKey);
    const allSelected = keys.length > 0 && keys.every((k) => selectedKeys.includes(k));
    if (allSelected) {
      setSelectedKeys((prev) => prev.filter((k) => !keys.includes(k)));
    } else {
      setSelectedKeys((prev) => Array.from(new Set([...prev, ...keys])));
    }
  };

  const showToast = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(null), 2600);
  };

  const handleResendOtp = async (row: AdminDepartmentSummary) => {
    const key = getRowKey(row);
    setResendingKey(key);
    setError(null);
    try {
      const res = await v2ApiClient.admin.resendDepartmentOtp(row.deptCode, row.districtCode);
      setResentKey(key);
      showToast(
        `OTP invite resent for ${row.deptCode} (${getDistrictLabel(row)})${res.email ? ` — ${res.email}` : ""}.`
      );
      window.setTimeout(() => setResentKey(null), 2600);
    } catch (err) {
      setError(
        err instanceof V2ApiError
          ? err.message
          : `Failed to resend OTP for ${row.deptCode}.`
      );
    } finally {
      setResendingKey(null);
    }
  };

  const handleExportCsv = () => {
    const exportRows =
      selectedKeys.length > 0
        ? allRows.filter((r) => selectedKeys.includes(getRowKey(r)))
        : allRows;
    if (exportRows.length === 0) {
      showToast("No department rows to export.");
      return;
    }
    downloadCsvFile(
      districtFilter !== "all"
        ? `jansetu-departments-${districtFilter.toLowerCase()}.csv`
        : "jansetu-departments.csv",
      [
        "District Code",
        "District",
        "Dept Code",
        "Department Name",
        "Offices",
        "Area Coverage",
        "Dept Head",
        "Head Email",
        "SLA %",
        "AI Auto-Handled",
        "Status",
      ],
      exportRows.map((r) => [
        r.districtCode || "",
        getDistrictLabel(r),
        r.deptCode,
        r.deptName,
        r.officesCount,
        r.areaType,
        r.headName,
        r.headEmail,
        typeof r.slaCompliancePct === "number" ? r.slaCompliancePct.toFixed(1) : "",
        r.aiAutoHandledCount ?? 0,
        r.status,
      ])
    );
    showToast(`Exported ${exportRows.length} department(s) to CSV.`);
  };

  const renderTableRows = (rows: AdminDepartmentSummary[], isPendingSection: boolean) => {
    if (loading) {
      return Array.from({ length: 3 }).map((_, idx) => (
        <tr key={idx} className="animate-pulse">
          {Array.from({ length: 10 }).map((__, colIdx) => (
            <td key={colIdx} className="px-4 py-3.5">
              <div className="h-4 rounded bg-surface-container-high w-full max-w-[110px]" />
            </td>
          ))}
        </tr>
      ));
    }

    if (rows.length === 0) {
      return (
        <tr>
          <td colSpan={10} className="px-4 py-8 text-center">
            <p className="font-body-md text-body-md text-on-surface-variant">
              {isPendingSection
                ? "No departments pending head OTP verification."
                : search.trim() || districtFilter !== "all"
                ? "No departments match the current filters."
                : "No active departments found."}
            </p>
            {!isPendingSection && !search.trim() && districtFilter === "all" && (
              <Link
                to="/admin/departments/new"
                className="inline-flex items-center gap-1.5 mt-3 px-3.5 py-1.5 rounded-lg bg-primary-container text-on-primary font-label-md text-label-md hover:bg-primary transition-colors"
              >
                + Add Department
              </Link>
            )}
          </td>
        </tr>
      );
    }

    return rows.map((row) => {
      const key = getRowKey(row);
      const checked = selectedKeys.includes(key);
      const isPending = row.status === "PENDING_OTP" || row.status === "INVITED";
      return (
        <tr
          key={key}
          className={`hover:bg-surface-container-low/50 transition-colors ${
            checked ? "bg-primary-fixed/20" : ""
          }`}
        >
          <td className="px-4 py-3">
            <input
              type="checkbox"
              checked={checked}
              onChange={() => toggleSelect(key)}
              aria-label={`Select ${row.deptCode} in ${getDistrictLabel(row)}`}
              className="rounded border-outline-variant text-primary-container focus:ring-primary-fixed"
            />
          </td>
          <td className="px-4 py-3 whitespace-nowrap">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-surface-container-low border border-outline-variant/70 font-label-md text-label-md text-on-surface">
              <span>{getDistrictLabel(row)}</span>
              {row.districtCode && (
                <span className="font-label-mono text-[11px] text-on-surface-variant">
                  ({row.districtCode})
                </span>
              )}
            </span>
          </td>
          <td className="px-4 py-3 font-label-mono text-label-mono text-on-surface-variant whitespace-nowrap">
            {row.deptCode}
          </td>
          <td className="px-4 py-3 font-label-lg text-label-lg text-on-surface whitespace-nowrap">
            {row.deptName}
          </td>
          <td className="px-4 py-3 text-on-surface-variant whitespace-nowrap">
            {row.officesCount} Offices
          </td>
          <td className="px-4 py-3 whitespace-nowrap">
            <span
              className={`inline-flex items-center font-label-md text-label-md px-2 py-0.5 rounded-full ${COVERAGE_BADGE[row.areaType]}`}
            >
              {row.areaType}
            </span>
          </td>
          <td className="px-4 py-3 whitespace-nowrap">
            <div className="flex items-center gap-2.5">
              <div
                className={`w-7 h-7 rounded-full flex items-center justify-center font-label-md text-label-md shrink-0 ${
                  isPending
                    ? "bg-surface-container-high text-on-surface-variant"
                    : "bg-secondary-container text-on-secondary-fixed-variant"
                }`}
              >
                {row.headName ? getInitials(row.headName) : "?"}
              </div>
              <span
                className={`font-label-lg text-label-lg ${
                  isPending ? "text-on-surface-variant" : "text-on-surface"
                }`}
              >
                {row.headName || "Pending Head"}
              </span>
              {isPending ? (
                <span className="inline-flex items-center gap-1 bg-error-container/50 text-on-error-container font-label-md text-label-md px-2 py-0.5 rounded-full">
                  Pending OTP
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 bg-tertiary-fixed/40 text-on-tertiary-fixed-variant font-label-md text-label-md px-2 py-0.5 rounded-full">
                  <span className="material-symbols-outlined" style={{ fontSize: 13 }}>
                    verified
                  </span>
                  {row.headEmail.split("@")[1] || "Verified"}
                </span>
              )}
            </div>
          </td>
          <td
            className={`px-4 py-3 font-label-mono text-label-mono whitespace-nowrap ${
              typeof row.slaCompliancePct === "number"
                ? "text-tertiary"
                : "text-on-surface-variant"
            }`}
          >
            {typeof row.slaCompliancePct === "number"
              ? `${row.slaCompliancePct.toFixed(1)}%`
              : "—"}
          </td>
          <td className="px-4 py-3 font-label-mono text-label-mono text-on-surface whitespace-nowrap">
            {row.aiAutoHandledCount ?? 0}
          </td>
          <td className="px-4 py-3 text-right whitespace-nowrap">
            {isPending ? (
              <button
                type="button"
                disabled={resendingKey === key}
                onClick={() => void handleResendOtp(row)}
                className="bg-surface-container-lowest border border-outline-variant text-on-surface hover:bg-surface-container-low font-label-md text-label-md px-3 py-1.5 rounded-lg transition-colors disabled:opacity-60"
              >
                {resendingKey === key
                  ? "Sending..."
                  : resentKey === key
                  ? "OTP Sent ✓"
                  : "Resend OTP"}
              </button>
            ) : (
              <Link
                to={`/admin/departments/${encodeURIComponent(row.deptCode)}?districtCode=${encodeURIComponent(row.districtCode || "")}`}
                className="inline-block bg-surface-container-lowest border border-outline-variant text-on-surface hover:bg-surface-container-low font-label-md text-label-md px-3 py-1.5 rounded-lg transition-colors"
              >
                Inspect
              </Link>
            )}
          </td>
        </tr>
      );
    });
  };

  const renderDepartmentTable = (rows: AdminDepartmentSummary[], isPendingSection: boolean) => (
    <div className="bg-surface-container-lowest border border-outline-variant/70 rounded-xl overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[1040px] text-left border-collapse">
          <thead>
            <tr className="border-b border-outline-variant/60 bg-surface-container-low/50 text-on-surface-variant font-label-md text-label-md">
              <th className="w-10 px-4 py-2.5">
                <input
                  type="checkbox"
                  checked={
                    rows.length > 0 && rows.every((d) => selectedKeys.includes(getRowKey(d)))
                  }
                  onChange={() => toggleSelectAll(rows)}
                  aria-label="Select all departments in this table"
                  className="rounded border-outline-variant text-primary-container focus:ring-primary-fixed"
                />
              </th>
              <th className="px-4 py-2.5">District</th>
              <th className="px-4 py-2.5">Dept Code</th>
              <th className="px-4 py-2.5">Department Name</th>
              <th className="px-4 py-2.5">Offices</th>
              <th className="px-4 py-2.5">Area Coverage</th>
              <th className="px-4 py-2.5">Dept Head</th>
              <th className="px-4 py-2.5">SLA %</th>
              <th className="px-4 py-2.5">AI Auto-Handled</th>
              <th className="px-4 py-2.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-outline-variant/50 font-body-md text-body-md">
            {renderTableRows(rows, isPendingSection)}
          </tbody>
        </table>
      </div>
    </div>
  );

  const counts = {
    all: allRows.length,
    active: activeRows.length,
    pending: pendingRows.length,
  };

  return (
    <AdminStitchLayout
      activeKey="departments"
      showFooter
      stateLabel={data?.stateLabel}
      breadcrumb={[
        { label: "Admin", to: "/admin/dashboard" },
        { label: "Departments" },
      ]}
      headerSearch={{
        placeholder: "Search departments, districts, heads...",
        value: search,
        onChange: setSearch,
        widthClass: "w-64",
      }}
    >
      {/* Layered Toolbar: Underline Tabs */}
      <div className="bg-surface-container-lowest border-b border-outline-variant/60 px-4 sm:px-6 pt-3">
        <div className="flex items-center gap-4 sm:gap-6 overflow-x-auto max-w-full">
          {(
            [
              { id: "all", label: `All Departments (${counts.all})` },
              { id: "active", label: `Active (${counts.active})` },
              { id: "pending", label: `Pending Head OTP (${counts.pending})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`pb-3 border-b-2 font-label-lg text-label-lg transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? "border-primary-container text-primary-container"
                  : "border-transparent text-on-surface-variant hover:text-on-surface"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Filter Pill Row */}
      <div className="px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          {data?.stateLabel && (
            <span className="inline-flex items-center gap-1.5 bg-surface-container-lowest border border-outline-variant/70 text-on-surface font-label-md text-label-md px-2.5 py-1 rounded-full">
              State: {data.stateLabel}
            </span>
          )}
          <select
            aria-label="Filter by district"
            value={districtFilter}
            onChange={(e) => setDistrictFilter(e.target.value)}
            className="inline-flex items-center bg-surface-container-lowest border border-outline-variant/70 text-on-surface hover:border-primary-container font-label-md text-label-md px-3 py-1 rounded-full focus:outline-none focus:border-primary-container cursor-pointer"
          >
            <option value="all">District: All ({knownDistricts.length})</option>
            {knownDistricts.map((dist) => (
              <option key={dist.code} value={dist.code}>
                {dist.label} ({dist.code})
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by area type"
            value={areaFilter}
            onChange={(e) =>
              setAreaFilter(e.target.value as "all" | AdminDepartmentAreaType)
            }
            className="inline-flex items-center bg-surface-container-lowest border border-outline-variant/70 text-on-surface-variant hover:text-on-surface font-label-md text-label-md px-2.5 py-1 rounded-full focus:outline-none focus:border-primary-container cursor-pointer"
          >
            <option value="all">Area: All</option>
            <option value="URBAN">Area: Urban</option>
            <option value="RURAL">Area: Rural</option>
            <option value="BOTH">Area: Both</option>
          </select>
          <button
            type="button"
            onClick={() => setGroupByDistrict((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 border font-label-md text-label-md px-3 py-1 rounded-full transition-colors ${
              groupByDistrict
                ? "bg-primary-fixed/60 border-primary-container text-primary"
                : "bg-surface-container-lowest border-outline-variant/70 text-on-surface-variant hover:text-on-surface"
            }`}
          >
            <span className="material-symbols-outlined" style={{ fontSize: 15 }}>
              location_city
            </span>
            <span>{groupByDistrict ? "Grouped by District" : "Group by District"}</span>
          </button>
          {(search || areaFilter !== "all" || districtFilter !== "all" || activeTab !== "all") && (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setAreaFilter("all");
                setDistrictFilter("all");
                setActiveTab("all");
              }}
              className="text-on-surface-variant hover:text-primary-container font-label-md text-label-md px-2 py-1 transition-colors"
            >
              Clear filters
            </button>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 bg-surface-container-lowest border border-outline-variant text-on-surface hover:bg-surface-container-low font-label-lg text-label-lg px-3.5 py-2 rounded-lg transition-colors whitespace-nowrap"
          >
            <span className="material-symbols-outlined" style={{ fontSize: 16 }}>
              download
            </span>
            Export CSV
          </button>
          <Link
            to="/admin/departments/new"
            className="inline-flex items-center gap-1.5 bg-primary-container text-on-primary hover:bg-primary font-label-lg text-label-lg px-4 py-2 rounded-lg transition-colors whitespace-nowrap"
          >
            <span>+ Add Department</span>
          </Link>
        </div>
      </div>

      {/* Tables */}
      <main className="px-4 sm:px-6 pb-8 flex-1 space-y-6">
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
              onClick={() => void loadDepartments()}
              className="px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-outline-variant text-on-surface font-label-md text-label-md hover:bg-surface-container-low transition-colors"
            >
              Retry
            </button>
          </div>
        )}

        {groupByDistrict && !loading ? (
          groupedByDistrict.length === 0 ? (
            renderDepartmentTable([], activeTab === "pending")
          ) : (
            groupedByDistrict.map((group) => {
              const combinedRows = [...group.active, ...group.pending];
              return (
                <section key={group.districtCode} className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 bg-primary-fixed text-on-primary-fixed-variant font-label-lg text-label-lg px-3 py-1 rounded-full">
                        <span className="material-symbols-outlined" style={{ fontSize: 16 }}>
                          location_on
                        </span>
                        {group.districtLabel}
                      </span>
                      <span className="font-label-mono text-label-mono text-on-surface-variant">
                        {group.districtCode}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 font-label-md text-label-md">
                      <span className="px-2.5 py-0.5 rounded-full bg-tertiary-fixed/40 text-on-tertiary-fixed-variant">
                        {group.active.length} Active
                      </span>
                      {group.pending.length > 0 && (
                        <span className="px-2.5 py-0.5 rounded-full bg-error-container/50 text-on-error-container">
                          {group.pending.length} Pending OTP
                        </span>
                      )}
                    </div>
                  </div>
                  {renderDepartmentTable(combinedRows, activeTab === "pending")}
                </section>
              );
            })
          )
        ) : (
          <>
            {(activeTab === "all" || activeTab === "active") && (
              <section className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 bg-tertiary-fixed/40 text-on-tertiary-fixed-variant font-label-md text-label-md px-2.5 py-1 rounded-full">
                    <span className="w-1.5 h-1.5 rounded-full bg-tertiary" />
                    ACTIVE • {activeRows.length}
                  </span>
                </div>
                {renderDepartmentTable(activeRows, false)}
              </section>
            )}

            {(activeTab === "all" || activeTab === "pending") && (
              <section className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 bg-error-container/50 text-on-error-container font-label-md text-label-md px-2.5 py-1 rounded-full">
                    <span className="w-1.5 h-1.5 rounded-full bg-error" />
                    PENDING OTP • {pendingRows.length}
                  </span>
                </div>
                {renderDepartmentTable(pendingRows, true)}
              </section>
            )}
          </>
        )}
      </main>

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
