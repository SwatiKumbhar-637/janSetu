import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CircleMarker, MapContainer, Polygon, TileLayer, Tooltip, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { DeptStitchLayout } from "./DeptStitchLayout";
import {
  getDistrictDisplayName,
  getStoredUser,
  v2ApiClient,
  V2ApiError,
} from "../../services/v2ApiClient";
import type { DeptAreaType, DeptTerritoryMapData } from "../../types/v2Api";

const PIN_STYLE_MAP: Record<
  DeptAreaType,
  { color: string; pinCls: string; badgeCls: string }
> = {
  URBAN: {
    color: "#1e40af",
    pinCls: "bg-primary-container",
    badgeCls: "bg-primary-fixed text-primary",
  },
  RURAL: {
    color: "#047857",
    pinCls: "bg-secondary",
    badgeCls: "bg-tertiary-fixed/60 text-tertiary",
  },
  BOTH: {
    color: "#0f172a",
    pinCls: "bg-on-surface",
    badgeCls: "bg-surface-container-high text-on-surface",
  },
};

function getSlaTone(slaPct: number) {
  if (slaPct >= 90) return "text-tertiary";
  if (slaPct >= 80) return "text-primary-container";
  return "text-error";
}

const WORLD_OUTER_RING: Array<[number, number]> = [
  [-85, -180],
  [-85, 180],
  [85, 180],
  [85, -180],
];

function padBounds(
  bounds: [[number, number], [number, number]],
  padRatio = 0.08
): [[number, number], [number, number]] {
  const [[south, west], [north, east]] = bounds;
  const latPad = Math.max(0.02, (north - south) * padRatio);
  const lngPad = Math.max(0.02, (east - west) * padRatio);
  return [
    [south - latPad, west - lngPad],
    [north + latPad, east + lngPad],
  ];
}

function DistrictViewportLock({
  districtBounds,
  selectedCenter,
  recenterVersion,
}: {
  districtBounds: [[number, number], [number, number]];
  selectedCenter: [number, number] | null;
  recenterVersion: number;
}) {
  const map = useMap();

  useEffect(() => {
    const maxB = padBounds(districtBounds, 0.08);
    map.setMaxBounds(maxB);
    map.fitBounds(districtBounds, { padding: [24, 24], animate: false });
    const fitZoom = map.getZoom();
    map.setMinZoom(Math.max(8, fitZoom));
    map.setMaxZoom(17);
  }, [districtBounds, recenterVersion, map]);

  useEffect(() => {
    if (!selectedCenter) return;
    map.flyTo(selectedCenter, Math.max(map.getZoom(), 12), { duration: 0.45 });
  }, [selectedCenter, map]);

  return null;
}

export const DeptTerritoryMapPage: React.FC = () => {
  const user = getStoredUser();
  const [filter, setFilter] = useState<DeptAreaType | "all">("all");
  const [data, setData] = useState<DeptTerritoryMapData | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [recenterVersion, setRecenterVersion] = useState(0);

  const loadMap = useCallback(async (areaFilter: DeptAreaType | "all") => {
    setLoading(true);
    setError(null);
    try {
      const res = await v2ApiClient.dept.getTerritoryMap(areaFilter);
      setData(res);
      setSelectedId((prev) =>
        prev && res.offices.some((o) => o.officeId === prev)
          ? prev
          : res.offices[0]?.officeId || null
      );
    } catch (err) {
      setError(err instanceof V2ApiError ? err.message : "Failed to load territory map.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMap(filter);
  }, [loadMap, filter]);

  const offices = data?.offices || [];
  const areas = data?.areas || [];
  const counts = data?.counts || { all: 0, urban: 0, rural: 0, both: 0 };
  const coverage = data?.coverage || {
    assignedVillages: 0,
    totalVillages: 0,
    coveragePct: 0,
    unassignedVillages: 0,
  };

  const selectedOffice = offices.find((o) => o.officeId === selectedId) || offices[0] || null;

  const districtBoundary = data?.districtBoundary || null;

  const districtBounds: [[number, number], [number, number]] = useMemo(() => {
    if (data?.districtBounds) {
      return data.districtBounds;
    }
    const c = data?.districtCenter || { lat: 16.8524, lng: 74.5815 };
    return [
      [c.lat - 0.15, c.lng - 0.15],
      [c.lat + 0.15, c.lng + 0.15],
    ];
  }, [data?.districtBounds, data?.districtCenter]);

  const mapCenter: [number, number] = useMemo(() => {
    if (data?.districtCenter) {
      return [data.districtCenter.lat, data.districtCenter.lng];
    }
    return [16.8524, 74.5815];
  }, [data?.districtCenter]);

  const selectedCenter: [number, number] | null = useMemo(() => {
    if (!selectedId || !selectedOffice || (!selectedOffice.lat && !selectedOffice.lng)) {
      return null;
    }
    return [selectedOffice.lat, selectedOffice.lng];
  }, [selectedId, selectedOffice]);

  const districtLabel =
    data?.districtName ||
    data?.districtLabel ||
    getDistrictDisplayName(user?.districtCode || "SAN");

  const assignedAreaNames = useMemo(() => {
    const set = new Set<string>();
    for (const o of offices) {
      for (const area of o.coveredAreas || []) {
        set.add(area.trim().toLowerCase());
      }
    }
    return set;
  }, [offices]);

  return (
    <DeptStitchLayout
      activeNav="map"
      breadcrumbParent="Department"
      breadcrumbParentTo="/dept/dashboard"
      breadcrumbCurrent="Territory & Coverage Map"
      districtPill={`${districtLabel} • Geographic Map`}
      fullHeight
    >
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 lg:overflow-hidden min-h-0">
        {/* Left Real Geographic Leaflet Map Area (8 cols) */}
        <section className="lg:col-span-8 relative bg-surface-container-low border-b lg:border-b-0 lg:border-r border-outline-variant overflow-hidden min-h-[380px] sm:min-h-[480px] lg:min-h-0">
          {/* Top-Left Area Filter Pill */}
          <div className="absolute top-3 left-3 sm:top-4 sm:left-4 flex flex-wrap items-center gap-1 bg-surface-container-lowest border border-outline-variant rounded-full p-1 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.08)] z-[450]">
            <button
              type="button"
              onClick={() => setFilter("all")}
              className={`px-2.5 sm:px-3 py-1 rounded-full font-label-md text-label-md transition-colors ${
                filter === "all"
                  ? "bg-primary-container text-on-primary"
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
                  ? "bg-primary-container text-on-primary"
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
                  ? "bg-secondary text-on-secondary"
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

          {error && (
            <div className="absolute top-16 left-4 right-4 z-[450] bg-error-container border border-error/30 text-on-error-container px-4 py-2 rounded-lg font-body-sm text-body-sm">
              {error}
            </div>
          )}

          {loading ? (
            <div className="absolute inset-0 flex items-center justify-center z-[420]">
              <div className="px-4 py-2 rounded-lg bg-surface-container-lowest border border-outline-variant font-label-md text-label-md text-on-surface-variant animate-pulse">
                Loading real district map...
              </div>
            </div>
          ) : (
            <MapContainer
              bounds={districtBounds}
              maxBounds={padBounds(districtBounds, 0.08)}
              maxBoundsViscosity={1.0}
              center={mapCenter}
              zoom={11}
              scrollWheelZoom
              className="w-full h-full min-h-[380px] sm:min-h-[480px] lg:min-h-full z-0 bg-slate-100"
            >
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
              <DistrictViewportLock
                districtBounds={districtBounds}
                selectedCenter={selectedCenter}
                recenterVersion={recenterVersion}
              />

              {/* Mask neighboring districts outside the exact active district boundary */}
              {districtBoundary && districtBoundary.length >= 3 && (
                <>
                  <Polygon
                    positions={[WORLD_OUTER_RING, districtBoundary]}
                    pathOptions={{
                      color: "transparent",
                      stroke: false,
                      fillColor: "#f1f5f9",
                      fillOpacity: 0.92,
                      interactive: false,
                    }}
                  />
                  <Polygon
                    positions={districtBoundary}
                    pathOptions={{
                      color: "#1e40af",
                      weight: 2.5,
                      dashArray: "6 4",
                      fillOpacity: 0,
                      interactive: false,
                    }}
                  />
                </>
              )}

              {/* Seeded Village / Ward Pins */}
              {areas
                .filter((a) => typeof a.lat === "number" && typeof a.lng === "number")
                .map((area) => {
                  const isAssigned = assignedAreaNames.has((area.areaName || "").trim().toLowerCase());
                  return (
                    <CircleMarker
                      key={area.areaId}
                      center={[area.lat!, area.lng!]}
                      radius={isAssigned ? 6 : 7}
                      pathOptions={{
                        color: isAssigned ? "#047857" : "#dc2626",
                        fillColor: isAssigned ? "#34d399" : "#fca5a5",
                        fillOpacity: isAssigned ? 0.7 : 0.85,
                        weight: 1.5,
                      }}
                    >
                      <Tooltip direction="top" offset={[0, -4]}>
                        <div className="text-xs font-medium">
                          {area.areaName} ({area.taluka} • {area.areaType}){" "}
                          {isAssigned ? "• Assigned" : "• Unassigned"}
                        </div>
                      </Tooltip>
                    </CircleMarker>
                  );
                })}

              {/* Active Office Markers */}
              {offices.map((office) => {
                const isSelected = selectedOffice?.officeId === office.officeId;
                const styles = PIN_STYLE_MAP[office.areaType] || PIN_STYLE_MAP.BOTH;
                if (!office.lat && !office.lng) return null;
                return (
                  <CircleMarker
                    key={office.officeId}
                    center={[office.lat, office.lng]}
                    radius={isSelected ? 12 : 9}
                    pathOptions={{
                      color: "#ffffff",
                      weight: isSelected ? 3 : 2,
                      fillColor: styles.color,
                      fillOpacity: 0.95,
                    }}
                    eventHandlers={{
                      click: () => setSelectedId(office.officeId),
                    }}
                  >
                    <Tooltip direction="top" offset={[0, -6]}>
                      <div className="text-xs">
                        <strong>{office.officeName}</strong> ({office.officeId}) •{" "}
                        {office.slaCompliancePct.toFixed(1)}% SLA
                      </div>
                    </Tooltip>
                  </CircleMarker>
                );
              })}

              {/* Latest Department Issues Pins */}
              {(data?.issues || [])
                .filter((iss) => typeof iss.lat === "number" && typeof iss.lng === "number" && (iss.lat !== 0 || iss.lng !== 0))
                .map((iss) => (
                  <CircleMarker
                    key={iss.semanticIssueId}
                    center={[iss.lat, iss.lng]}
                    radius={7}
                    pathOptions={{
                      color: "#ffffff",
                      weight: 2,
                      fillColor: iss.status === "CLOSED" || iss.status === "CLOSED_AI_VERIFIED" ? "#10b981" : "#e11d48",
                      fillOpacity: 0.95,
                    }}
                  >
                    <Tooltip direction="top" offset={[0, -6]}>
                      <div className="text-xs">
                        <strong>{iss.semanticIssueId}</strong> ({iss.status})
                        <br />
                        {iss.subcategory || "Civic Issue"} • {iss.reportedAddress || iss.officeId}
                      </div>
                    </Tooltip>
                  </CircleMarker>
                ))}
            </MapContainer>
          )}

          {/* Floating Selected Office Detail Card */}
          {selectedOffice && (
            <div className="absolute bottom-3 left-3 right-14 sm:right-auto sm:w-80 bg-surface-container-lowest rounded-xl border border-outline-variant p-4 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.12)] z-[450]">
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
                to={`/dept/offices/${encodeURIComponent(selectedOffice.officeId)}`}
                className="inline-flex items-center gap-1 font-label-lg text-label-lg text-primary-container hover:text-primary transition-colors"
              >
                <span>View Office</span>
                <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
              </Link>
            </div>
          )}

          {/* Recenter Control */}
          <div className="absolute bottom-3 right-3 sm:bottom-4 sm:right-4 flex flex-col gap-1 bg-surface-container-lowest border border-outline-variant rounded-lg p-1 shadow-[0_4px_20px_-2px_rgba(15,23,42,0.08)] z-[450]">
            <button
              type="button"
              aria-label="Center map"
              onClick={() => {
                setSelectedId(null);
                setRecenterVersion((v) => v + 1);
              }}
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
                {districtLabel} Coverage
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
