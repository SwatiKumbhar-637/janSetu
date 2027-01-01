import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { OfficeStitchLayout } from "./OfficeStitchLayout";
import { isApiConfigured } from "../../services/v2ApiClient";
import { officeApi } from "../../services/officeApi";

interface LiveOfficerRow {
  employeeId: string;
  fullName: string;
  officialEmail: string;
  designation: string;
  mobileNumber: string;
  assignedScope: string[];
  activeIssuesCount: number;
  aiPassRate: number;
  trackingEnabled: boolean;
}

export const OfficeOfficersPage: React.FC = () => {
  const navigate = useNavigate();
  const [liveItems, setLiveItems] = useState<LiveOfficerRow[] | null>(null);
  const [kpis, setKpis] = useState<{ total: number; onlineTracking: number; totalActiveCaseload: number } | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [trackingFilter, setTrackingFilter] = useState<"ALL" | "ON" | "OFF">("ALL");
  const [areaFilter, setAreaFilter] = useState("ALL");

  useEffect(() => {
    if (!isApiConfigured()) {
      setLiveItems([]);
      return;
    }
    officeApi
      .listOfficers()
      .then((res) => {
        setLiveItems((res.items || []) as LiveOfficerRow[]);
        setKpis({
          total: res.kpis?.total ?? 0,
          onlineTracking: res.kpis?.onlineTracking ?? 0,
          totalActiveCaseload: res.kpis?.totalActiveCaseload ?? 0,
        });
      })
      .catch(() => {
        setLiveItems([]);
      });
  }, []);

  const allAreas = Array.from(
    new Set((liveItems || []).flatMap((o) => o.assignedScope || []).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  const filteredItems = (liveItems || []).filter((o) => {
    if (trackingFilter === "ON" && !o.trackingEnabled) return false;
    if (trackingFilter === "OFF" && o.trackingEnabled) return false;
    if (areaFilter !== "ALL" && !(o.assignedScope || []).includes(areaFilter)) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return `${o.fullName} ${o.employeeId} ${o.designation} ${o.officialEmail}`.toLowerCase().includes(q);
  });

  return (
    <OfficeStitchLayout
      activeNav="officers"
      breadcrumbParent="Office Head"
      breadcrumbCurrent="Field Officers"
    >
      {/* Main Workspace */}
      <main className="p-gutter-xl flex flex-col gap-gutter-lg">
        {/* Page Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-headline text-headline-lg text-on-surface tabular-nums">
              Field Officers ({kpis ? kpis.total : 0})
            </h1>
            <p className="font-body text-body-md text-on-surface-variant">
              Manage Junior Engineers (FIELD_JE) under your office jurisdiction
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate("/office/officers/new")}
            className="inline-flex items-center gap-2 rounded bg-primary px-4 py-2 font-label text-label-lg text-on-primary hover:opacity-95 shrink-0"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              add
            </span>
            <span>Add Field JE</span>
          </button>
        </div>

        {/* 3 Compact Summary Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-lg items-stretch">
          <article className="rounded-lg border border-outline-variant bg-surface-container-lowest p-gutter-lg flex flex-col gap-1">
            <span className="font-label text-label-md text-on-surface-variant">
              Total Field JEs
            </span>
            <span className="font-headline text-headline-lg text-on-surface tabular-nums">
              {kpis ? kpis.total : 0}
            </span>
          </article>
          <article className="rounded-lg border border-outline-variant bg-surface-container-lowest p-gutter-lg flex flex-col gap-1">
            <span className="font-label text-label-md text-on-surface-variant">
              Online / Active Tracking
            </span>
            <span className="font-headline text-headline-lg text-on-success-container tabular-nums">
              {kpis ? kpis.onlineTracking : 0}
            </span>
          </article>
          <article className="rounded-lg border border-outline-variant bg-surface-container-lowest p-gutter-lg flex flex-col gap-1">
            <span className="font-label text-label-md text-on-surface-variant">
              Total Active Caseload
            </span>
            <span className="font-headline text-headline-lg text-on-surface tabular-nums">
              {kpis ? kpis.totalActiveCaseload : 0}
            </span>
          </article>
        </section>

        {/* Search + Filter Bar */}
        <div className="rounded-lg border border-outline-variant bg-surface-container-lowest p-gutter-md flex flex-wrap items-center gap-gutter-md">
          <div className="relative flex-1 min-w-[200px]">
            <span
              className="material-symbols-outlined text-[18px] text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            >
              search
            </span>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by officer name or employee ID..."
              aria-label="Search officers"
              className="w-full rounded border border-outline-variant bg-surface-container-low pl-9 pr-3 py-1.5 font-body text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:bg-surface-container-lowest focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            />
          </div>
          <select
            aria-label="Tracking Status"
            value={trackingFilter}
            onChange={(e) => setTrackingFilter(e.target.value as "ALL" | "ON" | "OFF")}
            className="w-full sm:w-auto rounded border border-outline-variant bg-surface-container-lowest px-3 py-1.5 font-body text-body-md text-on-surface focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <option value="ALL">Tracking Status: All</option>
            <option value="ON">Online</option>
            <option value="OFF">Offline</option>
          </select>
          <select
            aria-label="Assigned Area"
            value={areaFilter}
            onChange={(e) => setAreaFilter(e.target.value)}
            className="w-full sm:w-auto rounded border border-outline-variant bg-surface-container-lowest px-3 py-1.5 font-body text-body-md text-on-surface focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <option value="ALL">Assigned Area: All</option>
            {allAreas.map((area) => (
              <option key={area} value={area}>
                {area}
              </option>
            ))}
          </select>
        </div>

        {/* Officers Data Table */}
        <div className="w-full overflow-x-auto rounded-lg border border-outline-variant bg-surface-container-lowest">
          <table className="w-full min-w-[960px] border-collapse text-left">
            <thead className="border-b border-outline-variant bg-surface-container-low">
              <tr>
                <th scope="col" className="px-4 py-3 font-label text-label-md text-on-surface-variant">
                  Officer
                </th>
                <th scope="col" className="px-4 py-3 font-label text-label-md text-on-surface-variant">
                  Employee ID
                </th>
                <th scope="col" className="px-4 py-3 font-label text-label-md text-on-surface-variant">
                  Designation
                </th>
                <th scope="col" className="px-4 py-3 font-label text-label-md text-on-surface-variant">
                  Mobile
                </th>
                <th scope="col" className="px-4 py-3 font-label text-label-md text-on-surface-variant">
                  Assigned Scope
                </th>
                <th scope="col" className="px-4 py-3 font-label text-label-md text-on-surface-variant">
                  Active Issues
                </th>
                <th scope="col" className="px-4 py-3 font-label text-label-md text-on-surface-variant">
                  AI Pass Rate
                </th>
                <th scope="col" className="px-4 py-3 font-label text-label-md text-on-surface-variant">
                  Live Tracking
                </th>
                <th scope="col" className="px-4 py-3 text-right font-label text-label-md text-on-surface-variant">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {liveItems ? (
                filteredItems.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center font-body text-body-md text-on-surface-variant">
                      {liveItems.length === 0
                        ? 'No Field JEs added yet. Click "Add Field JE" to create one.'
                        : "No Field JEs match the active search or filters."}
                    </td>
                  </tr>
                ) : (
                  filteredItems.map((o) => (
                    <tr key={o.employeeId} className="hover:bg-surface-container-low">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-container font-label text-label-md text-on-primary-container">
                            {o.fullName.slice(0, 2).toUpperCase()}
                          </span>
                          <div>
                            <div className="font-title text-title-md text-on-surface">{o.fullName}</div>
                            <div className="font-body text-body-sm text-on-surface-variant">{o.officialEmail}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-mono-sm text-on-surface whitespace-nowrap">{o.employeeId}</td>
                      <td className="px-4 py-3 font-body text-body-md text-on-surface">{o.designation}</td>
                      <td className="px-4 py-3 font-body text-body-md text-on-surface-variant tabular-nums whitespace-nowrap">{o.mobileNumber}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {(o.assignedScope || []).map((s) => (
                            <span key={s} className="rounded-full bg-primary-container px-2 py-0.5 font-label text-label-sm text-on-primary-container">
                              {s}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-title text-title-md text-on-surface tabular-nums">{o.activeIssuesCount}</td>
                      <td className="px-4 py-3 font-label text-label-md text-on-success-container tabular-nums">{o.aiPassRate}%</td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary-container px-2.5 py-0.5 font-label text-label-sm text-on-secondary-container">
                          <span className={`inline-block h-2 w-2 rounded-full ${o.trackingEnabled ? "bg-success" : "bg-outline"}`} />
                          {o.trackingEnabled ? "On" : "Off"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => navigate(`/office/officers/${o.employeeId}`)}
                          className="rounded border border-outline-variant bg-surface-container-lowest px-2.5 py-1 font-label text-label-sm text-on-surface hover:bg-surface-container-low"
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  ))
                )
              ) : (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center font-body text-body-md text-on-surface-variant">
                    Loading Field Officers...
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </main>
    </OfficeStitchLayout>
  );
};
