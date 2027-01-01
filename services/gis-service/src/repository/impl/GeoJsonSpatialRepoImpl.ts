import * as fs from "node:fs";
import * as path from "node:path";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { DynamoDBDocumentClient, GetCommand, QueryCommand } from "@aws-sdk/lib-dynamodb";
import * as turf from "@turf/turf";
import { FeatureCollection, LineString, Polygon } from "geojson";
import { DynamoKeys } from "../../contracts/dynamoKeys";
import { DepartmentCode } from "../../contracts/types";
import {
  AreaSeedEntity,
  DistrictSeedEntity,
  DynamoOfficeEntity,
  HighwayMatchEntity,
  OfficeDirectoryEntity,
  PolygonMatchEntity,
} from "../../entity/SpatialEntities";
import { ISpatialRepo } from "../interfaces/ISpatialRepo";

const DEFAULT_DISTRICTS: DistrictSeedEntity[] = [
  { stateCode: "MH", districtCode: "MUS", districtName: "Mumbai Suburban", legacyCode: "MUM", status: "Active" },
  { stateCode: "MH", districtCode: "MUC", districtName: "Mumbai City", legacyCode: "MUM", status: "Active" },
  { stateCode: "MH", districtCode: "SAT", districtName: "Satara", legacyCode: "SAT", status: "Active" },
  { stateCode: "MH", districtCode: "SAN", districtName: "Sangli", legacyCode: "SAN", status: "Active" },
  { stateCode: "MH", districtCode: "KOL", districtName: "Kolhapur", legacyCode: "KOL", status: "Active" },
  { stateCode: "MH", districtCode: "PUN", districtName: "Pune", legacyCode: "PUN", status: "Active" },
];

const CACHE_TTL_MS = 60_000;

export function normalizePlaceText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\((ct|mla|mp|urban|rural)\)/gi, " ")
    .replace(/\b(village|city|ward|taluka|tehsil|district|block|gram panchayat|gp)\b/gi, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export class GeoJsonSpatialRepoImpl implements ISpatialRepo {
  private readonly urbanWards: FeatureCollection<Polygon>;
  private readonly ruralBlocks: FeatureCollection<Polygon>;
  private readonly highways: FeatureCollection<LineString>;
  private readonly officeDirectory: Record<string, OfficeDirectoryEntity>;

  private readonly tableName = process.env.DYNAMO_TABLE_NAME || "";
  private readonly seedBucket = process.env.PROCESSED_BUCKET || process.env.SEED_BUCKET || "";
  private readonly ddb: DynamoDBDocumentClient | null;
  private readonly s3: S3Client | null;

  private districtsCache: { at: number; items: DistrictSeedEntity[] } | null = null;
  private areasCache = new Map<string, { at: number; items: AreaSeedEntity[] }>();

  constructor(deps?: { ddb?: DynamoDBDocumentClient | null; s3?: S3Client | null }) {
    const dataDir = fs.existsSync(path.resolve(__dirname, "../../../data"))
      ? path.resolve(__dirname, "../../../data")
      : path.resolve(__dirname, "../../data");

    this.urbanWards = JSON.parse(fs.readFileSync(path.join(dataDir, "urban_wards.geojson"), "utf8"));
    this.ruralBlocks = JSON.parse(fs.readFileSync(path.join(dataDir, "rural_blocks.geojson"), "utf8"));
    this.highways = JSON.parse(fs.readFileSync(path.join(dataDir, "highways_nhai_pwd.geojson"), "utf8"));
    this.officeDirectory = JSON.parse(
      fs.readFileSync(path.join(dataDir, "office_directory.json"), "utf8")
    );

    if (deps && "ddb" in deps) {
      this.ddb = deps.ddb ?? null;
    } else {
      this.ddb = this.tableName
        ? DynamoDBDocumentClient.from(new DynamoDBClient({}), {
            marshallOptions: { removeUndefinedValues: true },
          })
        : null;
    }

    if (deps && "s3" in deps) {
      this.s3 = deps.s3 ?? null;
    } else {
      this.s3 = this.seedBucket ? new S3Client({}) : null;
    }
  }

  private async readS3Json<T>(key: string): Promise<T | null> {
    if (!this.s3 || !this.seedBucket) return null;
    try {
      const resp = await this.s3.send(new GetObjectCommand({ Bucket: this.seedBucket, Key: key }));
      const text = await resp.Body?.transformToString();
      return text ? (JSON.parse(text) as T) : null;
    } catch {
      return null;
    }
  }

  findUrbanWard(lng: number, lat: number): PolygonMatchEntity | null {
    const pt = turf.point([lng, lat]);
    for (const feature of this.urbanWards.features) {
      if (turf.booleanPointInPolygon(pt, feature)) {
        const p = feature.properties || {};
        return {
          hierarchyType: "URBAN",
          stateCode: p.stateCode,
          districtCode: p.districtCode,
          districtName: p.districtName,
          officeCode: p.officeCode,
          unitName: p.wardName,
          mlaConstituency: p.mlaConstituency || "",
          mpConstituency: p.mpConstituency || "",
        };
      }
    }
    return null;
  }

  findRuralBlock(lng: number, lat: number): PolygonMatchEntity | null {
    const pt = turf.point([lng, lat]);
    for (const feature of this.ruralBlocks.features) {
      if (turf.booleanPointInPolygon(pt, feature)) {
        const p = feature.properties || {};
        return {
          hierarchyType: "RURAL",
          stateCode: p.stateCode,
          districtCode: p.districtCode,
          districtName: p.districtName,
          officeCode: p.officeCode,
          unitName: p.blockName,
          gramPanchayat: p.gramPanchayat,
          mlaConstituency: p.mlaConstituency || "",
          mpConstituency: p.mpConstituency || "",
        };
      }
    }
    return null;
  }

  findNearestHighwayCorridor(
    lng: number,
    lat: number,
    toleranceMeters: number
  ): HighwayMatchEntity | null {
    const pt = turf.point([lng, lat]);
    for (const feature of this.highways.features) {
      const dist = turf.pointToLineDistance(pt, feature, { units: "meters" });
      if (dist <= toleranceMeters) {
        const p = feature.properties || {};
        return {
          ownerType: p.ownerType,
          districtCode: p.districtCode,
          officeCode: p.officeCode,
          roadName: p.roadName,
          dlpActive: Boolean(p.dlpActive),
        };
      }
    }
    return null;
  }

  findOfficeByJurisdiction(
    districtCode: string,
    officeCode: string,
    deptCode: string
  ): OfficeDirectoryEntity | null {
    const key = `${districtCode}|${officeCode}|${deptCode}`;
    if (this.officeDirectory[key]) return this.officeDirectory[key];
    // Support MUS/MUC -> legacy MUM directory key during migration
    if (districtCode === "MUS" || districtCode === "MUC") {
      return this.officeDirectory[`MUM|${officeCode}|${deptCode}`] || null;
    }
    return null;
  }

  async findDistrictByText(addressOrName: string): Promise<DistrictSeedEntity | null> {
    const norm = normalizePlaceText(addressOrName);
    if (!norm) return null;

    if (!this.districtsCache || Date.now() - this.districtsCache.at > CACHE_TTL_MS) {
      const fromS3 = await this.readS3Json<DistrictSeedEntity[]>("seed-data/districts.json");
      this.districtsCache = {
        at: Date.now(),
        items: Array.isArray(fromS3) && fromS3.length > 0 ? fromS3 : DEFAULT_DISTRICTS,
      };
    }

    for (const d of this.districtsCache.items) {
      if (d.status && d.status.toLowerCase().includes("inactive")) continue;
      const dNorm = normalizePlaceText(d.districtName);
      if (dNorm && norm.includes(dNorm)) {
        return d;
      }
    }
    return null;
  }

  async findAreaByTokens(
    stateCode: string,
    districtCode: string,
    tokens: string[]
  ): Promise<AreaSeedEntity | null> {
    const cacheKey = `${stateCode}_${districtCode}`;
    const cached = this.areasCache.get(cacheKey);
    let items: AreaSeedEntity[] = [];

    if (cached && Date.now() - cached.at <= CACHE_TTL_MS) {
      items = cached.items;
    } else {
      const fromS3 = await this.readS3Json<AreaSeedEntity[]>(`seed-data/areas/${cacheKey}.json`);
      items = Array.isArray(fromS3) ? fromS3 : [];
      this.areasCache.set(cacheKey, { at: Date.now(), items });
    }

    const normTokens = tokens.map(normalizePlaceText).filter((t) => t.length >= 3);
    for (const area of items) {
      const unitNorm = normalizePlaceText(area.unitName);
      const gpNorm = normalizePlaceText(area.gramPanchayatOrULB || "");
      if (
        normTokens.some(
          (tok) =>
            (unitNorm && (unitNorm.includes(tok) || tok.includes(unitNorm))) ||
            (gpNorm && (gpNorm.includes(tok) || tok.includes(gpNorm)))
        )
      ) {
        return area;
      }
    }
    return null;
  }

  private mapDynamoOfficeItem(
    it: Record<string, unknown>,
    fallbackDeptCode: DepartmentCode,
    fallbackDistrictCode: string,
    fallbackOfficeId?: string
  ): DynamoOfficeEntity {
    const rawAreaType = String(it.areaType || it.officeType || "BOTH").toUpperCase();
    const areaType: "URBAN" | "RURAL" | "BOTH" =
      rawAreaType === "URBAN" || rawAreaType === "WARD"
        ? "URBAN"
        : rawAreaType === "RURAL" || rawAreaType === "BLOCK" || rawAreaType === "SUBDIV"
        ? "RURAL"
        : "BOTH";

    const villages =
      Array.isArray(it.villagesOrCitiesCovered) && it.villagesOrCitiesCovered.length > 0
        ? it.villagesOrCitiesCovered.map(String)
        : Array.isArray(it.coveredAreas)
        ? it.coveredAreas.map(String)
        : [];

    const issuesSolved =
      Array.isArray(it.issuesSolved) && it.issuesSolved.length > 0
        ? it.issuesSolved.map(String)
        : Array.isArray(it.categories)
        ? it.categories.map(String)
        : [];

    return {
      officeId: String(it.officeId || fallbackOfficeId || "").replace(/^OFFICE#/, ""),
      deptCode: (it.deptCode as DepartmentCode) || fallbackDeptCode,
      officeCode: String(it.officeCode || ""),
      officeName: String(it.officeName || it.name || ""),
      stateCode: String(it.stateCode || "MH"),
      districtCode: String(it.districtCode || fallbackDistrictCode),
      taluka: String(it.taluka || ""),
      areaType,
      villagesOrCitiesCovered: villages,
      issuesSolved,
      status: String(it.status || "ACTIVE"),
      officeHeadUserId: String(it.officeHeadUserId || it.headOfficerId || ""),
      officeHeadName: String(it.officeHeadName || it.headName || ""),
      officeHeadDesignation: String(it.officeHeadDesignation || it.headDesignation || ""),
      deptHeadUserId: it.deptHeadUserId ? String(it.deptHeadUserId) : "",
      deptHeadName: it.deptHeadName ? String(it.deptHeadName) : "",
      departmentName: it.departmentName ? String(it.departmentName) : "",
      socialHandles: Array.isArray(it.socialHandles) ? it.socialHandles.map(String) : [],
    };
  }

  async findActiveOfficesInDynamo(
    deptCode: DepartmentCode,
    districtCode: string
  ): Promise<DynamoOfficeEntity[]> {
    if (!this.ddb || !this.tableName) return [];
    const items: Array<Record<string, unknown>> = [];
    let lastKey: Record<string, unknown> | undefined;
    do {
      const resp = await this.ddb.send(
        new QueryCommand({
          TableName: this.tableName,
          IndexName: "GSI-1",
          KeyConditionExpression: "GSI1_PK = :pk AND begins_with(GSI1_SK, :skPrefix)",
          ExpressionAttributeValues: {
            ":pk": DynamoKeys.deptGsi1Pk(deptCode, districtCode),
            ":skPrefix": "OFFICE#",
          },
          ExclusiveStartKey: lastKey,
        })
      );
      if (resp.Items) {
        items.push(...(resp.Items as Array<Record<string, unknown>>));
      }
      lastKey = resp.LastEvaluatedKey as Record<string, unknown> | undefined;
    } while (lastKey);

    return items
      .filter(
        (it) =>
          (String(it.SK || "") === "META" || String(it.SK || "") === "METADATA") &&
          String(it.status || "ACTIVE").toUpperCase() === "ACTIVE"
      )
      .map((it) => this.mapDynamoOfficeItem(it, deptCode, districtCode));
  }

  async findOfficeByIdInDynamo(officeId: string): Promise<DynamoOfficeEntity | null> {
    if (!this.ddb || !this.tableName) return null;
    const cleanId = officeId.replace(/^OFFICE#/, "");
    const pk = DynamoKeys.officeGsi1Pk(cleanId);

    // DeptService stores offices with SK = "META"; fall back to "METADATA" for legacy seeded rows
    let it: Record<string, unknown> | undefined;
    for (const sk of ["META", DynamoKeys.metaSk()]) {
      const resp = await this.ddb.send(
        new GetCommand({
          TableName: this.tableName,
          Key: { PK: pk, SK: sk },
        })
      );
      if (resp.Item) {
        it = resp.Item as Record<string, unknown>;
        break;
      }
    }
    if (!it) return null;
    return this.mapDynamoOfficeItem(it, "RD", "", cleanId);
  }
}
