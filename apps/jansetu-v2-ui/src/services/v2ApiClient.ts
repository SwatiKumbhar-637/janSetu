import type {
  AdminAIOversightData,
  AdminAIOversightRow,
  AdminAIActionType,
  AdminDashboardData,
  AdminDepartmentAreaType,
  AdminDepartmentDetailData,
  AdminDepartmentStatus,
  AdminDepartmentSummary,
  AdminDepartmentsListData,
  AdminNavBadges,
  AdminOfficeSummary,
  AdminReportsData,
  ApiEnvelope,
  CreateAdminDepartmentPayload,
  CreateOfficePayload,
  DeptAreaTaluka,
  DeptAreaType,
  DeptAreaUnitItem,
  DeptAreasResponse,
  DeptDashboardData,
  DeptDistrictItem,
  DeptEscalationItem,
  DeptEscalationTier,
  DeptEscalationsData,
  DeptIssueCategoryItem,
  DeptOfficeDetailData,
  DeptOfficeStatus,
  DeptOfficeSummary,
  DeptOfficesListData,
  DeptReportsData,
  DeptSettingsData,
  DeptTerritoryMapData,
  DeptUserSession,
  ReassignDeptHeadPayload,
  SendOtpResponse,
  SocialEscalationKillSwitchState,
  UpdateKillSwitchPayload,
  UpdateOfficePayload,
  VerifyOtpResponse,
} from "../types/v2Api";

const TOKEN_STORAGE_KEY = "jansetu_v2_token";
const USER_STORAGE_KEY = "jansetu_v2_user";
const BADGES_STORAGE_KEY = "jansetu_v2_dept_badges";
const ADMIN_BADGES_STORAGE_KEY = "jansetu_v2_admin_badges";

export const ALLOWED_GOV_EMAIL_DOMAINS = ["gov.in", "nic.in", "nhai.org"];

export class V2ApiError extends Error {
  statusCode: number;
  errorCode: string;
  details?: string;
  fieldErrors?: Record<string, string>;

  constructor(
    message: string,
    statusCode: number,
    errorCode = "REQUEST_FAILED",
    details?: string,
    fieldErrors?: Record<string, string>
  ) {
    super(message);
    this.name = "V2ApiError";
    this.statusCode = statusCode;
    this.errorCode = errorCode;
    this.details = details;
    this.fieldErrors = fieldErrors;
  }
}

export function isAllowedGovEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  const parts = normalized.split("@");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return false;
  const domain = parts[1];
  return ALLOWED_GOV_EMAIL_DOMAINS.some(
    (allowed) => domain === allowed || domain.endsWith(`.${allowed}`)
  );
}

export function getInitials(name?: string): string {
  if (!name || !name.trim()) return "DH";
  const tokens = name.trim().split(/\s+/);
  if (tokens.length === 1) return tokens[0].slice(0, 2).toUpperCase();
  return `${tokens[0][0]}${tokens[tokens.length - 1][0]}`.toUpperCase();
}

export function downloadCsvFile(filename: string, headers: string[], rows: Array<Array<string | number>>): void {
  const escapeCell = (value: string | number): string => {
    const str = String(value ?? "");
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csvContent = [
    headers.map(escapeCell).join(","),
    ...rows.map((row) => row.map(escapeCell).join(",")),
  ].join("\r\n");

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function generateCorrelationId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `corr-${crypto.randomUUID()}`;
  }
  return `corr-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export type PortalSessionRole = "ADMIN" | "DEPT_HEAD" | "OFFICE_HEAD" | "FIELD_JE";

function resolveRoleFromLocation(): PortalSessionRole | null {
  if (typeof window === "undefined") return null;
  const p = window.location.pathname.toLowerCase();
  if (p.includes("/admin")) return "ADMIN";
  if (p.includes("/dept")) return "DEPT_HEAD";
  if (p.includes("/office")) return "OFFICE_HEAD";
  if (p.includes("/je")) return "FIELD_JE";
  return null;
}

function resolveRoleFromApiPath(apiPathOrRole?: string): PortalSessionRole | null {
  if (!apiPathOrRole) return resolveRoleFromLocation();
  if (
    apiPathOrRole === "ADMIN" ||
    apiPathOrRole === "DEPT_HEAD" ||
    apiPathOrRole === "OFFICE_HEAD" ||
    apiPathOrRole === "FIELD_JE"
  ) {
    return apiPathOrRole;
  }
  if (apiPathOrRole.startsWith("/v1/admin")) return "ADMIN";
  if (
    apiPathOrRole.startsWith("/v1/dept/districts") ||
    apiPathOrRole.startsWith("/v1/dept/issue-categories")
  ) {
    return resolveRoleFromLocation() ?? "DEPT_HEAD";
  }
  if (apiPathOrRole.startsWith("/v1/dept")) return "DEPT_HEAD";
  if (apiPathOrRole.startsWith("/v1/office")) return "OFFICE_HEAD";
  if (apiPathOrRole.startsWith("/v1/je")) return "FIELD_JE";
  return resolveRoleFromLocation();
}

function tokenKeyForRole(role: PortalSessionRole | null): string {
  return role ? `${TOKEN_STORAGE_KEY}_${role}` : TOKEN_STORAGE_KEY;
}

function userKeyForRole(role: PortalSessionRole | null): string {
  return role ? `${USER_STORAGE_KEY}_${role}` : USER_STORAGE_KEY;
}

export function getStoredToken(apiPathOrRole?: string): string | null {
  const key = tokenKeyForRole(resolveRoleFromApiPath(apiPathOrRole));
  return window.localStorage.getItem(key) || window.sessionStorage.getItem(key);
}

export function getStoredUser(roleOverride?: PortalSessionRole): DeptUserSession | null {
  const key = userKeyForRole(roleOverride ?? resolveRoleFromLocation());
  const raw = window.localStorage.getItem(key) || window.sessionStorage.getItem(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as DeptUserSession;
  } catch {
    return null;
  }
}

export function saveAuthSession(
  token: string,
  user: DeptUserSession,
  rememberDevice: boolean
): void {
  const role = resolveRoleFromApiPath(user.role);
  clearAuthSession(role ?? undefined);
  const target = rememberDevice ? window.localStorage : window.sessionStorage;
  target.setItem(tokenKeyForRole(role), token);
  target.setItem(userKeyForRole(role), JSON.stringify(user));
}

export function clearAuthSession(roleOverride?: PortalSessionRole): void {
  const role = roleOverride ?? resolveRoleFromLocation();
  const tKey = tokenKeyForRole(role);
  const uKey = userKeyForRole(role);
  window.localStorage.removeItem(tKey);
  window.localStorage.removeItem(uKey);
  window.sessionStorage.removeItem(tKey);
  window.sessionStorage.removeItem(uKey);
  if (!role || role === "DEPT_HEAD") {
    window.sessionStorage.removeItem(BADGES_STORAGE_KEY);
  }
  if (!role || role === "ADMIN") {
    window.sessionStorage.removeItem(ADMIN_BADGES_STORAGE_KEY);
  }
}

export function saveAdminBadges(badges: AdminNavBadges): void {
  try {
    window.sessionStorage.setItem(ADMIN_BADGES_STORAGE_KEY, JSON.stringify(badges));
  } catch {
    // Ignore storage quota errors
  }
}

export function getStoredAdminBadges(): AdminNavBadges | null {
  try {
    const raw = window.sessionStorage.getItem(ADMIN_BADGES_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as AdminNavBadges) : null;
  } catch {
    return null;
  }
}

export function saveDeptBadges(badges: { officesCount: number; escalationsCount: number }): void {
  try {
    window.sessionStorage.setItem(BADGES_STORAGE_KEY, JSON.stringify(badges));
  } catch {
    // Ignore storage quota errors
  }
}

export function getStoredDeptBadges(): { officesCount?: number; escalationsCount?: number } | null {
  try {
    const raw = window.sessionStorage.getItem(BADGES_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as { officesCount?: number; escalationsCount?: number }) : null;
  } catch {
    return null;
  }
}

const API_BASE_URL = (
  ((import.meta as unknown as { env?: Record<string, string | undefined> }).env
    ?.VITE_API_BASE_URL as string | undefined) || ""
).replace(/\/+$/, "");

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  skipAuthRedirect?: boolean;
  signal?: AbortSignal;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, skipAuthRedirect = false, signal } = options;
  const token = getStoredToken(path);
  const headers: Record<string, string> = {
    Accept: "application/json",
    "X-Correlation-ID": generateCorrelationId(),
  };

  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    throw new V2ApiError(
      err instanceof Error ? err.message : "Network error. Please check connectivity.",
      0,
      "NETWORK_ERROR"
    );
  }

  if (response.status === 401 && !skipAuthRedirect) {
    clearAuthSession(resolveRoleFromApiPath(path) ?? undefined);
    const currentPath = window.location.pathname;
    const loginPath = currentPath.startsWith("/ops") ? "/ops/login" : "/login";
    if (currentPath !== loginPath) {
      window.location.assign(loginPath);
    }
    throw new V2ApiError("Session expired. Please sign in again.", 401, "UNAUTHORIZED");
  }

  let payload: ApiEnvelope<T> | null = null;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    try {
      payload = (await response.json()) as ApiEnvelope<T>;
    } catch {
      payload = null;
    }
  }

  if (!response.ok || (payload && payload.success === false)) {
    const status = payload?.statusCode || response.status;
    const errorCode = payload?.error?.errorCode || `HTTP_${status}`;
    const message =
      payload?.error?.details ||
      payload?.message ||
      `Request failed with status ${status}`;
    throw new V2ApiError(message, status, errorCode, payload?.error?.details, payload?.error?.fieldErrors);
  }

  if (!payload) {
    throw new V2ApiError(
      "Unexpected empty response from server.",
      response.status,
      "INVALID_RESPONSE"
    );
  }

  return payload.data;
}

const CANONICAL_CATEGORIES = [
  { id: "RD", label: "Roads & Bridges", short: "Roads" },
  { id: "WS", label: "Water Supply", short: "Water" },
  { id: "DS", label: "Stormwater & Drainage", short: "Drainage" },
  { id: "EL", label: "Streetlight & Electrical", short: "Streetlights" },
  { id: "SW", label: "Solid Waste", short: "Waste" },
  { id: "EN", label: "Encroachment & Public Spaces", short: "Encroachment" },
];

const DEPT_DISPLAY_NAMES: Record<string, string> = {
  RD: "Roads & Bridges Department",
  WS: "Water Supply Department",
  DS: "Stormwater & Drainage Department",
  EL: "Streetlight & Electrical Department",
  SW: "Solid Waste Management Department",
  EN: "Encroachment & Public Spaces",
  HL: "Public Health & Sanitation Department",
  ED: "School Infrastructure Department",
  GT: "Gardens & Trees Department",
  PT: "Public Transport Infrastructure Department",
  AN: "Animal Control Department",
  FR: "Fire Safety Department",
  PC: "Pollution Control Department",
  IR: "Irrigation Department",
  RT: "Rural Infrastructure Department",
};

const DISTRICT_DISPLAY_NAMES: Record<string, string> = {
  SAN: "Sangli District",
  MUS: "Mumbai Suburban District",
  MUC: "Mumbai City District",
  SAT: "Satara District",
  KOL: "Kolhapur District",
  PUN: "Pune District",
};

export function getDeptDisplayName(code?: string): string {
  const c = (code || "").trim().toUpperCase();
  return DEPT_DISPLAY_NAMES[c] || (c ? `${c} Department` : "Department");
}

export function getDistrictDisplayName(code?: string): string {
  const c = (code || "").trim().toUpperCase();
  return DISTRICT_DISPLAY_NAMES[c] || c;
}

function mapAreaType(raw?: string): DeptAreaType {
  const upper = (raw || "").toUpperCase();
  if (upper === "URBAN" || upper === "WARD") return "URBAN";
  if (upper === "RURAL" || upper === "BLOCK") return "RURAL";
  return "BOTH";
}

function mapOfficeStatus(status?: string, otpStatus?: string): DeptOfficeStatus {
  const upperOtp = (otpStatus || "").toUpperCase();
  const upperStatus = (status || "").toUpperCase();
  if (upperOtp === "PENDING") return "PENDING_OTP";
  if (upperOtp === "RESENT") return "INVITED";
  if (upperOtp === "VERIFIED") return "VERIFIED";
  if (upperStatus === "INACTIVE") return "INACTIVE";
  return "ACTIVE";
}

function mapOfficeDto(raw: Record<string, unknown>): DeptOfficeSummary {
  const coveredAreas = Array.isArray(raw.coveredAreas)
    ? (raw.coveredAreas as string[])
    : Array.isArray(raw.villages)
    ? (raw.villages as string[])
    : [];
  const categories = Array.isArray(raw.categories)
    ? (raw.categories as string[])
    : raw.deptCode
    ? [String(raw.deptCode)]
    : [];
  return {
    officeId: String(raw.officeId || ""),
    officeCode: String(raw.officeCode || ""),
    officeName: String(raw.officeName || raw.name || ""),
    deptCode: String(raw.deptCode || ""),
    districtCode: String(raw.districtCode || ""),
    stateCode: raw.stateCode ? String(raw.stateCode) : undefined,
    taluka: raw.taluka ? String(raw.taluka) : undefined,
    areaType: mapAreaType(String(raw.areaType || raw.officeType || "BOTH")),
    categories,
    villagesCount: typeof raw.villagesCount === "number" ? raw.villagesCount : coveredAreas.length,
    villages: coveredAreas,
    officeHeadName: String(raw.officeHeadName || raw.headName || ""),
    officeHeadEmail: String(raw.officeHeadEmail || raw.headEmail || ""),
    officeHeadPhone: raw.officeHeadPhone
      ? String(raw.officeHeadPhone)
      : raw.headPhone
      ? String(raw.headPhone)
      : undefined,
    officeHeadDesignation: raw.officeHeadDesignation
      ? String(raw.officeHeadDesignation)
      : raw.headDesignation
      ? String(raw.headDesignation)
      : undefined,
    aisId: raw.aisId
      ? String(raw.aisId)
      : raw.headAisId
      ? String(raw.headAisId)
      : undefined,
    status: mapOfficeStatus(
      raw.status ? String(raw.status) : undefined,
      raw.otpStatus ? String(raw.otpStatus) : undefined
    ),
    slaCompliancePct: typeof raw.slaCompliancePct === "number" ? raw.slaCompliancePct : undefined,
    activeIssuesCount: typeof raw.activeIssuesCount === "number" ? raw.activeIssuesCount : undefined,
    escalationsCount: typeof raw.escalationsCount === "number" ? raw.escalationsCount : undefined,
    is24x7: Boolean(raw.is24x7),
    lastLoginAt: raw.lastLoginAt ? String(raw.lastLoginAt) : undefined,
    createdAt: raw.createdAt ? String(raw.createdAt) : undefined,
  };
}

function mapEscalationTier(rawLevel?: string): DeptEscalationTier {
  switch ((rawLevel || "").toUpperCase()) {
    case "UNACK_4H":
    case "4H_UNACK":
      return "4H_UNACK";
    case "WARNING_12H":
    case "12H_WARNING":
      return "12H_WARNING";
    case "BREACH_24H":
    case "24H_BREACH":
      return "24H_BREACH";
    case "UNCLAIMED":
      return "UNCLAIMED";
    default:
      return "4H_UNACK";
  }
}

export const v2ApiClient = {
  auth: {
    sendDeptOtp: (email: string, portal: "DEPT" | "ADMIN" = "DEPT") =>
      request<SendOtpResponse>("/v1/auth/dept/send-otp", {
        method: "POST",
        body: { email: email.trim().toLowerCase(), portal },
        skipAuthRedirect: true,
      }),

    verifyDeptOtp: async (email: string, otp: string, sessionToken: string) => {
      const res = await request<VerifyOtpResponse>("/v1/auth/dept/verify-otp", {
        method: "POST",
        body: {
          email: email.trim().toLowerCase(),
          otp: otp.trim(),
          sessionToken: sessionToken.trim(),
        },
        skipAuthRedirect: true,
      });
      const user = res.user;
      return {
        ...res,
        user: {
          ...user,
          fullName: user.fullName || user.name || email.trim().split("@")[0],
        },
      };
    },

    loginJe: async (identifier: string, pinOrOtp: string) => {
      const res = await request<VerifyOtpResponse>("/v1/auth/je/login", {
        method: "POST",
        body: {
          identifier: identifier.trim(),
          pinOrOtp: pinOrOtp.trim(),
          authType: "PIN",
          trackingEnabled: true,
        },
        skipAuthRedirect: true,
      });
      const user = res.user;
      return {
        ...res,
        user: {
          ...user,
          fullName: user?.fullName || user?.name || identifier.trim(),
        },
      };
    },
  },

  dept: {
    getDashboard: async (range = "30d", signal?: AbortSignal): Promise<DeptDashboardData> => {
      const raw = await request<Record<string, unknown>>(
        `/v1/dept/dashboard?range=${encodeURIComponent(range)}`,
        { signal }
      );
      if (raw && raw.kpis && raw.areaDistribution && raw.onboardingProgress) {
        return raw as unknown as DeptDashboardData;
      }

      const [officesRes, escalationsRes] = await Promise.all([
        v2ApiClient.dept.getOffices({}, signal),
        v2ApiClient.dept.getEscalations({}, signal),
      ]);
      const offices = officesRes.offices;
      const rural = offices.filter((o) => o.areaType === "RURAL").length;
      const urban = offices.filter((o) => o.areaType === "URBAN").length;
      const both = offices.filter((o) => o.areaType === "BOTH").length;
      const verifiedCount = offices.filter(
        (o) => o.status === "VERIFIED" || o.status === "ACTIVE"
      ).length;
      const pendingOffice =
        offices.find((o) => o.status === "PENDING_OTP" || o.status === "INVITED") || null;
      const villagesCovered = offices.reduce((sum, o) => sum + (o.villagesCount || 0), 0);
      const escCounts = (raw.escalationCounts || {}) as {
        unack4h?: number;
        warning12h?: number;
        breach24h?: number;
      };
      const totalEscalated =
        (escCounts.unack4h || 0) + (escCounts.warning12h || 0) + (escCounts.breach24h || 0) ||
        escalationsRes.counts.all;
      const pendingSla = Number(raw.pendingSlaCount || 0);
      const avgSlaPct =
        pendingSla > 0 ? Math.max(0, Math.min(100, ((pendingSla - (escCounts.breach24h || 0)) / pendingSla) * 100)) : 100;

      return {
        kpis: {
          totalOffices: Number(raw.activeOfficesCount ?? offices.length),
          activeHeads: verifiedCount,
          pendingVerificationCount: Math.max(0, offices.length - verifiedCount),
          villagesCovered,
          avgSlaPct,
          escalatedCount: totalEscalated,
        },
        areaDistribution: { rural, urban, both, total: offices.length },
        onboardingProgress: {
          verifiedCount,
          totalCount: offices.length,
          pendingOffice: pendingOffice
            ? {
                officeId: pendingOffice.officeId,
                officeName: pendingOffice.officeName,
                headName: pendingOffice.officeHeadName,
              }
            : null,
        },
        offices,
        recentEscalations: escalationsRes.items.slice(0, 5),
        badges: {
          officesCount: offices.length,
          escalationsCount: escalationsRes.counts.all,
        },
        districtLabel: raw.districtCode
          ? getDistrictDisplayName(String(raw.districtCode))
          : undefined,
        departmentName: raw.deptCode ? getDeptDisplayName(String(raw.deptCode)) : undefined,
      };
    },

    getOffices: async (
      params: { status?: string; areaType?: string; q?: string } = {},
      signal?: AbortSignal
    ): Promise<DeptOfficesListData> => {
      const qs = new URLSearchParams();
      if (params.status && params.status !== "all") qs.set("status", params.status);
      if (params.areaType && params.areaType !== "all") qs.set("areaType", params.areaType);
      if (params.q?.trim()) qs.set("q", params.q.trim());
      const query = qs.toString();
      const raw = await request<Record<string, unknown> | Array<Record<string, unknown>>>(
        `/v1/dept/offices${query ? `?${query}` : ""}`,
        { signal }
      );

      if (!Array.isArray(raw) && raw && Array.isArray(raw.offices) && raw.counts) {
        return raw as unknown as DeptOfficesListData;
      }

      const rawList = Array.isArray(raw) ? raw : [];
      const allMapped = rawList.map(mapOfficeDto);
      const q = (params.q || "").trim().toLowerCase();
      const filtered = allMapped.filter((o) => {
        if (params.status && params.status !== "all") {
          if (params.status === "VERIFIED" && o.status !== "VERIFIED" && o.status !== "ACTIVE") {
            return false;
          }
          if (params.status === "PENDING_OTP" && o.status !== "PENDING_OTP") return false;
          if (params.status === "INVITED" && o.status !== "INVITED") return false;
        }
        if (params.areaType && params.areaType !== "all" && o.areaType !== params.areaType) {
          return false;
        }
        if (
          q &&
          !`${o.officeId} ${o.officeName} ${o.officeHeadName} ${o.officeHeadEmail}`
            .toLowerCase()
            .includes(q)
        ) {
          return false;
        }
        return true;
      });

      return {
        offices: filtered,
        counts: {
          all: allMapped.length,
          verified: allMapped.filter((o) => o.status === "VERIFIED" || o.status === "ACTIVE").length,
          pending: allMapped.filter((o) => o.status === "PENDING_OTP").length,
          invited: allMapped.filter((o) => o.status === "INVITED").length,
        },
        stateLabel: allMapped[0]?.stateCode,
      };
    },

    getOfficeById: async (officeId: string, signal?: AbortSignal): Promise<DeptOfficeDetailData> => {
      const raw = await request<Record<string, unknown>>(
        `/v1/dept/offices/${encodeURIComponent(officeId)}`,
        { signal }
      );
      if (raw && raw.office && raw.stats && Array.isArray(raw.recentIssues)) {
        return raw as unknown as DeptOfficeDetailData;
      }
      const office = mapOfficeDto(((raw.office || raw) as Record<string, unknown>) || {});
      const issueCount = Number(raw.issueCount || 0);
      const rawRecent = Array.isArray(raw.recentIssues)
        ? (raw.recentIssues as Array<Record<string, unknown>>)
        : [];
      const nowSec = Math.floor(Date.now() / 1000);
      const recentIssues: DeptEscalationItem[] = rawRecent.map((e) => {
        const deadline = Number(e.slaDeadlineEpoch || 0);
        const diffHrs = deadline > 0 ? Math.round((nowSec - deadline) / 3600) : 0;
        const level = String(e.escalationLevel || "");
        return {
          id: String(e.semanticIssueId || e.id || ""),
          semanticIssueId: String(e.semanticIssueId || ""),
          title: String(e.subcategory || e.title || "Reported Issue"),
          category: e.subcategory ? String(e.subcategory) : undefined,
          locationLabel: e.reportedAddress
            ? String(e.reportedAddress)
            : e.areaName
            ? String(e.areaName)
            : office.officeName,
          officeId: office.officeId,
          officeCode: office.officeCode,
          officeName: office.officeName,
          tier: mapEscalationTier(level),
          severity: level === "BREACH_24H" ? "CRITICAL" : "WARNING",
          status: String(e.status || "REPORTED"),
          createdAt: e.createdAt ? String(e.createdAt) : undefined,
          overdueLabel:
            diffHrs > 0
              ? `${diffHrs}h overdue`
              : deadline > 0
                ? `${Math.max(1, Math.abs(diffHrs))}h left`
                : "Monitoring",
        };
      });
      return {
        office,
        recentIssues,
        stats: {
          assignedVillages: office.villagesCount,
          slaCompliancePct:
            typeof raw.slaCompliancePct === "number"
              ? raw.slaCompliancePct
              : office.slaCompliancePct ?? 0,
          activeIssues: issueCount,
          escalations: recentIssues.filter((i) => i.severity === "CRITICAL").length || (office.escalationsCount ?? 0),
        },
      };
    },

    createOffice: (payload: CreateOfficePayload) => {
      const cleanCode = (payload.officeCode || "").trim().toUpperCase();
      const body = {
        ...(cleanCode ? { officeCode: cleanCode } : {}),
        name: payload.officeName.trim(),
        deptCode: payload.deptCode,
        stateCode: payload.stateCode,
        districtCode: payload.districtCode,
        taluka: payload.taluka?.trim() || undefined,
        categories: payload.categories,
        headName: payload.head.fullName.trim(),
        headDesignation: payload.head.designation.trim() || "Office Head",
        headEmail: payload.head.email.trim().toLowerCase(),
        headPhone: payload.head.phone.trim() || undefined,
        headAisId: payload.head.aisId.trim() || undefined,
        officeType: payload.is24x7 ? "DISASTER_SQUAD_24X7" : payload.areaType,
        is24x7: payload.is24x7,
        coveredAreas: payload.villages,
      };
      return request<{ officeId: string; officeCode: string; status: string }>("/v1/dept/offices", {
        method: "POST",
        body,
      });
    },

    updateOffice: async (
      officeId: string,
      payload: UpdateOfficePayload
    ): Promise<DeptOfficeDetailData> => {
      const body = {
        ...(payload.officeName !== undefined ? { name: payload.officeName } : {}),
        ...(payload.areaType !== undefined || payload.is24x7 !== undefined
          ? {
              officeType: payload.is24x7 ? "DISASTER_SQUAD_24X7" : payload.areaType,
              ...(payload.is24x7 !== undefined ? { is24x7: payload.is24x7 } : {}),
            }
          : {}),
        ...(payload.villages !== undefined ? { coveredAreas: payload.villages } : {}),
        ...(payload.categories !== undefined ? { categories: payload.categories } : {}),
        ...(payload.head?.fullName !== undefined ? { headName: payload.head.fullName } : {}),
        ...(payload.head?.designation !== undefined
          ? { headDesignation: payload.head.designation }
          : {}),
        ...(payload.head?.aisId !== undefined ? { headAisId: payload.head.aisId } : {}),
        ...(payload.head?.email !== undefined ? { headEmail: payload.head.email } : {}),
        ...(payload.head?.phone !== undefined ? { headPhone: payload.head.phone } : {}),
      };
      const raw = await request<Record<string, unknown>>(
        `/v1/dept/offices/${encodeURIComponent(officeId)}`,
        {
          method: "PUT",
          body,
        }
      );
      if (raw && raw.office && raw.stats && Array.isArray(raw.recentIssues)) {
        return raw as unknown as DeptOfficeDetailData;
      }
      return v2ApiClient.dept.getOfficeById(officeId);
    },

    resendOfficeOtp: async (officeId: string) => {
      const raw = await request<Record<string, unknown>>(
        `/v1/dept/offices/${encodeURIComponent(officeId)}/resend-otp`,
        { method: "POST" }
      );
      return {
        sent: true,
        email: raw.headEmail ? String(raw.headEmail) : raw.email ? String(raw.email) : undefined,
        expiresInSec: typeof raw.expiresInSec === "number" ? raw.expiresInSec : 300,
      };
    },

    getDistricts: async (
      stateCode?: string,
      signal?: AbortSignal
    ): Promise<{ districts: DeptDistrictItem[] }> => {
      const query = stateCode ? `?stateCode=${encodeURIComponent(stateCode)}` : "";
      const raw = await request<{ districts?: DeptDistrictItem[] } | Array<Record<string, unknown>>>(
        `/v1/dept/districts${query}`,
        { signal }
      );
      if (!Array.isArray(raw) && Array.isArray(raw?.districts)) {
        return { districts: raw.districts };
      }
      const list = Array.isArray(raw) ? raw : [];
      return {
        districts: list.map((d) => ({
          stateCode: String(d.stateCode || "MH"),
          stateName: String(d.stateName || (d.stateCode === "MH" ? "Maharashtra" : d.stateCode || "")),
          districtCode: String(d.districtCode || ""),
          districtName: String(d.districtName || d.districtCode || ""),
        })),
      };
    },

    getAreas: async (
      stateCode: string,
      districtCode: string,
      signal?: AbortSignal
    ): Promise<DeptAreasResponse> => {
      const raw = await request<DeptAreasResponse | Array<Record<string, unknown>>>(
        `/v1/dept/areas?stateCode=${encodeURIComponent(stateCode)}&districtCode=${encodeURIComponent(
          districtCode
        )}`,
        { signal }
      );
      if (!Array.isArray(raw) && Array.isArray(raw?.talukas)) {
        return raw;
      }
      const list = Array.isArray(raw) ? raw : [];
      const byTaluka = new Map<string, DeptAreaTaluka>();
      const areas: DeptAreaUnitItem[] = [];
      for (const item of list) {
        const talukaName = String(item.taluka || item.areaName || districtCode);
        const talukaCode = talukaName.toUpperCase().replace(/[^A-Z0-9]+/g, "_");
        if (!byTaluka.has(talukaCode)) {
          byTaluka.set(talukaCode, {
            talukaCode,
            talukaName,
            urbanAreas: [],
            ruralVillages: [],
          });
        }
        const entry = byTaluka.get(talukaCode)!;
        const name = String(item.areaName || "");
        const areaType = String(item.areaType || "URBAN").toUpperCase();
        areas.push({
          areaId: String(item.areaId || name),
          areaName: name,
          taluka: talukaName,
          areaType,
          unitCode: item.unitCode ? String(item.unitCode) : undefined,
          defaultOfficeCode: item.defaultOfficeCode ? String(item.defaultOfficeCode) : undefined,
          lat: typeof item.lat === "number" ? item.lat : undefined,
          lng: typeof item.lng === "number" ? item.lng : undefined,
        });
        if (name) {
          if (areaType === "RURAL" || areaType === "BLOCK") {
            entry.ruralVillages.push(name);
          } else {
            entry.urbanAreas.push(name);
          }
        }
      }
      return {
        stateCode,
        districtCode,
        talukas: Array.from(byTaluka.values()),
        areas,
        categories: CANONICAL_CATEGORIES,
      };
    },

    getIssueCategories: async (
      deptCode?: string,
      signal?: AbortSignal
    ): Promise<DeptIssueCategoryItem[]> => {
      const qs = deptCode ? `?deptCode=${encodeURIComponent(deptCode)}` : "";
      const raw = await request<Array<Record<string, unknown>>>(
        `/v1/dept/issue-categories${qs}`,
        { signal }
      );
      const list = Array.isArray(raw) ? raw : [];
      return list.map((item) => {
        const code = String(item.issueCode || item.subcategory || "")
          .toUpperCase()
          .replace(/[^A-Z0-9]+/g, "_");
        return {
          issueCode: code,
          issueName: String(item.issueName || item.subcategory || code),
          deptCode: String(item.deptCode || deptCode || ""),
          defaultSlaHours:
            typeof item.defaultSlaHours === "number" ? item.defaultSlaHours : undefined,
          keywords: Array.isArray(item.keywords) ? (item.keywords as string[]) : [],
        };
      });
    },

    getEscalations: async (
      params: { tier?: string; q?: string } = {},
      signal?: AbortSignal
    ): Promise<DeptEscalationsData> => {
      const qs = new URLSearchParams();
      if (params.tier && params.tier !== "ALL") qs.set("tier", params.tier);
      if (params.q?.trim()) qs.set("q", params.q.trim());
      const query = qs.toString();
      const raw = await request<Record<string, unknown>>(
        `/v1/dept/escalations${query ? `?${query}` : ""}`,
        { signal }
      );
      if (raw && Array.isArray(raw.items) && raw.kpis && raw.counts) {
        return raw as unknown as DeptEscalationsData;
      }

      const escList = Array.isArray(raw.escalations)
        ? (raw.escalations as Array<Record<string, unknown>>)
        : [];
      const unclaimedList = Array.isArray(raw.unclaimed)
        ? (raw.unclaimed as Array<Record<string, unknown>>)
        : [];

      const nowSec = Math.floor(Date.now() / 1000);
      const mappedEsc: DeptEscalationItem[] = escList.map((e) => {
        const deadline = Number(e.slaDeadlineEpoch || 0);
        const diffHrs = deadline ? Math.round((nowSec - deadline) / 3600) : 0;
        const tier = mapEscalationTier(String(e.escalationLevel || ""));
        return {
          id: String(e.semanticIssueId || ""),
          semanticIssueId: String(e.semanticIssueId || ""),
          title: String(e.subcategory || "SLA Alert"),
          category: String(e.deptCode || ""),
          officeId: e.officeId ? String(e.officeId) : undefined,
          tier,
          severity:
            tier === "24H_BREACH" || String(e.severity || "").toUpperCase() === "CRITICAL"
              ? "CRITICAL"
              : "WARNING",
          status: String(e.status || "REPORTED"),
          overdueLabel: diffHrs > 0 ? `+${diffHrs}h overdue` : `${Math.abs(diffHrs)}h left`,
        };
      });

      const mappedUnclaimed: DeptEscalationItem[] = unclaimedList.map((u) => ({
        id: String(u.semanticIssueId || ""),
        semanticIssueId: String(u.semanticIssueId || ""),
        title: String(u.subcategory || "Unclaimed Issue"),
        category: String(u.deptCode || ""),
        locationLabel: u.areaName
          ? String(u.areaName)
          : u.reportedAddress
          ? String(u.reportedAddress)
          : undefined,
        tier: "UNCLAIMED",
        severity: "UNCLAIMED",
        status: String(u.status || "REPORTED"),
        overdueLabel: "Unassigned",
        createdAt: u.reportedAt ? String(u.reportedAt) : undefined,
      }));

      const allItems = [...mappedEsc, ...mappedUnclaimed];
      const q = (params.q || "").trim().toLowerCase();
      const filteredItems = allItems.filter((item) => {
        if (params.tier && params.tier !== "ALL" && item.tier !== params.tier) return false;
        if (
          q &&
          !`${item.semanticIssueId} ${item.title} ${item.officeId || ""} ${item.locationLabel || ""}`
            .toLowerCase()
            .includes(q)
        ) {
          return false;
        }
        return true;
      });

      const officesRes = unclaimedList.length > 0 ? await v2ApiClient.dept.getOffices({}, signal) : null;

      return {
        items: filteredItems,
        kpis: {
          criticalBreaches: allItems.filter((i) => i.tier === "24H_BREACH").length,
          avgResponseLabel: "—",
          targetSlaLabel: "Target SLA: < 24h 00m",
          resolved30d: 0,
          withinSlaPct: 100,
        },
        counts: {
          all: allItems.length,
          unack4h: allItems.filter((i) => i.tier === "4H_UNACK").length,
          warning12h: allItems.filter((i) => i.tier === "12H_WARNING").length,
          breach24h: allItems.filter((i) => i.tier === "24H_BREACH").length,
          unclaimed: mappedUnclaimed.length,
        },
        availableOffices: (officesRes?.offices || []).map((o) => ({
          officeId: o.officeId,
          officeCode: o.officeCode,
          officeName: o.officeName,
        })),
      };
    },

    nudgeEscalation: async (escalationId: string, message?: string) => {
      const res = await request<Record<string, unknown>>(
        `/v1/dept/escalations/${encodeURIComponent(escalationId)}/nudge`,
        { method: "POST", body: message ? { message } : {} }
      );
      return {
        nudged: true,
        sentTo: res.sentTo ? String(res.sentTo) : undefined,
      };
    },

    assignUnclaimedOffice: async (issueId: string, officeId: string) => {
      const res = await request<Record<string, unknown>>(
        `/v1/dept/unclaimed/${encodeURIComponent(issueId)}/assign-office`,
        { method: "POST", body: { officeId } }
      );
      return {
        assigned: true,
        issueId: String(res.semanticIssueId || res.issueId || issueId),
        officeId: String(res.officeId || officeId),
      };
    },

    getTerritoryMap: async (
      areaType?: DeptAreaType | "all",
      signal?: AbortSignal
    ): Promise<DeptTerritoryMapData> => {
      const qs = new URLSearchParams();
      if (areaType && areaType !== "all") qs.set("areaType", areaType);
      const query = qs.toString();
      const raw = await request<Record<string, unknown>>(
        `/v1/dept/territory-map${query ? `?${query}` : ""}`,
        { signal }
      );
      if (raw && Array.isArray(raw.offices) && raw.coverage && raw.counts) {
        return raw as unknown as DeptTerritoryMapData;
      }

      const rawOffices = Array.isArray(raw.offices)
        ? (raw.offices as Array<Record<string, unknown>>)
        : [];
      const rawAreas = Array.isArray(raw.areas)
        ? (raw.areas as Array<Record<string, unknown>>)
        : [];

      const mappedPins = rawOffices.map((o) => {
        const covered = Array.isArray(o.coveredAreas) ? (o.coveredAreas as string[]) : [];
        const cats = Array.isArray(o.categories) ? (o.categories as string[]) : [];
        return {
          officeId: String(o.officeId || ""),
          officeCode: String(o.officeCode || String(o.officeId || "").split("_").slice(2).join("_")),
          officeName: String(o.name || o.officeName || ""),
          areaType: mapAreaType(String(o.officeType || o.areaType || "BOTH")),
          headName: String(o.headName || "Office Head"),
          villagesCount: covered.length,
          coveredAreas: covered,
          categoriesCount: cats.length || 1,
          slaCompliancePct: typeof o.slaCompliancePct === "number" ? o.slaCompliancePct : 94,
          lat: typeof o.lat === "number" ? o.lat : 0,
          lng: typeof o.lng === "number" ? o.lng : 0,
        };
      });

      const filtered =
        areaType && areaType !== "all"
          ? mappedPins.filter((p) => p.areaType === areaType)
          : mappedPins;

      const assignedSet = new Set<string>();
      for (const o of rawOffices) {
        if (Array.isArray(o.coveredAreas)) {
          for (const a of o.coveredAreas as string[]) assignedSet.add(a.toLowerCase());
        }
      }
      const totalVillages = Math.max(rawAreas.length, assignedSet.size);
      const assignedVillages = assignedSet.size;
      const coveragePct = totalVillages > 0 ? (assignedVillages / totalVillages) * 100 : 0;
      const rawCenter = raw.districtCenter as { lat?: number; lng?: number } | undefined;

      return {
        districtCenter:
          rawCenter && typeof rawCenter.lat === "number" && typeof rawCenter.lng === "number"
            ? { lat: rawCenter.lat, lng: rawCenter.lng }
            : undefined,
        districtBounds: Array.isArray(raw.districtBounds)
          ? (raw.districtBounds as [[number, number], [number, number]])
          : undefined,
        districtBoundary: Array.isArray(raw.districtBoundary)
          ? (raw.districtBoundary as Array<[number, number]>)
          : undefined,
        districtName: raw.districtName ? String(raw.districtName) : undefined,
        offices: filtered,
        areas: rawAreas.map((a) => ({
          areaId: String(a.areaId || a.areaName || ""),
          areaName: String(a.areaName || ""),
          taluka: a.taluka ? String(a.taluka) : undefined,
          areaType: String(a.areaType || "URBAN"),
          unitCode: a.unitCode ? String(a.unitCode) : undefined,
          defaultOfficeCode: a.defaultOfficeCode ? String(a.defaultOfficeCode) : undefined,
          lat: typeof a.lat === "number" ? a.lat : undefined,
          lng: typeof a.lng === "number" ? a.lng : undefined,
        })),
        coverage: {
          assignedVillages,
          totalVillages,
          coveragePct,
          unassignedVillages: Math.max(0, totalVillages - assignedVillages),
        },
        counts: {
          all: mappedPins.length,
          urban: mappedPins.filter((p) => p.areaType === "URBAN").length,
          rural: mappedPins.filter((p) => p.areaType === "RURAL").length,
          both: mappedPins.filter((p) => p.areaType === "BOTH").length,
        },
        districtLabel: raw.districtCode
          ? getDistrictDisplayName(String(raw.districtCode))
          : undefined,
        issues: Array.isArray(raw.issues)
          ? (raw.issues as Array<Record<string, unknown>>).map((iss) => ({
              semanticIssueId: String(iss.semanticIssueId || ""),
              officeId: String(iss.officeId || ""),
              subcategory: iss.subcategory ? String(iss.subcategory) : undefined,
              status: String(iss.status || "REPORTED"),
              severity: iss.severity ? String(iss.severity) : undefined,
              reportedAddress: iss.reportedAddress ? String(iss.reportedAddress) : undefined,
              lat: Number(iss.lat),
              lng: Number(iss.lng),
            }))
          : [],
      };
    },

    getReports: async (range = "30d", signal?: AbortSignal): Promise<DeptReportsData> => {
      const raw = await request<Record<string, unknown>>(
        `/v1/dept/reports?range=${encodeURIComponent(range)}`,
        { signal }
      );
      if (raw && raw.kpis && Array.isArray(raw.slaTrend) && Array.isArray(raw.leaderboard)) {
        return raw as unknown as DeptReportsData;
      }
      return {
        range,
        kpis: {
          avgResolutionHours: Number(raw.avgResolutionHours || 0),
          onTimeSlaPct: Number(raw.onTimeSlaPct || 0),
          totalClosed: Number(raw.closedIssuesCount ?? 0),
          aiVerifiedPct: Number(raw.aiVerifiedPct || 0),
        },
        slaTrend: Array.isArray(raw.slaTrend)
          ? (raw.slaTrend as Array<{ month: string; slaPct: number }>)
          : [],
        complianceByAreaType: Array.isArray(raw.complianceByAreaType)
          ? (raw.complianceByAreaType as Array<{ areaType: "Urban" | "Rural" | "Both"; slaPct: number }>)
          : [],
        leaderboard: Array.isArray(raw.leaderboard)
          ? (raw.leaderboard as DeptReportsData["leaderboard"])
          : [],
      };
    },

    getSettings: async (signal?: AbortSignal): Promise<DeptSettingsData> => {
      const raw = await request<Record<string, unknown>>("/v1/dept/settings", { signal });
      if (raw && typeof raw.enforceGovEmail === "boolean" && typeof raw.socialPolicyEnabled === "boolean") {
        return raw as unknown as DeptSettingsData;
      }
      const user = getStoredUser();
      const nameParts = (user?.fullName || "").trim().split(/\s+/);
      const domains = Array.isArray(raw.allowedEmailDomains)
        ? (raw.allowedEmailDomains as string[])
        : ALLOWED_GOV_EMAIL_DOMAINS;
      const stateCode = String(raw.stateCode || user?.stateCode || "MH");
      return {
        firstName: typeof raw.firstName === "string" && raw.firstName ? raw.firstName : nameParts[0] || "",
        lastName: typeof raw.lastName === "string" && raw.lastName ? raw.lastName : nameParts.slice(1).join(" ") || "",
        designation: typeof raw.designation === "string" && raw.designation ? raw.designation : user?.designation || "Department Head",
        aisId: user?.aisId || "",
        email: user?.email || "",
        emailVerified: true,
        mobile: typeof raw.mobile === "string" && raw.mobile ? raw.mobile : user?.phone || "",
        state: stateCode === "MH" ? "Maharashtra (MH)" : stateCode,
        district: getDistrictDisplayName(String(raw.districtCode || user?.districtCode || "")),
        departmentName: getDeptDisplayName(String(raw.deptCode || user?.deptCode || "")),
        totalOfficesCount: Number(raw.totalOfficesCount ?? 0),
        enforceGovEmail: domains.length > 0,
        requireOtpFirstLogin: true,
        autoEscalateOverdue24h: Number(raw.breachEscalateHours ?? 24) <= 24,
        socialPolicyEnabled: Boolean(raw.socialEscalationEnabled),
      };
    },

    updateSettings: async (payload: Partial<DeptSettingsData>): Promise<DeptSettingsData> => {
      const body = {
        firstName: payload.firstName?.trim(),
        lastName: payload.lastName?.trim(),
        designation: payload.designation?.trim(),
        mobile: payload.mobile?.trim(),
        socialEscalationEnabled: payload.socialPolicyEnabled,
        breachEscalateHours: payload.autoEscalateOverdue24h === false ? 48 : 24,
        allowedEmailDomains: payload.enforceGovEmail ? ALLOWED_GOV_EMAIL_DOMAINS : [],
      };
      const raw = await request<Record<string, unknown>>("/v1/dept/settings", {
        method: "PUT",
        body,
      });
      const user = getStoredUser("DEPT_HEAD");
      if (user) {
        const updatedFullName = `${payload.firstName || ""} ${payload.lastName || ""}`.trim();
        const updatedUser = {
          ...user,
          ...(updatedFullName ? { fullName: updatedFullName, name: updatedFullName } : {}),
          ...(payload.designation ? { designation: payload.designation.trim() } : {}),
          ...(payload.mobile !== undefined ? { phone: payload.mobile.trim() } : {}),
        };
        try {
          const uKey = userKeyForRole("DEPT_HEAD");
          if (window.sessionStorage.getItem(uKey)) {
            window.sessionStorage.setItem(uKey, JSON.stringify(updatedUser));
          } else {
            window.localStorage.setItem(uKey, JSON.stringify(updatedUser));
          }
        } catch {
          // ignore storage quota errors
        }
      }
      if (raw && typeof raw.enforceGovEmail === "boolean" && typeof raw.socialPolicyEnabled === "boolean") {
        return raw as unknown as DeptSettingsData;
      }
      const stateCode = String(raw.stateCode || payload.state || "MH");
      return {
        firstName: typeof raw.firstName === "string" ? raw.firstName : payload.firstName || "",
        lastName: typeof raw.lastName === "string" ? raw.lastName : payload.lastName || "",
        designation: typeof raw.designation === "string" ? raw.designation : payload.designation || "Department Head",
        aisId: payload.aisId || "",
        email: payload.email || "",
        emailVerified: payload.emailVerified ?? true,
        mobile: typeof raw.mobile === "string" ? raw.mobile : payload.mobile || "",
        state: stateCode === "MH" ? "Maharashtra (MH)" : stateCode,
        district: raw.districtCode ? getDistrictDisplayName(String(raw.districtCode)) : String(payload.district || ""),
        departmentName: raw.deptCode ? getDeptDisplayName(String(raw.deptCode)) : String(payload.departmentName || ""),
        totalOfficesCount: Number(raw.totalOfficesCount ?? payload.totalOfficesCount ?? 0),
        enforceGovEmail: payload.enforceGovEmail ?? true,
        requireOtpFirstLogin: payload.requireOtpFirstLogin ?? true,
        autoEscalateOverdue24h: payload.autoEscalateOverdue24h ?? true,
        socialPolicyEnabled: Boolean(raw.socialEscalationEnabled ?? payload.socialPolicyEnabled),
      };
    },
  },

  admin: {
    getDashboard: async (range = "30d", signal?: AbortSignal): Promise<AdminDashboardData> => {
      const raw = await request<Record<string, unknown>>(
        `/v1/admin/dashboard?range=${encodeURIComponent(range)}`,
        { signal }
      );
      if (raw && raw.kpis && Array.isArray(raw.departments)) {
        return raw as unknown as AdminDashboardData;
      }

      const rawDepts = Array.isArray(raw.departments)
        ? (raw.departments as Array<Record<string, unknown>>)
        : null;
      const departments = rawDepts
        ? rawDepts.map(mapAdminDeptDto)
        : (await v2ApiClient.admin.getDepartments({}, signal)).departments;
      const rawSla: Array<Record<string, unknown>> = Array.isArray(raw.slaDistribution)
        ? (raw.slaDistribution as Array<Record<string, unknown>>)
        : departments
            .filter((d) => typeof d.slaCompliancePct === "number")
            .map((d) => ({
              deptCode: d.deptCode,
              deptName: d.deptName,
              slaPct: d.slaCompliancePct ?? 0,
            }));
      const rawAi = (raw.aiSummary || {}) as Record<string, unknown>;
      const rawKpis = (raw.kpis || {}) as Record<string, unknown>;
      const outcomes = (raw.aiOutcomeBreakdown || {}) as Record<string, number>;
      const distMap = (raw.departmentsByDistrict || {}) as Record<string, number>;
      const aiTotal = Number(rawKpis.aiAutoHandledCount ?? raw.aiAuditCount ?? 0);
      const autoVerifiedCount = Number(outcomes.AUTO_VERIFIED ?? outcomes.CLOSED_AI_VERIFIED ?? 0);
      const rejectedFlagsCount = Number(
        outcomes.INSTANT_REJECT ?? outcomes.AI_FLAG ?? raw.fraudQueueCount ?? 0
      );
      const socialCount = Number(outcomes.SOCIAL_ESCALATION ?? 0);
      const autoVerifiedPct =
        typeof rawAi.autoVerifiedPct === "number"
          ? rawAi.autoVerifiedPct
          : aiTotal > 0
          ? Math.round((autoVerifiedCount / aiTotal) * 100)
          : 0;
      const totalDepartments = Number(
        rawKpis.totalDepartments ?? raw.totalDepartments ?? departments.length
      );
      const activeDepartments = Number(
        rawKpis.activeDepartments ??
          raw.activeDepartments ??
          departments.filter((d) => d.status === "ACTIVE").length
      );
      const badges = {
        departmentsCount: totalDepartments,
        officesCount: Number(
          rawKpis.totalOffices ??
            raw.totalOffices ??
            departments.reduce((s, d) => s + (d.officesCount || 0), 0)
        ),
        aiLive: true,
      };
      return {
        range: String(raw.range || range),
        kpis: {
          totalDepartments,
          activeDepartments,
          totalOffices: badges.officesCount,
          officesDelta: rawKpis.officesDelta ? String(rawKpis.officesDelta) : undefined,
          villagesCovered: Number(
            rawKpis.villagesCovered ??
              raw.villagesCovered ??
              departments.reduce((s, d) => s + (d.villagesCount || 0), 0)
          ),
          districtsCount:
            typeof rawKpis.districtsCount === "number"
              ? rawKpis.districtsCount
              : Object.keys(distMap).length || undefined,
          avgStateSlaPct: Number(rawKpis.avgStateSlaPct ?? 0),
          slaStatusLabel: rawKpis.slaStatusLabel ? String(rawKpis.slaStatusLabel) : undefined,
          aiAutoHandledCount: aiTotal,
          aiAutoHandledPct: Number(rawKpis.aiAutoHandledPct ?? autoVerifiedPct),
        },
        departments,
        aiSummary: {
          proofFlagsCount: Number(rawAi.proofFlagsCount ?? rejectedFlagsCount),
          socialEscalationsCount: Number(rawAi.socialEscalationsCount ?? socialCount),
          autoVerifiedPct,
          lastCycleLabel: rawAi.lastCycleLabel ? String(rawAi.lastCycleLabel) : undefined,
          uptimeLabel: rawAi.uptimeLabel ? String(rawAi.uptimeLabel) : undefined,
        },
        slaDistribution: rawSla.map((s) => ({
          deptCode: String(s.deptCode || ""),
          deptName: String(s.deptName || s.name || s.deptCode || ""),
          slaPct: Number(s.slaPct ?? s.value ?? 0),
        })),
        badges,
        stateLabel: raw.stateLabel ? String(raw.stateLabel) : undefined,
      };
    },

    getDepartments: async (
      params: { status?: string; areaType?: string; districtCode?: string; q?: string } = {},
      signal?: AbortSignal
    ): Promise<AdminDepartmentsListData> => {
      const qs = new URLSearchParams();
      if (params.status && params.status !== "all") qs.set("status", params.status);
      if (params.areaType && params.areaType !== "all") qs.set("areaType", params.areaType);
      if (params.districtCode && params.districtCode !== "all") qs.set("districtCode", params.districtCode);
      if (params.q?.trim()) qs.set("q", params.q.trim());
      const query = qs.toString();
      const raw = await request<Record<string, unknown> | Array<Record<string, unknown>>>(
        `/v1/admin/departments${query ? `?${query}` : ""}`,
        { signal }
      );
      if (!Array.isArray(raw) && raw && Array.isArray(raw.departments) && raw.counts) {
        return raw as unknown as AdminDepartmentsListData;
      }
      const list = Array.isArray(raw)
        ? raw
        : Array.isArray(raw?.departments)
        ? (raw.departments as Array<Record<string, unknown>>)
        : [];
      const mapped = list.map(mapAdminDeptDto);
      return {
        departments: mapped,
        counts: {
          all: mapped.length,
          active: mapped.filter((d) => d.status === "ACTIVE").length,
          pending: mapped.filter((d) => d.status === "PENDING_OTP" || d.status === "INVITED").length,
        },
        stateLabel: !Array.isArray(raw) && raw?.stateLabel ? String(raw.stateLabel) : undefined,
      };
    },

    createDepartment: async (
      payload: CreateAdminDepartmentPayload
    ): Promise<AdminDepartmentSummary> => {
      const body = {
        stateCode: payload.stateCode.trim().toUpperCase(),
        districtCode: payload.districtCode.trim().toUpperCase(),
        deptCode: payload.deptCode.trim().toUpperCase(),
        deptName: payload.deptName.trim(),
        areaType: payload.areaType,
        categories: payload.categories,
        headName: payload.head.fullName.trim(),
        headDesignation: payload.head.designation.trim() || "Department Head",
        headEmail: payload.head.email.trim().toLowerCase(),
        headPhone: payload.head.phone.trim() || undefined,
        headAisId: payload.head.aisId.trim() || undefined,
      };
      const raw = await request<Record<string, unknown>>("/v1/admin/departments", {
        method: "POST",
        body,
      });
      const dept = (raw.department || raw) as Record<string, unknown>;
      return mapAdminDeptDto(dept);
    },

    getDepartmentByCode: async (
      deptCode: string,
      signal?: AbortSignal,
      districtCode?: string
    ): Promise<AdminDepartmentDetailData> => {
      const qs = districtCode ? `?districtCode=${encodeURIComponent(districtCode)}` : "";
      const raw = await request<Record<string, unknown>>(
        `/v1/admin/departments/${encodeURIComponent(deptCode)}${qs}`,
        { signal }
      );
      if (raw && raw.department && Array.isArray(raw.offices) && raw.stats && raw.aiActivity) {
        return raw as unknown as AdminDepartmentDetailData;
      }
      const department = mapAdminDeptDto((raw.department || raw) as Record<string, unknown>);
      const rawOffices = Array.isArray(raw.offices)
        ? (raw.offices as Array<Record<string, unknown>>)
        : [];
      const offices: AdminOfficeSummary[] = rawOffices.map((o) => ({
        officeId: String(o.officeId || ""),
        officeCode: String(o.officeCode || o.officeId || ""),
        officeName: String(o.officeName || o.name || ""),
        areaType: mapAdminAreaType(String(o.areaType || o.officeType || "BOTH")),
        headName: String(o.headName || o.officeHeadName || "Unassigned"),
        headEmail: String(o.headEmail || o.officeHeadEmail || ""),
        villagesCount: Number(
          o.villagesCount ?? (Array.isArray(o.coveredAreas) ? o.coveredAreas.length : 0)
        ),
        slaCompliancePct:
          typeof o.slaCompliancePct === "number" ? o.slaCompliancePct : null,
        status: mapAdminDeptStatus(String(o.status || "ACTIVE"), o.otpStatus ? String(o.otpStatus) : undefined),
      }));
      const rawAi = (raw.aiActivity || {}) as Record<string, unknown>;
      return {
        department,
        offices,
        stats: {
          officesCount: offices.length || department.officesCount,
          villagesCovered: department.villagesCount ?? offices.reduce((s, o) => s + o.villagesCount, 0),
          avgSlaPct: department.slaCompliancePct ?? null,
          aiHandled30d: department.aiAutoHandledCount ?? 0,
        },
        aiActivity: {
          flagsCaught: Number(rawAi.flagsCaught ?? 0),
          socialEscalationsRouted: Number(rawAi.socialEscalationsRouted ?? 0),
          autoVerifiedPct:
            typeof rawAi.autoVerifiedPct === "number" ? rawAi.autoVerifiedPct : null,
        },
      };
    },

    resendDepartmentOtp: async (deptCode: string, districtCode?: string) => {
      const raw = await request<Record<string, unknown>>(
        `/v1/admin/departments/${encodeURIComponent(deptCode)}/resend-otp`,
        {
          method: "POST",
          body: districtCode ? { districtCode } : {},
        }
      );
      return {
        sent: true,
        email: raw.email ? String(raw.email) : raw.headEmail ? String(raw.headEmail) : undefined,
        expiresInSec: typeof raw.expiresInSec === "number" ? raw.expiresInSec : 300,
      };
    },

    reassignDeptHead: async (
      deptCode: string,
      payload: ReassignDeptHeadPayload
    ): Promise<AdminDepartmentDetailData> => {
      const body = {
        ...(payload.stateCode ? { stateCode: payload.stateCode.trim().toUpperCase() } : {}),
        ...(payload.districtCode ? { districtCode: payload.districtCode.trim().toUpperCase() } : {}),
        headName: payload.fullName.trim(),
        headDesignation: payload.designation?.trim() || undefined,
        headEmail: payload.email.trim().toLowerCase(),
        headPhone: payload.phone?.trim() || undefined,
        reason: payload.reason?.trim() || undefined,
      };
      const raw = await request<Record<string, unknown>>(
        `/v1/admin/departments/${encodeURIComponent(deptCode)}/reassign-head`,
        { method: "POST", body }
      );
      if (raw && raw.department && Array.isArray(raw.offices) && raw.stats && raw.aiActivity) {
        return raw as unknown as AdminDepartmentDetailData;
      }
      return v2ApiClient.admin.getDepartmentByCode(deptCode, undefined, payload.districtCode);
    },

    getAIOversight: async (
      params: { outcome?: string; q?: string } = {},
      signal?: AbortSignal
    ): Promise<AdminAIOversightData> => {
      const qs = new URLSearchParams();
      if (params.outcome && params.outcome !== "ALL") qs.set("outcome", params.outcome);
      if (params.q?.trim()) qs.set("q", params.q.trim());
      const query = qs.toString();
      const raw = await request<Record<string, unknown>>(
        `/v1/admin/ai-oversight${query ? `?${query}` : ""}`,
        { signal }
      );
      if (raw && raw.kpis && Array.isArray(raw.rows)) {
        return raw as unknown as AdminAIOversightData;
      }
      const rawRows = Array.isArray(raw.rows)
        ? (raw.rows as Array<Record<string, unknown>>)
        : Array.isArray(raw.items)
        ? (raw.items as Array<Record<string, unknown>>)
        : [];
      const rows: AdminAIOversightRow[] = rawRows.map((r) => ({
        id: r.id ? String(r.id) : undefined,
        timestamp: String(r.timestamp || r.createdAt || ""),
        type: mapAdminAIActionType(String(r.type || r.outcome || r.actionType || "AUTO_ROUTE")),
        target: String(
          r.target ||
            [r.semanticIssueId, r.officeId].filter(Boolean).join(" • ") ||
            "—"
        ),
        semanticIssueId: r.semanticIssueId ? String(r.semanticIssueId) : undefined,
        officeId: r.officeId ? String(r.officeId) : undefined,
        confidence: Number(r.confidence ?? r.fixConfidenceScore ?? r.sceneMatchScore ?? r.score ?? 0),
        actionTaken: String(
          r.actionTaken ||
            r.reason ||
            r.summary ||
            r.decision ||
            [r.gate, r.modelProvider].filter(Boolean).join(" • ") ||
            r.outcome ||
            ""
        ),
        status: String(r.status || "COMPLETED"),
      }));
      const rawKpis = (raw.kpis || {}) as Record<string, unknown>;
      const byOutcome = (raw.byOutcome || {}) as Record<string, number>;
      const total = Number(raw.total ?? rows.length);
      const flagsCount = Number(
        rawKpis.flagsHandled30d ??
          (byOutcome.AI_FLAG ?? 0) +
            (byOutcome.INSTANT_REJECT ?? 0) +
            (byOutcome.REJECTED_FAKE ?? 0) +
            (byOutcome.DUPLICATE_DETECTED ?? 0)
      );
      const socialCount = Number(
        rawKpis.socialEscalationsRouted ?? byOutcome.SOCIAL_ESCALATION ?? 0
      );
      const autoVerifiedCount = Number(
        (byOutcome.AUTO_CLOSE ?? 0) +
          (byOutcome.AUTO_VERIFIED ?? 0) +
          (byOutcome.CLOSED_AI_VERIFIED ?? 0) +
          (byOutcome.AUTO_APPROVED ?? 0)
      );
      const autoVerifiedPct =
        typeof rawKpis.autoVerifiedPct === "number"
          ? rawKpis.autoVerifiedPct
          : total > 0
          ? Math.round((autoVerifiedCount / total) * 100)
          : 0;
      return {
        kpis: {
          flagsHandled30d: flagsCount,
          socialEscalationsRouted: socialCount,
          avgRoutingLabel: rawKpis.avgRoutingLabel ? String(rawKpis.avgRoutingLabel) : undefined,
          autoVerifiedPct,
          autoVerifiedDelta: rawKpis.autoVerifiedDelta ? String(rawKpis.autoVerifiedDelta) : undefined,
          humanOverridesCount: Number(rawKpis.humanOverridesCount ?? 0),
          humanOverridesPct:
            typeof rawKpis.humanOverridesPct === "number" ? rawKpis.humanOverridesPct : undefined,
        },
        rows,
        engineVersion: raw.engineVersion ? String(raw.engineVersion) : undefined,
      };
    },

    getReports: async (range = "30d", signal?: AbortSignal): Promise<AdminReportsData> => {
      const raw = await request<Record<string, unknown>>(
        `/v1/admin/reports?range=${encodeURIComponent(range)}`,
        { signal }
      );
      if (raw && raw.kpis && Array.isArray(raw.summaryRows)) {
        return raw as unknown as AdminReportsData;
      }
      const breakdown = Array.isArray(raw.departmentBreakdown)
        ? (raw.departmentBreakdown as Array<Record<string, unknown>>)
        : [];
      const outcomes = (raw.aiOutcomes || {}) as Record<string, number>;
      const totalAiAudits = Number(raw.totalAiAudits ?? 0);
      const autoVerified = Number(
        outcomes.AUTO_VERIFIED ?? outcomes.CLOSED_AI_VERIFIED ?? 0
      );
      const aiAutomationPct =
        totalAiAudits > 0 ? Math.round((autoVerified / totalAiAudits) * 1000) / 10 : 0;
      const summaryRows = breakdown.map((d) => ({
        deptCode: String(d.deptCode || ""),
        deptName: String(d.deptName || d.deptCode || ""),
        officesCount: Number(d.officeCount ?? d.officesCount ?? 0),
        villagesCount: Number(d.villagesCount ?? 0),
        openIssues: Number(d.openIssues ?? 0),
        resolvedCount: Number(d.resolvedCount ?? 0),
        slaPct: typeof d.slaPct === "number" ? d.slaPct : null,
        aiAutoHandledPct: typeof d.aiAutoHandledPct === "number" ? d.aiAutoHandledPct : null,
      }));
      const slaByDept = Array.isArray(raw.slaByDepartment)
        ? (raw.slaByDepartment as AdminReportsData["slaByDepartment"])
        : summaryRows.map((d) => ({
            deptCode: d.deptCode,
            label: d.deptCode,
            value: d.slaPct ?? 0,
            highlight: (d.slaPct ?? 0) >= 92,
          }));
      return {
        range: String(raw.range || range),
        syncedLabel: raw.generatedAt ? `Synced ${String(raw.generatedAt)}` : undefined,
        kpis: {
          totalResolved: autoVerified,
          stateAvgSlaPct: Number(raw.stateAvgSlaPct ?? 0),
          fastestDeptLabel: summaryRows[0]?.deptName || "—",
          aiAutomationPct,
          aiAutomatedCount: autoVerified,
          manualOverrideCount: Math.max(0, totalAiAudits - autoVerified),
        },
        slaByDepartment: slaByDept,
        summaryRows,
      };
    },

    getSocialKillSwitch: async (
      signal?: AbortSignal
    ): Promise<SocialEscalationKillSwitchState> => {
      const raw = await request<Record<string, unknown>>(
        "/v1/admin/social-escalation/kill-switch",
        { signal }
      );
      return {
        enabled: Boolean(raw.enabled),
        reason: raw.reason ? String(raw.reason) : undefined,
        updatedAt: raw.updatedAt ? String(raw.updatedAt) : undefined,
        updatedBy: raw.updatedBy ? String(raw.updatedBy) : undefined,
      };
    },

    updateSocialKillSwitch: async (
      payload: UpdateKillSwitchPayload
    ): Promise<SocialEscalationKillSwitchState> => {
      const raw = await request<Record<string, unknown>>(
        "/v1/admin/social-escalation/kill-switch",
        { method: "POST", body: payload }
      );
      return {
        enabled: Boolean(raw.enabled ?? payload.enabled),
        reason: raw.reason ? String(raw.reason) : payload.reason,
        updatedAt: raw.updatedAt ? String(raw.updatedAt) : undefined,
        updatedBy: raw.updatedBy ? String(raw.updatedBy) : undefined,
      };
    },
  },
};

function mapAdminAreaType(raw?: string): AdminDepartmentAreaType {
  const upper = (raw || "").toUpperCase();
  if (upper === "URBAN" || upper === "WARD") return "URBAN";
  if (upper === "RURAL" || upper === "BLOCK") return "RURAL";
  return "BOTH";
}

function mapAdminDeptStatus(status?: string, otpStatus?: string): AdminDepartmentStatus {
  const upperOtp = (otpStatus || "").toUpperCase();
  const upperStatus = (status || "").toUpperCase();
  if (upperStatus === "PENDING_OTP" || upperOtp === "PENDING") return "PENDING_OTP";
  if (upperStatus === "INVITED" || upperOtp === "RESENT") return "INVITED";
  if (upperStatus === "INACTIVE") return "INACTIVE";
  return "ACTIVE";
}

function mapAdminAIActionType(raw?: string): AdminAIActionType {
  const upper = (raw || "").toUpperCase().replace(/\s+/g, "_");
  if (upper.includes("FLAG")) return "AI_FLAG";
  if (upper.includes("SOCIAL")) return "SOCIAL_ESCALATION";
  if (upper.includes("CLOSE") || upper.includes("VERIFY")) return "AUTO_CLOSE";
  return "AUTO_ROUTE";
}

function mapAdminDeptDto(raw: Record<string, unknown>): AdminDepartmentSummary {
  const distCode = raw.districtCode ? String(raw.districtCode).toUpperCase() : undefined;
  return {
    deptCode: String(raw.deptCode || raw.code || "").toUpperCase(),
    deptName: String(raw.deptName || raw.name || raw.deptCode || ""),
    stateCode: raw.stateCode ? String(raw.stateCode) : undefined,
    stateName: raw.stateName ? String(raw.stateName) : undefined,
    districtCode: distCode,
    districtName: raw.districtName
      ? String(raw.districtName)
      : distCode
      ? getDistrictDisplayName(distCode)
      : undefined,
    areaType: mapAdminAreaType(String(raw.areaType || "BOTH")),
    categories: Array.isArray(raw.categories) ? (raw.categories as string[]) : [],
    officesCount: Number(raw.officesCount ?? 0),
    villagesCount: typeof raw.villagesCount === "number" ? raw.villagesCount : undefined,
    headName: String(raw.headName || ""),
    headEmail: String(raw.headEmail || ""),
    headPhone: raw.headPhone ? String(raw.headPhone) : undefined,
    headDesignation: raw.headDesignation ? String(raw.headDesignation) : undefined,
    aisId: raw.aisId
      ? String(raw.aisId)
      : raw.headAisId
      ? String(raw.headAisId)
      : undefined,
    status: mapAdminDeptStatus(
      raw.status ? String(raw.status) : undefined,
      raw.otpStatus ? String(raw.otpStatus) : undefined
    ),
    slaCompliancePct:
      typeof raw.slaCompliancePct === "number"
        ? raw.slaCompliancePct
        : typeof raw.sla === "number"
        ? raw.sla
        : null,
    aiResolvedPct:
      typeof raw.aiResolvedPct === "number"
        ? raw.aiResolvedPct
        : typeof raw.aiResolved === "number"
        ? raw.aiResolved
        : null,
    aiAutoHandledCount:
      typeof raw.aiAutoHandledCount === "number" ? raw.aiAutoHandledCount : undefined,
    openIssuesCount: typeof raw.openIssuesCount === "number" ? raw.openIssuesCount : undefined,
    resolvedCount: typeof raw.resolvedCount === "number" ? raw.resolvedCount : undefined,
    createdAt: raw.createdAt ? String(raw.createdAt) : undefined,
  };
}

// ============================================================================
// LLD-2 Office Head & Field JE Unified Request Helpers
// ============================================================================

export function getAuthToken(apiPathOrRole?: string): string {
  return getStoredToken(apiPathOrRole) || "";
}

export function setAuthToken(token: string, roleOverride?: PortalSessionRole) {
  const role = roleOverride ?? resolveRoleFromLocation();
  window.localStorage.setItem(tokenKeyForRole(role), token);
}

export async function v2Request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const correlationId = generateCorrelationId();
  const token = getAuthToken(path);
  const devOfficeId = window.localStorage.getItem("jansetu_dev_office_id") || "";
  const devEmployeeId = window.localStorage.getItem("jansetu_dev_employee_id") || "";
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Correlation-ID": correlationId,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(devOfficeId ? { "X-Dev-Office-Id": devOfficeId } : {}),
    ...(devEmployeeId ? { "X-Dev-Employee-Id": devEmployeeId } : {}),
    ...((options.headers as Record<string, string>) || {}),
  };

  const resp = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  const json = (await resp.json()) as ApiEnvelope<T>;
  if (!resp.ok || !json.success) {
    throw new V2ApiError(
      json.error?.details || json.message || `Request failed (${resp.status})`,
      json.statusCode || resp.status,
      json.error?.errorCode || `HTTP_${resp.status}`,
      json.error?.details
    );
  }
  return json.data as T;
}

export function isApiConfigured(): boolean {
  return Boolean(API_BASE_URL);
}
