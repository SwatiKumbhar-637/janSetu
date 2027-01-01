import {
  CanonicalDeptCode,
  ExecutionTrack,
  V3IssueStatus,
} from "../config/deptConstants";
import { SeverityLevel } from "../contracts/types";

// ---------------------------------------------------------------------------
// S3 Seed Data Models (Static, read-only)
// ---------------------------------------------------------------------------

export interface DistrictSeedItem {
  stateCode: string;
  stateName?: string;
  districtCode: string;
  districtName: string;
  legacyCode?: string;
  hierarchyTypes?: string[];
  lat?: number;
  lng?: number;
}

export interface AreaSeedItem {
  areaId: string;
  areaName: string;
  taluka?: string;
  areaType: string; // URBAN | RURAL | HIGHWAY | WARD | BLOCK
  districtCode: string;
  stateCode: string;
  defaultOfficeCode?: string;
  unitCode?: string;
  unitName?: string;
  lat?: number;
  lng?: number;
  source?: string;
}

export interface IssueMapSeedItem {
  issueCode?: string;
  issueName?: string;
  deptCode: CanonicalDeptCode;
  subcategory: string;
  defaultTrack?: ExecutionTrack;
  defaultSlaHours?: number;
  categoryVisibility?: "HIGH_VISUAL" | "MEDIUM_VISUAL" | "LOW_VISUAL_UNDERGROUND";
  keywords?: string[];
}

export interface DistrictBoundarySeedItem {
  districtCode: string;
  name?: string;
  bounds: [[number, number], [number, number]];
  polygon: Array<[number, number]>;
}

export interface HighwaySeedItem {
  highwayCode: string;
  highwayName: string;
  ownerAgency: string;
  districtCodes: string[];
  deptCode?: CanonicalDeptCode;
}

// ---------------------------------------------------------------------------
// DynamoDB Entity Models (Single-Table JanSetuMasterTable)
// ---------------------------------------------------------------------------

export interface OfficeEntity {
  PK: string; // OFFICE#{officeId}
  SK: "META";
  GSI1_PK: string; // DEPT#{deptCode}#{districtCode}
  GSI1_SK: string; // OFFICE#{officeId}
  entityType: "OFFICE";
  officeId: string; // NEVER prefixed with OFFICE#
  officeCode: string;
  directoryKey: string; // {districtCode}|{officeCode}|{deptCode}
  name: string;
  deptCode: CanonicalDeptCode;
  stateCode: string;
  districtCode: string;
  headName: string;
  headDesignation: string;
  headEmail: string;
  headPhone?: string;
  headOfficerId?: string;
  headAisId?: string;
  taluka?: string;
  categories?: string[];
  officeType: string; // e.g. WARD, SUBDIV, HIGHWAY_PIU, DISASTER_SQUAD_24X7
  is24x7?: boolean;
  coveredAreas: string[];
  highways?: string[];
  status: "ACTIVE" | "INACTIVE";
  otpStatus?: "VERIFIED" | "PENDING" | "RESENT";
  otpResentAt?: string;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface UnclaimedIssueEntity {
  PK: string; // UNCLAIMED#{deptCode}#{districtCode}
  SK: string; // ISSUE#{semanticIssueId}
  GSI1_PK?: string;
  GSI1_SK?: string;
  entityType: "UNCLAIMED_ISSUE";
  semanticIssueId: string;
  deptCode: CanonicalDeptCode;
  stateCode: string;
  districtCode: string;
  subcategory: string;
  severity: SeverityLevel;
  status: V3IssueStatus;
  reportedAddress: string;
  areaName?: string;
  geohash5?: string;
  latitude?: number;
  longitude?: number;
  reason: string;
  reportedAt: string;
  slaDeadlineEpoch: number;
}

export interface IssueSummaryEntity {
  PK: string; // ISSUE#{semanticIssueId}
  SK: string; // METADATA | OFFICE_INDEX
  GSI1_PK: string; // DEPT#{deptCode}#{districtCode} on METADATA, OFFICE#{officeId} on OFFICE_INDEX
  GSI1_SK: string;
  GSI2_PK?: string;
  GSI3_PK?: string; // SLA#PENDING (sparse)
  GSI3_SK?: string | number; // epoch deadline
  semanticIssueId: string;
  deptCode: CanonicalDeptCode;
  stateCode: string;
  districtCode: string;
  officeId?: string;
  subcategory: string;
  severity: SeverityLevel;
  status: V3IssueStatus;
  reportedAddress?: string;
  areaName?: string;
  latitude?: number;
  longitude?: number;
  geohash5?: string;
  createdAt?: string;
  reportedAt?: string;
  updatedAt?: string;
  aiDeadlineAt?: number;
  slaDeadlineEpoch?: number;
  lastNudgeAt?: string;
  nudgeCount?: number;
}

export interface DeptSettingsEntity {
  PK: string; // DEPT#{stateCode}#{districtCode}
  SK: string; // SETTINGS#{deptCode}
  GSI1_PK?: string;
  GSI1_SK?: string;
  entityType: "DEPT_SETTINGS";
  stateCode: string;
  districtCode: string;
  deptCode: CanonicalDeptCode;
  firstName?: string;
  lastName?: string;
  designation?: string;
  mobile?: string;
  totalOfficesCount?: number;
  defaultSlaHours: number;
  unackEscalateHours: number;
  warningEscalateHours: number;
  breachEscalateHours: number;
  socialEscalationEnabled: boolean;
  allowedEmailDomains: string[];
  updatedAt: string;
  updatedBy: string;
}

// ---------------------------------------------------------------------------
// API Request / Response DTOs & POJOs
// ---------------------------------------------------------------------------

export interface CreateOfficeReq {
  officeCode?: string;
  name: string;
  deptCode?: string;
  stateCode?: string;
  districtCode?: string;
  taluka?: string;
  categories?: string[];
  headName: string;
  headDesignation: string;
  headEmail: string;
  headPhone?: string;
  headAisId?: string;
  officeType?: string;
  is24x7?: boolean;
  coveredAreas?: string[];
  highways?: string[];
}

export interface UpdateOfficeReq {
  name?: string;
  taluka?: string;
  categories?: string[];
  headName?: string;
  headDesignation?: string;
  headEmail?: string;
  headPhone?: string;
  headAisId?: string;
  officeType?: string;
  is24x7?: boolean;
  coveredAreas?: string[];
  highways?: string[];
  status?: "ACTIVE" | "INACTIVE";
}

export interface AssignUnclaimedIssueReq {
  officeId: string;
  note?: string;
}

export interface NudgeEscalationReq {
  officeId?: string;
  message?: string;
}

export interface UpdateDeptSettingsReq {
  firstName?: string;
  lastName?: string;
  designation?: string;
  mobile?: string;
  defaultSlaHours?: number;
  unackEscalateHours?: number;
  warningEscalateHours?: number;
  breachEscalateHours?: number;
  socialEscalationEnabled?: boolean;
  allowedEmailDomains?: string[];
}

export interface OfficeDto {
  officeId: string;
  officeCode: string;
  directoryKey: string;
  name: string;
  deptCode: CanonicalDeptCode;
  stateCode: string;
  districtCode: string;
  headName: string;
  headDesignation: string;
  headEmail: string;
  headPhone?: string;
  headAisId?: string;
  taluka?: string;
  categories: string[];
  officeType: string;
  is24x7: boolean;
  coveredAreas: string[];
  highways: string[];
  status: "ACTIVE" | "INACTIVE";
  otpStatus: "VERIFIED" | "PENDING" | "RESENT";
  otpResentAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface UnclaimedIssueDto {
  semanticIssueId: string;
  deptCode: CanonicalDeptCode;
  stateCode: string;
  districtCode: string;
  subcategory: string;
  severity: SeverityLevel;
  status: V3IssueStatus;
  reportedAddress: string;
  areaName?: string;
  reason: string;
  reportedAt: string;
  slaDeadlineEpoch: number;
}

export interface EscalationItemDto {
  semanticIssueId: string;
  deptCode: CanonicalDeptCode;
  districtCode: string;
  officeId?: string;
  subcategory: string;
  severity: SeverityLevel;
  status: V3IssueStatus;
  reportedAddress?: string;
  areaName?: string;
  createdAt?: string;
  slaDeadlineEpoch: number;
  escalationLevel: "UNACK_4H" | "WARNING_12H" | "BREACH_24H" | "MONITORING";
  nudgeCount: number;
  lastNudgeAt?: string;
}

export interface DeptDashboardRes {
  deptCode: CanonicalDeptCode;
  districtCode: string;
  activeOfficesCount: number;
  disasterSquad24x7Count: number;
  unclaimedCount: number;
  pendingSlaCount: number;
  escalationCounts: {
    unack4h: number;
    warning12h: number;
    breach24h: number;
  };
  generatedAt: string;
}

export interface TerritoryMapRes {
  deptCode: CanonicalDeptCode;
  stateCode: string;
  districtCode: string;
  districtName?: string;
  districtCenter?: { lat: number; lng: number };
  districtBounds?: [[number, number], [number, number]];
  districtBoundary?: Array<[number, number]>;
  offices: Array<{
    officeId: string;
    officeCode: string;
    name: string;
    headName?: string;
    officeType: string;
    is24x7: boolean;
    coveredAreas: string[];
    categories: string[];
    highways: string[];
    status: "ACTIVE" | "INACTIVE";
    slaCompliancePct?: number;
    lat: number;
    lng: number;
  }>;
  areas: AreaSeedItem[];
  highways: HighwaySeedItem[];
  issues?: Array<{
    semanticIssueId: string;
    officeId: string;
    subcategory?: string;
    status: string;
    severity?: string;
    reportedAddress?: string;
    lat: number;
    lng: number;
  }>;
}

export interface DeptReportsRes {
  deptCode: CanonicalDeptCode;
  districtCode: string;
  totalOffices: number;
  activeOffices: number;
  unclaimedBacklog: number;
  openSlaIssues: number;
  closedIssuesCount: number;
  avgResolutionHours: number;
  onTimeSlaPct: number;
  aiVerifiedPct: number;
  slaTrend: Array<{ month: string; slaPct: number }>;
  complianceByAreaType: Array<{ areaType: "Urban" | "Rural" | "Both"; slaPct: number }>;
  leaderboard: Array<{
    officeId: string;
    officeCode: string;
    officeName: string;
    officeHeadName: string;
    closedCount: number;
    avgSlaHours: number;
    compliancePct: number;
  }>;
  bySeverity: Record<string, number>;
  byStatus: Record<string, number>;
  generatedAt: string;
}

export interface IssueReportedEventDetail {
  semanticIssueId: string;
  deptCode: string;
  stateCode: string;
  districtCode: string;
  subcategory: string;
  severity: SeverityLevel;
  status?: V3IssueStatus;
  reportedAddress?: string;
  areaName?: string;
  highwayCode?: string;
  officeId?: string;
  officeIdHint?: string;
  directoryKeyHint?: string;
  geohash5?: string;
  latitude?: number;
  longitude?: number;
  reportedAt?: string;
  aiDeadlineAt?: number;
  slaDeadlineEpoch?: number;
}

export interface IssueRoutingResult {
  semanticIssueId: string;
  outcome: "ROUTED_24X7" | "ROUTED_ACTIVE_OFFICE" | "QUEUED_UNCLAIMED";
  officeId?: string;
  deptCode: CanonicalDeptCode;
  districtCode: string;
  reason: string;
}
