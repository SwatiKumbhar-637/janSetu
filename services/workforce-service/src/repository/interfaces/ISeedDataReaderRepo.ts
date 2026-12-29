import {
  AreaSeedItem,
  DistrictBoundarySeedItem,
  DistrictSeedItem,
  HighwaySeedItem,
  IssueMapSeedItem,
} from "../../dto/DeptModels";

export interface ISeedDataReaderRepo {
  getDistricts(stateCode?: string): Promise<DistrictSeedItem[]>;
  getDistrictBoundary?(districtCode: string): Promise<DistrictBoundarySeedItem | null>;
  getAreas(
    stateCode: string,
    districtCode: string,
    taluka?: string,
    areaType?: string
  ): Promise<AreaSeedItem[]>;
  getIssueMap(deptCode?: string): Promise<IssueMapSeedItem[]>;
  getHighways(): Promise<HighwaySeedItem[]>;
}
