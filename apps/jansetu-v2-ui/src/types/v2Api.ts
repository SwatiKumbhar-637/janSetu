export interface ApiErrorDetail {
  errorCode: string;
  details?: string;
  fieldErrors?: Record<string, string>;
}

export interface ApiMetadata {
  timestamp: string;
  correlationId: string;
  path: string;
  version: string;
}

export interface ApiEnvelope<T> {
  success: boolean;
  statusCode: number;
  message: string;
  data: T;
  error: ApiErrorDetail | null;
  metadata?: ApiMetadata;
}

export type DeptAreaType = "URBAN" | "RURAL" | "BOTH";
export type DeptOfficeStatus = "VERIFIED" | "PENDING_OTP" | "INVITED" | "ACTIVE" | "INACTIVE";
export type DeptEscalationTier = "4H_UNACK" | "12H_WARNING" | "24H_BREACH" | "UNCLAIMED" | "RESOLVED";

export interface DeptUserSession {
  userId: string;
  fullName: string;
  name?: string;
  email: string;
  role: string;
  deptCode: string;
  deptName?: string;
  districtCode: string;
  districtName?: string;
  stateCode?: string;
  stateName?: string;
  officeId?: string;
  designation?: string;
  aisId?: string;
  phone?: string;
}

export interface SendOtpResponse {
  sessionToken: string;
  email?: string;
  expiresInSec: number;
  maskedEmail?: string;
  demoMode?: boolean;
  demoOtpHint?: string;
}

export interface VerifyOtpResponse {
  accessToken: string;
  refreshToken?: string;
  expiresInSec?: number;
  user: DeptUserSession;
}

export interface DeptNavBadges {
  officesCount: number;
  escalationsCount: number;
  pendingOtpCount?: number;
}

export interface DeptOfficeSummary {
  officeId: string;
  officeCode: string;
  officeName: string;
  deptCode: string;
  districtCode: string;
  stateCode?: string;
  taluka?: string;
  areaType: DeptAreaType;
  categories: string[];
  villagesCount: number;
  villages?: string[];
  officeHeadName: string;
  officeHeadEmail: string;
  officeHeadPhone?: string;
  officeHeadDesignation?: string;
  aisId?: string;
  status: DeptOfficeStatus;
  slaCompliancePct?: number;
  activeIssuesCount?: number;
  escalationsCount?: number;
  is24x7?: boolean;
  lastLoginAt?: string;
  createdAt?: string;
}

export interface DeptEscalationItem {
  id: string;
  semanticIssueId: string;
  title: string;
  category?: string;
  locationLabel?: string;
  officeId?: string;
  officeCode?: string;
  officeName?: string;
  officeHeadName?: string;
  officeHeadEmail?: string;
  tier: DeptEscalationTier;
  severity: "CRITICAL" | "WARNING" | "UNCLAIMED";
  status: string;
  overdueLabel: string;
  ageHours?: number;
  slaTargetHours?: number;
  createdAt?: string;
}

export interface DeptDashboardData {
  kpis: {
    totalOffices: number;
    totalOfficesDelta?: string;
    activeHeads: number;
    pendingVerificationCount: number;
    villagesCovered: number;
    villagesCoverageLabel?: string;
    avgSlaPct: number;
    avgSlaDelta?: string;
    escalatedCount: number;
  };
  areaDistribution: {
    rural: number;
    urban: number;
    both: number;
    total: number;
  };
  onboardingProgress: {
    verifiedCount: number;
    totalCount: number;
    pendingOffice?: {
      officeId: string;
      officeName: string;
      headName: string;
    } | null;
  };
  offices: DeptOfficeSummary[];
  recentEscalations: DeptEscalationItem[];
  badges?: DeptNavBadges;
  districtLabel?: string;
  departmentName?: string;
}

export interface DeptOfficesListData {
  offices: DeptOfficeSummary[];
  counts: {
    all: number;
    verified: number;
    pending: number;
    invited: number;
  };
  stateLabel?: string;
}

export interface DeptDistrictItem {
  stateCode: string;
  stateName: string;
  districtCode: string;
  districtName: string;
}

export interface DeptAreaTaluka {
  talukaCode: string;
  talukaName: string;
  urbanAreas: string[];
  ruralVillages: string[];
}

export interface DeptAreaUnitItem {
  areaId: string;
  areaName: string;
  taluka?: string;
  areaType: "URBAN" | "RURAL" | string;
  unitCode?: string;
  defaultOfficeCode?: string;
  lat?: number;
  lng?: number;
}

export interface DeptIssueCategoryItem {
  issueCode: string;
  issueName: string;
  deptCode: string;
  defaultSlaHours?: number;
  keywords?: string[];
}

export interface DeptAreasResponse {
  stateCode: string;
  districtCode: string;
  districtName?: string;
  talukas: DeptAreaTaluka[];
  areas?: DeptAreaUnitItem[];
  categories: Array<{ id: string; label: string; short: string; defaultSlaHours?: number }>;
}

export interface CreateOfficePayload {
  stateCode: string;
  districtCode: string;
  taluka: string;
  officeCode?: string;
  officeName: string;
  deptCode?: string;
  areaType: DeptAreaType;
  villages: string[];
  categories: string[];
  is24x7: boolean;
  head: {
    fullName: string;
    designation: string;
    aisId: string;
    phone: string;
    email: string;
  };
}

export interface UpdateOfficePayload {
  officeName?: string;
  areaType?: DeptAreaType;
  villages?: string[];
  categories?: string[];
  is24x7?: boolean;
  head?: Partial<{
    fullName: string;
    designation: string;
    aisId: string;
    phone: string;
    email: string;
  }>;
}

export interface DeptOfficeDetailData {
  office: DeptOfficeSummary;
  recentIssues: DeptEscalationItem[];
  stats: {
    assignedVillages: number;
    slaCompliancePct: number;
    activeIssues: number;
    escalations: number;
  };
}

export interface DeptEscalationsData {
  items: DeptEscalationItem[];
  kpis: {
    criticalBreaches: number;
    avgResponseLabel: string;
    targetSlaLabel: string;
    resolved30d: number;
    withinSlaPct: number;
  };
  counts: {
    all: number;
    unack4h: number;
    warning12h: number;
    breach24h: number;
    unclaimed: number;
  };
  availableOffices: Array<{ officeId: string; officeCode: string; officeName: string }>;
}

export interface DeptTerritoryOfficePin {
  officeId: string;
  officeCode: string;
  officeName: string;
  areaType: DeptAreaType;
  headName: string;
  villagesCount: number;
  coveredAreas?: string[];
  categoriesCount: number;
  slaCompliancePct: number;
  lat: number;
  lng: number;
  mapX?: number;
  mapY?: number;
}

export interface DeptTerritoryIssuePin {
  semanticIssueId: string;
  officeId: string;
  subcategory?: string;
  status: string;
  severity?: string;
  reportedAddress?: string;
  lat: number;
  lng: number;
}

export interface DeptTerritoryMapData {
  districtCenter?: { lat: number; lng: number };
  districtBounds?: [[number, number], [number, number]];
  districtBoundary?: Array<[number, number]>;
  districtName?: string;
  offices: DeptTerritoryOfficePin[];
  areas?: DeptAreaUnitItem[];
  issues?: DeptTerritoryIssuePin[];
  coverage: {
    assignedVillages: number;
    totalVillages: number;
    coveragePct: number;
    unassignedVillages: number;
  };
  counts: {
    all: number;
    urban: number;
    rural: number;
    both: number;
  };
  districtLabel?: string;
}

export interface DeptReportsData {
  range: string;
  kpis: {
    avgResolutionHours: number;
    avgResolutionDelta?: string;
    onTimeSlaPct: number;
    onTimeSlaDelta?: string;
    totalClosed: number;
    aiVerifiedPct: number;
    aiVerifiedDelta?: string;
  };
  slaTrend: Array<{
    month: string;
    slaPct: number;
  }>;
  complianceByAreaType: Array<{
    areaType: "Urban" | "Rural" | "Both";
    slaPct: number;
  }>;
  leaderboard: Array<{
    officeId: string;
    officeCode: string;
    officeName: string;
    officeHeadName: string;
    closedCount: number;
    avgSlaHours: number;
    compliancePct: number;
  }>;
}

export interface DeptSettingsData {
  firstName: string;
  lastName: string;
  designation: string;
  aisId: string;
  email: string;
  emailVerified: boolean;
  mobile: string;
  state: string;
  district: string;
  departmentName: string;
  totalOfficesCount: number;
  enforceGovEmail: boolean;
  requireOtpFirstLogin: boolean;
  autoEscalateOverdue24h: boolean;
  socialPolicyEnabled: boolean;
}

// ============================================================================
// Admin Portal Types (A1–A7)
// ============================================================================

export type AdminDepartmentStatus = "ACTIVE" | "PENDING_OTP" | "INVITED" | "INACTIVE";
export type AdminDepartmentAreaType = "URBAN" | "RURAL" | "BOTH";

export interface AdminNavBadges {
  departmentsCount: number;
  officesCount: number;
  aiLive?: boolean;
}

export interface AdminDepartmentSummary {
  deptCode: string;
  deptName: string;
  stateCode?: string;
  stateName?: string;
  districtCode?: string;
  districtName?: string;
  areaType: AdminDepartmentAreaType;
  categories?: string[];
  officesCount: number;
  villagesCount?: number;
  headName: string;
  headEmail: string;
  headPhone?: string;
  headDesignation?: string;
  aisId?: string;
  status: AdminDepartmentStatus;
  slaCompliancePct?: number | null;
  aiResolvedPct?: number | null;
  aiAutoHandledCount?: number;
  openIssuesCount?: number;
  resolvedCount?: number;
  createdAt?: string;
}

export interface AdminDashboardData {
  range: string;
  kpis: {
    totalDepartments: number;
    activeDepartments: number;
    totalOffices: number;
    officesDelta?: string;
    villagesCovered: number;
    districtsCount?: number;
    avgStateSlaPct: number;
    slaStatusLabel?: string;
    aiAutoHandledCount: number;
    aiAutoHandledPct: number;
  };
  departments: AdminDepartmentSummary[];
  aiSummary: {
    proofFlagsCount: number;
    socialEscalationsCount: number;
    autoVerifiedPct: number;
    lastCycleLabel?: string;
    uptimeLabel?: string;
  };
  slaDistribution: Array<{
    deptCode: string;
    deptName: string;
    slaPct: number;
  }>;
  badges?: AdminNavBadges;
  stateLabel?: string;
}

export interface AdminDepartmentsListData {
  departments: AdminDepartmentSummary[];
  counts: {
    all: number;
    active: number;
    pending: number;
  };
  stateLabel?: string;
}

export interface CreateAdminDepartmentPayload {
  stateCode: string;
  districtCode: string;
  deptCode: string;
  deptName: string;
  areaType: AdminDepartmentAreaType;
  categories: string[];
  head: {
    fullName: string;
    designation: string;
    aisId: string;
    phone: string;
    email: string;
  };
}

export interface ReassignDeptHeadPayload {
  stateCode?: string;
  districtCode?: string;
  fullName: string;
  designation?: string;
  aisId?: string;
  phone?: string;
  email: string;
  reason?: string;
}

export interface AdminOfficeSummary {
  officeId: string;
  officeCode: string;
  officeName: string;
  areaType: AdminDepartmentAreaType;
  headName: string;
  headEmail: string;
  villagesCount: number;
  slaCompliancePct?: number | null;
  status: "ACTIVE" | "PENDING_OTP" | "INVITED" | "INACTIVE";
}

export interface AdminDepartmentDetailData {
  department: AdminDepartmentSummary;
  offices: AdminOfficeSummary[];
  stats: {
    officesCount: number;
    villagesCovered: number;
    avgSlaPct: number | null;
    aiHandled30d: number;
  };
  aiActivity: {
    flagsCaught: number;
    socialEscalationsRouted: number;
    autoVerifiedPct: number | null;
  };
}

export type AdminAIActionType =
  | "AI_FLAG"
  | "SOCIAL_ESCALATION"
  | "AUTO_CLOSE"
  | "AUTO_ROUTE";

export interface AdminAIOversightRow {
  id?: string;
  timestamp: string;
  type: AdminAIActionType;
  target: string;
  semanticIssueId?: string;
  officeId?: string;
  confidence: number;
  actionTaken: string;
  status: "COMPLETED" | "ESCALATED_TO_HEAD" | string;
}

export interface AdminAIOversightData {
  kpis: {
    flagsHandled30d: number;
    socialEscalationsRouted: number;
    avgRoutingLabel?: string;
    autoVerifiedPct: number;
    autoVerifiedDelta?: string;
    humanOverridesCount: number;
    humanOverridesPct?: number;
  };
  rows: AdminAIOversightRow[];
  counts?: {
    all: number;
    flags: number;
    social: number;
    autoClose: number;
    autoRoute: number;
  };
  engineVersion?: string;
}

export interface AdminReportSummaryRow {
  deptCode: string;
  deptName: string;
  officesCount: number;
  villagesCount: number;
  openIssues: number;
  resolvedCount: number;
  slaPct: number | null;
  aiAutoHandledPct: number | null;
}

export interface AdminReportsData {
  range: string;
  syncedLabel?: string;
  kpis: {
    totalResolved: number;
    resolvedDelta?: string;
    stateAvgSlaPct: number;
    slaDelta?: string;
    fastestDeptLabel: string;
    aiAutomationPct: number;
    aiAutomatedCount: number;
    manualOverrideCount: number;
  };
  slaByDepartment: Array<{
    deptCode: string;
    label: string;
    value: number;
    highlight?: boolean;
  }>;
  summaryRows: AdminReportSummaryRow[];
}

export interface SocialEscalationKillSwitchState {
  enabled: boolean;
  reason?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface UpdateKillSwitchPayload {
  enabled: boolean;
  reason: string;
}
