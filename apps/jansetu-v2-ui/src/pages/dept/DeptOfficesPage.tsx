import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { DeptStitchLayout } from "./DeptStitchLayout";
import {
  downloadCsvFile,
  getInitials,
  saveDeptBadges,
  v2ApiClient,
  V2ApiError,
} from "../../services/v2ApiClient";
import type { DeptOfficeSummary } from "../../types/v2Api";
import {
  ActionPill,
  EmptyState,
  FilterToolbar,
  KpiStrip,
  TableSkeleton,
  ToastBanner,
} from "../../components/ui/Primitives";

type TabKey = "all" | "verified" | "pending" | "invited";

const PAGE_SIZE = 20;

export const DeptOfficesPage: React.FC = () => {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<TabKey>("all");
  const [areaFilter, setAreaFilter] = useState<string>("all");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [offices, setOffices] = useState<DeptOfficeSummary[]>([]);
  const [counts, setCounts] = useState({ all: 0, verified: 0, pending: 0, invited: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(searchInput.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, areaFilter, debouncedQuery]);

  const triggerToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  };

  const fetchOffices = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const statusParam =
        activeTab === "verified"
          ? "VERIFIED"
          : activeTab === "pending"
            ? "PENDING_OTP"
            : activeTab === "invited"
              ? "INVITED"
              : undefined;
      const res = await v2ApiClient.dept.getOffices({
        status: statusParam,
        areaType: areaFilter !== "all" ? areaFilter : undefined,
        q: debouncedQuery || undefined,
      });
      setOffices(res.offices || []);
      setCounts(res.counts || { all: 0, verified: 0, pending: 0, invited: 0 });
      saveDeptBadges({
        officesCount: res.counts?.all ?? res.offices.length,
        escalationsCount: 0,
      });
    } catch (err) {
      setError(err instanceof V2ApiError ? err.message : "Failed to load offices directory.");
    } finally {
      setLoading(false);
    }
  }, [activeTab, areaFilter, debouncedQuery]);

  useEffect(() => {
    fetchOffices();
  }, [fetchOffices]);

  const toggleRow = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleResendOtp = async (office: DeptOfficeSummary) => {
    setResendingId(office.officeId);
    try {
      await v2ApiClient.dept.resendOfficeOtp(office.officeId);
      triggerToast(`OTP resent to ${office.officeHeadName} (${office.officeHeadEmail})`);
    } catch (err) {
      triggerToast(err instanceof V2ApiError ? err.message : "Failed to resend OTP.");
    } finally {
      setResendingId(null);
    }
  };

  const handleExportCsv = () => {
    const exportRows =
      selectedIds.length > 0
        ? offices.filter((o) => selectedIds.includes(o.officeId))
        : offices;
    if (exportRows.length === 0) {
      triggerToast("No offices to export.");
      return;
    }
    downloadCsvFile(
      `jansetu-dept-offices-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        "Office ID",
        "Office Name",
        "Area Type",
        "Villages",
        "Categories",
        "Head Name",
        "Head Email",
        "AIS ID",
        "Status",
      ],
      exportRows.map((o) => [
        o.officeId,
        o.officeName,
        o.areaType,
        o.villagesCount,
        (o.categories || []).join("; "),
        o.officeHeadName,
        o.officeHeadEmail,
        o.aisId || "",
        o.status,
      ])
    );
    triggerToast(`Exported ${exportRows.length} office(s) to CSV`);
  };

  const totalPages = Math.max(1, Math.ceil(offices.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedOffices = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return offices.slice(start, start + PAGE_SIZE);
  }, [offices, safePage]);

  const allVisibleSelected =
    paginatedOffices.length > 0 &&
    paginatedOffices.every((o) => selectedIds.includes(o.officeId));

  const toggleSelectVisible = () => {
    const ids = paginatedOffices.map((o) => o.officeId);
    if (allVisibleSelected) {
      setSelectedIds((prev) => prev.filter((id) => !ids.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...ids])));
    }
  };

  const hasFilters = Boolean(areaFilter !== "all" || searchInput.trim() || activeTab !== "all");

  return (
    <DeptStitchLayout
      activeNav="offices"
      breadcrumbParent="Department"
      breadcrumbCurrent="Offices & Heads"
      officesCount={counts.all}
      searchPlaceholder="Search offices, codes, heads..."
      searchValue={searchInput}
      onSearchChange={setSearchInput}
      showFooter
    >
      <main className="px-4 sm:px-6 py-5 flex-1 space-y-4 min-w-0 max-w-[1440px] w-full mx-auto">
        <KpiStrip
          items={[
            { label: "Total Offices", value: loading ? "—" : counts.all },
            { label: "Verified Heads", value: loading ? "—" : counts.verified, tone: "success" },
            {
              label: "Pending OTP",
              value: loading ? "—" : counts.pending,
              tone: counts.pending > 0 ? "warning" : "default",
            },
            {
              label: "Invited",
              value: loading ? "—" : counts.invited,
              tone: counts.invited > 0 ? "civic" : "default",
            },
          ]}
        />

        {/* Single Flattened Toolbar */}
        <FilterToolbar
          activeTab={activeTab}
          onTabChange={setActiveTab}
          tabs={[
            { id: "all", label: "All", count: counts.all },
            { id: "verified", label: "Verified", count: counts.verified },
            { id: "pending", label: "Pending OTP", count: counts.pending, alert: counts.pending > 0 },
            { id: "invited", label: "Invited", count: counts.invited },
          ]}
          filters={
            <>
              <select
                aria-label="Filter by area type"
                value={areaFilter}
                onChange={(e) => setAreaFilter(e.target.value)}
                className="h-8 bg-card border border-line hover:border-line-strong text-ink-secondary text-xs font-medium px-2.5 rounded-md focus:outline-none focus:border-civic focus:ring-2 focus:ring-civic-soft cursor-pointer transition-colors duration-150"
              >
                <option value="all">All Areas</option>
                <option value="URBAN">Urban</option>
                <option value="RURAL">Rural</option>
                <option value="BOTH">Both</option>
              </select>

              {hasFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setAreaFilter("all");
                    setSearchInput("");
                    setActiveTab("all");
                  }}
                  className="h-8 px-2 text-xs font-medium text-civic hover:text-civic-hover"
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
                <span>Export{selectedIds.length > 0 ? ` (${selectedIds.length})` : ""}</span>
              </button>
              <Link to="/dept/offices/new" className="civic-btn-primary h-8 !px-3">
                <span className="material-symbols-outlined" style={{ fontSize: 15 }} aria-hidden="true">
                  add
                </span>
                <span>Add Office</span>
              </Link>
            </>
          }
        />

        {error && (
          <div
            role="alert"
            className="rounded-lg bg-danger-soft border border-danger-border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-danger-dark"
          >
            <div className="flex items-center gap-2 text-sm">
              <span className="material-symbols-outlined" style={{ fontSize: 18 }} aria-hidden="true">
                error
              </span>
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={fetchOffices}
              className="civic-btn-secondary !py-1 !px-3 !text-xs"
            >
              Retry
            </button>
          </div>
        )}

        {/* Unified Clean Offices Table */}
        <div className="civic-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left border-collapse">
              <thead>
                <tr className="border-b border-line bg-canvas text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  <th className="w-10 px-4 py-2.5">
                    <input
                      type="checkbox"
                      aria-label="Select all visible offices"
                      checked={allVisibleSelected}
                      onChange={toggleSelectVisible}
                      className="rounded border-line-strong text-civic focus:ring-civic-soft"
                    />
                  </th>
                  <th className="px-3 py-2.5">Office</th>
                  <th className="px-3 py-2.5">Office Head</th>
                  <th className="px-3 py-2.5">Coverage</th>
                  <th className="px-3 py-2.5">Categories</th>
                  <th className="px-3 py-2.5 text-right">Villages</th>
                  <th className="px-3 py-2.5">AIS ID</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-sm">
                {loading ? (
                  <TableSkeleton rows={6} columns={8} />
                ) : paginatedOffices.length === 0 ? (
                  <tr>
                    <td colSpan={8}>
                      <EmptyState
                        icon="corporate_fare"
                        title="No offices found"
                        description="No offices match your current filters."
                        action={
                          <Link to="/dept/offices/new" className="civic-btn-primary">
                            + Add Office
                          </Link>
                        }
                      />
                    </td>
                  </tr>
                ) : (
                  paginatedOffices.map((office) => {
                    const checked = selectedIds.includes(office.officeId);
                    const isPending =
                      office.status === "PENDING_OTP" || office.status === "INVITED";
                    const primaryCat = office.categories?.[0] || "General";
                    const extraCats = Math.max(0, (office.categories?.length || 0) - 1);
                    const villages = office.villagesCount ?? 0;

                    return (
                      <tr
                        key={office.officeId}
                        className={`hover:bg-canvas transition-colors duration-150 ${
                          checked ? "bg-civic-soft/40" : ""
                        }`}
                      >
                        <td className="px-4 py-3 align-middle">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleRow(office.officeId)}
                            aria-label={`Select ${office.officeName}`}
                            className="rounded border-line-strong text-civic focus:ring-civic-soft"
                          />
                        </td>

                        {/* Merged Office Name + ID */}
                        <td className="px-3 py-3 align-middle max-w-[240px]">
                          <div className="font-medium text-ink truncate">{office.officeName}</div>
                          <div className="font-mono text-[11px] text-ink-muted tabular-nums mt-0.5">
                            {office.officeId}
                          </div>
                        </td>

                        {/* Head + Muted Email below name; Pill ONLY for Pending OTP / Invited */}
                        <td className="px-3 py-3 align-middle max-w-[250px]">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div
                              className={`w-7 h-7 rounded-full text-[11px] font-semibold flex items-center justify-center shrink-0 border ${
                                isPending
                                  ? "bg-warning-soft text-warning-dark border-warning-border"
                                  : "bg-subtle text-ink-secondary border-line"
                              }`}
                            >
                              {getInitials(office.officeHeadName)}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="text-xs font-medium text-ink truncate">
                                  {office.officeHeadName}
                                </span>
                                {isPending && (
                                  <ActionPill tone="pending">
                                    {office.status === "INVITED" ? "Invited" : "Pending OTP"}
                                  </ActionPill>
                                )}
                              </div>
                              {office.officeHeadEmail && (
                                <div className="text-[11px] text-ink-muted truncate mt-0.5">
                                  {office.officeHeadEmail}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="px-3 py-3 align-middle whitespace-nowrap">
                          <span className="inline-flex items-center px-2 py-0.5 rounded bg-subtle border border-line text-[11px] font-medium text-ink-secondary">
                            {office.areaType}
                          </span>
                        </td>

                        <td className="px-3 py-3 align-middle whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <span className="text-xs text-ink-secondary">{primaryCat}</span>
                            {extraCats > 0 && (
                              <span className="font-mono text-[11px] text-ink-muted">
                                +{extraCats}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-3 py-3 align-middle text-right font-mono text-xs tabular-nums">
                          <span className={villages === 0 ? "text-ink-dim" : "text-ink font-medium"}>
                            {villages}
                          </span>
                        </td>

                        <td className="px-3 py-3 align-middle font-mono text-xs whitespace-nowrap">
                          <span className={office.aisId ? "text-ink-secondary" : "text-ink-dim"}>
                            {office.aisId || "—"}
                          </span>
                        </td>

                        <td className="px-4 py-3 align-middle text-right whitespace-nowrap">
                          {isPending ? (
                            <button
                              type="button"
                              disabled={resendingId === office.officeId}
                              onClick={() => handleResendOtp(office)}
                              className="civic-btn-secondary !py-1 !px-2.5 !text-xs disabled:opacity-50"
                            >
                              {resendingId === office.officeId ? "Sending..." : "Resend OTP"}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => navigate(`/dept/offices/${office.officeId}`)}
                              className="civic-btn-secondary !py-1 !px-2.5 !text-xs"
                            >
                              Inspect
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {!loading && offices.length > PAGE_SIZE && (
            <div className="px-4 py-2.5 border-t border-line bg-canvas flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
              <span className="tabular-nums">
                Showing{" "}
                <span className="font-medium text-ink">
                  {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, offices.length)}
                </span>{" "}
                of <span className="font-medium text-ink">{offices.length}</span> offices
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
                <span className="px-1.5 font-mono tabular-nums text-ink">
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
      </main>

      <ToastBanner message={toast} />
    </DeptStitchLayout>
  );
};
