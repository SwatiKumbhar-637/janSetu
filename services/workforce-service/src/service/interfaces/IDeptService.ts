import { UserClaimsDto } from "../../contracts/types";
import {
  AreaSeedItem,
  AssignUnclaimedIssueReq,
  CreateOfficeReq,
  DeptDashboardRes,
  DeptReportsRes,
  DeptSettingsEntity,
  DistrictSeedItem,
  EscalationItemDto,
  IssueMapSeedItem,
  IssueReportedEventDetail,
  IssueRoutingResult,
  NudgeEscalationReq,
  OfficeDto,
  TerritoryMapRes,
  UnclaimedIssueDto,
  UpdateDeptSettingsReq,
  UpdateOfficeReq,
} from "../../dto/DeptModels";

export interface DeptScopeQuery {
  deptCode?: string;
  stateCode?: string;
  districtCode?: string;
  range?: string;
}

export interface IDeptService {
  getDistricts(claims: UserClaimsDto, stateCode?: string): Promise<DistrictSeedItem[]>;
  getAreas(
    claims: UserClaimsDto,
    stateCode: string,
    districtCode: string,
    taluka?: string,
    areaType?: string
  ): Promise<AreaSeedItem[]>;
  getIssueCategories(claims: UserClaimsDto, query?: DeptScopeQuery): Promise<IssueMapSeedItem[]>;
  getDashboard(claims: UserClaimsDto, query?: DeptScopeQuery): Promise<DeptDashboardRes>;
  listOffices(claims: UserClaimsDto, query?: DeptScopeQuery): Promise<OfficeDto[]>;
  createOffice(claims: UserClaimsDto, req: CreateOfficeReq): Promise<OfficeDto>;
  getOfficeDetail(
    claims: UserClaimsDto,
    officeId: string
  ): Promise<{ office: OfficeDto; issueCount: number; slaCompliancePct: number; recentIssues: EscalationItemDto[] }>;
  updateOffice(claims: UserClaimsDto, officeId: string, req: UpdateOfficeReq): Promise<OfficeDto>;
  resendOfficeOtp(claims: UserClaimsDto, officeId: string): Promise<OfficeDto>;
  getEscalations(
    claims: UserClaimsDto,
    query?: DeptScopeQuery
  ): Promise<{ escalations: EscalationItemDto[]; unclaimed: UnclaimedIssueDto[] }>;
  assignUnclaimedIssue(
    claims: UserClaimsDto,
    semanticIssueId: string,
    req: AssignUnclaimedIssueReq
  ): Promise<{ semanticIssueId: string; officeId: string; status: string; slaDeadlineEpoch: number }>;
  nudgeEscalation(
    claims: UserClaimsDto,
    semanticIssueId: string,
    req: NudgeEscalationReq
  ): Promise<{ semanticIssueId: string; nudgeCount: number; lastNudgeAt: string }>;
  getTerritoryMap(claims: UserClaimsDto, query?: DeptScopeQuery): Promise<TerritoryMapRes>;
  getReports(claims: UserClaimsDto, query?: DeptScopeQuery): Promise<DeptReportsRes>;
  getSettings(claims: UserClaimsDto, query?: DeptScopeQuery): Promise<DeptSettingsEntity>;
  updateSettings(
    claims: UserClaimsDto,
    req: UpdateDeptSettingsReq,
    query?: DeptScopeQuery
  ): Promise<DeptSettingsEntity>;
  handleIssueReportedEvent(detail: IssueReportedEventDetail): Promise<IssueRoutingResult>;
}
