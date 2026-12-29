import { AreaSeedItem, DistrictBoundarySeedItem, DistrictSeedItem } from "../../dto/DeptModels";

const USER_AGENT = "JanSetu-CivicApp/1.0 (https://github.com/khottejal/janSetu)";

export interface ReverseGeocodeResult {
  displayName: string;
  areaType: "URBAN" | "RURAL" | "UNKNOWN";
  villageOrCity?: string;
  taluka?: string;
  districtName?: string;
  stateName?: string;
  postcode?: string;
  rawAddress: Record<string, string>;
}

export function detectAreaType(address: Record<string, string>): "URBAN" | "RURAL" | "UNKNOWN" {
  if (
    address.city ||
    address.municipality ||
    address.city_district ||
    address.suburb ||
    address.ward
  ) {
    return "URBAN";
  }
  if (address.village || address.hamlet || address.isolated_dwelling) {
    return "RURAL";
  }
  if (address.town) {
    return "UNKNOWN";
  }
  return "UNKNOWN";
}

function toUnitCode(name: string, index: number): string {
  const clean = name
    .trim()
    .toUpperCase()
    .replace(/\([^)]*\)/g, "")
    .replace(/[^A-Z0-9 ]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (clean.length === 0) return `U${index + 1}`;
  if (clean.length === 1) return clean[0].slice(0, 6);
  return (clean[0].slice(0, 3) + clean[1].slice(0, 3)).slice(0, 6);
}

function simplifyRing(points: Array<[number, number]>, targetMax = 140): Array<[number, number]> {
  if (points.length <= targetMax) {
    return points.map(([lat, lng]) => [Number(lat.toFixed(5)), Number(lng.toFixed(5))]);
  }
  const step = Math.max(1, Math.floor(points.length / targetMax));
  const out: Array<[number, number]> = [];
  for (let i = 0; i < points.length; i += step) {
    out.push([Number(points[i][0].toFixed(5)), Number(points[i][1].toFixed(5))]);
  }
  const last = points[points.length - 1];
  out.push([Number(last[0].toFixed(5)), Number(last[1].toFixed(5))]);
  return out;
}

export async function reverseGeocodeNominatim(
  lat: number,
  lng: number,
  timeoutMs = 6000
): Promise<ReverseGeocodeResult | null> {
  const url = `https://nominatim.openstreetmap.org/reverse?lat=${encodeURIComponent(
    lat
  )}&lon=${encodeURIComponent(lng)}&format=json&addressdetails=1`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: controller.signal,
    });
    if (!resp.ok) return null;
    const json = (await resp.json()) as {
      display_name?: string;
      address?: Record<string, string>;
    };
    const address = json.address || {};
    const areaType = detectAreaType(address);
    const villageOrCity =
      address.village ||
      address.suburb ||
      address.neighbourhood ||
      address.town ||
      address.city ||
      address.hamlet ||
      address.municipality;
    const taluka = address.county || address.state_district || address.city;
    const districtName = (address.state_district || address.county || address.city || "")
      .replace(/\s+district$/i, "")
      .trim();

    return {
      displayName: json.display_name || "",
      areaType,
      villageOrCity: villageOrCity?.trim(),
      taluka: taluka?.trim(),
      districtName: districtName || undefined,
      stateName: address.state,
      postcode: address.postcode,
      rawAddress: address,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchDistrictBoundaryFromNominatim(
  districtCode: string,
  districtName: string,
  stateName = "Maharashtra",
  timeoutMs = 10000
): Promise<DistrictBoundarySeedItem | null> {
  const q = `${districtName} district, ${stateName}, India`;
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&polygon_geojson=1&limit=5&q=${encodeURIComponent(
    q
  )}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: controller.signal,
    });
    if (!resp.ok) return null;
    const results = (await resp.json()) as Array<{
      display_name?: string;
      geojson?: { type?: string; coordinates?: unknown };
    }>;
    const picked = results.find(
      (r) => r.geojson?.type === "Polygon" || r.geojson?.type === "MultiPolygon"
    );
    if (!picked?.geojson?.coordinates) return null;

    let rawRing: Array<[number, number]> = [];
    if (picked.geojson.type === "Polygon") {
      const rings = picked.geojson.coordinates as Array<Array<[number, number]>>;
      rawRing = (rings[0] || []).map(([lon, lat]) => [lat, lon]);
    } else if (picked.geojson.type === "MultiPolygon") {
      const polys = picked.geojson.coordinates as Array<Array<Array<[number, number]>>>;
      const largest = polys.reduce(
        (best, cur) => ((cur[0]?.length || 0) > (best[0]?.length || 0) ? cur : best),
        polys[0] || []
      );
      rawRing = (largest[0] || []).map(([lon, lat]) => [lat, lon]);
    }
    if (rawRing.length < 3) return null;

    const polygon = simplifyRing(rawRing, 140);
    const lats = polygon.map((p) => p[0]);
    const lngs = polygon.map((p) => p[1]);
    return {
      districtCode: districtCode.toUpperCase(),
      name: picked.display_name || q,
      bounds: [
        [Math.min(...lats), Math.min(...lngs)],
        [Math.max(...lats), Math.max(...lngs)],
      ],
      polygon,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchDistrictAreasFromOverpass(
  stateCode: string,
  districtMeta: Pick<DistrictSeedItem, "districtCode" | "districtName" | "lat" | "lng">,
  timeoutMs = 18000
): Promise<AreaSeedItem[]> {
  const cleanName = districtMeta.districtName.replace(/\([^)]*\)/g, "").replace(/district/i, "").trim();
  const escaped = cleanName.replace(/"/g, '\\"');
  const query = `
[out:json][timeout:16];
(
  area["name"~"^${escaped}( district)?$",i]["boundary"="administrative"]["admin_level"~"^(4|5)$"];
  area["name"~"^${escaped}( district)?$",i]["boundary"="administrative"];
)->.d;
(
  rel["boundary"="administrative"]["admin_level"="6"](area.d);
);
out bb center tags 60;
(
  node["place"~"^(city|town|suburb|quarter|village|hamlet|neighbourhood)$"](area.d);
  way["place"~"^(city|town|suburb|quarter|village|hamlet|neighbourhood)$"](area.d);
);
out center tags 400;`.trim();

  const runOverpass = async (q: string) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch("https://overpass-api.de/api/interpreter", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": USER_AGENT,
        },
        body: `data=${encodeURIComponent(q)}`,
        signal: controller.signal,
      });
      if (!resp.ok) return [];
      const data = (await resp.json()) as {
        elements?: Array<{
          type?: string;
          id: number;
          lat?: number;
          lon?: number;
          center?: { lat: number; lon: number };
          bounds?: { minlat: number; minlon: number; maxlat: number; maxlon: number };
          tags?: Record<string, string>;
        }>;
      };
      return data.elements || [];
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  };

  let elements = await runOverpass(query);
  if (
    elements.length === 0 &&
    typeof districtMeta.lat === "number" &&
    typeof districtMeta.lng === "number"
  ) {
    const fallbackQuery = `
[out:json][timeout:16];
(
  node["place"~"^(city|town|suburb|quarter|village|hamlet|neighbourhood)$"](around:38000,${districtMeta.lat},${districtMeta.lng});
  way["place"~"^(city|town|suburb|quarter|village|hamlet|neighbourhood)$"](around:38000,${districtMeta.lat},${districtMeta.lng});
);
out center tags 250;`.trim();
    elements = await runOverpass(fallbackQuery);
  }

  // Extract official Taluka / Tehsil boundaries (admin_level=6)
  const talukas: Array<{
    name: string;
    lat: number;
    lng: number;
    bounds?: { minlat: number; minlon: number; maxlat: number; maxlon: number };
  }> = [];

  for (const el of elements) {
    const tags = el.tags || {};
    if (tags.boundary === "administrative" && tags.admin_level === "6") {
      const tName = (tags["name:en"] || tags.name || "")
        .replace(/\s+(taluka|tehsil|taluk|block)$/i, "")
        .trim();
      const tLat = el.center?.lat ?? el.lat;
      const tLng = el.center?.lon ?? el.lon;
      if (tName && typeof tLat === "number" && typeof tLng === "number") {
        talukas.push({ name: tName, lat: tLat, lng: tLng, bounds: el.bounds });
      }
    }
  }

  const resolveNearestTaluka = (lat: number, lng: number, explicitTag?: string): string => {
    if (explicitTag && explicitTag.trim()) return explicitTag.trim();
    if (talukas.length === 0) return cleanName;
    const candidates = talukas.filter(
      (t) =>
        !t.bounds ||
        (lat >= t.bounds.minlat &&
          lat <= t.bounds.maxlat &&
          lng >= t.bounds.minlon &&
          lng <= t.bounds.maxlon)
    );
    const pool = candidates.length > 0 ? candidates : talukas;
    let best = pool[0];
    let bestDist = Infinity;
    for (const t of pool) {
      const d = (lat - t.lat) ** 2 + (lng - t.lng) ** 2;
      if (d < bestDist) {
        bestDist = d;
        best = t;
      }
    }
    return best.name;
  };

  const seen = new Set<string>();
  const items: AreaSeedItem[] = [];
  const urbanPlaces = new Set([
    "city",
    "town",
    "municipality",
    "suburb",
    "quarter",
    "neighbourhood",
  ]);

  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];
    const tags = el.tags || {};
    if (!tags.place) continue;
    const areaName = (tags["name:en"] || tags.name || "").trim();
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    if (!areaName || typeof lat !== "number" || typeof lng !== "number") continue;

    const dedupeKey = areaName.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const place = (tags.place || "").toLowerCase();
    const areaType = urbanPlaces.has(place) ? "URBAN" : "RURAL";
    const explicitTaluka =
      tags["is_in:taluka"] || tags["addr:subdistrict"] || tags["addr:block"] || "";
    const taluka = resolveNearestTaluka(lat, lng, explicitTaluka);
    const unitCode = toUnitCode(areaName, items.length);

    items.push({
      stateCode: stateCode.toUpperCase(),
      districtCode: districtMeta.districtCode.toUpperCase(),
      taluka,
      areaType,
      unitCode,
      unitName: areaName,
      areaId: `${districtMeta.districtCode.toUpperCase()}_${unitCode}_${el.id}`,
      areaName,
      defaultOfficeCode: toUnitCode(taluka, 0).slice(0, 4),
      lat: Number(lat.toFixed(5)),
      lng: Number(lng.toFixed(5)),
      source: "osm-overpass-v2",
    });
  }

  return items.sort((a, b) => a.areaName.localeCompare(b.areaName));
}
