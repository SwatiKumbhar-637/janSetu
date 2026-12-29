import { DepartmentCode } from "../../contracts/types";
import {
  AreaSeedEntity,
  DistrictSeedEntity,
  DynamoOfficeEntity,
  HighwayMatchEntity,
  OfficeDirectoryEntity,
  PolygonMatchEntity,
} from "../../entity/SpatialEntities";

export interface ISpatialRepo {
  findUrbanWard(lng: number, lat: number): PolygonMatchEntity | null;
  findRuralBlock(lng: number, lat: number): PolygonMatchEntity | null;
  findNearestHighwayCorridor(
    lng: number,
    lat: number,
    toleranceMeters: number
  ): HighwayMatchEntity | null;
  findOfficeByJurisdiction(
    districtCode: string,
    officeCode: string,
    deptCode: string
  ): OfficeDirectoryEntity | null;
  findDistrictByText(addressOrName: string): Promise<DistrictSeedEntity | null>;
  findAreaByTokens(
    stateCode: string,
    districtCode: string,
    tokens: string[]
  ): Promise<AreaSeedEntity | null>;
  findActiveOfficesInDynamo(
    deptCode: DepartmentCode,
    districtCode: string
  ): Promise<DynamoOfficeEntity[]>;
  findOfficeByIdInDynamo(officeId: string): Promise<DynamoOfficeEntity | null>;
}
