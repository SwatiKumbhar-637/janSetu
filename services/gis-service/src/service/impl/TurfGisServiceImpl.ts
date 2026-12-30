import { DepartmentCode, HierarchyType, JurisdictionResult } from "../../contracts/types";
import { DynamoOfficeEntity } from "../../entity/SpatialEntities";
import { normalizePlaceText } from "../../repository/impl/GeoJsonSpatialRepoImpl";
import { ISpatialRepo } from "../../repository/interfaces/ISpatialRepo";
import { encodeGeohash5 } from "../../util/geohashUtil";
import { IGisService } from "../interfaces/IGisService";

const DEPT_NAMES: Record<DepartmentCode, string> = {
  RD: "Roads & Bridges Department",
  WS: "Water Supply Department",
  DS: "Stormwater & Drainage Department",
  EL: "Streetlight & Electrical Department",
  SW: "Solid Waste Management Department",
  EN: "Encroachment & Public Spaces",
};

function tokenizeAddress(address: string): string[] {
  return address
    .split(/[,/|\-]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 3);
}

function matchVillageInOffice(
  office: DynamoOfficeEntity,
  addressTokens: string[],
  areaUnitName?: string
): boolean {
  const candidates = office.villagesOrCitiesCovered.map(normalizePlaceText).filter(Boolean);
  if (candidates.length === 0) return false;

  const searchTokens = [...addressTokens];
  if (areaUnitName) searchTokens.unshift(areaUnitName);

  const normTokens = searchTokens.map(normalizePlaceText).filter((t) => t.length >= 3);
  return candidates.some((covered) =>
    normTokens.some((tok) => covered === tok || covered.includes(tok) || tok.includes(covered))
  );
}

export class TurfGisServiceImpl implements IGisService {
  constructor(
    private readonly spatialRepo: ISpatialRepo,
    private readonly reverseGeocodeFn?: (lat: number, lng: number) => Promise<string>
  ) {}

  private async reverseGeocode(lat: number, lng: number): Promise<string> {
    if (this.reverseGeocodeFn) {
      return this.reverseGeocodeFn(lat, lng);
    }
    if (process.env.ENABLE_NOMINATIM_FALLBACK === "false") {
      return "";
    }
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`;
      const resp = await fetch(url, {
        headers: { "User-Agent": "JanSetu-GIS-Router/1.0" },
        signal: AbortSignal.timeout(2500),
      });
      if (!resp.ok) return "";
      const json = (await resp.json()) as { display_name?: string };
      return json.display_name || "";
    } catch {
      return "";
    }
  }

  async resolveCoordinates(
    lat: number,
    lng: number,
    deptCode: DepartmentCode,
    _aiAssetHint?: string,
    reportedAddress?: string
  ): Promise<JurisdictionResult> {
    const geohash5 = encodeGeohash5(lat, lng);

    // 1. Check bundled GeoJSON polygons (Mumbai / Satara) when available
    const polygonMatch =
      this.spatialRepo.findUrbanWard(lng, lat) ||
      this.spatialRepo.findRuralBlock(lng, lat);

    if (polygonMatch) {
      const roadAsset = {
        ownerType: polygonMatch.hierarchyType === "URBAN" ? "MUNICIPAL" : "RURAL_ZP",
        roadName: polygonMatch.gramPanchayat
          ? `${polygonMatch.gramPanchayat} Local Road`
          : `${polygonMatch.unitName} Local Street`,
        dlpActive: false,
      };

      const candidateOfficeId = `${deptCode}_${polygonMatch.districtCode}_${polygonMatch.officeCode}`;
      const dynamoOffice = await this.spatialRepo.findOfficeByIdInDynamo(candidateOfficeId);
      if (dynamoOffice && dynamoOffice.status === "ACTIVE") {
        return {
          territoryMatched: true,
          resolutionSource: "GIS_EXACT",
          hierarchyType: polygonMatch.hierarchyType,
          stateCode: polygonMatch.stateCode,
          geohash5,
          district: { code: polygonMatch.districtCode, name: polygonMatch.districtName },
          responsibleOffice: {
            officeId: dynamoOffice.officeId,
            officeCode: dynamoOffice.officeCode || polygonMatch.officeCode,
            name: dynamoOffice.officeName,
            headDesignation: dynamoOffice.officeHeadDesignation || "Office Head",
            headOfficerId: dynamoOffice.officeHeadUserId || "",
            headName: dynamoOffice.officeHeadName || "Office Head",
          },
          department: {
            code: deptCode,
            name: dynamoOffice.departmentName || DEPT_NAMES[deptCode],
            headOfficerId: dynamoOffice.deptHeadUserId || "",
            headName: dynamoOffice.deptHeadName || "Department Head",
          },
          roadAsset,
          political: {
            assemblyConstituency: polygonMatch.mlaConstituency,
            parliamentaryConstituency: polygonMatch.mpConstituency,
          },
          socialHandles: dynamoOffice.socialHandles || [],
        };
      }

      const staticOffice = this.spatialRepo.findOfficeByJurisdiction(
        polygonMatch.districtCode,
        polygonMatch.officeCode,
        deptCode
      );
      if (staticOffice) {
        return {
          territoryMatched: true,
          resolutionSource: "GIS_EXACT",
          hierarchyType: polygonMatch.hierarchyType,
          stateCode: polygonMatch.stateCode,
          geohash5,
          district: { code: polygonMatch.districtCode, name: polygonMatch.districtName },
          responsibleOffice: {
            officeId: staticOffice.officeId.replace(/^OFFICE#/, ""),
            officeCode: polygonMatch.officeCode,
            name: staticOffice.officeName,
            headDesignation: staticOffice.officeHeadDesignation,
            headOfficerId: staticOffice.officeHeadUserId,
            headName: staticOffice.officeHeadName,
          },
          department: {
            code: deptCode,
            name: staticOffice.departmentName,
            headOfficerId: staticOffice.deptHeadUserId,
            headName: staticOffice.deptHeadName,
          },
          roadAsset,
          political: {
            assemblyConstituency: polygonMatch.mlaConstituency,
            parliamentaryConstituency: polygonMatch.mpConstituency,
          },
          socialHandles: staticOffice.socialHandles,
        };
      }
    }

    // 2. Village / City Lookup (No bbox, no level, no highways):
    // Reverse-geocode / reportedAddress -> S3 Districts + Areas -> DynamoDB Offices.villagesOrCitiesCovered[]
    const addressText = (reportedAddress || "").trim() || (await this.reverseGeocode(lat, lng));
    if (addressText) {
      const district = await this.spatialRepo.findDistrictByText(addressText);
      if (district) {
        const tokens = tokenizeAddress(addressText);
        const areaMatch = await this.spatialRepo.findAreaByTokens(
          district.stateCode,
          district.districtCode,
          tokens
        );
        const activeOffices = await this.spatialRepo.findActiveOfficesInDynamo(
          deptCode,
          district.districtCode
        );
        const matchedOffice =
          activeOffices.find((off) =>
            matchVillageInOffice(off, tokens, areaMatch?.unitName)
          ) ||
          activeOffices.find((off) => {
            const normName = normalizePlaceText(off.officeName || "");
            return tokens.some((t) => {
              const nt = normalizePlaceText(t);
              return nt.length >= 4 && normName.includes(nt);
            });
          }) ||
          activeOffices.find((off) => off.officeCode === "HQ") ||
          (activeOffices.length === 1 ? activeOffices[0] : undefined);

        if (matchedOffice) {
          const hierarchyType: HierarchyType =
            areaMatch?.areaType === "RURAL" || matchedOffice.areaType === "RURAL"
              ? "RURAL"
              : "URBAN";
          return {
            territoryMatched: true,
            resolutionSource: "GIS_EXACT",
            hierarchyType,
            stateCode: district.stateCode,
            geohash5,
            district: { code: district.districtCode, name: district.districtName },
            responsibleOffice: {
              officeId: matchedOffice.officeId,
              officeCode: matchedOffice.officeCode,
              name: matchedOffice.officeName,
              headDesignation: matchedOffice.officeHeadDesignation || "Office Head",
              headOfficerId: matchedOffice.officeHeadUserId || "",
              headName: matchedOffice.officeHeadName || "Office Head",
            },
            department: {
              code: deptCode,
              name: matchedOffice.departmentName || DEPT_NAMES[deptCode],
              headOfficerId: matchedOffice.deptHeadUserId || "",
              headName: matchedOffice.deptHeadName || "Department Head",
            },
            roadAsset: {
              ownerType: hierarchyType === "RURAL" ? "RURAL_ZP" : "MUNICIPAL",
              roadName: areaMatch?.unitName || tokens[0] || district.districtName,
              dlpActive: false,
            },
            political: null,
            socialHandles: matchedOffice.socialHandles || [],
          };
        }

        // District matched, but no active office covers that village yet -> Unclaimed Queue / fallback
        return {
          territoryMatched: false,
          resolutionSource: "GIS_EXACT",
          hierarchyType:
            areaMatch?.areaType === "RURAL" ? "RURAL" : areaMatch?.areaType === "URBAN" ? "URBAN" : null,
          stateCode: district.stateCode,
          geohash5,
          district: { code: district.districtCode, name: district.districtName },
          responsibleOffice: null,
          department: null,
          roadAsset: null,
          political: null,
          socialHandles: [],
        };
      }
    }

    return {
      territoryMatched: false,
      resolutionSource: "GIS_EXACT",
      hierarchyType: null,
      stateCode: null,
      geohash5,
      district: null,
      responsibleOffice: null,
      department: null,
      roadAsset: null,
      political: null,
      socialHandles: [],
    };
  }
}
