import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { EASE_DRAWER, EASE_OUT } from "../components/common/MotionPrimitives";
import { CATEGORY_LIST } from "../constants/categories";

import { extractApiError } from "../config/apiClient";
import { haversineMeters } from "../hooks/useGeolocation";
import { useTranslator } from "../i18n/translations";
import { supportCivicIssue } from "../services/issueApi";
import { fetchActiveMapPins } from "../services/publicApi";
import {
  reverseGeocodeLocation,
  searchIndiaPlaces,
  type SearchedPlace,
} from "../services/geocodeApi";
import type {
  AuthUser,
  DepartmentCode,
  GeoJsonPinFeature,
  Locale,
} from "../types/api";
import { StitchHeader } from "../components/common/BrandHeader";
import { StatusBadge } from "../components/common/StatusBadge";
import { CivicMap } from "../components/map/CivicMap";

const LIST_PAGE_SIZE = 20;

const PinThumbnail: React.FC<{
  src?: string;
  alt: string;
  className: string;
  size?: number;
}> = ({ src, alt, className, size = 80 }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`${className} flex items-center justify-center text-ink-dim border border-line`}
        aria-label={alt}
      >
        <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
          photo_camera
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      width={size}
      height={size}
      onError={() => setFailed(true)}
      className={className}
    />
  );
};

interface CitizenHomeMapPageProps {
  locale: Locale;
  onLocaleChange: (loc: Locale) => void;
  user: AuthUser | null;
  userLat: number;
  userLng: number;
  gpsAccuracy: number;
  isWeakSignal: boolean;
  onRecenterGps: () => void;
  onSimulateRegion: (lat: number, lng: number, acc?: number) => void;
  onOpenAuth: (reason?: string, tab?: "CITIZEN" | "OFFICER") => void;
  onOpenNewReport: () => void;
  onApiError: (msg: string, code?: string, corrId?: string) => void;
  refreshSignal: number;
  onPinsCountUpdate: (verifyCount: number) => void;
}

export const CitizenHomeMapPage: React.FC<CitizenHomeMapPageProps> = ({
  locale,
  onLocaleChange,
  user,
  userLat,
  userLng,
  gpsAccuracy,
  isWeakSignal,
  onRecenterGps,
  onOpenAuth,
  onOpenNewReport,
  onApiError,
  refreshSignal,
  onPinsCountUpdate,
}) => {
  const t = useTranslator(locale);
  const navigate = useNavigate();

  const [pins, setPins] = useState<GeoJsonPinFeature[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<"ALL" | DepartmentCode>("ALL");
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "OPEN" | "IN_PROGRESS" | "VERIFY_VOTE"
  >("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [placeResults, setPlaceResults] = useState<SearchedPlace[]>([]);
  const [selectedPlace, setSelectedPlace] = useState<SearchedPlace | null>(null);
  const [placeSearching, setPlaceSearching] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const [viewMode, setViewMode] = useState<"MAP" | "LIST">("MAP");
  const [listPage, setListPage] = useState(1);
  const [mapStyle, setMapStyle] = useState<"STREET" | "SATELLITE">("STREET");
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [nearbyRadiusKm, setNearbyRadiusKm] = useState<number>(10);

  const [previewPin, setPreviewPin] = useState<GeoJsonPinFeature | null>(null);
  // Separate browseCenter so searching moves ONLY map focus + issue loading, never the live GPS dot
  const [browseCenter, setBrowseCenter] = useState<{ lat: number; lng: number; label: string } | null>(null);
  const [focusCoords, setFocusCoords] = useState<[number, number] | null>(null);
  const [areaSubtitle, setAreaSubtitle] = useState("Detecting your area...");
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(true);

  const activeLat = browseCenter ? browseCenter.lat : userLat;
  const activeLng = browseCenter ? browseCenter.lng : userLng;

  // Close search dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Live all-India geocoding search via OpenStreetMap Nominatim (with polygon_geojson=1)
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2 || (selectedPlace && q === selectedPlace.name)) {
      setPlaceResults([]);
      setPlaceSearching(false);
      return;
    }
    const controller = new AbortController();
    setPlaceSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const results = await searchIndiaPlaces(q, controller.signal);
        setPlaceResults(results);
      } catch (err) {
        if ((err as Error)?.name !== "AbortError") {
          setPlaceResults([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setPlaceSearching(false);
        }
      }
    }, 300);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, selectedPlace]);

  const handleSelectPlace = useCallback((place: SearchedPlace) => {
    if (!Number.isFinite(place.lat) || !Number.isFinite(place.lng)) return;
    setSelectedPlace(place);
    setBrowseCenter({
      lat: place.lat,
      lng: place.lng,
      label: place.shortLabel || place.displayName,
    });
    // Let CivicMap fit tightly to the place polygon/bounding box without a competing flyTo
    setFocusCoords(null);
    if (place.shortLabel) setAreaSubtitle(place.shortLabel);
    setPreviewPin(null);
    setSearchQuery(place.name || place.shortLabel);
    setPlaceResults([]);
    setSearchFocused(false);
  }, []);

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (q.length < 2) return;
    if (placeResults.length > 0) {
      handleSelectPlace(placeResults[0]);
      return;
    }
    setPlaceSearching(true);
    try {
      const results = await searchIndiaPlaces(q);
      if (results.length > 0) {
        handleSelectPlace(results[0]);
        return;
      }
      if (filteredPins.length > 0) {
        handleSelectPin(filteredPins[0]);
        setSearchFocused(false);
      }
    } catch {
      if (filteredPins.length > 0) {
        handleSelectPin(filteredPins[0]);
        setSearchFocused(false);
      }
    } finally {
      setPlaceSearching(false);
    }
  };

  // Bottom-right location button: clear search focus & fly straight back to live GPS
  const handleRecenterLiveGps = useCallback(() => {
    setBrowseCenter(null);
    setFocusCoords(null);
    setSelectedPlace((prev) => {
      if (prev) {
        setSearchQuery((curr) => (curr.trim() === prev.name ? "" : curr));
      }
      return null;
    });
    onRecenterGps();
  }, [onRecenterGps]);

  useEffect(() => {
    if (browseCenter) {
      setAreaSubtitle(browseCenter.label);
      return;
    }
    let active = true;
    reverseGeocodeLocation(userLat, userLng).then((place) => {
      if (!active || !place) return;
      const parts = [place.area, place.district || place.taluka].filter(Boolean);
      if (parts.length > 0) {
        setAreaSubtitle(parts.join(", "));
      }
    });
    return () => {
      active = false;
    };
  }, [userLat, userLng, browseCenter]);

  const loadPins = useCallback(async () => {
    try {
      const latDelta = nearbyRadiusKm / 111;
      const cosLat = Math.max(0.2, Math.cos((activeLat * Math.PI) / 180));
      const lngDelta = nearbyRadiusKm / (111 * cosLat);
      const col = await fetchActiveMapPins({
        minLat: activeLat - latDelta,
        maxLat: activeLat + latDelta,
        minLng: activeLng - lngDelta,
        maxLng: activeLng + lngDelta,
        zoom: 14,
        category: categoryFilter,
      });
      const activeOnly = col.features.filter(
        (f) =>
          f.properties.status !== "CLOSED" &&
          f.properties.status !== "DISCARDED"
      );
      setPins(activeOnly);
      onPinsCountUpdate(
        activeOnly.filter(
          (f) =>
            f.properties.status === "PENDING_CITIZEN_VOTE" &&
            haversineMeters(
              activeLat,
              activeLng,
              f.geometry.coordinates[1],
              f.geometry.coordinates[0]
            ) <=
              nearbyRadiusKm * 1000
        ).length
      );
      setPreviewPin((prev) =>
        prev
          ? activeOnly.find(
              (f) =>
                f.properties.semanticIssueId === prev.properties.semanticIssueId
            ) ?? null
          : null
      );
    } catch (err) {
      const parsed = extractApiError(err);
      onApiError(parsed.message, parsed.code, parsed.correlationId);
    }
  }, [categoryFilter, nearbyRadiusKm, activeLat, activeLng, onApiError, onPinsCountUpdate]);

  useEffect(() => {
    void loadPins();
  }, [loadPins, refreshSignal]);

  const filteredPins = useMemo(() => {
    const maxMeters = nearbyRadiusKm * 1000;
    return pins
      .filter((pin) => {
        const distMeters = haversineMeters(
          activeLat,
          activeLng,
          pin.geometry.coordinates[1],
          pin.geometry.coordinates[0]
        );
        if (distMeters > maxMeters) {
          return false;
        }
        const st = pin.properties.status;
        if (statusFilter === "OPEN" && st !== "REPORTED" && st !== "REOPENED") {
          return false;
        }
        if (
          statusFilter === "IN_PROGRESS" &&
          st !== "WORK_ASSIGNED" &&
          st !== "WORK_IN_PROGRESS" &&
          st !== "REDIRECTED"
        ) {
          return false;
        }
        if (statusFilter === "VERIFY_VOTE" && st !== "PENDING_CITIZEN_VOTE") {
          return false;
        }
        const trimmedQuery = searchQuery.trim();
        if (trimmedQuery && (!selectedPlace || trimmedQuery !== selectedPlace.name)) {
          const q = trimmedQuery.toLowerCase();
          const hay = `${pin.properties.semanticIssueId} ${pin.properties.subcategory} ${pin.properties.reportedAddress} ${pin.properties.responsibleOffice}`.toLowerCase();
          return hay.includes(q);
        }
        return true;
      })
      .sort((a, b) => {
        const dA = haversineMeters(
          activeLat,
          activeLng,
          a.geometry.coordinates[1],
          a.geometry.coordinates[0]
        );
        const dB = haversineMeters(
          activeLat,
          activeLng,
          b.geometry.coordinates[1],
          b.geometry.coordinates[0]
        );
        return dA - dB;
      });
  }, [pins, statusFilter, searchQuery, selectedPlace, activeLat, activeLng, nearbyRadiusKm]);

  useEffect(() => {
    setListPage(1);
  }, [categoryFilter, statusFilter, searchQuery, nearbyRadiusKm]);

  useEffect(() => {
    if (categoryFilter === "ALL" && statusFilter === "ALL") return;
    setFilterDrawerOpen(true);
    if (filteredPins.length > 0) {
      const [lng, lat] = filteredPins[0].geometry.coordinates;
      setFocusCoords([lat, lng]);
    }
  }, [categoryFilter, statusFilter, filteredPins]);

  const handleQuickSupport = async (semanticId: string) => {
    if (!user) {
      onOpenAuth("Verify your +91 mobile number to +1 Support this issue.");
      return;
    }
    try {
      await supportCivicIssue(semanticId);
      await loadPins();
    } catch (err) {
      const parsed = extractApiError(err);
      onApiError(parsed.message, parsed.code, parsed.correlationId);
    }
  };

  const handleSelectPin = useCallback((pin: GeoJsonPinFeature) => {
    setPreviewPin(pin);
    const [lng, lat] = pin.geometry.coordinates;
    setFocusCoords([lat, lng]);
  }, []);

  const previewDist = previewPin
    ? Math.round(
        haversineMeters(
          userLat,
          userLng,
          previewPin.geometry.coordinates[1],
          previewPin.geometry.coordinates[0]
        )
      )
    : 0;

  const listTotalPages = Math.max(1, Math.ceil(filteredPins.length / LIST_PAGE_SIZE));
  const pagedListPins = filteredPins.slice(
    (listPage - 1) * LIST_PAGE_SIZE,
    listPage * LIST_PAGE_SIZE
  );

  return (
    <div className="bg-canvas text-ink flex flex-col min-h-[100dvh]">
      <StitchHeader
        variant="tab"
        title={t("appName")}
        subtitle={areaSubtitle}
        locale={locale}
        onLocaleChange={onLocaleChange}
        user={user}
        onOpenAuth={() => onOpenAuth()}
      />

      <main className="relative w-full pt-16 pb-20 min-h-[100dvh] flex flex-col">
        <div className="relative w-full h-[calc(100dvh-9rem)] min-h-[520px] overflow-hidden bg-subtle">
          {viewMode === "MAP" ? (
            <CivicMap
              pins={filteredPins}
              selectedIssueId={previewPin?.properties.semanticIssueId ?? null}
              userLat={userLat}
              userLng={userLng}
              gpsAccuracy={gpsAccuracy}
              locale={locale}
              mapStyle={mapStyle}
              onToggleMapStyle={() =>
                setMapStyle((s) => (s === "STREET" ? "SATELLITE" : "STREET"))
              }
              showHeatmap={showHeatmap}
              onToggleHeatmap={() => setShowHeatmap((h) => !h)}
              onSelectPin={handleSelectPin}
              onRecenterGps={handleRecenterLiveGps}
              onOpenReport={onOpenNewReport}
              focusCoords={focusCoords}
              selectedPlace={selectedPlace}
              previewBottomOffsetClass={
                !previewPin
                  ? "bottom-6"
                  : previewPin.properties.redFlagBadge
                    ? "bottom-[296px]"
                    : "bottom-[236px]"
              }
            />
          ) : (
            <div className="h-full overflow-y-auto overscroll-contain pt-32 pb-6 px-4 max-w-2xl mx-auto space-y-3">
              <div className="bg-card rounded-2xl border border-line px-4 py-3 shadow-card flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-ink tabular-nums">
                    Nearby Issues ({filteredPins.length})
                  </div>
                  <div className="text-xs text-ink-muted">
                    Within {nearbyRadiusKm} km of your current location
                  </div>
                </div>
                <select
                  aria-label="Nearby radius"
                  value={nearbyRadiusKm}
                  onChange={(e) => setNearbyRadiusKm(Number(e.target.value))}
                  className="min-h-[38px] px-2.5 rounded-lg border border-line bg-card text-xs font-semibold text-ink"
                >
                  <option value={5}>Within 5 km</option>
                  <option value={10}>Within 10 km</option>
                  <option value={15}>Within 15 km</option>
                  <option value={20}>Within 20 km</option>
                </select>
              </div>

              {pagedListPins.length === 0 ? (
                <div className="bg-card rounded-2xl border border-line p-8 text-center text-sm text-ink-muted shadow-card">
                  No active issues found within {nearbyRadiusKm} km of your location.
                </div>
              ) : (
                <>
                  {pagedListPins.map((pin) => {
                    const dist = Math.round(
                      haversineMeters(
                        userLat,
                        userLng,
                        pin.geometry.coordinates[1],
                        pin.geometry.coordinates[0]
                      )
                    );
                    return (
                      <button
                        key={pin.properties.semanticIssueId}
                        type="button"
                        onClick={() =>
                          navigate(`/issue/${pin.properties.semanticIssueId}`)
                        }
                        className="w-full text-left bg-card rounded-2xl border border-line p-3.5 shadow-card hover:border-line-strong flex gap-3.5 items-start transition-colors mobile-pressable"
                      >
                        <PinThumbnail
                          src={pin.properties.thumbnailUrl}
                          alt={pin.properties.subcategory}
                          size={80}
                          className="w-20 h-20 rounded-xl object-cover shrink-0 bg-subtle"
                        />
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs font-medium text-ink-muted tabular-nums">
                              {pin.properties.semanticIssueId}
                            </span>
                            <StatusBadge status={pin.properties.status} compact />
                          </div>
                          <h3 className="font-heading text-sm sm:text-base font-semibold text-ink truncate">
                            {pin.properties.subcategory}
                          </h3>
                          <p className="text-xs text-ink-muted truncate">
                            {pin.properties.reportedAddress}
                          </p>
                          <div className="flex items-center justify-between text-xs pt-1">
                            <span
                              className={`font-semibold tabular-nums ${
                                pin.properties.supportCount === 0
                                  ? "text-ink-dim"
                                  : "text-civic"
                              }`}
                            >
                              {pin.properties.supportCount} Citizens Supporting
                            </span>
                            <span className="font-mono text-ink-muted tabular-nums">
                              {dist < 1000
                                ? `${dist}m away`
                                : `${(dist / 1000).toFixed(1)} km`}
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}

                  {listTotalPages > 1 && (
                    <div className="flex items-center justify-between pt-2 text-xs text-ink-muted">
                      <span className="tabular-nums">
                        Page {listPage} of {listTotalPages}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={listPage <= 1}
                          onClick={() => setListPage((p) => Math.max(1, p - 1))}
                          className="min-h-[36px] px-3 rounded-lg bg-card border border-line text-ink font-medium disabled:opacity-40"
                        >
                          Previous
                        </button>
                        <button
                          type="button"
                          disabled={listPage >= listTotalPages}
                          onClick={() =>
                            setListPage((p) => Math.min(listTotalPages, p + 1))
                          }
                          className="min-h-[36px] px-3 rounded-lg bg-card border border-line text-ink font-medium disabled:opacity-40"
                        >
                          Next
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Top Floating Glass Search + Filter Chips Rail */}
          <div className="absolute top-0 left-0 right-0 z-30 pointer-events-none px-3 sm:px-4 pt-3 max-w-3xl mx-auto flex flex-col gap-2">
            <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2">
              <div ref={searchBoxRef} className="relative flex-1 min-w-0">
                <form
                  onSubmit={handleSearchSubmit}
                  className="flex items-center gap-2 bg-white/95 backdrop-blur-md border border-line focus-within:border-civic focus-within:ring-2 focus-within:ring-civic-soft rounded-xl px-3 h-11 shadow-float transition-colors"
                >
                  <span className="material-symbols-outlined text-ink-muted text-[19px] shrink-0" aria-hidden="true">
                    search
                  </span>
                  <input
                    type="text"
                    value={searchQuery}
                    onFocus={() => setSearchFocused(true)}
                    onChange={(e) => {
                      const next = e.target.value;
                      setSearchQuery(next);
                      setSearchFocused(true);
                      if (!next.trim()) {
                        setSelectedPlace(null);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") setSearchFocused(false);
                    }}
                    placeholder="Search anywhere in India (city, village, landmark, PIN)..."
                    aria-label="Search anywhere in India"
                    className="w-full min-w-0 bg-transparent text-sm text-ink placeholder:text-ink-dim focus:outline-none"
                  />
                  {placeSearching && (
                    <span
                      aria-label="Searching India"
                      className="w-4 h-4 rounded-full border-2 border-line border-t-civic animate-spin shrink-0"
                    />
                  )}
                  {searchQuery && (
                    <button
                      type="button"
                      aria-label="Clear search"
                      onClick={() => {
                        setSearchQuery("");
                        setPlaceResults([]);
                        setSelectedPlace(null);
                      }}
                      className="w-7 h-7 rounded-full flex items-center justify-center text-ink-muted hover:bg-subtle shrink-0"
                    >
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                        close
                      </span>
                    </button>
                  )}
                </form>

                {/* Live All-India Location & Matching Issue Search Dropdown */}
                <AnimatePresence>
                  {searchFocused && searchQuery.trim().length >= 2 && (
                    <motion.div
                      initial={{ opacity: 0, y: -4, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -4, scale: 0.98 }}
                      transition={{ duration: 0.16, ease: EASE_OUT }}
                      style={{ transformOrigin: "top center" }}
                      className="absolute left-0 right-0 mt-1.5 rounded-xl bg-card border border-line shadow-float overflow-hidden z-50 max-h-80 overflow-y-auto overscroll-contain"
                    >
                      {placeSearching && placeResults.length === 0 ? (
                        <div className="px-3.5 py-3 text-xs text-ink-muted flex items-center gap-2">
                          <span className="w-3.5 h-3.5 rounded-full border-2 border-line border-t-civic animate-spin" />
                          Searching across India…
                        </div>
                      ) : (
                        <>
                          {placeResults.length > 0 && (
                            <div>
                              <div className="px-3.5 pt-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-ink-dim">
                                Places in India
                              </div>
                              {placeResults.map((place) => {
                                const parts = place.displayName.split(",");
                                const primary = parts[0]?.trim() || place.name;
                                const secondary = parts.slice(1, 4).join(",").trim();
                                return (
                                  <button
                                    key={place.placeId}
                                    type="button"
                                    onClick={() => handleSelectPlace(place)}
                                    className="w-full text-left px-3.5 py-2.5 hover:bg-canvas flex items-start gap-2.5 transition-colors border-b border-line/60 last:border-b-0"
                                  >
                                    <span
                                      className="material-symbols-outlined text-civic text-[18px] mt-0.5 shrink-0"
                                      aria-hidden="true"
                                    >
                                      location_on
                                    </span>
                                    <div className="min-w-0 flex-1">
                                      <p className="text-xs font-semibold text-ink truncate">
                                        {primary}
                                      </p>
                                      {secondary && (
                                        <p className="text-[11px] text-ink-muted truncate">
                                          {secondary}
                                        </p>
                                      )}
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          {filteredPins.length > 0 && (
                            <div className={placeResults.length > 0 ? "border-t border-line" : ""}>
                              <div className="px-3.5 pt-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-ink-dim">
                                Matching Nearby Issues ({filteredPins.length})
                              </div>
                              {filteredPins.slice(0, 4).map((pin) => (
                                <button
                                  key={pin.properties.semanticIssueId}
                                  type="button"
                                  onClick={() => {
                                    handleSelectPin(pin);
                                    setSearchFocused(false);
                                  }}
                                  className="w-full text-left px-3.5 py-2.5 hover:bg-canvas flex items-center justify-between gap-2 transition-colors border-b border-line/60 last:border-b-0"
                                >
                                  <div className="min-w-0">
                                    <p className="text-xs font-semibold text-ink truncate">
                                      {pin.properties.subcategory}
                                    </p>
                                    <p className="text-[11px] text-ink-muted truncate">
                                      {pin.properties.reportedAddress}
                                    </p>
                                  </div>
                                  <span className="font-mono text-[10px] text-civic shrink-0">
                                    {pin.properties.semanticIssueId}
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}

                          {!placeSearching && placeResults.length === 0 && filteredPins.length === 0 && (
                            <div className="px-3.5 py-3.5 text-xs text-ink-muted text-center">
                              No matching places in India or nearby issues found for "{searchQuery.trim()}".
                            </div>
                          )}
                        </>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <select
                aria-label="Filter by radius"
                value={nearbyRadiusKm}
                onChange={(e) => setNearbyRadiusKm(Number(e.target.value))}
                className="h-11 px-2.5 rounded-xl bg-white/90 backdrop-blur-md border border-line text-ink text-xs font-semibold shadow-float shrink-0 focus:outline-none"
              >
                <option value={5}>5 km</option>
                <option value={10}>10 km</option>
                <option value={15}>15 km</option>
              </select>

              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(
                    e.target.value as "ALL" | "OPEN" | "IN_PROGRESS" | "VERIFY_VOTE"
                  )
                }
                className="hidden sm:block h-11 px-2.5 rounded-xl bg-white/90 backdrop-blur-md border border-line text-ink text-xs font-semibold shadow-float shrink-0 focus:outline-none"
              >
                <option value="ALL">All Status</option>
                <option value="OPEN">{t("filterOpen")}</option>
                <option value="IN_PROGRESS">{t("filterInProgress")}</option>
                <option value="VERIFY_VOTE">{t("filterVerifyVote")}</option>
              </select>

              <button
                type="button"
                onClick={() => setViewMode((m) => (m === "MAP" ? "LIST" : "MAP"))}
                className="h-11 px-3.5 rounded-xl bg-white/90 backdrop-blur-md border border-line text-ink shadow-float flex items-center gap-1.5 shrink-0 hover:bg-card transition-colors mobile-pressable"
              >
                <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
                  {viewMode === "MAP" ? "format_list_bulleted" : "map"}
                </span>
                <span className="text-xs font-semibold">
                  {viewMode === "MAP" ? "List" : "Map"}
                </span>
              </button>
            </div>

            {/* Category Filter Chips */}
            <div className="pointer-events-auto flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
              <button
                type="button"
                onClick={() => {
                  setCategoryFilter("ALL");
                  setFilterDrawerOpen(true);
                }}
                className={`shrink-0 h-9 px-3.5 rounded-full text-xs font-semibold border transition-colors mobile-pressable ${
                  categoryFilter === "ALL"
                    ? "bg-ink text-white border-ink shadow-card"
                    : "bg-white/90 backdrop-blur-md text-ink-secondary border-line hover:text-ink"
                }`}
              >
                All Categories
              </button>

              {CATEGORY_LIST.map((cat) => (
                <button
                  key={cat.code}
                  type="button"
                  onClick={() =>
                    setCategoryFilter((prev) =>
                      prev === cat.code ? "ALL" : cat.code
                    )
                  }
                  className={`shrink-0 h-9 px-3.5 rounded-full text-xs font-semibold border transition-colors mobile-pressable ${
                    categoryFilter === cat.code
                      ? "bg-civic text-white border-civic shadow-card"
                      : "bg-white/90 backdrop-blur-md text-ink-secondary border-line hover:text-ink"
                  }`}
                >
                  {t(cat.labelKey)}
                </button>
              ))}
            </div>

            {isWeakSignal && (
              <div className="pointer-events-auto rounded-xl bg-amber-50/95 border border-amber-200 px-3.5 py-2 shadow-float flex items-center justify-between gap-2 text-xs text-amber-900 font-medium">
                <span>
                  {t("weakGpsPrefix")} (±{Math.round(gpsAccuracy)}m). {t("weakGpsBody")}
                </span>
                <button
                  type="button"
                  onClick={() => setMapStyle("SATELLITE")}
                  className="min-h-[32px] px-2.5 rounded-lg bg-amber-700 text-white text-[11px] font-semibold shrink-0 mobile-pressable"
                >
                  {t("switchSatellite")}
                </button>
              </div>
            )}
          </div>

          {/* Nearest Matching Issues Drawer */}
          {viewMode === "MAP" &&
            !previewPin &&
            (categoryFilter !== "ALL" || statusFilter !== "ALL") && (
              <div className="absolute bottom-4 left-3 right-3 sm:left-4 sm:right-4 z-30 max-w-lg mx-auto bg-white/95 backdrop-blur-md rounded-2xl shadow-float border border-line overflow-hidden">
                <div className="flex items-center justify-between px-4 py-2.5 border-b border-line">
                  <span className="text-xs font-semibold text-ink tabular-nums">
                    Nearest Matching Issues ({filteredPins.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setFilterDrawerOpen((o) => !o)}
                    className="text-xs font-semibold text-civic px-2.5 py-1 rounded-lg hover:bg-civic-soft/50"
                  >
                    {filterDrawerOpen ? "Hide" : "Show"}
                  </button>
                </div>
                {filterDrawerOpen && (
                  <div className="max-h-52 overflow-y-auto overscroll-contain divide-y divide-line">
                    {filteredPins.length === 0 ? (
                      <div className="px-4 py-5 text-center text-xs text-ink-muted">
                        No issues found for this filter near your location.
                      </div>
                    ) : (
                      filteredPins.map((pin) => {
                        const dist = Math.round(
                          haversineMeters(
                            userLat,
                            userLng,
                            pin.geometry.coordinates[1],
                            pin.geometry.coordinates[0]
                          )
                        );
                        return (
                          <button
                            key={pin.properties.semanticIssueId}
                            type="button"
                            onClick={() => handleSelectPin(pin)}
                            className="w-full text-left px-4 py-2.5 hover:bg-canvas flex items-center gap-3 transition-colors"
                          >
                            <PinThumbnail
                              src={pin.properties.thumbnailUrl}
                              alt={pin.properties.subcategory}
                              size={44}
                              className="w-11 h-11 rounded-lg object-cover shrink-0 bg-subtle"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-ink truncate">
                                  {pin.properties.subcategory}
                                </span>
                                <StatusBadge status={pin.properties.status} compact />
                              </div>
                              <p className="text-[11px] text-ink-muted truncate">
                                {pin.properties.reportedAddress}
                              </p>
                              <span className="text-[11px] font-mono text-civic font-medium tabular-nums">
                                {dist < 1000
                                  ? `${dist}m away`
                                  : `${(dist / 1000).toFixed(1)} km away`}
                              </span>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            )}

          {/* Dismissible Bottom Issue Preview Sheet (1:1 Swipe-Down to Dismiss) */}
          <AnimatePresence>
            {viewMode === "MAP" && previewPin && (
              <motion.div
                key={previewPin.properties.semanticIssueId}
                drag="y"
                dragConstraints={{ top: 0 }}
                dragElastic={0.22}
                dragMomentum={false}
                onDragEnd={(e, info) => {
                  if (e.type !== "pointercancel" && (info.offset.y > 70 || info.velocity.y > 400)) {
                    setPreviewPin(null);
                  }
                }}
                initial={{ opacity: 0, y: 28, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 24, scale: 0.98 }}
                transition={{ duration: 0.24, ease: EASE_DRAWER }}
                className="absolute bottom-4 left-3 right-3 sm:left-4 sm:right-4 z-30 max-w-lg mx-auto bg-card rounded-2xl border border-line shadow-float p-4 overscroll-contain touch-pan-x"
              >
              <div className="w-full flex items-center justify-between pb-2">
                <span className="w-9" />
                <span className="w-10 h-1 rounded-full bg-line-strong" aria-hidden="true" />
                <button
                  type="button"
                  aria-label="Close preview"
                  onClick={() => setPreviewPin(null)}
                  className="w-9 h-9 rounded-full flex items-center justify-center text-ink-muted hover:bg-subtle mobile-pressable"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    close
                  </span>
                </button>
              </div>

              <div className="flex items-start gap-3.5">
                <PinThumbnail
                  src={previewPin.properties.thumbnailUrl}
                  alt={previewPin.properties.subcategory}
                  size={80}
                  className="w-20 h-20 rounded-xl object-cover shrink-0 bg-subtle"
                />
                <div className="flex-1 min-w-0 flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="font-mono text-xs font-medium text-ink-muted truncate tabular-nums">
                      {previewPin.properties.semanticIssueId}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {previewPin.properties.redFlagBadge && (
                        <button
                          type="button"
                          onClick={() =>
                            navigate(`/issue/${previewPin.properties.semanticIssueId}`)
                          }
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-error-container text-on-error-container border border-error/30 text-[11px] font-semibold"
                        >
                          <span
                            className="material-symbols-outlined text-[13px]"
                            style={{ fontVariationSettings: "'FILL' 1" }}
                            aria-hidden="true"
                          >
                            flag
                          </span>
                          <span>Flagged</span>
                        </button>
                      )}
                      <StatusBadge status={previewPin.properties.status} compact />
                    </div>
                  </div>

                  <h2 className="font-heading text-base font-semibold text-ink line-clamp-2 leading-snug">
                    {previewPin.properties.subcategory}
                  </h2>

                  <div className="flex items-center gap-1.5 text-ink-muted text-xs">
                    <span className="truncate">{previewPin.properties.category}</span>
                    <span>·</span>
                    <span className="shrink-0 font-mono tabular-nums">
                      {previewDist < 1000
                        ? `${previewDist}m away`
                        : `${(previewDist / 1000).toFixed(1)} km away`}
                    </span>
                  </div>
                </div>
              </div>

              {previewPin.properties.redFlagBadge && (
                <div className="mt-2.5 p-2.5 rounded-xl bg-error-container border border-error/25 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-on-error-container min-w-0">
                    <span className="material-symbols-outlined text-[18px] text-error shrink-0" aria-hidden="true">
                      verified_user
                    </span>
                    <div className="flex flex-col min-w-0">
                      <span className="text-[11px] font-semibold text-ink">
                        Officer Verification Pending
                      </span>
                      <span className="text-[11px] text-ink-muted leading-tight truncate">
                        {previewPin.properties.responsibleOffice} flagged
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      navigate(`/issue/${previewPin.properties.semanticIssueId}`)
                    }
                    className="min-h-[32px] px-2.5 rounded-lg bg-card border border-error/30 text-error text-[11px] font-semibold shrink-0"
                  >
                    Review
                  </button>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 mt-3 pt-3 border-t border-line">
                <button
                  type="button"
                  onClick={() =>
                    handleQuickSupport(previewPin.properties.semanticIssueId)
                  }
                  className="flex items-center gap-1.5 px-3 min-h-[40px] rounded-xl bg-subtle text-ink text-xs font-semibold hover:bg-civic-soft hover:text-civic-deep transition-colors mobile-pressable"
                >
                  <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                    arrow_upward
                  </span>
                  <span className="tabular-nums">
                    {previewPin.properties.supportCount} Supporting
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    navigate(`/issue/${previewPin.properties.semanticIssueId}`)
                  }
                  className="min-h-[40px] px-4 rounded-xl bg-civic hover:bg-civic-hover text-white text-xs font-semibold flex items-center gap-1 transition-colors shrink-0 mobile-pressable"
                >
                  <span>View Details</span>
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    chevron_right
                  </span>
                </button>
              </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </main>
    </div>
  );
};
