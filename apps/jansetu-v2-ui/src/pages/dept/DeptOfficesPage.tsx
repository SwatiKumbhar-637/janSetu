import React, { useCallback, useEffect, useState } from "react";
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

type TabKey = "all" | "verified" | "pending" | "invited";

const AREA_BADGE_MAP: Record<string, string> = {
  BOTH: "bg-primary-fixed/60 text-on-primary-fixed-variant",
  RURAL: "bg-tertiary-fixed/45 text-on-tertiary-fixed-variant",
  URBAN: "bg-secondary-container text-on-secondary-fixed-variant",
};

const AVATAR_TONES = [
  "bg-secondary-container text-on-secondary-fixed",
  "bg-primary-fixed text-on-primary-fixed-variant",
  "bg-tertiary-fixed/60 text-on-tertiary-fixed-variant",
];

export const DeptOfficesPage: React.FC = () => {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<TabKey>("all");
  const [areaFilter, setAreaFilter] = useState<string>("all");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [verifiedOpen, setVerifiedOpen] = useState(true);
  const [pendingOpen, setPendingOpen] = useState(true);
  const [offices, setOffices] = useState<DeptOfficeSummary[]>([]);
  const [counts, setCounts] = useState({ all: 0, verified: 0, pending: 0, invited: 0 });
  const [stateLabel, setStateLabel] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(searchInput.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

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
      if (res.stateLabel) setStateLabel(res.stateLabel);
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
    if (offices.length === 0) {
      triggerToast("No offices to export.");
      return;
    }
    downloadCsvFile(
      `jansetu-dept-offices-${new Date().toISOString().slice(0, 10)}.csv`,
      ["Office ID", "Office Name", "Area Type", "Villages", "Categories", "Head Name", "Head Email", "AIS ID", "Status"],
      offices.map((o) => [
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
    triggerToast(`Exported ${offices.length} offices to CSV`);
  };

  const verifiedOffices = offices.filter(
    (o) => o.status === "VERIFIED" || o.status === "ACTIVE"
  );
  const pendingOffices = offices.filter(
    (o) => o.status === "PENDING_OTP" || o.status === "INVITED"
  );

  const allVerifiedSelected =
    verifiedOffices.length > 0 && verifiedOffices.every((o) => selectedIds.includes(o.officeId));

  const subHeader = (
    <div className="bg-surface-container-lowest border-b border-outline-variant/60 px-4 sm:px-6 pt-3">
      <div
        className="flex items-center gap-4 sm:gap-6 border-b border-outline-variant/50 overflow-x-auto"
        role="tablist"
      >
        {(
          [
            ["all", `All Offices (${counts.all})`],
            ["verified", `Verified (${counts.verified})`],
            ["pending", `Pending OTP (${counts.pending})`],
            ["invited", `Invited (${counts.invited})`],
          ] as Array<[TabKey, string]>
        ).map(([key, label]) => {
          const active = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(key)}
              className={`pb-2.5 border-b-2 font-label-lg text-label-lg whitespace-nowrap transition-colors ${
                active
                  ? "border-primary-container text-primary-container"
                  : "border-transparent text-on-surface-variant hover:text-on-surface"
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      <div className="py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-56">
            <span className="material-symbols-outlined text-[16px] text-outline absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none">
              search
            </span>
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Filter directory..."
              className="w-full pl-8 pr-3 py-1.5 bg-surface-container-lowest border border-outline-variant/80 rounded-lg font-body-sm text-body-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-primary-container focus:ring-2 focus:ring-primary-fixed"
            />
          </div>
          {stateLabel && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary-fixed/50 text-on-primary-fixed-variant border border-primary-fixed-dim/60 font-label-md text-label-md">
              <span>State: {stateLabel}</span>
            </span>
          )}
          <select
            aria-label="Filter by area type"
            value={areaFilter}
            onChange={(e) => setAreaFilter(e.target.value)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-container-lowest border border-outline-variant/80 text-on-surface-variant hover:bg-surface-container-low font-label-md text-label-md transition-colors focus:outline-none"
          >
            <option value="all">Area: All</option>
            <option value="URBAN">Area: Urban</option>
            <option value="RURAL">Area: Rural</option>
            <option value="BOTH">Area: Both</option>
          </select>
          {(areaFilter !== "all" || searchInput) && (
            <button
              type="button"
              onClick={() => {
                setAreaFilter("all");
                setSearchInput("");
              }}
              className="px-2 py-1 font-label-md text-label-md text-primary-container hover:underline"
            >
              Clear all
            </button>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-outline-variant/80 text-on-surface hover:bg-surface-container-low font-label-lg text-label-lg transition-colors whitespace-nowrap"
          >
            <span className="material-symbols-outlined text-[16px] text-on-surface-variant">
              download
            </span>
            <span>Export CSV</span>
          </button>
          <div className="inline-flex rounded-lg overflow-hidden">
            <Link
              to="/dept/offices/new"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-primary-container hover:bg-primary text-on-primary font-label-lg text-label-lg transition-colors whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[16px]">add</span>
              <span>Add New Office</span>
            </Link>
            <button
              type="button"
              aria-label="More add options"
              onClick={() => navigate("/dept/offices/new")}
              className="px-2 py-1.5 bg-primary-container hover:bg-primary text-on-primary border-l border-on-primary/20 transition-colors"
            >
              <span className="material-symbols-outlined text-[16px]">arrow_drop_down</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  const showVerified = activeTab === "all" || activeTab === "verified";
  const showPending = activeTab === "all" || activeTab === "pending" || activeTab === "invited";

  return (
    <DeptStitchLayout
      activeNav="offices"
      breadcrumbParent="Department"
      breadcrumbCurrent="Offices & Heads"
      officesCount={counts.all}
      searchPlaceholder="Search offices, codes, heads..."
      searchValue={searchInput}
      onSearchChange={setSearchInput}
      subHeader={subHeader}
      showFooter
    >
      <main className="p-4 sm:p-6 flex-1 space-y-5 min-w-0">
        {error && (
          <div className="rounded-xl bg-error-container/40 border border-error/40 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-error font-body-sm text-body-sm">
              <span className="material-symbols-outlined text-[18px]">error</span>
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={fetchOffices}
              className="px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-error/40 text-error font-label-md text-label-md hover:bg-error-container/60 transition-colors"
            >
              Retry
            </button>
          </div>
        )}

        <div className="bg-surface-container-lowest border border-outline-variant/70 rounded-xl overflow-hidden">
          {loading ? (
            <div className="p-5 space-y-3">
              {Array.from({ length: 5 }).map((_, idx) => (
                <div key={idx} className="h-12 bg-surface-container-low rounded-lg animate-pulse" />
              ))}
            </div>
          ) : offices.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <p className="font-body-md text-body-md text-on-surface-variant">
                No offices match your current filters.
              </p>
              <Link
                to="/dept/offices/new"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-primary-container text-on-primary font-label-lg text-label-lg hover:bg-primary transition-colors"
              >
                <span className="material-symbols-outlined text-[16px]">add</span>
                <span>Add New Office</span>
              </Link>
            </div>
          ) : (
            <>
              {showVerified && verifiedOffices.length > 0 && (
                <>
                  <div className="px-4 py-2.5 bg-surface-container-low/70 border-b border-outline-variant/60 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        aria-label="Collapse Verified group"
                        onClick={() => setVerifiedOpen((v) => !v)}
                        className="text-on-surface-variant hover:text-on-surface flex items-center"
                      >
                        <span
                          className={`material-symbols-outlined text-[16px] transition-transform ${
                            verifiedOpen ? "" : "-rotate-90"
                          }`}
                        >
                          expand_more
                        </span>
                      </button>
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-tertiary-fixed/50 text-on-tertiary-fixed-variant font-label-md text-label-md">
                        <span className="w-1.5 h-1.5 rounded-full bg-tertiary" />
                        VERIFIED • {verifiedOffices.length}
                      </span>
                    </div>
                  </div>

                  {verifiedOpen && (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[920px] text-left border-collapse">
                        <thead>
                          <tr className="border-b border-outline-variant/60 bg-surface-container-lowest text-on-surface-variant font-label-md text-label-md uppercase tracking-wider">
                            <th className="w-10 px-4 py-2.5">
                              <input
                                type="checkbox"
                                aria-label="Select all verified offices"
                                checked={allVerifiedSelected}
                                onChange={(e) =>
                                  setSelectedIds(
                                    e.target.checked ? verifiedOffices.map((o) => o.officeId) : []
                                  )
                                }
                                className="w-4 h-4 rounded border-outline-variant text-primary-container focus:ring-primary-fixed"
                              />
                            </th>
                            <th className="px-3 py-2.5 font-medium">Office Code</th>
                            <th className="px-3 py-2.5 font-medium">Office Name</th>
                            <th className="px-3 py-2.5 font-medium">Area Type</th>
                            <th className="px-3 py-2.5 font-medium">Issue Categories</th>
                            <th className="px-3 py-2.5 font-medium text-right">Villages</th>
                            <th className="px-3 py-2.5 font-medium">Office Head</th>
                            <th className="px-3 py-2.5 font-medium">AIS ID</th>
                            <th className="px-4 py-2.5 font-medium text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-outline-variant/50">
                          {verifiedOffices.map((office, idx) => {
                            const checked = selectedIds.includes(office.officeId);
                            const primaryCat = office.categories?.[0] || "General";
                            const extraCats = Math.max(0, (office.categories?.length || 0) - 1);
                            const domain = office.officeHeadEmail?.split("@")[1] || "gov.in";
                            return (
                              <tr
                                key={office.officeId}
                                className={`hover:bg-surface-container-low/60 transition-colors ${
                                  checked ? "bg-primary-fixed/30" : ""
                                }`}
                              >
                                <td className="px-4 py-3">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleRow(office.officeId)}
                                    aria-label={`Select ${office.officeName}`}
                                    className="w-4 h-4 rounded border-outline-variant text-primary-container focus:ring-primary-fixed"
                                  />
                                </td>
                                <td className="px-3 py-3 font-label-mono text-label-mono text-on-surface-variant">
                                  {office.officeId}
                                </td>
                                <td className="px-3 py-3 font-label-lg text-label-lg text-on-surface">
                                  {office.officeName}
                                </td>
                                <td className="px-3 py-3">
                                  <span
                                    className={`inline-flex items-center px-2 py-0.5 rounded-full font-label-md text-label-md ${
                                      AREA_BADGE_MAP[office.areaType] || AREA_BADGE_MAP.BOTH
                                    }`}
                                  >
                                    {office.areaType}
                                  </span>
                                </td>
                                <td className="px-3 py-3">
                                  <div className="inline-flex items-center gap-1.5">
                                    <span className="px-2 py-0.5 rounded-full bg-surface-container-low border border-outline-variant/70 font-label-md text-label-md text-on-surface-variant">
                                      {primaryCat}
                                    </span>
                                    {extraCats > 0 && (
                                      <span className="px-1.5 py-0.5 rounded-full bg-surface-container text-on-surface-variant font-label-md text-label-md">
                                        +{extraCats}
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="px-3 py-3 text-right font-body-md text-body-md text-on-surface tabular-nums">
                                  {office.villagesCount}
                                </td>
                                <td className="px-3 py-3">
                                  <div className="flex items-center gap-2.5">
                                    <div
                                      className={`w-7 h-7 rounded-full font-label-md text-label-md flex items-center justify-center shrink-0 ${
                                        AVATAR_TONES[idx % AVATAR_TONES.length]
                                      }`}
                                    >
                                      {getInitials(office.officeHeadName)}
                                    </div>
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <span className="font-label-lg text-label-lg text-on-surface truncate">
                                        {office.officeHeadName}
                                      </span>
                                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-tertiary-fixed/40 text-on-tertiary-fixed-variant font-label-md text-label-md shrink-0">
                                        <span
                                          className="material-symbols-outlined"
                                          style={{
                                            fontSize: "13px",
                                            fontVariationSettings: "'FILL' 1",
                                          }}
                                        >
                                          verified
                                        </span>
                                        {domain}
                                      </span>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-3 py-3 font-label-mono text-label-mono text-on-surface-variant">
                                  {office.aisId || "—"}
                                </td>
                                <td className="px-4 py-3 text-right">
                                  <button
                                    type="button"
                                    onClick={() => navigate(`/dept/offices/${office.officeId}`)}
                                    className="px-2.5 py-1 rounded-lg bg-surface-container-lowest border border-outline-variant/80 text-on-surface hover:bg-surface-container-low font-label-md text-label-md transition-colors"
                                  >
                                    View
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}

              {showPending && pendingOffices.length > 0 && (
                <>
                  <div className="px-4 py-2.5 bg-surface-container-low/70 border-y border-outline-variant/60 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        aria-label="Collapse Pending OTP group"
                        onClick={() => setPendingOpen((v) => !v)}
                        className="text-on-surface-variant hover:text-on-surface flex items-center"
                      >
                        <span
                          className={`material-symbols-outlined text-[16px] transition-transform ${
                            pendingOpen ? "" : "-rotate-90"
                          }`}
                        >
                          expand_more
                        </span>
                      </button>
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-error-container/60 text-on-error-container font-label-md text-label-md">
                        <span className="w-1.5 h-1.5 rounded-full bg-error" />
                        PENDING OTP • {pendingOffices.length}
                      </span>
                    </div>
                    <span className="font-body-sm text-body-sm text-on-surface-variant hidden sm:inline">
                      Awaiting official email OTP verification
                    </span>
                  </div>

                  {pendingOpen && (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[920px] text-left border-collapse">
                        <tbody className="divide-y divide-outline-variant/50">
                          {pendingOffices.map((office) => {
                            const primaryCat = office.categories?.[0] || "General";
                            const extraCats = Math.max(0, (office.categories?.length || 0) - 1);
                            return (
                              <tr
                                key={office.officeId}
                                className={`hover:bg-surface-container-low/60 transition-colors ${
                                  selectedIds.includes(office.officeId) ? "bg-primary-fixed/30" : ""
                                }`}
                              >
                                <td className="w-10 px-4 py-3">
                                  <input
                                    type="checkbox"
                                    checked={selectedIds.includes(office.officeId)}
                                    onChange={() => toggleRow(office.officeId)}
                                    aria-label={`Select ${office.officeName}`}
                                    className="w-4 h-4 rounded border-outline-variant text-primary-container focus:ring-primary-fixed"
                                  />
                                </td>
                                <td className="px-3 py-3 font-label-mono text-label-mono text-on-surface-variant">
                                  {office.officeId}
                                </td>
                                <td className="px-3 py-3 font-label-lg text-label-lg text-on-surface">
                                  {office.officeName}
                                </td>
                                <td className="px-3 py-3">
                                  <span
                                    className={`inline-flex items-center px-2 py-0.5 rounded-full font-label-md text-label-md ${
                                      AREA_BADGE_MAP[office.areaType] || AREA_BADGE_MAP.BOTH
                                    }`}
                                  >
                                    {office.areaType}
                                  </span>
                                </td>
                                <td className="px-3 py-3">
                                  <div className="inline-flex items-center gap-1.5">
                                    <span className="px-2 py-0.5 rounded-full bg-surface-container-low border border-outline-variant/70 font-label-md text-label-md text-on-surface-variant">
                                      {primaryCat}
                                    </span>
                                    {extraCats > 0 && (
                                      <span className="px-1.5 py-0.5 rounded-full bg-surface-container text-on-surface-variant font-label-md text-label-md">
                                        +{extraCats}
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="px-3 py-3 text-right font-body-md text-body-md text-on-surface tabular-nums">
                                  {office.villagesCount}
                                </td>
                                <td className="px-3 py-3">
                                  <div className="flex items-center gap-2.5">
                                    <div className="w-7 h-7 rounded-full bg-error-container/70 text-on-error-container font-label-md text-label-md flex items-center justify-center shrink-0">
                                      {getInitials(office.officeHeadName)}
                                    </div>
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <span className="font-label-lg text-label-lg text-on-surface truncate">
                                        {office.officeHeadName}
                                      </span>
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-error-container/60 text-on-error-container font-label-md text-label-md shrink-0">
                                        {office.status === "INVITED" ? "Invited" : "Pending OTP"}
                                      </span>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-3 py-3 font-label-mono text-label-mono text-on-surface-variant">
                                  {office.aisId || "—"}
                                </td>
                                <td className="px-4 py-3 text-right">
                                  <button
                                    type="button"
                                    disabled={resendingId === office.officeId}
                                    onClick={() => handleResendOtp(office)}
                                    className="px-2.5 py-1 rounded-lg bg-primary-fixed/50 border border-primary-fixed-dim/60 text-primary-container hover:bg-primary-fixed font-label-md text-label-md transition-colors whitespace-nowrap disabled:opacity-50"
                                  >
                                    {resendingId === office.officeId ? "Sending..." : "Resend OTP"}
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </main>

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
