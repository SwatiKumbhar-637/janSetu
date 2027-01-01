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
import {
  ActionPill,
  EmptyState,
  FilterToolbar,
  KpiStrip,
  TableSkeleton,
  ToastBanner,
} from "../../components/ui/Primitives";
import { AdminStitchLayout } from "./AdminStitchLayout";

const PAGE_SIZE = 20;

const AREA_LABELS: Record<AdminDepartmentAreaType, string> = {
  BOTH: "Both",
  URBAN: "Urban",
  RURAL: "Rural",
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
  const [collapsedDistricts, setCollapsedDistricts] = useState<Record<string, boolean>>({});
  const [hasInitializedCollapse, setHasInitializedCollapse] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [knownDistricts, setKnownDistricts] = useState<Array<{ code: string; label: string }>>([]);
  const [search, setSearch] = useState("");
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [resentKey, setResentKey] = useState<string | null>(null);
  const [resendingKey, setResendingKey] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [data, setData] = useState<AdminDepartmentsListData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDepartments = useCallback(
    async (signal?: AbortSignal) => {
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
          err instanceof V2ApiError ? err.message : "Failed to load departments directory."
        );
      } finally {
        setLoading(false);
      }
    },
    [activeTab, areaFilter, districtFilter, search]
  );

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

  // Reset pagination whenever filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, areaFilter, districtFilter, search, groupByDistrict]);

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

  const activeRows = useMemo(() => allRows.filter((d) => d.status === "ACTIVE"), [allRows]);
  const pendingRows = useMemo(
    () => allRows.filter((d) => d.status === "PENDING_OTP" || d.status === "INVITED"),
    [allRows]
  );

  const visibleRows = useMemo(() => {
    if (activeTab === "active") return activeRows;
    if (activeTab === "pending") return pendingRows;
    return allRows;
  }, [activeRows, activeTab, allRows, pendingRows]);

  const totalOffices = useMemo(
    () => allRows.reduce((acc, r) => acc + (r.officesCount || 0), 0),
    [allRows]
  );

  const groupedByDistrict = useMemo(() => {
    const groups = new Map<
      string,
      {
        districtCode: string;
        districtLabel: string;
        rows: AdminDepartmentSummary[];
        activeCount: number;
        pendingCount: number;
        officesCount: number;
      }
    >();

    for (const row of visibleRows) {
      const code = (row.districtCode || "STATEWIDE").toUpperCase();
      const label = getDistrictLabel(row);
      const existing = groups.get(code) ?? {
        districtCode: code,
        districtLabel: label,
        rows: [],
        activeCount: 0,
        pendingCount: 0,
        officesCount: 0,
      };
      existing.rows.push(row);
      if (row.status === "ACTIVE") {
        existing.activeCount += 1;
      } else {
        existing.pendingCount += 1;
      }
      existing.officesCount += row.officesCount || 0;
      groups.set(code, existing);
    }

    return Array.from(groups.values()).sort((a, b) =>
      a.districtLabel.localeCompare(b.districtLabel)
    );
  }, [visibleRows]);

  // Auto-collapse districts beyond the first 2 when many districts load so 90-row lists stay tame
  useEffect(() => {
    if (hasInitializedCollapse || loading || groupedByDistrict.length <= 2) return;
    const initialCollapsed: Record<string, boolean> = {};
    groupedByDistrict.forEach((group, index) => {
      initialCollapsed[group.districtCode] = index >= 2;
    });
    setCollapsedDistricts(initialCollapsed);
    setHasInitializedCollapse(true);
  }, [groupedByDistrict, hasInitializedCollapse, loading]);

  const totalPages = Math.max(1, Math.ceil(visibleRows.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return visibleRows.slice(start, start + PAGE_SIZE);
  }, [safePage, visibleRows]);

  const toggleDistrictCollapse = (districtCode: string) => {
    setCollapsedDistricts((prev) => ({
      ...prev,
      [districtCode]: !prev[districtCode],
    }));
  };

  const allGroupsCollapsed =
    groupedByDistrict.length > 0 &&
    groupedByDistrict.every((g) => Boolean(collapsedDistricts[g.districtCode]));

  const toggleAllGroups = () => {
    const nextState = !allGroupsCollapsed;
    const next: Record<string, boolean> = {};
    for (const g of groupedByDistrict) {
      next[g.districtCode] = nextState;
    }
    setCollapsedDistricts(next);
  };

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
        err instanceof V2ApiError ? err.message : `Failed to resend OTP for ${row.deptCode}.`
      );
    } finally {
      setResendingKey(null);
    }
  };

  const handleExportCsv = () => {
    const exportRows =
      selectedKeys.length > 0
        ? allRows.filter((r) => selectedKeys.includes(getRowKey(r)))
        : visibleRows;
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

  const hasActiveFilters = Boolean(
    search.trim() || areaFilter !== "all" || districtFilter !== "all" || activeTab !== "all"
  );

  const clearFilters = () => {
    setSearch("");
    setAreaFilter("all");
    setDistrictFilter("all");
    setActiveTab("all");
  };

  const renderDepartmentTable = (
    rows: AdminDepartmentSummary[],
    options: { showDistrictColumn: boolean }
  ) => {
    const colCount = options.showDistrictColumn ? 8 : 7;

    return (
      <div className="civic-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left border-collapse">
            <thead>
              <tr className="border-b border-line bg-canvas text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                <th className="w-10 px-4 py-2.5">
                  <input
                    type="checkbox"
                    checked={
                      rows.length > 0 && rows.every((d) => selectedKeys.includes(getRowKey(d)))
                    }
                    onChange={() => toggleSelectAll(rows)}
                    aria-label="Select all departments in this table"
                    className="rounded border-line-strong text-civic focus:ring-civic-soft"
                  />
                </th>
                <th className="px-4 py-2.5">Department</th>
                {options.showDistrictColumn && <th className="px-4 py-2.5">District</th>}
                <th className="px-4 py-2.5">Department Head</th>
                <th className="px-4 py-2.5">Coverage</th>
                <th className="px-4 py-2.5 text-right">Offices</th>
                <th className="px-4 py-2.5 text-right">SLA</th>
                <th className="px-4 py-2.5 text-right">AI Handled</th>
                <th className="px-4 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line text-sm">
              {loading ? (
                <TableSkeleton rows={6} columns={colCount + 1} />
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={colCount + 1}>
                    <EmptyState
                      icon="domain_disabled"
                      title={
                        activeTab === "pending"
                          ? "No departments pending OTP"
                          : hasActiveFilters
                            ? "No matching departments"
                            : "No departments configured"
                      }
                      description={
                        activeTab === "pending"
                          ? "All department heads have completed OTP verification."
                          : hasActiveFilters
                            ? "Adjust your search or district/area filters to view departments."
                            : "Create your first state or district department to begin routing issues."
                      }
                      action={
                        hasActiveFilters ? (
                          <button
                            type="button"
                            onClick={clearFilters}
                            className="civic-btn-secondary"
                          >
                            Clear filters
                          </button>
                        ) : (
                          <Link to="/admin/departments/new" className="civic-btn-primary">
                            + Add Department
                          </Link>
                        )
                      }
                    />
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const key = getRowKey(row);
                  const checked = selectedKeys.includes(key);
                  const isPending = row.status === "PENDING_OTP" || row.status === "INVITED";
                  const offices = row.officesCount ?? 0;
                  const aiCount = row.aiAutoHandledCount ?? 0;
                  const hasSla = typeof row.slaCompliancePct === "number";
                  const slaBreach = hasSla && (row.slaCompliancePct as number) < 75;
                  const isInactiveRow = !isPending && offices === 0 && aiCount === 0 && !hasSla;

                  return (
                    <tr
                      key={key}
                      className={`transition-colors duration-150 hover:bg-canvas ${
                        checked ? "bg-civic-soft/40" : ""
                      }`}
                    >
                      <td className="px-4 py-3 align-middle">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelect(key)}
                          aria-label={`Select ${row.deptCode} in ${getDistrictLabel(row)}`}
                          className="rounded border-line-strong text-civic focus:ring-civic-soft"
                        />
                      </td>

                      {/* Merged Dept Name + Dept Code cell */}
                      <td className="px-4 py-3 align-middle max-w-[280px]">
                        <div className="min-w-0">
                          <div
                            className={`font-medium truncate ${
                              isInactiveRow ? "text-ink-secondary" : "text-ink"
                            }`}
                          >
                            {row.deptName}
                          </div>
                          <div className="font-mono text-[11px] text-ink-muted tabular-nums mt-0.5">
                            {row.deptCode}
                          </div>
                        </div>
                      </td>

                      {/* District column shown only in Flat view */}
                      {options.showDistrictColumn && (
                        <td className="px-4 py-3 align-middle whitespace-nowrap">
                          <span className="text-xs font-medium text-ink-secondary">
                            {getDistrictLabel(row)}
                          </span>
                          {row.districtCode && (
                            <span className="ml-1.5 font-mono text-[11px] text-ink-dim">
                              {row.districtCode}
                            </span>
                          )}
                        </td>
                      )}

                      {/* Department Head — Muted email below name; colored pill ONLY for actionable Pending OTP */}
                      <td className="px-4 py-3 align-middle max-w-[260px]">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-semibold shrink-0 border ${
                              isPending
                                ? "bg-warning-soft text-warning-dark border-warning-border"
                                : "bg-subtle text-ink-secondary border-line"
                            }`}
                          >
                            {row.headName ? getInitials(row.headName) : "?"}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`text-xs font-medium truncate ${
                                  isPending ? "text-ink-secondary" : "text-ink"
                                }`}
                              >
                                {row.headName || "Pending Assignment"}
                              </span>
                              {isPending && <ActionPill tone="pending">Pending OTP</ActionPill>}
                            </div>
                            {row.headEmail && (
                              <div className="text-[11px] text-ink-muted truncate mt-0.5">
                                {row.headEmail}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Quiet Area Coverage Tag */}
                      <td className="px-4 py-3 align-middle whitespace-nowrap">
                        <span className="inline-flex items-center px-2 py-0.5 rounded bg-subtle border border-line text-[11px] font-medium text-ink-secondary">
                          {AREA_LABELS[row.areaType] ?? row.areaType}
                        </span>
                      </td>

                      {/* Offices count — dimmed when 0 */}
                      <td className="px-4 py-3 align-middle text-right whitespace-nowrap font-mono text-xs tabular-nums">
                        <span className={offices === 0 ? "text-ink-dim" : "text-ink font-medium"}>
                          {offices}
                        </span>
                      </td>

                      {/* SLA % — dimmed when empty, colored on breach/healthy */}
                      <td className="px-4 py-3 align-middle text-right whitespace-nowrap font-mono text-xs tabular-nums">
                        {hasSla ? (
                          slaBreach ? (
                            <ActionPill tone="critical">
                              {(row.slaCompliancePct as number).toFixed(1)}%
                            </ActionPill>
                          ) : (
                            <span className="text-success font-medium">
                              {(row.slaCompliancePct as number).toFixed(1)}%
                            </span>
                          )
                        ) : (
                          <span className="text-ink-dim">—</span>
                        )}
                      </td>

                      {/* AI Auto-Handled — dimmed when 0 */}
                      <td className="px-4 py-3 align-middle text-right whitespace-nowrap font-mono text-xs tabular-nums">
                        <span className={aiCount === 0 ? "text-ink-dim" : "text-ink font-medium"}>
                          {aiCount}
                        </span>
                      </td>

                      {/* Action */}
                      <td className="px-4 py-3 align-middle text-right whitespace-nowrap">
                        {isPending ? (
                          <button
                            type="button"
                            disabled={resendingKey === key}
                            onClick={() => void handleResendOtp(row)}
                            className="civic-btn-secondary !px-2.5 !py-1 !text-xs disabled:opacity-50"
                          >
                            {resendingKey === key
                              ? "Sending..."
                              : resentKey === key
                                ? "OTP Sent"
                                : "Resend OTP"}
                          </button>
                        ) : (
                          <Link
                            to={`/admin/departments/${encodeURIComponent(row.deptCode)}?districtCode=${encodeURIComponent(row.districtCode || "")}`}
                            className="civic-btn-secondary !px-2.5 !py-1 !text-xs"
                          >
                            Inspect
                          </Link>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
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
        widthClass: "w-60 lg:w-72",
      }}
    >
      <main className="px-4 sm:px-6 py-5 flex-1 space-y-4 max-w-[1440px] w-full mx-auto">
        {/* Compact Executive KPI Strip */}
        <KpiStrip
          items={[
            {
              label: "Total Departments",
              value: loading ? "—" : allRows.length,
              hint: knownDistricts.length > 0 ? `${knownDistricts.length} districts` : undefined,
            },
            {
              label: "Active Departments",
              value: loading ? "—" : activeRows.length,
              tone: "success",
            },
            {
              label: "Pending Head OTP",
              value: loading ? "—" : pendingRows.length,
              tone: pendingRows.length > 0 ? "warning" : "default",
            },
            {
              label: "Registered Offices",
              value: loading ? "—" : totalOffices,
              tone: totalOffices > 0 ? "civic" : "default",
            },
          ]}
        />

        {/* Single Flattened Toolbar: Status Tabs + Filters + Actions */}
        <FilterToolbar
          activeTab={activeTab}
          onTabChange={setActiveTab}
          tabs={[
            { id: "all", label: "All", count: allRows.length },
            { id: "active", label: "Active", count: activeRows.length },
            {
              id: "pending",
              label: "Pending OTP",
              count: pendingRows.length,
              alert: pendingRows.length > 0,
            },
          ]}
          filters={
            <>
              <select
                aria-label="Filter by district"
                value={districtFilter}
                onChange={(e) => setDistrictFilter(e.target.value)}
                className="h-8 bg-card border border-line hover:border-line-strong text-ink-secondary text-xs font-medium px-2.5 rounded-md focus:outline-none focus:border-civic focus:ring-2 focus:ring-civic-soft cursor-pointer transition-colors duration-150"
              >
                <option value="all">All Districts ({knownDistricts.length})</option>
                {knownDistricts.map((dist) => (
                  <option key={dist.code} value={dist.code}>
                    {dist.label} ({dist.code})
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by area type"
                value={areaFilter}
                onChange={(e) => setAreaFilter(e.target.value as "all" | AdminDepartmentAreaType)}
                className="h-8 bg-card border border-line hover:border-line-strong text-ink-secondary text-xs font-medium px-2.5 rounded-md focus:outline-none focus:border-civic focus:ring-2 focus:ring-civic-soft cursor-pointer transition-colors duration-150"
              >
                <option value="all">All Areas</option>
                <option value="URBAN">Urban</option>
                <option value="RURAL">Rural</option>
                <option value="BOTH">Both</option>
              </select>

              <button
                type="button"
                onClick={() => setGroupByDistrict((prev) => !prev)}
                aria-pressed={groupByDistrict}
                className={`h-8 inline-flex items-center gap-1.5 px-2.5 rounded-md border text-xs font-medium transition-colors duration-150 ${
                  groupByDistrict
                    ? "bg-civic-soft border-civic-border text-civic-deep"
                    : "bg-card border-line text-ink-secondary hover:border-line-strong hover:text-ink"
                }`}
              >
                <span className="material-symbols-outlined" style={{ fontSize: 15 }} aria-hidden="true">
                  {groupByDistrict ? "folder_open" : "table_rows"}
                </span>
                <span>{groupByDistrict ? "Grouped" : "Flat List"}</span>
              </button>

              {groupByDistrict && groupedByDistrict.length > 1 && (
                <button
                  type="button"
                  onClick={toggleAllGroups}
                  className="h-8 px-2 text-xs font-medium text-ink-muted hover:text-ink transition-colors duration-150"
                >
                  {allGroupsCollapsed ? "Expand all" : "Collapse all"}
                </button>
              )}

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="h-8 px-2 text-xs font-medium text-civic hover:text-civic-hover transition-colors duration-150"
                >
                  Reset
                </button>
              )}
            </>
          }
          actions={
            <>
              <button
                type="button"
                onClick={handleExportCsv}
                className="civic-btn-secondary h-8 !px-3"
              >
                <span className="material-symbols-outlined" style={{ fontSize: 15 }} aria-hidden="true">
                  download
                </span>
                <span>
                  Export{selectedKeys.length > 0 ? ` (${selectedKeys.length})` : ""}
                </span>
              </button>
              <Link to="/admin/departments/new" className="civic-btn-primary h-8 !px-3">
                <span className="material-symbols-outlined" style={{ fontSize: 15 }} aria-hidden="true">
                  add
                </span>
                <span>Add Department</span>
              </Link>
            </>
          }
        />

        {/* Error Alert */}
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
              onClick={() => void loadDepartments()}
              className="civic-btn-secondary !py-1 !px-3 !text-xs"
            >
              Retry
            </button>
          </div>
        )}

        {/* Directory Content: Collapsible District Groups OR 20-row Paginated Flat Table */}
        {groupByDistrict && !loading ? (
          groupedByDistrict.length === 0 ? (
            renderDepartmentTable([], { showDistrictColumn: false })
          ) : (
            <div className="space-y-3">
              {groupedByDistrict.map((group) => {
                const isCollapsed = Boolean(collapsedDistricts[group.districtCode]);
                return (
                  <section key={group.districtCode} className="space-y-1.5">
                    <button
                      type="button"
                      onClick={() => toggleDistrictCollapse(group.districtCode)}
                      aria-expanded={!isCollapsed}
                      className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-card border border-line hover:border-line-strong transition-colors duration-150 text-left"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`material-symbols-outlined text-ink-muted transition-transform duration-150 ${
                            isCollapsed ? "" : "rotate-90"
                          }`}
                          style={{ fontSize: 18 }}
                          aria-hidden="true"
                        >
                          chevron_right
                        </span>
                        <span className="font-display text-sm font-semibold text-ink truncate">
                          {group.districtLabel}
                        </span>
                        <span className="font-mono text-[11px] text-ink-muted">
                          {group.districtCode}
                        </span>
                      </div>

                      <div className="flex items-center gap-3 shrink-0 text-xs">
                        <span className="text-ink-muted tabular-nums">
                          <span className="font-mono font-medium text-ink">{group.rows.length}</span>{" "}
                          {group.rows.length === 1 ? "dept" : "depts"}
                        </span>
                        <span className="hidden sm:inline text-ink-muted tabular-nums">
                          <span
                            className={`font-mono font-medium ${
                              group.officesCount === 0 ? "text-ink-dim" : "text-ink"
                            }`}
                          >
                            {group.officesCount}
                          </span>{" "}
                          offices
                        </span>
                        {group.pendingCount > 0 && (
                          <ActionPill tone="pending">
                            {group.pendingCount} Pending OTP
                          </ActionPill>
                        )}
                      </div>
                    </button>

                    {!isCollapsed &&
                      renderDepartmentTable(group.rows, { showDistrictColumn: false })}
                  </section>
                );
              })}
            </div>
          )
        ) : (
          <div className="space-y-3">
            {renderDepartmentTable(loading ? [] : paginatedRows, {
              showDistrictColumn: true,
            })}

            {!loading && visibleRows.length > PAGE_SIZE && (
              <div className="flex flex-wrap items-center justify-between gap-3 px-1 text-xs text-ink-muted">
                <span className="tabular-nums">
                  Showing{" "}
                  <span className="font-medium text-ink">
                    {(safePage - 1) * PAGE_SIZE + 1}–
                    {Math.min(safePage * PAGE_SIZE, visibleRows.length)}
                  </span>{" "}
                  of <span className="font-medium text-ink">{visibleRows.length}</span> departments
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="civic-btn-secondary !py-1 !px-2.5 !text-xs disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <span className="px-2 font-mono tabular-nums text-ink">
                    {safePage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    className="civic-btn-secondary !py-1 !px-2.5 !text-xs disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      <ToastBanner message={toast} />
    </AdminStitchLayout>
  );
}
