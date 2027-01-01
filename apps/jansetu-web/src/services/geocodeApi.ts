export interface ReverseGeocodedPlace {
  area: string;
  taluka: string;
  district: string;
  state: string;
  displayAddress: string;
}

const cache = new Map<string, ReverseGeocodedPlace>();

export async function reverseGeocodeLocation(
  latitude: number,
  longitude: number
): Promise<ReverseGeocodedPlace | null> {
  const key = `${latitude.toFixed(4)},${longitude.toFixed(4)}`;
  const cached = cache.get(key);
  if (cached) return cached;

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      latitude
    )}&lon=${encodeURIComponent(longitude)}&addressdetails=1`;
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      name?: string;
      display_name?: string;
      address?: Record<string, string>;
    };
    const addr = json.address || {};
    const area =
      addr.road ||
      addr.neighbourhood ||
      addr.suburb ||
      addr.quarter ||
      addr.residential ||
      addr.village ||
      addr.hamlet ||
      addr.town ||
      addr.city_district ||
      addr.city ||
      json.name ||
      "Local Area";
    const taluka =
      addr.county ||
      addr.state_district ||
      addr.subdistrict ||
      addr.town ||
      addr.city ||
      "";
    const district =
      addr.state_district ||
      addr.city ||
      addr.county ||
      addr.district ||
      "";
    const state = addr.state || "";

    const parts = [area, taluka && taluka !== district ? taluka : "", district, state].filter(
      Boolean
    );
    const place: ReverseGeocodedPlace = {
      area,
      taluka,
      district,
      state,
      displayAddress: parts.length > 0 ? parts.join(", ") : json.display_name || key,
    };
    cache.set(key, place);
    return place;
  } catch {
    return null;
  }
}

const NOMINATIM_SEARCH_ENDPOINT = "https://nominatim.openstreetmap.org/search";

interface RawNominatimSearchItem {
  place_id: number | string;
  display_name: string;
  name?: string;
  lat: string;
  lon: string;
  type?: string;
  boundingbox?: [string, string, string, string];
  geojson?: GeoJSON.Geometry;
}

export interface SearchedPlace {
  placeId: string;
  name: string;
  shortLabel: string;
  displayName: string;
  lat: number;
  lng: number;
  /** [southLat, northLat, westLng, eastLng] */
  boundingBox: [number, number, number, number] | null;
  geojson: GeoJSON.Geometry | null;
  type?: string;
}

function parseBoundingBox(
  raw?: [string, string, string, string]
): [number, number, number, number] | null {
  if (!Array.isArray(raw) || raw.length !== 4) return null;
  const nums = raw.map((v) => parseFloat(v));
  if (nums.some((n) => !Number.isFinite(n))) return null;
  return [nums[0], nums[1], nums[2], nums[3]];
}

export async function searchIndiaPlaces(
  query: string,
  signal?: AbortSignal
): Promise<SearchedPlace[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  const params = new URLSearchParams({
    format: "jsonv2",
    countrycodes: "in",
    limit: "6",
    addressdetails: "1",
    polygon_geojson: "1",
    q,
  });

  const res = await fetch(`${NOMINATIM_SEARCH_ENDPOINT}?${params.toString()}`, {
    signal,
    headers: { Accept: "application/json" },
  });
  if (!res.ok) return [];

  const data = (await res.json()) as RawNominatimSearchItem[];
  if (!Array.isArray(data)) return [];

  const results: SearchedPlace[] = [];
  for (const item of data) {
    const lat = parseFloat(item.lat);
    const lng = parseFloat(item.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    const parts = item.display_name
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const name = item.name?.trim() || parts[0] || item.display_name;
    const shortLabel = parts.slice(0, 2).join(", ") || item.display_name;
    const geojson =
      item.geojson && typeof item.geojson === "object" && "type" in item.geojson
        ? item.geojson
        : null;

    results.push({
      placeId: String(item.place_id),
      name,
      shortLabel,
      displayName: item.display_name,
      lat,
      lng,
      boundingBox: parseBoundingBox(item.boundingbox),
      geojson,
      type: item.type,
    });
  }

  return results;
}
