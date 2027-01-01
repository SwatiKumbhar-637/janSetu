import {
  DeptSettingsEntity,
  IssueSummaryEntity,
  OfficeEntity,
  UnclaimedIssueEntity,
} from "../../dto/DeptModels";

export interface IDeptAdminRepo {
  listOffices(deptCode: string, districtCode: string): Promise<OfficeEntity[]>;
  getOffice(officeId: string): Promise<OfficeEntity | null>;
  createOffice(entity: OfficeEntity): Promise<OfficeEntity>;
  updateOffice(officeId: string, updates: Partial<OfficeEntity>): Promise<OfficeEntity>;
  recordOtpResend(officeId: string, timestampIso: string): Promise<OfficeEntity>;

  listUnclaimedIssues(deptCode: string, districtCode: string): Promise<UnclaimedIssueEntity[]>;
  getUnclaimedIssue(
    deptCode: string,
    districtCode: string,
    semanticIssueId: string
  ): Promise<UnclaimedIssueEntity | null>;
  putUnclaimedIssue(entity: UnclaimedIssueEntity): Promise<void>;

  assignUnclaimedIssue(params: {
    deptCode: string;
    districtCode: string;
    semanticIssueId: string;
    officeId: string;
    slaDeadlineEpoch: number;
    assignedBy: string;
    note?: string;
    nowIso: string;
  }): Promise<void>;

  routeIssueToOffice(params: {
    deptCode: string;
    districtCode: string;
    semanticIssueId: string;
    officeId: string;
    slaDeadlineEpoch: number;
    severity: string;
    subcategory: string;
    stateCode: string;
    areaName?: string;
    geohash5?: string;
    nowIso: string;
  }): Promise<void>;

  listDeptIssues(deptCode: string, districtCode: string): Promise<IssueSummaryEntity[]>;
  listOfficeIssues?(officeId: string): Promise<IssueSummaryEntity[]>;
  listPendingSlaIssues(deptCode?: string, districtCode?: string): Promise<IssueSummaryEntity[]>;
  recordEscalationNudge(
    semanticIssueId: string,
    nowIso: string,
    nudgedBy: string,
    message?: string
  ): Promise<{ semanticIssueId: string; nudgeCount: number; lastNudgeAt: string }>;

  getDeptSettings(
    stateCode: string,
    districtCode: string,
    deptCode: string
  ): Promise<DeptSettingsEntity | null>;
  upsertDeptSettings(entity: DeptSettingsEntity): Promise<DeptSettingsEntity>;
  getGlobalAllowedEmailDomains(): Promise<string[] | null>;
}
