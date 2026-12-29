import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { DeptStitchLayout } from "./DeptStitchLayout";
import { v2ApiClient, V2ApiError } from "../../services/v2ApiClient";
import type { DeptAreaType, DeptTerritoryMapData, DeptTerritoryOfficePin } from "../../types/v2Api";

type AreaFilter = "all" | DeptAreaType;

const PIN_STYLE_MAP: Record<DeptAreaType, { badgeCls: string; pinCls: string }> = {
  BOTH: {
    badgeCls: "bg-on-surface text-surface-container-lowest",
    pinCls: "bg-on-surface",
  },
  URBAN: {
    badgeCls: "bg-primary-fixed text-primary-container",
    pinCls: "bg-primary-container",
  },
  RURAL: {
    badgeCls: "bg-secondary-container text-on-secondary-container",
    pinCls: "bg-secondary",
  },
};

function getSlaTone(pct: number): string {
  if (pct >= 90) return "text-tertiary";
  if (pct < 85) return "text-error";
  return "text-on-surface";
}

function getPinPosition(office: DeptTerritoryOfficePin, idx: number, total: number): { top: string; left: string } {
  if (typeof office.mapX === "number" && typeof office.mapY === "number") {
    return { top: `${office.mapY}%`, left: `${office.mapX}%` };
  }
  const cols = Math.max(1, Math.ceil(Math.sqrt(total)));
  const row = Math.floor(idx / cols);
  const col = idx % cols;
  const top = 28 + (row / Math.max(1, cols - 1)) * 42;
  const left = 26 + (col / Math.max(1, cols - 1)) * 48;
  return { top: `${Math.round(top)}%`, left: `${Math.round(left)}%` };
}

export const DeptTerritoryMapPage: React.FC = () => {
  const [filter, setFilter] = useState<AreaFilter>("all");
  const [data, setData] = useState<DeptTerritoryMapData | null>(null);
  const [selectedId, setSelectedId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadMap = useCallback(async (areaFilter: AreaFilter) => {
    setLoading(true);
    setError(null);
    try {
      const res = await v2ApiClient.dept.getTerritoryMap(areaFilter);
      setData(res);
      const list = res.offices || [];
      if (list.length > 0) {
        setSelectedId((prev) =>
          prev && list.some((o) => o.officeId === prev) ? prev : list[0].officeId
        );
      } else {
        setSelectedId("");
      }
    } catch (err) {
      setError(err instanceof V2ApiError ? err.message : "Failed to load territory coverage map.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMap(filter);
  }, [filter, loadMap]);

  const offices = data?.offices || [];
  const selectedOffice = offices.find((o) => o.officeId === selectedId) || offices[0] || null;
  const counts = data?.counts || { all: 0, urban: 0, rural: 0, both: 0 };
  const coverage = data?.coverage || {
    assignedVillages: 0,
    totalVillages: 0,
    coveragePct: 0,
    unassignedVillages: 0,
  };

  return (
    <DeptStitchLayout
      activeNav="map"
      breadcrumbParent="Department"
      breadcrumbCurrent="Territory Coverage Map"
      districtPill={data?.districtLabel}
      searchPlaceholder="Search offices, heads, IDs..."
      fullHeight
    >
      <main className="flex-1 p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-0 bg-background lg:overflow-hidden">
        {/* Map Column (8 cols) */}
        <section className="lg:col-span-8 relative rounded-xl border border-outline-variant bg-surface-container-lowest overflow-hidden min-h-[420px] lg:min-h-0">
          {/* Cartographic grid backdrop */}
          <div
            className="absolute inset-0 bg-surface-container-low/60"
            style={{
              backgroundImage:
                "linear-gradient(to right, rgba(148,163,184,0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.16) 1px, transparent 1px)",
              backgroundSize: "48px 48px",
            }}
          />

          <svg
            className="absolute inset-0 w-full h-full pointer-events-none"
            fill="none"
            viewBox="0 0 900 700"
          >
            <path
              d="M160 190 L310 120 L520 140 L710 210 L760 390 L640 560 L410 590 L210 490 L130 330 Z"
              fill="#dbe1ff"
              fillOpacity="0.22"
              stroke="#2563eb"
              strokeDasharray="6 4"
              strokeWidth="2"
            />
            <path
              d="M140 310 Q 340 280, 480 350 T 740 320"
              fill="none"
              stroke="#94a3b8"
              strokeOpacity="0.45"
              strokeWidth="1.5"
            />
          </svg>

          {error && (
            <div className="absolute top-28 sm:top-16 left-4 right-4 z-20 rounded-xl bg-error-container/90 border border-error/40 px-4 py-2.5 flex items-center justify-between gap-3">
              <span className="text-error font-body-sm text-body-sm">{error}</span>
              <button
                type="button"
                onClick={() => loadMap(filter)}
                className="px-3 py-1 rounded-lg bg-surface-container-lowest border border-error/40 text-error font-label-md text-label-md"
              >
                Retry
              </button>
            </div>
          )}

          {/* Filter Pills */}
          <div className="absolute top-3 left-3 sm:top-4 sm:left-4 z-10 flex flex-wrap items-center gap-1 sm:gap-2 bg-surface-container-lowest/95 backdrop-blur-sm p-1.5 rounded-full border border-outline-variant shadow-[0_4px_20px_-2px_rgba(15,23,42,0.08),0_1px_4px_-1px_rgba(15,23,42,0.04)] max-w-[calc(100%-1.5rem)]">
            <button
              type="button"
              onClick={() => setFilter("all")}
              className={`px-2.5 sm:px-3 py-1 rounded-full font-label-md text-label-md transition-colors ${
                filter === "all"
                  ? "bg-on-surface text-surface-container-lowest"
                  : "text-on-surface-variant hover:bg-surface-container-low"
              }`}
            >
              All ({counts.all})
            </button>
            <button
              type="button"
              onClick={() => setFilter("URBAN")}
              className={`px-2.5 sm:px-3 py-1 rounded-full font-label-md text-label-md flex items-center gap-1.5 transition-colors ${
                filter === "URBAN"
                  ? "bg-on-surface text-surface-container-lowest"
                  : "text-on-surface-variant hover:bg-surface-container-low"
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-primary-container" />
              Urban ({counts.urban})
            </button>
            <button
              type="button"
              onClick={() => setFilter("RURAL")}
              className={`px-2.5 sm:px-3 py-1 rounded-full font-label-md text-label-md flex items-center gap-1.5 transition-colors ${
                filter === "RURAL"
                  ? "bg-on-surface text-surface-container-lowest"
                  : "text-on-surface-variant hover:bg-surface-container-low"
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-secondary" />
              Rural ({counts.rural})
            </button>
            <button
              type="button"
              onClick={() => setFilter("BOTH")}
              className={`px-2.5 sm:px-3 py-1 rounded-full font-label-md text-label-md flex items-center gap-1.5 transition-colors ${
                filter === "BOTH"
                  ? "bg-on-surface text-surface-container-lowest"
                  : "text-on-surface-variant hover:bg-surface-container-low"
              }`}
            >
              <span className="w-2 h-2 rounded-full bg-on-surface" />
              Both ({counts.both})
            </button>
          </div>

          {loading ? (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="px-4 py-2 rounded-lg bg-surface-container-lowest border border-outline-variant font-label-md text-label-md text-on-surface-variant animate-pulse">
                Loading territory map...
              </div>
            </div>
          ) : offices.length === 0 ? (
            <div className="absolute inset-0 flex items-center justify-center p-6">
              <div className="bg-surface-container-lowest border border-outline-variant rounded-xl px-6 py-5 text-center space-y-2">
                <p className="font-body-md text-body-md text-on-surface-variant">
                  No active offices found for the selected area filter.
                </p>
                <Link
                  to="/dept/offices/new"
                  className="inline-flex items-center font-label-lg text-label-lg text-primary-container hover:underline"
                >
                  + Add New Office
                </Link>
              </div>
            </div>
          ) : (
            <>
              {/* Pins */}
              {offices.map((office, idx) => {
                const isSelected = selectedOffice?.officeId === office.officeId;
                const styles = PIN_STYLE_MAP[office.areaType] || PIN_STYLE_MAP.BOTH;
                const pos = getPinPosition(office, idx, offices.length);
                return (
                  <button
                    key={office.officeId}
                    type="button"
                    onClick={() => setSelectedId(office.officeId)}
                    style={{ top: pos.top, left: pos.left }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center group"
                  >
                    <span
                      className={`rounded-full border-2 border-surface-container-lowest shadow-[0_4px_20px_-2px_rgba(15,23,42,0.08)] ${
                        styles.pinCls
                      } ${isSelected ? "w-5 h-5 ring-4 ring-primary-fixed" : "w-3.5 h-3.5"}`}
                    />
                    {!isSelected && (
                      <span className="mt-1 px-1.5 py-0.5 rounded bg-surface-container-lowest/90 border border-outline-variant font-label-mono text-label-mono text-on-surface-variant shadow-sm hidden sm:inline">
                        {office.officeName}
                      </span>
                    )}
                  </button>
                );
              })}

              {/* Floating Detail Card */}
              {selectedOffice && (
                <div className="absolute bottom-3 left-3 right-14 sm:right-auto sm:bottom-auto sm:top-[22%] sm:left-[52%] sm:w-72 bg-surface-container-lowest rounded-xl border border-outline-variant p-4 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.08),0_1px_4px_-1px_rgba(15,23,42,0.04)] z-10">
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div className="min-w-0">
                      <div className="font-label-mono text-label-mono text-primary-container truncate">
                        {selectedOffice.officeId} • {selectedOffice.officeName}
                      </div>
                      <div className="font-headline-sm text-headline-sm text-on-surface mt-0.5">
                        {selectedOffice.headName}
                      </div>
                      <div className="font-body-sm text-body-sm text-on-surface-variant">
                        Office Head
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-on-surface text-surface-container-lowest font-label-md text-label-md shrink-0">
                      {selectedOffice.areaType}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 py-2.5 border-y border-outline-variant mb-3">
                    <div>
                      <div className="font-label-md text-label-md text-on-surface-variant">
                        Villages
                      </div>
                      <div className="font-label-lg text-label-lg text-on-surface font-semibold tabular-nums">
                        {selectedOffice.villagesCount}
                      </div>
                    </div>
                    <div>
                      <div className="font-label-md text-label-md text-on-surface-variant">
                        Categories
                      </div>
                      <div className="font-label-lg text-label-lg text-on-surface font-semibold tabular-nums">
                        {selectedOffice.categoriesCount}
                      </div>
                    </div>
                    <div>
                      <div className="font-label-md text-label-md text-on-surface-variant">SLA</div>
                      <div
                        className={`font-label-lg text-label-lg font-semibold tabular-nums ${getSlaTone(
                          selectedOffice.slaCompliancePct
                        )}`}
                      >
                        {`${selectedOffice.slaCompliancePct.toFixed(1)}%`}
                      </div>
                    </div>
                  </div>
                  <Link
                    to={`/dept/offices/${selectedOffice.officeId}`}
                    className="inline-flex items-center gap-1 font-label-lg text-label-lg text-primary-container hover:text-primary transition-colors"
                  >
                    <span>View Office</span>
                    <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
                  </Link>
                </div>
              )}
            </>
          )}

          {/* Map Controls */}
          <div className="absolute bottom-3 right-3 sm:bottom-4 sm:right-4 flex flex-col gap-1 bg-surface-container-lowest border border-outline-variant rounded-lg p-1 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.08)]">
            <button
              type="button"
              aria-label="Center map"
              onClick={() => loadMap(filter)}
              className="p-1.5 rounded hover:bg-surface-container-low text-on-surface-variant"
            >
              <span className="material-symbols-outlined text-[18px]">my_location</span>
            </button>
          </div>
        </section>

        {/* Right Coverage Panel (4 cols) */}
        <aside className="lg:col-span-4 bg-surface-container-lowest rounded-xl border border-outline-variant flex flex-col overflow-hidden min-h-0">
          <div className="p-5 border-b border-outline-variant shrink-0">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-headline-sm text-headline-sm text-on-surface">
                Coverage Summary
              </h2>
              <span className="font-label-mono text-label-mono text-primary-container tabular-nums">
                {`${coverage.coveragePct.toFixed(1)}%`}
              </span>
            </div>
            <div className="font-body-md text-body-md text-on-surface-variant mb-2">
              <span className="font-semibold text-on-surface tabular-nums">
                {coverage.assignedVillages} / {coverage.totalVillages}
              </span>{" "}
              Villages Assigned ({coverage.coveragePct.toFixed(1)}%)
            </div>
            <div className="w-full h-2 rounded-full bg-surface-container-high overflow-hidden mb-4">
              <div
                className="h-full bg-primary-container rounded-full transition-all"
                style={{ width: `${Math.min(100, coverage.coveragePct)}%` }}
              />
            </div>
            <div className="flex items-center justify-between px-3 py-2.5 rounded-lg bg-error-container/50 border border-outline-variant">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[18px] text-error">warning</span>
                <span className="font-label-lg text-label-lg text-on-error-container">
                  {coverage.unassignedVillages} Unassigned
                </span>
              </div>
              <Link
                to="/dept/offices/new"
                className="font-label-lg text-label-lg text-primary-container hover:text-primary transition-colors"
              >
                Assign →
              </Link>
            </div>
          </div>

          <div className="px-5 py-3 border-b border-outline-variant bg-surface-container-low flex items-center justify-between shrink-0">
            <span className="font-label-md text-label-md text-on-surface-variant">
              Active Offices ({offices.length})
            </span>
            <span className="font-label-md text-label-md text-on-surface-variant">SLA</span>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-outline-variant max-h-[420px] lg:max-h-none">
            {loading ? (
              <div className="p-4 space-y-3 animate-pulse">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div key={idx} className="h-12 bg-surface-container-low rounded-lg" />
                ))}
              </div>
            ) : offices.length === 0 ? (
              <div className="p-6 text-center font-body-sm text-body-sm text-on-surface-variant">
                No active offices to list.
              </div>
            ) : (
              offices.map((office) => {
                const isSelected = selectedOffice?.officeId === office.officeId;
                const styles = PIN_STYLE_MAP[office.areaType] || PIN_STYLE_MAP.BOTH;
                return (
                  <button
                    key={office.officeId}
                    type="button"
                    onClick={() => setSelectedId(office.officeId)}
                    className={`w-full text-left px-5 py-3.5 flex items-center justify-between gap-2 transition-colors ${
                      isSelected
                        ? "bg-primary-fixed/40 border-l-2 border-primary-container"
                        : "hover:bg-surface-container-low"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-label-lg text-label-lg text-on-surface font-semibold truncate">
                          {office.officeName}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full font-label-md text-label-md shrink-0 ${styles.badgeCls}`}
                        >
                          {office.areaType}
                        </span>
                      </div>
                      <div className="font-body-sm text-body-sm text-on-surface-variant mt-0.5 truncate">
                        {office.headName} • {office.villagesCount} Villages
                      </div>
                    </div>
                    <span
                      className={`font-label-mono text-label-mono font-semibold tabular-nums shrink-0 ${getSlaTone(
                        office.slaCompliancePct
                      )}`}
                    >
                      {`${office.slaCompliancePct.toFixed(1)}%`}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </aside>
      </main>
    </DeptStitchLayout>
  );
};
