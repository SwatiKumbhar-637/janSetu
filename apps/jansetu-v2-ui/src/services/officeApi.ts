import { v2Request } from "./v2ApiClient";

export interface OfficeDashboardRes {
  office: {
    officeId: string;
    officeName: string;
    deptCode: string;
    departmentName: string;
    state: string;
    district: string;
    areaType: "URBAN" | "RURAL" | "BOTH";
    officeHeadName: string;
  };
  kpis: {
    openReported: number;
    inProgress: number;
    aiClosed30d: number;
    pendingVoteDispute: number;
    slaBreachRisk: number;
  };
  priorityQueue: Array<{
    semanticIssueId: string;
    title?: string;
    category: string;
    villageOrCity?: string;
    executionTrack?: string;
    status: string;
    slaDeadlineAt?: string;
    assignedJeId?: string;
    assignedJeName?: string;
  }>;
  jeWorkload: Array<{
    employeeId: string;
    fullName: string;
    activeIssuesCount: number;
    liveStatus: string;
    trackingEnabled: boolean;
  }>;
  recentAlerts: Array<{
    semanticIssueId: string;
    type: string;
    message: string;
  }>;
}

export interface CreateOfficerPayload {
  fullName: string;
  designation: string;
  employeeId: string;
  role: "FIELD_JE";
  officialEmail: string;
  mobileNumber: string;
  assignedScope: string[];
  trackingEnabled: boolean;
}

export const officeApi = {
  getDashboard: () => v2Request<OfficeDashboardRes>("/v1/office/dashboard"),

  listIssues: (params?: { status?: string; track?: string; jeId?: string; q?: string; page?: number }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set("status", params.status);
    if (params?.track) qs.set("track", params.track);
    if (params?.jeId) qs.set("jeId", params.jeId);
    if (params?.q) qs.set("q", params.q);
    if (params?.page) qs.set("page", String(params.page));
    const qStr = qs.toString();
    return v2Request<{ countsByStatus: Record<string, number>; items: unknown[]; total: number }>(
      `/v1/office/issues${qStr ? `?${qStr}` : ""}`
    );
  },

  getIssueDetail: (semanticIssueId: string) =>
    v2Request<Record<string, unknown>>(`/v1/office/issues/${encodeURIComponent(semanticIssueId)}`),

  acknowledgeIssue: (semanticIssueId: string, note?: string) =>
    v2Request<{ semanticIssueId: string; status: string; acknowledgedAt: string }>(
      `/v1/office/issues/${encodeURIComponent(semanticIssueId)}/acknowledge`,
      { method: "POST", body: JSON.stringify({ note }) }
    ),

  assignIssues: (semanticIssueIds: string[], fieldJeEmployeeId: string) =>
    v2Request<{ assignedCount: number; status: string }>(
      "/v1/office/issues/assign",
      { method: "POST", body: JSON.stringify({ semanticIssueIds, fieldJeEmployeeId }) }
    ),

  transferIssue: (semanticIssueId: string, body: { targetDeptCode: string; targetOfficeId?: string; reason: string }) =>
    v2Request<{ semanticIssueId: string; toOfficeId: string; status: string }>(
      `/v1/office/issues/${encodeURIComponent(semanticIssueId)}/transfer`,
      { method: "POST", body: JSON.stringify(body) }
    ),

  blockDependency: (
    semanticIssueId: string,
    body: { blockingOfficeId: string; blockingDeptCode: string; blockerReason: string }
  ) =>
    v2Request<{ linkedTicketId: string; status: string }>(
      `/v1/office/issues/${encodeURIComponent(semanticIssueId)}/block-dependency`,
      { method: "POST", body: JSON.stringify(body) }
    ),

  unblockDependency: (semanticIssueId: string, body: { linkedTicketId: string; remarks?: string }) =>
    v2Request<{ linkedTicketId: string; parentStatus: string; dependencyStatus: string }>(
      `/v1/office/issues/${encodeURIComponent(semanticIssueId)}/unblock`,
      { method: "POST", body: JSON.stringify(body) }
    ),

  discardOrRejectFlag: (semanticIssueId: string, body: { action: "DISCARD" | "REJECT_FLAG"; remarks: string }) =>
    v2Request<{ semanticIssueId: string; status: string }>(
      `/v1/office/issues/${encodeURIComponent(semanticIssueId)}/discard`,
      { method: "POST", body: JSON.stringify(body) }
    ),

  listOfficers: (params?: { trackingStatus?: string; q?: string }) => {
    const qs = new URLSearchParams();
    if (params?.trackingStatus) qs.set("trackingStatus", params.trackingStatus);
    if (params?.q) qs.set("q", params.q);
    const qStr = qs.toString();
    return v2Request<{ kpis: Record<string, number>; items: unknown[] }>(
      `/v1/office/officers${qStr ? `?${qStr}` : ""}`
    );
  },

  createOfficer: (body: CreateOfficerPayload) =>
    v2Request<{ employeeId: string; officeId: string; status: string; inviteSent: boolean }>(
      "/v1/office/officers",
      { method: "POST", body: JSON.stringify(body) }
    ),

  getOfficerDetail: (employeeId: string) =>
    v2Request<Record<string, unknown>>(`/v1/office/officers/${encodeURIComponent(employeeId)}`),

  updateOfficerStatus: (employeeId: string, status: "ACTIVE" | "PAUSED") =>
    v2Request<{ employeeId: string; status: string }>(
      `/v1/office/officers/${encodeURIComponent(employeeId)}/status`,
      { method: "PATCH", body: JSON.stringify({ status }) }
    ),

  listTransfersAndDependencies: () =>
    v2Request<{
      incoming: unknown[];
      outgoing: unknown[];
      blockedDependencies: unknown[];
      blockingOthers: unknown[];
    }>("/v1/office/transfers"),

  getTerritoryMap: (filter?: string) =>
    v2Request<{
      districtCode?: string;
      districtName?: string;
      districtBounds?: [[number, number], [number, number]];
      districtBoundary?: Array<[number, number]>;
      officeCoveredBounds?: [[number, number], [number, number]];
      villages?: Array<{
        areaId: string;
        areaName: string;
        taluka?: string;
        areaType: string;
        lat: number;
        lng: number;
        isResponsible: boolean;
        openIssuesCount: number;
        unassignedIssuesCount: number;
        slaRiskCount: number;
        assignedJeId?: string;
        assignedJeName?: string;
      }>;
      issues: unknown[];
      liveOfficers: unknown[];
    }>(`/v1/office/territory-map${filter ? `?filter=${encodeURIComponent(filter)}` : ""}`),

  getReports: () => v2Request<Record<string, unknown>>("/v1/office/reports"),

  updateSettings: (body: {
    workingHours: string;
    slaWarningSms: boolean;
    aiRejectEmail: boolean;
    citizenDisputePush: boolean;
    defaultLiveTracking: boolean;
  }) => v2Request<{ updated: boolean }>("/v1/office/settings", { method: "PUT", body: JSON.stringify(body) }),
};
