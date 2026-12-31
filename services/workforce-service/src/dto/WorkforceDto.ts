import { DepartmentCode, UserRole } from "../contracts/types";

export interface WorkforceClaims {
  userId: string;
  role: UserRole | string;
  deptCode: DepartmentCode | string;
  officeId: string;
  districtCode: string;
  employeeId?: string;
}

export type ExecutionTrack = "TRACK_A_ROUTINE" | "TRACK_B_DLP" | "TRACK_C_TENDER";

export interface OfficeMetadata {
  officeId: string;
  officeName: string;
  deptCode: DepartmentCode | string;
  departmentName: string;
  state: string;
  district: string;
  districtCode: string;
  areaType: "URBAN" | "RURAL" | "BOTH";
  officeHeadName: string;
  officeHeadUserId: string;
  villagesOrCitiesCovered?: string[];
  issuesSolved?: string[];
  settings?: OfficeSettingsReq;
}

export interface FieldOfficerItem {
  employeeId: string;
  fullName: string;
  designation: string;
  role: "FIELD_JE";
  officialEmail: string;
  mobileNumber: string;
  departmentName: string;
  officeId: string;
  officeName: string;
  state: string;
  district: string;
  areaType: "URBAN" | "RURAL" | "BOTH";
  officeHeadName: string;
  assignedScope: string[];
  trackingEnabled: boolean;
  status: "ACTIVE" | "PAUSED";
  liveStatus: "ON_DUTY" | "IN_TRANSIT" | "ON_SITE" | "OFF_DUTY";
  lastLat?: number;
  lastLng?: number;
  lastPingAt?: string;
  activeIssuesCount: number;
  aiPassRate: number;
  closed30d?: number;
  rejectedProofs?: number;
}

export interface CreateFieldOfficerReq {
  fullName: string;
  designation: string;
  employeeId: string;
  role?: "FIELD_JE";
  officialEmail: string;
  mobileNumber: string;
  assignedScope: string[];
  trackingEnabled: boolean;
}

export interface TimelineEntry {
  status: string;
  actor: string;
  timestamp: string;
  note?: string;
}

export interface AiVerificationResult {
  decision: "CLOSED_AI_VERIFIED" | "PENDING_CITIZEN_VOTE" | "REJECTED_RETRY" | "REJECTED_FAKE";
  gate1Passed: boolean;
  gate1FailureReason?: string | null;
  distanceMeters: number;
  pHashDistance: number;
  clarityScore: number;
  sceneMatchScore?: number | null;
  fixConfidenceScore?: number | null;
  categoryVisibility?: "VISUAL" | "UNDERGROUND" | null;
  reasoning: string;
  providerUsed?: "BEDROCK_HAIKU" | "GEMINI_FLASH" | null;
}

export interface IssueRecord {
  semanticIssueId: string;
  title?: string;
  description?: string;
  category: string;
  deptCode: DepartmentCode | string;
  officeId: string;
  officeName?: string;
  districtCode: string;
  villageOrCity?: string;
  reportedAddress?: string;
  status: string;
  priority?: string;
  executionTrack?: ExecutionTrack;
  beforeImageKey?: string;
  beforeThumbnailKey?: string;
  afterImageKey?: string;
  afterThumbnailKey?: string;
  beforeLat: number;
  beforeLng: number;
  createdAt: string;
  acknowledgedAt?: string;
  assignedJeId?: string;
  assignedJeName?: string;
  assignedAtEpoch?: number;
  slaDeadlineAt?: string;
  slaDeadlineEpoch?: number;
  supportersCount?: number;
  aiVerificationResult?: AiVerificationResult;
  timeline?: TimelineEntry[];
  citizenDisputeDeadline?: string;
  repeatDefectFlag?: boolean;
}

export interface BlockedDependencyItem {
  linkedTicketId: string;
  parentIssueId: string;
  requesterOfficeId: string;
  blockingOfficeId: string;
  blockingDeptCode?: string;
  blockerReason: string;
  slaPausedAt: string;
  depSlaDeadline: string;
  assignedBlockingJE?: string;
  unblockProofS3Key?: string;
  status: "WAITING_ACK" | "IN_PROGRESS" | "CLEARED";
}

export interface OfficeSettingsReq {
  workingHours: string;
  slaWarningSms: boolean;
  aiRejectEmail: boolean;
  citizenDisputePush: boolean;
  defaultLiveTracking: boolean;
}

export interface JeSubmitProofReq {
  afterMediaTrackingId?: string;
  afterImageKey?: string;
  afterInlineBase64?: string;
  lat: number;
  lng: number;
  gpsAccuracyMeters: number;
  captureMode: "ENVIRONMENT_CAMERA" | string;
  capturedAtEpoch?: number;
  isNightCapture?: boolean;
  remarks?: string;
}

export interface JeRedFlagReq {
  reasonCode: string;
  proofMediaTrackingId?: string;
  proofImageKey?: string;
  proofInlineBase64?: string;
  lat: number;
  lng: number;
  remarks: string;
}
