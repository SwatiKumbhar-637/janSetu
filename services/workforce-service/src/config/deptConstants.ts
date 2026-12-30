export const CANONICAL_DEPT_CODES = [
  "RD",
  "WS",
  "DS",
  "EL",
  "SW",
  "EN",
  "HL",
  "ED",
  "GT",
  "PT",
  "AN",
  "FR",
  "PC",
  "IR",
  "RT",
] as const;

export type CanonicalDeptCode = (typeof CANONICAL_DEPT_CODES)[number];

export const DEPARTMENT_NAMES: Record<CanonicalDeptCode, string> = {
  RD: "Roads & Bridges",
  WS: "Water Supply",
  DS: "Stormwater & Drainage",
  EL: "Streetlight & Electrical",
  SW: "Solid Waste",
  EN: "Encroachment & Public Spaces",
  HL: "Public Health & Sanitation",
  ED: "School Infrastructure",
  GT: "Gardens & Trees",
  PT: "Public Transport Infrastructure",
  AN: "Animal Control",
  FR: "Fire Safety",
  PC: "Pollution Control",
  IR: "Irrigation",
  RT: "Rural Infrastructure",
};

export const V3_ISSUE_STATUSES = [
  "REPORTED",
  "ACKNOWLEDGED",
  "TRANSFERRED",
  "BLOCKED_DEPENDENCY",
  "WORK_ASSIGNED",
  "CREW_ASSIGNED",
  "WORK_IN_PROGRESS",
  "ESTIMATE_PENDING",
  "BUDGET_APPROVED",
  "PENDING_CITIZEN_VOTE",
  "CLOSED_AI_VERIFIED",
  "REOPENED",
  "RED_FLAGGED",
  "CLOSED",
  "DISCARDED",
] as const;

export type V3IssueStatus = (typeof V3_ISSUE_STATUSES)[number];

export const SLA_ACTIVE_STATUSES: ReadonlySet<string> = new Set<V3IssueStatus>([
  "REPORTED",
  "ACKNOWLEDGED",
  "WORK_ASSIGNED",
  "CREW_ASSIGNED",
  "WORK_IN_PROGRESS",
  "REOPENED",
]);

export const SLA_PAUSED_STATUSES: ReadonlySet<string> = new Set<V3IssueStatus>([
  "BLOCKED_DEPENDENCY",
  "PENDING_CITIZEN_VOTE",
  "CLOSED_AI_VERIFIED",
  "RED_FLAGGED",
  "CLOSED",
  "DISCARDED",
]);

export const EXECUTION_TRACKS = ["TRACK_A_ROUTINE", "TRACK_B_DLP", "TRACK_C_MAJOR_TENDER"] as const;
export type ExecutionTrack = (typeof EXECUTION_TRACKS)[number];

export const ALLOWED_EMAIL_DOMAINS: readonly string[] = ["gov.in", "nic.in", "nhai.org"];

export const OFFICE_ID_REGEX = /^[A-Z0-9]+_[A-Z0-9]+_[A-Z0-9_]+$/;

export const DEFAULT_SEED_CACHE_TTL_MS = 60_000;
export const DEFAULT_SLA_HOURS = 24;
export const ESCALATION_THRESHOLDS_HOURS = {
  UNACK_OFFICE_HEAD: 4,
  WARNING: 12,
  BREACH_DEPT_HEAD: 24,
} as const;

export const EVENT_SOURCE_ISSUE_CORE = "jansetu.issue-core";
export const EVENT_DETAIL_ISSUE_REPORTED = "issue.reported";
export const EVENT_SOURCE_WORKFORCE = "jansetu.workforce";

export function isCanonicalDeptCode(value: string): value is CanonicalDeptCode {
  return (CANONICAL_DEPT_CODES as readonly string[]).includes(value.toUpperCase());
}

export function isValidV3Status(value: string): value is V3IssueStatus {
  return (V3_ISSUE_STATUSES as readonly string[]).includes(value);
}

/**
 * Validates officeId format and explicitly rejects any OFFICE# prefix.
 */
export function validateOfficeId(officeId: string): { valid: boolean; reason?: string } {
  if (!officeId || typeof officeId !== "string") {
    return { valid: false, reason: "officeId is required" };
  }
  const trimmed = officeId.trim();
  if (trimmed.toUpperCase().startsWith("OFFICE#")) {
    return {
      valid: false,
      reason: "officeId must NOT include an OFFICE# prefix",
    };
  }
  if (!OFFICE_ID_REGEX.test(trimmed)) {
    return {
      valid: false,
      reason: "officeId must match {DEPT}_{DIST}_{OFFICE} using uppercase alphanumeric and underscores",
    };
  }
  return { valid: true };
}

/**
 * Normalizes raw officeCode by uppercasing, sanitizing non-alphanumerics to '_',
 * and stripping a duplicated leading `${deptCode}_` prefix (e.g. EL + EL_SUBDIV -> SUBDIV).
 */
export function normalizeOfficeCode(deptCode: string, rawOfficeCode: string): string {
  const cleanDept = deptCode.trim().toUpperCase();
  if (rawOfficeCode.trim().toUpperCase().startsWith("OFFICE#")) {
    throw new Error("officeCode must NOT include an OFFICE# prefix");
  }
  let code = rawOfficeCode
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/_{2,}/g, "_");

  const dupPrefix = `${cleanDept}_`;
  while (code.startsWith(dupPrefix) && code.length > dupPrefix.length) {
    code = code.slice(dupPrefix.length);
  }
  if (!code) {
    throw new Error("officeCode must contain alphanumeric characters");
  }
  return code;
}

/**
 * Builds canonical officeId: ${deptCode}_${districtCode}_${cleanOfficeCode}
 */
export function buildOfficeId(deptCode: string, districtCode: string, rawOfficeCode: string): string {
  const cleanDept = deptCode.trim().toUpperCase();
  const cleanDist = districtCode.trim().toUpperCase();
  const cleanOffice = normalizeOfficeCode(cleanDept, rawOfficeCode);

  if (cleanDept.startsWith("OFFICE#") || cleanDist.startsWith("OFFICE#")) {
    throw new Error("officeId components must NOT include an OFFICE# prefix");
  }
  if (cleanDist === "MUM") {
    throw new Error("Shared district code MUM is forbidden for new records; use MUS or MUC");
  }

  const officeId = `${cleanDept}_${cleanDist}_${cleanOffice}`;
  const check = validateOfficeId(officeId);
  if (!check.valid) {
    throw new Error(check.reason ?? "Invalid officeId");
  }
  return officeId;
}

/**
 * Builds canonical directoryKey: ${districtCode}|${cleanOfficeCode}|${deptCode}
 */
export function buildDirectoryKey(districtCode: string, rawOfficeCode: string, deptCode: string): string {
  const cleanDept = deptCode.trim().toUpperCase();
  const cleanDist = districtCode.trim().toUpperCase();
  const cleanOffice = normalizeOfficeCode(cleanDept, rawOfficeCode);
  return `${cleanDist}|${cleanOffice}|${cleanDept}`;
}

/**
 * Checks whether an email belongs to an allowlisted government/utility domain.
 * Supports subdomains (e.g. exec@maharashtra.gov.in matches gov.in) and nhai.org.
 */
export function isAllowedGovEmail(
  email: string,
  allowlist: readonly string[] = ALLOWED_EMAIL_DOMAINS
): boolean {
  if (!email || typeof email !== "string") {
    return false;
  }
  const normalized = email.trim().toLowerCase();
  const atIdx = normalized.lastIndexOf("@");
  if (atIdx <= 0 || atIdx === normalized.length - 1) {
    return false;
  }
  const domain = normalized.slice(atIdx + 1);
  return allowlist.some((allowed) => {
    const clean = allowed.trim().toLowerCase().replace(/^\./, "");
    return clean.length > 0 && (domain === clean || domain.endsWith(`.${clean}`));
  });
}
