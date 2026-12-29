import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Circle,
  CircleMarker,
  MapContainer,
  Polygon,
  Popup,
  TileLayer,
  Tooltip,
  useMap,
} from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { OfficeStitchLayout } from "./OfficeStitchLayout";
import { isApiConfigured } from "../../services/v2ApiClient";
import { officeApi } from "../../services/officeApi";

interface MapIssue {
  semanticIssueId: string;
  title?: string;
  category: string;
  villageOrCity?: string;
  status: string;
  priority?: string;
  beforeLat: number;
  beforeLng: number;
  assignedJeId?: string;
  assignedJeName?: string;
}

interface MapOfficer {
  employeeId: string;
  fullName: string;
  lastLat?: number;
  lastLng?: number;
  liveStatus: string;
}

interface VillageZone {
  areaId: string;
  areaName: string;
  taluka?: string;
  areaType: string;
  lat: number;
  lng: number;
  isResponsible: boolean;
  openIssuesCount: number;
  unassignedIssuesCount: number;
  slaRiskCount: number;
  assignedJeId?: string;
  assignedJeName?: string;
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

function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function getVillageColor(v: VillageZone): string {
  if (v.slaRiskCount > 0 || v.unassignedIssuesCount > 0) return "#DC2626";
  if (v.openIssuesCount > 0) return "#D97706";
  return "#16A34A";
}

interface ViewportControllerProps {
  districtBounds: [[number, number], [number, number]];
  focusBounds: [[number, number], [number, number]];
  focusCenter: [number, number] | null;
  focusZoom: number;
  resetCounter: number;
}

const OfficeViewportController: React.FC<ViewportControllerProps> = ({
  districtBounds,
  focusBounds,
  focusCenter,
  focusZoom,
  resetCounter,
}) => {
  const map = useMap();

  useEffect(() => {
    const maxB = padBounds(districtBounds, 0.08);
    map.setMaxBounds(maxB);
    const minZ = map.getBoundsZoom(districtBounds, false);
    map.setMinZoom(Math.max(8, minZ));
    map.setMaxZoom(17);
  }, [districtBounds, map]);

  useEffect(() => {
    if (focusCenter) return;
    map.fitBounds(focusBounds, { padding: [36, 36], animate: true });
  }, [focusBounds, resetCounter, focusCenter, map]);

  useEffect(() => {
    if (!focusCenter) return;
    map.flyTo(focusCenter, focusZoom, { duration: 0.45 });
  }, [focusCenter, focusZoom, map]);

  return null;
};

export const OfficeTerritoryMapPage: React.FC = () => {
  const navigate = useNavigate();
  const [issues, setIssues] = useState<MapIssue[]>([]);
  const [officers, setOfficers] = useState<MapOfficer[]>([]);
  const [villages, setVillages] = useState<VillageZone[]>([]);
  const [districtBounds, setDistrictBounds] = useState<[[number, number], [number, number]]>([
    [16.71715, 73.69148],
    [17.62713, 75.6425],
  ]);
  const [districtBoundary, setDistrictBoundary] = useState<Array<[number, number]> | null>(null);
  const [officeCoveredBounds, setOfficeCoveredBounds] = useState<
    [[number, number], [number, number]] | null
  >(null);
  const [districtLabel, setDistrictLabel] = useState("Sangli");
  const [officeLabel, setOfficeLabel] = useState("Office Territory");
  const [filterMode, setFilterMode] = useState<"ALL" | "ACTIVE" | "CLOSED">("ACTIVE");
  const [viewScope, setViewScope] = useState<"JURISDICTION" | "DISTRICT">("JURISDICTION");
  const [selectedVillageId, setSelectedVillageId] = useState<string>("ALL");
  const [mapStyle, setMapStyle] = useState<"MAP" | "SATELLITE">("MAP");
  const [showJEs, setShowJEs] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string>("");
  const [resetCounter, setResetCounter] = useState(0);

  useEffect(() => {
    if (!isApiConfigured()) return;
    Promise.all([
      officeApi.getTerritoryMap(filterMode === "ALL" ? undefined : filterMode),
      officeApi.getDashboard(),
    ])
      .then(([mapRes, dashRes]) => {
        const list = (mapRes.issues || []) as MapIssue[];
        setIssues(list);
        setOfficers((mapRes.liveOfficers || []) as MapOfficer[]);
        setVillages((mapRes.villages || []) as VillageZone[]);
        if (mapRes.districtBounds) setDistrictBounds(mapRes.districtBounds);
        if (mapRes.districtBoundary) setDistrictBoundary(mapRes.districtBoundary);
        if (mapRes.officeCoveredBounds) setOfficeCoveredBounds(mapRes.officeCoveredBounds);
        if (mapRes.districtName) setDistrictLabel(mapRes.districtName);
        if (dashRes.office) {
          setOfficeLabel(`${dashRes.office.officeName} (${dashRes.office.officeId})`);
        }
        if (list.length > 0) {
          setSelectedId((prev) =>
            prev && list.some((i) => i.semanticIssueId === prev) ? prev : list[0].semanticIssueId
          );
        } else {
          setSelectedId("");
        }
      })
      .catch(() => {});
  }, [filterMode]);

  const responsibleVillages = useMemo(
    () => villages.filter((v) => v.isResponsible),
    [villages]
  );

  const selectedVillage = useMemo(
    () => responsibleVillages.find((v) => v.areaId === selectedVillageId) || null,
    [responsibleVillages, selectedVillageId]
  );

  const filteredIssues = useMemo(() => {
    return issues.filter((i) => {
      if (selectedVillage) {
        const vName = selectedVillage.areaName.toLowerCase();
        const issV = (i.villageOrCity || "").toLowerCase();
        const matchName = issV && (issV === vName || issV.includes(vName) || vName.includes(issV));
        const matchDist =
          typeof i.beforeLat === "number" &&
          typeof i.beforeLng === "number" &&
          distanceKm(i.beforeLat, i.beforeLng, selectedVillage.lat, selectedVillage.lng) <= 2.5;
        if (!matchName && !matchDist) return false;
      }
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        i.semanticIssueId.toLowerCase().includes(q) ||
        (i.title || "").toLowerCase().includes(q) ||
        (i.villageOrCity || "").toLowerCase().includes(q) ||
        (i.assignedJeName || "").toLowerCase().includes(q)
      );
    });
  }, [issues, selectedVillage, search]);

  const selectedIssue =
    filteredIssues.find((i) => i.semanticIssueId === selectedId) || filteredIssues[0] || null;

  const nearestAvailableJe = useMemo(() => {
    if (!selectedIssue || selectedIssue.assignedJeId) return null;
    const withGps = officers.filter(
      (o) => typeof o.lastLat === "number" && typeof o.lastLng === "number"
    );
    if (withGps.length === 0) return null;
    let best: { officer: MapOfficer; km: number } | null = null;
    for (const o of withGps) {
      const km = distanceKm(
        selectedIssue.beforeLat,
        selectedIssue.beforeLng,
        o.lastLat!,
        o.lastLng!
      );
      if (!best || km < best.km) {
        best = { officer: o, km };
      }
    }
    return best;
  }, [selectedIssue, officers]);

  const focusBounds = useMemo(() => {
    if (viewScope === "DISTRICT" || !officeCoveredBounds) {
      return districtBounds;
    }
    return officeCoveredBounds;
  }, [viewScope, officeCoveredBounds, districtBounds]);

  const focusCenter = useMemo<[number, number] | null>(() => {
    if (selectedVillage) return [selectedVillage.lat, selectedVillage.lng];
    return null;
  }, [selectedVillage]);

  const activeCount = issues.filter(
    (i) => !["CLOSED", "CLOSED_AI_VERIFIED", "DISCARDED"].includes(i.status)
  ).length;
  const closedCount = issues.filter((i) =>
    ["CLOSED", "CLOSED_AI_VERIFIED"].includes(i.status)
  ).length;

  return (
    <OfficeStitchLayout
      activeNav="map"
      breadcrumbParent="Office Head"
      breadcrumbCurrent="Territory & Live Map"
    >
      {/* Top Filter Bar */}
      <div className="bg-surface-container-lowest border-b border-outline-variant px-4 sm:px-gutter-xl py-3 flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-outline-variant bg-surface-container-low px-3 py-1 font-label text-label-md text-on-surface">
            <span className="inline-block h-2 w-2 rounded-full bg-primary" />
            {officeLabel} • {districtLabel} Only
          </span>
          <button
            type="button"
            onClick={() => setFilterMode("ACTIVE")}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-label text-label-sm ${
              filterMode === "ACTIVE"
                ? "bg-primary text-on-primary"
                : "bg-secondary-container text-on-secondary-container"
            }`}
          >
            <span className="inline-block h-2 w-2 rounded-full bg-current" />
            Active Issues ({activeCount})
          </button>
          <button
            type="button"
            onClick={() => setShowJEs((s) => !s)}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-label text-label-sm border ${
              showJEs
                ? "bg-success-container text-on-success-container border-success"
                : "bg-secondary-container text-on-secondary-container border-transparent"
            }`}
          >
            <span className="inline-block h-2 w-2 rounded-full bg-success" />
            Live Field JEs ({officers.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode(filterMode === "CLOSED" ? "ALL" : "CLOSED")}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-label text-label-sm ${
              filterMode === "CLOSED"
                ? "bg-primary text-on-primary"
                : "bg-secondary-container text-on-secondary-container"
            }`}
          >
            Closed ({closedCount})
          </button>
        </div>

        <div className="relative w-full sm:w-64">
          <span
            className="material-symbols-outlined text-[18px] text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          >
            search
          </span>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search issue ID, village, or JE..."
            aria-label="Search map"
            className="w-full rounded border border-outline-variant bg-surface-container-low pl-9 pr-3 py-1.5 font-body text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:bg-surface-container-lowest focus:outline-none"
          />
        </div>
      </div>

      {/* Highlighted Responsible Villages Filter Strip */}
      {responsibleVillages.length > 0 && (
        <div className="bg-surface-container-low border-b border-outline-variant px-4 sm:px-gutter-xl py-2 flex items-center gap-2 overflow-x-auto">
          <span className="font-label text-label-sm text-on-surface-variant shrink-0">
            My Villages ({responsibleVillages.length}):
          </span>
          <button
            type="button"
            onClick={() => {
              setSelectedVillageId("ALL");
              setViewScope("JURISDICTION");
              setResetCounter((c) => c + 1);
            }}
            className={`rounded-full px-3 py-1 font-label text-label-sm shrink-0 transition-colors ${
              selectedVillageId === "ALL"
                ? "bg-on-surface text-surface-container-lowest"
                : "bg-surface-container-lowest border border-outline-variant text-on-surface hover:bg-surface-container-high"
            }`}
          >
            All Covered ({responsibleVillages.length})
          </button>
          {responsibleVillages.map((v) => {
            const active = selectedVillageId === v.areaId;
            const dotColor = getVillageColor(v);
            return (
              <button
                key={v.areaId}
                type="button"
                onClick={() => setSelectedVillageId(v.areaId)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-label text-label-sm shrink-0 border transition-colors ${
                  active
                    ? "bg-primary-container text-on-primary-container border-primary"
                    : "bg-surface-container-lowest border-outline-variant text-on-surface hover:bg-surface-container-high"
                }`}
              >
                <span
                  className="inline-block h-2 w-2 rounded-full"
                  style={{ backgroundColor: dotColor }}
                />
                <span>{v.areaName}</span>
                {v.openIssuesCount > 0 && (
                  <span className="rounded-full bg-error-container text-on-error-container px-1.5 text-[11px] font-semibold">
                    {v.openIssuesCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Real-Time District-Locked Leaflet Map + Floating Drawer */}
      <main className="relative flex-1 bg-surface-container-low overflow-hidden flex flex-col lg:block min-h-[500px] lg:min-h-[680px]">
        <div className="relative w-full h-[420px] sm:h-[520px] lg:h-[680px] z-0">
          <MapContainer
            bounds={focusBounds}
            maxBounds={padBounds(districtBounds, 0.08)}
            maxBoundsViscosity={1.0}
            zoom={12}
            scrollWheelZoom
            style={{ width: "100%", height: "100%" }}
          >
            <OfficeViewportController
              districtBounds={districtBounds}
              focusBounds={focusBounds}
              focusCenter={focusCenter}
              focusZoom={13}
              resetCounter={resetCounter}
            />

            {mapStyle === "MAP" ? (
              <TileLayer
                attribution="&copy; OpenStreetMap contributors"
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
            ) : (
              <TileLayer
                attribution="Tiles &copy; Esri"
                url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
              />
            )}

            {/* Spotlight Mask: Hides Outside Districts Strictly */}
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

            {/* Other Villages in District (Muted Reference Pins) */}
            {villages
              .filter((v) => !v.isResponsible)
              .map((v) => (
                <CircleMarker
                  key={v.areaId}
                  center={[v.lat, v.lng]}
                  radius={4}
                  pathOptions={{
                    color: "#94A3B8",
                    weight: 1,
                    fillColor: "#CBD5E1",
                    fillOpacity: 0.5,
                  }}
                >
                  <Tooltip direction="top" offset={[0, -4]}>
                    <span className="text-xs text-slate-600">
                      {v.areaName} ({v.taluka} • Outside this office)
                    </span>
                  </Tooltip>
                </CircleMarker>
              ))}

            {/* Highlighted Responsible Villages (Traffic-Light Jurisdiction Zones) */}
            {responsibleVillages.map((v) => {
              const color = getVillageColor(v);
              const isFocused = selectedVillageId === v.areaId;
              return (
                <React.Fragment key={v.areaId}>
                  <Circle
                    center={[v.lat, v.lng]}
                    radius={1600}
                    pathOptions={{
                      color,
                      weight: isFocused ? 2.5 : 1.5,
                      dashArray: isFocused ? undefined : "4 4",
                      fillColor: color,
                      fillOpacity: isFocused ? 0.18 : 0.1,
                    }}
                    eventHandlers={{
                      click: () => setSelectedVillageId(v.areaId),
                    }}
                  />
                  <CircleMarker
                    center={[v.lat, v.lng]}
                    radius={isFocused ? 8 : 6}
                    pathOptions={{
                      color: "#FFFFFF",
                      weight: 2,
                      fillColor: color,
                      fillOpacity: 0.95,
                    }}
                    eventHandlers={{
                      click: () => setSelectedVillageId(v.areaId),
                    }}
                  >
                    <Tooltip direction="top" offset={[0, -6]}>
                      <div className="text-xs">
                        <strong>{v.areaName}</strong> ({v.areaType}) •{" "}
                        {v.openIssuesCount} Open
                        {v.assignedJeName ? ` • JE: ${v.assignedJeName}` : ""}
                      </div>
                    </Tooltip>
                  </CircleMarker>
                </React.Fragment>
              );
            })}

            {/* 30m Geofence Ring around Selected Issue */}
            {selectedIssue && (
              <Circle
                center={[selectedIssue.beforeLat, selectedIssue.beforeLng]}
                radius={30}
                pathOptions={{ color: "#2563EB", fillColor: "#2563EB", fillOpacity: 0.2 }}
              />
            )}

            {/* Live Issue Markers */}
            {filteredIssues.map((iss) => {
              const color =
                iss.status === "CLOSED_AI_VERIFIED" || iss.status === "CLOSED"
                  ? "#16A34A"
                  : !iss.assignedJeId || iss.priority === "HIGH"
                  ? "#DC2626"
                  : "#2563EB";
              return (
                <CircleMarker
                  key={iss.semanticIssueId}
                  center={[iss.beforeLat, iss.beforeLng]}
                  radius={9}
                  pathOptions={{ color: "#FFFFFF", weight: 2.5, fillColor: color, fillOpacity: 1 }}
                  eventHandlers={{ click: () => setSelectedId(iss.semanticIssueId) }}
                >
                  <Tooltip direction="top" offset={[0, -8]}>
                    <span className="font-mono text-xs font-semibold">{iss.semanticIssueId}</span> •{" "}
                    {iss.category}
                  </Tooltip>
                  <Popup>
                    <div className="text-xs">
                      <p className="font-bold">{iss.semanticIssueId}</p>
                      <p>{iss.title || iss.category}</p>
                      <p className="text-gray-600">{iss.villageOrCity}</p>
                    </div>
                  </Popup>
                </CircleMarker>
              );
            })}

            {/* Live Field JE Markers */}
            {showJEs &&
              officers
                .filter((o) => o.lastLat !== undefined && o.lastLng !== undefined)
                .map((je) => {
                  const isNearest = nearestAvailableJe?.officer.employeeId === je.employeeId;
                  return (
                    <CircleMarker
                      key={je.employeeId}
                      center={[je.lastLat!, je.lastLng!]}
                      radius={isNearest ? 10 : 8}
                      pathOptions={{
                        color: isNearest ? "#1E40AF" : "#FFFFFF",
                        weight: isNearest ? 3 : 2,
                        fillColor: "#16A34A",
                        fillOpacity: 1,
                      }}
                    >
                      <Tooltip permanent direction="right" offset={[8, 0]}>
                        <span className="text-xs font-medium text-green-800">
                          {je.fullName}
                          {isNearest && nearestAvailableJe
                            ? ` (${nearestAvailableJe.km.toFixed(1)} km)`
                            : ""}
                        </span>
                      </Tooltip>
                    </CircleMarker>
                  );
                })}
          </MapContainer>

          {/* Bottom-Left Controls: Map/Satellite + My Jurisdiction / Full District */}
          <div className="absolute bottom-4 left-4 z-[400] flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-outline-variant bg-surface-container-lowest p-1 shadow-md">
              <button
                type="button"
                onClick={() => setMapStyle("MAP")}
                className={`rounded-md px-3 py-1 font-label text-label-sm ${
                  mapStyle === "MAP"
                    ? "bg-primary text-on-primary"
                    : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                Map
              </button>
              <button
                type="button"
                onClick={() => setMapStyle("SATELLITE")}
                className={`rounded-md px-3 py-1 font-label text-label-sm ${
                  mapStyle === "SATELLITE"
                    ? "bg-primary text-on-primary"
                    : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                Satellite
              </button>
            </div>

            <div className="inline-flex rounded-lg border border-outline-variant bg-surface-container-lowest p-1 shadow-md">
              <button
                type="button"
                onClick={() => {
                  setSelectedVillageId("ALL");
                  setViewScope("JURISDICTION");
                  setResetCounter((c) => c + 1);
                }}
                className={`rounded-md px-3 py-1 font-label text-label-sm ${
                  viewScope === "JURISDICTION"
                    ? "bg-on-surface text-surface-container-lowest"
                    : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                My Villages
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedVillageId("ALL");
                  setViewScope("DISTRICT");
                  setResetCounter((c) => c + 1);
                }}
                className={`rounded-md px-3 py-1 font-label text-label-sm ${
                  viewScope === "DISTRICT"
                    ? "bg-on-surface text-surface-container-lowest"
                    : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                Full {districtLabel}
              </button>
            </div>
          </div>
        </div>

        {/* Right Floating White Drawer Card */}
        <aside className="p-4 lg:p-0 lg:absolute lg:top-6 lg:right-6 lg:w-80 lg:z-[400]">
          {selectedIssue ? (
            <div className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest p-gutter-lg shadow-md flex flex-col gap-gutter-md">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="font-mono text-mono-sm text-primary">
                    {selectedIssue.semanticIssueId}
                  </span>
                  <h2 className="font-title text-title-md text-on-surface">
                    {selectedIssue.title || selectedIssue.category}
                  </h2>
                </div>
                <span className="rounded-full bg-primary-container px-2.5 py-0.5 font-label text-label-sm text-on-primary-container shrink-0">
                  {selectedIssue.status}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-gutter-sm text-body-sm">
                <div>
                  <p className="font-label text-label-sm text-on-surface-variant">Category</p>
                  <p className="font-title text-title-md text-on-surface">{selectedIssue.category}</p>
                </div>
                <div>
                  <p className="font-label text-label-sm text-on-surface-variant">Assigned JE</p>
                  <p className="font-title text-title-md text-on-surface">
                    {selectedIssue.assignedJeName || selectedIssue.assignedJeId || "Unassigned"}
                  </p>
                </div>
                <div className="col-span-2">
                  <p className="font-label text-label-sm text-on-surface-variant">Village / GPS</p>
                  <p className="font-body text-body-sm text-on-surface">
                    {selectedIssue.villageOrCity || "—"} ({selectedIssue.beforeLat}, {selectedIssue.beforeLng})
                  </p>
                </div>
              </div>

              {nearestAvailableJe && (
                <div className="rounded border border-success/40 bg-success-container/30 px-3 py-2 text-body-sm">
                  <span className="font-label text-label-sm text-on-success-container">
                    Nearest Field JE: {nearestAvailableJe.officer.fullName} (
                    {nearestAvailableJe.km.toFixed(1)} km away)
                  </span>
                </div>
              )}

              <div className="flex flex-col gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => navigate(`/office/issues/${selectedIssue.semanticIssueId}`)}
                  className="w-full rounded bg-primary px-4 py-2 font-label text-label-md text-on-primary hover:opacity-95"
                >
                  {selectedIssue.assignedJeId ? "Open Full Details" : "Open & Assign JE"}
                </button>
                <button
                  type="button"
                  onClick={() => navigate("/office/officers")}
                  className="w-full rounded border border-outline-variant bg-surface-container-lowest px-4 py-2 font-label text-label-md text-on-surface hover:bg-surface-container-low"
                >
                  Manage Field JEs
                </button>
              </div>
            </div>
          ) : selectedVillage ? (
            <div className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest p-gutter-lg shadow-md flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-title text-title-md text-on-surface">
                  {selectedVillage.areaName}
                </h2>
                <span className="rounded-full bg-secondary-container px-2.5 py-0.5 font-label text-label-sm text-on-secondary-container">
                  {selectedVillage.areaType}
                </span>
              </div>
              <p className="font-body text-body-sm text-on-surface-variant">
                Taluka: {selectedVillage.taluka || districtLabel} •{" "}
                {selectedVillage.assignedJeName
                  ? `Covered by ${selectedVillage.assignedJeName}`
                  : "No dedicated JE scoped"}
              </p>
              <p className="font-body text-body-sm text-on-success-container">
                0 open issues in this village right now.
              </p>
            </div>
          ) : (
            <div className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest p-gutter-lg shadow-md">
              <p className="font-body text-body-sm text-on-surface-variant">
                All highlighted villages in {districtLabel} have 0 open issues for this filter.
              </p>
            </div>
          )}
        </aside>
      </main>
    </OfficeStitchLayout>
  );
};
