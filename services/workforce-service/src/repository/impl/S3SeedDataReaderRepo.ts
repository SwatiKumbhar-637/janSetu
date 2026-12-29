import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { DEFAULT_SEED_CACHE_TTL_MS } from "../../config/deptConstants";
import {
  AreaSeedItem,
  DistrictBoundarySeedItem,
  DistrictSeedItem,
  HighwaySeedItem,
  IssueMapSeedItem,
} from "../../dto/DeptModels";
import {
  fetchDistrictAreasFromOverpass,
  fetchDistrictBoundaryFromNominatim,
} from "../../service/helper/LiveGeoFetcher";
import { ISeedDataReaderRepo } from "../interfaces/ISeedDataReaderRepo";

interface CacheEntry<T> {
  value: T;
  expiresAtMs: number;
}

export interface S3SeedDataReaderOptions {
  bucketName?: string;
  keyPrefix?: string;
  ttlMs?: number;
  s3Client?: Pick<S3Client, "send">;
  nowFn?: () => number;
  enableLiveGeoFallback?: boolean;
}

export class S3SeedDataReaderRepo implements ISeedDataReaderRepo {
  private readonly bucketName: string;
  private readonly keyPrefix: string;
  private readonly ttlMs: number;
  private readonly s3Client: Pick<S3Client, "send">;
  private readonly nowFn: () => number;
  private readonly enableLiveGeoFallback: boolean;
  private readonly cache = new Map<string, CacheEntry<unknown>>();

  constructor(options: S3SeedDataReaderOptions = {}) {
    this.bucketName =
      options.bucketName ??
      process.env.SEED_DATA_BUCKET ??
      process.env.SEED_BUCKET ??
      "jansetu-seed-data";
    this.keyPrefix = (options.keyPrefix ?? "seed-data").replace(/\/+$/, "");
    this.ttlMs = options.ttlMs ?? DEFAULT_SEED_CACHE_TTL_MS;
    this.s3Client = options.s3Client ?? new S3Client({});
    this.nowFn = options.nowFn ?? (() => Date.now());
    this.enableLiveGeoFallback =
      options.enableLiveGeoFallback ??
      (!options.s3Client && process.env.DISABLE_LIVE_GEO !== "true");
  }

  private async writeJsonCache(key: string, value: unknown): Promise<void> {
    this.cache.set(key, { value, expiresAtMs: this.nowFn() + this.ttlMs });
    try {
      await this.s3Client.send(
        new PutObjectCommand({
          Bucket: this.bucketName,
          Key: key,
          Body: JSON.stringify(value, null, 2),
          ContentType: "application/json",
        })
      );
    } catch {
      // Non-fatal if bucket is read-only or not yet created in dev
    }
  }

  private async readJsonWithCache<T>(key: string, defaultOnNotFound?: T): Promise<T> {
    const now = this.nowFn();
    const cached = this.cache.get(key);
    if (cached && cached.expiresAtMs > now) {
      return cached.value as T;
    }

    try {
      const response = await this.s3Client.send(
        new GetObjectCommand({
          Bucket: this.bucketName,
          Key: key,
        })
      );

      if (!response.Body) {
        if (defaultOnNotFound !== undefined) {
          this.cache.set(key, { value: defaultOnNotFound, expiresAtMs: now + this.ttlMs });
          return defaultOnNotFound;
        }
        throw new Error(`Empty S3 body for key ${key}`);
      }

      const raw = await response.Body.transformToString("utf-8");
      const parsed = JSON.parse(raw) as T;
      this.cache.set(key, { value: parsed, expiresAtMs: now + this.ttlMs });
      return parsed;
    } catch (err: unknown) {
      const errorName =
        typeof err === "object" && err !== null && "name" in err
          ? String((err as { name: unknown }).name)
          : "";
      const httpCode =
        typeof err === "object" &&
        err !== null &&
        "$metadata" in err &&
        typeof (err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode ===
          "number"
          ? (err as { $metadata: { httpStatusCode: number } }).$metadata.httpStatusCode
          : undefined;

      if ((errorName === "NoSuchKey" || httpCode === 404) && defaultOnNotFound !== undefined) {
        this.cache.set(key, { value: defaultOnNotFound, expiresAtMs: now + this.ttlMs });
        return defaultOnNotFound;
      }
      throw err;
    }
  }

  async getDistricts(stateCode?: string): Promise<DistrictSeedItem[]> {
    const key = `${this.keyPrefix}/districts.json`;
    const all = await this.readJsonWithCache<DistrictSeedItem[]>(key, []);
    if (!stateCode) {
      return all;
    }
    const target = stateCode.trim().toUpperCase();
    return all.filter((d) => d.stateCode.toUpperCase() === target);
  }

  async getAreas(
    stateCode: string,
    districtCode: string,
    taluka?: string,
    areaType?: string
  ): Promise<AreaSeedItem[]> {
    const st = stateCode.trim().toUpperCase();
    const dist = districtCode.trim().toUpperCase();
    const key = `${this.keyPrefix}/areas/${st}_${dist}.json`;
    let items = await this.readJsonWithCache<AreaSeedItem[]>(key, []);

    const alreadyExpanded = items.some((i) => i.source === "osm-overpass-v2");
    if (this.enableLiveGeoFallback && !alreadyExpanded) {
      const districts = await this.getDistricts(st);
      const distMeta = districts.find((d) => d.districtCode.toUpperCase() === dist) ?? {
        districtCode: dist,
        districtName: dist,
      };
      const liveItems = await fetchDistrictAreasFromOverpass(st, distMeta);
      if (liveItems.length > 0) {
        const curated = items.filter((i) => !i.source || !i.source.startsWith("osm-overpass"));
        const merged = [...curated];
        const seenNames = new Set(merged.map((m) => (m.areaName || "").trim().toLowerCase()));
        for (const li of liveItems) {
          const n = (li.areaName || "").trim().toLowerCase();
          if (n && !seenNames.has(n)) {
            seenNames.add(n);
            merged.push(li);
          }
        }
        items = merged;
        await this.writeJsonCache(key, items);
      }
    }

    if (taluka) {
      const t = taluka.trim().toLowerCase();
      items = items.filter((a) => (a.taluka ?? "").toLowerCase() === t);
    }
    if (areaType) {
      const at = areaType.trim().toUpperCase();
      items = items.filter((a) => (a.areaType ?? "").toUpperCase() === at);
    }
    return items;
  }

  async getIssueMap(deptCode?: string): Promise<IssueMapSeedItem[]> {
    const key = `${this.keyPrefix}/issue_map.json`;
    const all = await this.readJsonWithCache<IssueMapSeedItem[]>(key, []);
    if (!deptCode) {
      return all;
    }
    const target = deptCode.trim().toUpperCase();
    return all.filter((item) => item.deptCode.toUpperCase() === target);
  }

  async getHighways(): Promise<HighwaySeedItem[]> {
    const key = `${this.keyPrefix}/highways.json`;
    return this.readJsonWithCache<HighwaySeedItem[]>(key, []);
  }

  async getDistrictBoundary(districtCode: string): Promise<DistrictBoundarySeedItem | null> {
    const key = `${this.keyPrefix}/district_boundaries.json`;
    const all = await this.readJsonWithCache<Record<string, DistrictBoundarySeedItem>>(key, {});
    const target = districtCode.trim().toUpperCase();
    if (all[target]) {
      return all[target];
    }
    if (this.enableLiveGeoFallback) {
      const districts = await this.getDistricts("MH");
      const meta = districts.find((d) => d.districtCode.toUpperCase() === target);
      if (meta) {
        const fetched = await fetchDistrictBoundaryFromNominatim(
          target,
          meta.districtName,
          meta.stateName || "Maharashtra"
        );
        if (fetched) {
          all[target] = fetched;
          await this.writeJsonCache(key, all);
          return fetched;
        }
      }
    }
    return null;
  }
}
