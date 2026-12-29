import { DuplicateCandidateSummary } from "../../contracts/types";
import { IssueMasterEntity } from "../../entity/IssueMasterEntity";

export function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export interface NearbyCandidateWithMedia extends DuplicateCandidateSummary {
  mediaKey: string;
  thumbnailKey: string;
}

export function findActiveDuplicatesWithinRadius(
  candidates: IssueMasterEntity[],
  lat: number,
  lng: number,
  radiusMeters = 30,
  limit = 3
): NearbyCandidateWithMedia[] {
  const matches: NearbyCandidateWithMedia[] = [];

  for (const item of candidates) {
    if (
      item.status === "CLOSED" ||
      item.status === "DISCARDED" ||
      (item.status as string) === "CLOSED_AI_VERIFIED"
    ) {
      continue;
    }
    const dist = haversineMeters(lat, lng, item.latitude, item.longitude);
    if (dist <= radiusMeters) {
      matches.push({
        semanticIssueId: item.semanticIssueId,
        departmentCode: item.deptCode,
        subcategory: item.subcategory,
        status: item.status,
        supportCount: item.supportCount,
        distanceMeters: Math.round(dist * 10) / 10,
        reportedAddress: item.reportedAddress,
        createdAt: item.createdAt,
        mediaKey: item.processedKey || item.thumbnailKey || "",
        thumbnailKey: item.thumbnailKey || item.processedKey || "",
      });
    }
  }

  matches.sort((a, b) => a.distanceMeters - b.distanceMeters);
  return matches.slice(0, limit);
}

export function findNearestActiveDuplicate(
  candidates: IssueMasterEntity[],
  lat: number,
  lng: number,
  radiusMeters = 30
): DuplicateCandidateSummary | null {
  const list = findActiveDuplicatesWithinRadius(candidates, lat, lng, radiusMeters, 1);
  if (list.length === 0) return null;
  const { mediaKey: _m, thumbnailKey: _t, ...summary } = list[0];
  return summary;
}
