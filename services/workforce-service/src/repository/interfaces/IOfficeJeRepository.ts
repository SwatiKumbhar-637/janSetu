import {
  AiVerificationResult,
  BlockedDependencyItem,
  ExecutionTrack,
  FieldOfficerItem,
  IssueRecord,
  OfficeMetadata,
  OfficeSettingsReq,
} from "../../dto/WorkforceDto";

export interface IOfficeJeRepository {
  getOfficeMetadata(officeId: string): Promise<OfficeMetadata>;
  saveOfficeSettings(officeId: string, settings: OfficeSettingsReq): Promise<void>;

  listOfficeIssues(officeId: string): Promise<IssueRecord[]>;
  getIssueById(semanticIssueId: string): Promise<IssueRecord | null>;
  getMediaKeyByTrackingId(mediaTrackingId: string): Promise<{ s3Bucket: string; s3RawKey: string } | null>;
  signS3Key(key?: string, bucket?: string): Promise<string | undefined>;

  acknowledgeIssue(semanticIssueId: string, actor: string, note?: string): Promise<string>;
  assignIssuesToJe(
    semanticIssueIds: string[],
    officer: FieldOfficerItem,
    actor: string
  ): Promise<number>;
  transferIssue(
    semanticIssueId: string,
    fromOfficeId: string,
    toOfficeId: string,
    targetDeptCode: string,
    reason: string,
    actor: string
  ): Promise<void>;
  respondToTransfer(
    semanticIssueId: string,
    officeId: string,
    action: "ACCEPT" | "RETURN",
    officer: FieldOfficerItem | null,
    reason: string | undefined,
    actor: string
  ): Promise<string>;

  createBlockedDependency(params: {
    linkedTicketId: string;
    parentIssueId: string;
    requesterOfficeId: string;
    blockingOfficeId: string;
    blockingDeptCode: string;
    blockerReason: string;
    slaPausedAt: string;
    depSlaDeadline: string;
    actor: string;
  }): Promise<void>;
  clearBlockedDependency(params: {
    parentIssueId: string;
    linkedTicketId: string;
    remarks?: string;
    actor: string;
  }): Promise<void>;
  listOfficeDependencies(officeId: string): Promise<{
    waitingOnOthers: BlockedDependencyItem[];
    blockingOthers: BlockedDependencyItem[];
  }>;

  discardOrRejectFlag(
    semanticIssueId: string,
    action: "DISCARD" | "REJECT_FLAG",
    remarks: string,
    actor: string
  ): Promise<string>;

  listFieldOfficers(officeId: string): Promise<FieldOfficerItem[]>;
  getFieldOfficer(officeId: string, employeeId: string): Promise<FieldOfficerItem | null>;
  createFieldOfficer(officer: FieldOfficerItem): Promise<void>;
  updateFieldOfficerStatus(
    officeId: string,
    employeeId: string,
    status: "ACTIVE" | "PAUSED"
  ): Promise<void>;
  updateFieldOfficerLocation(
    officeId: string,
    employeeId: string,
    lat: number,
    lng: number,
    recordedAt: string
  ): Promise<void>;

  listJeTasks(officeId: string, employeeId: string): Promise<IssueRecord[]>;
  selectJeExecutionTrack(
    semanticIssueId: string,
    track: ExecutionTrack,
    nextStatus: "WORK_IN_PROGRESS" | "ESTIMATE_PENDING",
    slaDeadlineAt: string,
    slaDeadlineEpoch: number,
    actor: string,
    estimateAmount?: number,
    milestoneDays?: number
  ): Promise<void>;
  markJeRedFlagged(
    semanticIssueId: string,
    reasonCode: string,
    remarks: string,
    proofKey: string | undefined,
    actor: string
  ): Promise<void>;
  postJeProgressUpdate(
    semanticIssueId: string,
    nextStatus: string,
    note: string,
    actor: string
  ): Promise<{ status: string; timestamp: string }>;
  recordAiVerificationOutcome(params: {
    semanticIssueId: string;
    afterImageKey?: string;
    result: AiVerificationResult;
    nextStatus: string;
    removeSla: boolean;
    citizenDisputeDeadline?: string;
    actor: string;
    remarks?: string;
    deptCode?: string;
    districtCode?: string;
    officeId?: string;
  }): Promise<void>;
  listAiAuditHistoryForJe(officeId: string, employeeId: string): Promise<Array<Record<string, unknown>>>;

  publishWorkforceEvent(detailType: string, detail: Record<string, unknown>): Promise<void>;
}
