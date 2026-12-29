import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Circle, CircleMarker, MapContainer, Popup, TileLayer, Tooltip, useMap } from "react-leaflet";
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

const RecenterMap: React.FC<{ lat: number; lng: number }> = ({ lat, lng }) => {
  const map = useMap();
  useEffect(() => {
    map.setView([lat, lng], map.getZoom(), { animate: true });
  }, [lat, lng, map]);
  return null;
};

export const OfficeTerritoryMapPage: React.FC = () => {
  const navigate = useNavigate();
  const [issues, setIssues] = useState<MapIssue[]>([]);
  const [officers, setOfficers] = useState<MapOfficer[]>([]);
  const [officeLabel, setOfficeLabel] = useState("Office Territory");
  const [filterMode, setFilterMode] = useState<"ALL" | "ACTIVE" | "CLOSED">("ACTIVE");
  const [mapStyle, setMapStyle] = useState<"MAP" | "SATELLITE">("MAP");
  const [showJEs, setShowJEs] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string>("");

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
        if (dashRes.office) {
          setOfficeLabel(`${dashRes.office.officeName} (${dashRes.office.officeId})`);
        }
        if (list.length > 0 && !selectedId) {
          setSelectedId(list[0].semanticIssueId);
        }
      })
      .catch(() => {});
  }, [filterMode, selectedId]);

  const filteredIssues = useMemo(() => {
    if (!search.trim()) return issues;
    const q = search.toLowerCase();
    return issues.filter(
      (i) =>
        i.semanticIssueId.toLowerCase().includes(q) ||
        (i.title || "").toLowerCase().includes(q) ||
        (i.villageOrCity || "").toLowerCase().includes(q) ||
        (i.assignedJeName || "").toLowerCase().includes(q)
    );
  }, [issues, search]);

  const selectedIssue =
    filteredIssues.find((i) => i.semanticIssueId === selectedId) || filteredIssues[0] || null;

  const centerLat = selectedIssue?.beforeLat || 16.8742;
  const centerLng = selectedIssue?.beforeLng || 74.6191;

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
          <span className="inline-flex items-center rounded-full border border-outline-variant bg-surface-container-low px-3 py-1 font-label text-label-md text-on-surface">
            {officeLabel}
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

      {/* Real-Time Leaflet Map + Floating Drawer */}
      <main className="relative flex-1 bg-surface-container-low overflow-hidden flex flex-col lg:block min-h-[500px] lg:min-h-[700px]">
        <div className="relative w-full h-[420px] sm:h-[520px] lg:h-[700px] z-0">
          <MapContainer
            center={[centerLat, centerLng]}
            zoom={13}
            scrollWheelZoom
            style={{ width: "100%", height: "100%" }}
          >
            <RecenterMap lat={centerLat} lng={centerLng} />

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

            {/* 30m Geofence Ring around Selected Issue */}
            {selectedIssue && (
              <Circle
                center={[selectedIssue.beforeLat, selectedIssue.beforeLng]}
                radius={30}
                pathOptions={{ color: "#2563EB", fillColor: "#2563EB", fillOpacity: 0.15 }}
              />
            )}

            {/* Live Issue Markers */}
            {filteredIssues.map((iss) => {
              const color =
                iss.status === "CLOSED_AI_VERIFIED" || iss.status === "CLOSED"
                  ? "#16A34A"
                  : iss.priority === "HIGH"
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
                .map((je) => (
                  <CircleMarker
                    key={je.employeeId}
                    center={[je.lastLat!, je.lastLng!]}
                    radius={8}
                    pathOptions={{ color: "#FFFFFF", weight: 2, fillColor: "#16A34A", fillOpacity: 1 }}
                  >
                    <Tooltip permanent direction="right" offset={[8, 0]}>
                      <span className="text-xs font-medium text-green-800">{je.fullName}</span>
                    </Tooltip>
                  </CircleMarker>
                ))}
          </MapContainer>

          {/* Bottom-Left Map / Satellite Toggle (like Google/OSM switcher) */}
          <div className="absolute bottom-4 left-4 z-[400] inline-flex rounded-lg border border-outline-variant bg-surface-container-lowest p-1 shadow-md">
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

              <div className="flex flex-col gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => navigate(`/office/issues/${selectedIssue.semanticIssueId}`)}
                  className="w-full rounded bg-primary px-4 py-2 font-label text-label-md text-on-primary hover:opacity-95"
                >
                  Open Full Details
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
          ) : (
            <div className="w-full rounded-lg border border-outline-variant bg-surface-container-lowest p-gutter-lg shadow-md">
              <p className="font-body text-body-sm text-on-surface-variant">
                No issues match this filter. Seed issues via POST /dev/seed-office.
              </p>
            </div>
          )}
        </aside>
      </main>
    </OfficeStitchLayout>
  );
};
