import { OfficeEntity } from "./DeptModels";

// ---------------------------------------------------------------------------
// DynamoDB Entity Models (Single-Table JanSetuMasterTable)
// ---------------------------------------------------------------------------

export type DepartmentStatus = "ACTIVE" | "INACTIVE" | "SUSPENDED";
export type OtpStatus = "VERIFIED" | "PENDING" | "RESENT";

export interface DepartmentEntity {
  PK: string; // DEPT#{stateCode}#{districtCode}
  SK: string; // CODE#{deptCode}
  GSI1_PK: "DEPT#ALL";
  GSI1_SK: string; // {stateCode}#{districtCode}#{deptCode}
  entityType: "DEPARTMENT";
  deptCode: string; // e.g. RD, WS, DS, EL, SW, EN (or ^[A-Z0-9_]{2,10}$)
  deptName: string;
  stateCode: string;
  districtCode: string;
  headName: string;
  headDesignation: string;
  headEmail: string;
  headPhone?: string;
  headOfficerId?: string;
  headAisId?: string;
  areaType?: string;
  categories?: string[];
  status: DepartmentStatus;
  otpStatus: OtpStatus;
  otpResentAt?: string;
  socialEscalationPolicy?: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface AiAuditEntity {
  PK: "AUDIT#AI";
  SK: string; // {isoTimestamp}#{semanticIssueId}
  entityType: "AI_AUDIT";
  semanticIssueId: string;
  timestamp: string;
  gate?: string; // GATE_1 | GATE_2 | GATE_3 | REOPEN_GATE_2 | INTAKE
  outcome: string; // e.g. AUTO_VERIFIED | PENDING_CITIZEN_VOTE | INSTANT_REJECT | REOPENED | ROUTED
  deptCode?: string;
  districtCode?: string;
  officeId?: string;
  modelProvider?: string; // e.g. bedrock-nova-lite | gemini-2.0-flash
  sceneMatchScore?: number;
  fixConfidenceScore?: number;
  confidence?: number;
  categoryVisibility?: string;
  reason?: string;
  latencyMs?: number;
}

export interface KillSwitchEntity {
  PK: "CONFIG#GLOBAL";
  SK: "SOCIAL_KILL_SWITCH";
  entityType: "GLOBAL_CONFIG";
  enabled: boolean;
  reason: string;
  updatedBy: string;
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// API Request Models (POJO.req)
// ---------------------------------------------------------------------------

export interface CreateDepartmentReq {
  deptCode: string;
  deptName?: string;
  stateCode?: string;
  districtCode: string;
  headName: string;
  headDesignation?: string;
  headEmail: string;
  headPhone?: string;
  socialEscalationPolicy?: boolean;
  areaType?: string;
  categories?: string[];
  headAisId?: string;
}

export interface ResendDepartmentOtpReq {
  stateCode?: string;
  districtCode?: string;
}

export interface ReassignDepartmentHeadReq {
  stateCode?: string;
  districtCode: string;
  headName: string;
  headDesignation?: string;
  headEmail: string;
  headPhone?: string;
  headAisId?: string;
  reason?: string;
}

export interface UpdateKillSwitchReq {
  enabled: boolean;
  reason?: string;
}

// ---------------------------------------------------------------------------
// DTOs & Response Models (DTO -> POJO.res)
// ---------------------------------------------------------------------------

export interface DepartmentDto {
  deptCode: string;
  deptName: string;
  stateCode: string;
  districtCode: string;
  headName: string;
  headDesignation: string;
  headEmail: string;
  headPhone?: string;
  headAisId?: string;
  areaType?: string;
  categories?: string[];
  officesCount?: number;
  villagesCount?: number;
  status: DepartmentStatus;
  otpStatus: OtpStatus;
  otpResentAt?: string;
  socialEscalationPolicy: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DepartmentOfficeSummaryDto {
  officeId: string;
  officeCode: string;
  name: string;
  headName: string;
  headEmail: string;
  officeType: string;
  is24x7: boolean;
  status: "ACTIVE" | "INACTIVE";
  otpStatus: OtpStatus;
}

export interface DepartmentDetailRes {
  department: DepartmentDto;
  offices: DepartmentOfficeSummaryDto[];
  officeCount: number;
  activeOfficeCount: number;
}

export interface AiAuditItemDto {
  semanticIssueId: string;
  timestamp: string;
  gate?: string;
  outcome: string;
  deptCode?: string;
  districtCode?: string;
  officeId?: string;
  modelProvider?: string;
  sceneMatchScore?: number;
  fixConfidenceScore?: number;
  confidence?: number;
  categoryVisibility?: string;
  reason?: string;
  latencyMs?: number;
}

export interface AiOversightRes {
  items: AiAuditItemDto[];
  total: number;
  byOutcome: Record<string, number>;
  filters: {
    outcome?: string;
    q?: string;
  };
  generatedAt: string;
}

export interface KillSwitchRes {
  enabled: boolean;
  reason: string;
  updatedBy: string;
  updatedAt: string;
}

export interface AdminDashboardRes {
  range: string;
  totalDepartments: number;
  activeDepartments: number;
  totalOffices?: number;
  villagesCovered?: number;
  fraudQueueCount: number;
  aiAuditCount: number;
  pendingSlaCount: number;
  killSwitchEnabled: boolean;
  aiOutcomeBreakdown: Record<string, number>;
  departmentsByDistrict: Record<string, number>;
  departments?: DepartmentDto[];
  generatedAt: string;
}

export interface AdminReportsRes {
  range: string;
  totalDepartments: number;
  activeDepartments: number;
  inactiveDepartments: number;
  fraudQueueCount: number;
  pendingSlaCount: number;
  totalAiAudits: number;
  stateAvgSlaPct: number;
  aiOutcomes: Record<string, number>;
  slaByDepartment: Array<{
    deptCode: string;
    label: string;
    value: number;
    highlight?: boolean;
  }>;
  departmentBreakdown: Array<{
    deptCode: string;
    deptName: string;
    stateCode: string;
    districtCode: string;
    status: DepartmentStatus;
    otpStatus: OtpStatus;
    officeCount: number;
    activeOfficeCount: number;
    slaPct: number | null;
  }>;
  killSwitch: KillSwitchRes;
  generatedAt: string;
}

export type DepartmentOfficeEntity = OfficeEntity;
