import {
  ALLOWED_EMAIL_DOMAINS,
  buildDirectoryKey,
  buildOfficeId,
  CanonicalDeptCode,
  DEFAULT_SLA_HOURS,
  ESCALATION_THRESHOLDS_HOURS,
  isAllowedGovEmail,
  isCanonicalDeptCode,
  validateOfficeId,
} from "../../config/deptConstants";
import { ErrorCodeEnum } from "../../contracts/errorCodes";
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
  IssueSummaryEntity,
  NudgeEscalationReq,
  OfficeDto,
  OfficeEntity,
  TerritoryMapRes,
  UnclaimedIssueDto,
  UnclaimedIssueEntity,
  UpdateDeptSettingsReq,
  UpdateOfficeReq,
} from "../../dto/DeptModels";
import { DeptException } from "../../exception/DeptException";
import { IDeptAdminRepo } from "../../repository/interfaces/IDeptAdminRepo";
import { ISeedDataReaderRepo } from "../../repository/interfaces/ISeedDataReaderRepo";
import { DeptScopeQuery, IDeptService } from "../interfaces/IDeptService";

const DEFAULT_STATE_CODE = "MH";

export class DeptServiceImpl implements IDeptService {
  private readonly adminRepo: IDeptAdminRepo;
  private readonly seedRepo: ISeedDataReaderRepo;
  private readonly nowFn: () => number;

  constructor(
    adminRepo: IDeptAdminRepo,
    seedRepo: ISeedDataReaderRepo,
    nowFn: () => number = () => Date.now()
  ) {
    this.adminRepo = adminRepo;
    this.seedRepo = seedRepo;
    this.nowFn = nowFn;
  }

  private nowIso(): string {
    return new Date(this.nowFn()).toISOString();
  }

  private nowEpochSec(): number {
    return Math.floor(this.nowFn() / 1000);
  }

  /**
   * Fail-closed role & tenant isolation check.
   * DEPT_HEAD may read & write ONLY within their own deptCode and districtCode.
   * ADMIN is allowed on read operations.
   */
  private assertAuthorized(
    claims: UserClaimsDto | undefined,
    mode: "READ" | "WRITE",
    requested?: DeptScopeQuery
  ): { deptCode: CanonicalDeptCode; stateCode: string; districtCode: string } {
    if (!claims || !claims.userId || !claims.role) {
      throw new DeptException(401, ErrorCodeEnum.UNAUTHORIZED, "Authentication claims are missing");
    }

    const role = claims.role;
    const isAdminRead = mode === "READ" && role === "ADMIN";
    const isDeptHead = role === "DEPT_HEAD";

    if (!isDeptHead && !isAdminRead) {
      throw new DeptException(
        403,
        ErrorCodeEnum.CROSS_DEPARTMENT_FORBIDDEN,
        `Role ${role} is not permitted for ${mode} access on Department Portal`
      );
    }

    const reqDept = (requested?.deptCode ?? claims.deptCode ?? "").trim().toUpperCase();
    const reqDist = (requested?.districtCode ?? claims.districtCode ?? "").trim().toUpperCase();
    const reqState = (requested?.stateCode ?? DEFAULT_STATE_CODE).trim().toUpperCase();

    if (!reqDept || !isCanonicalDeptCode(reqDept)) {
      throw new DeptException(
        400,
        ErrorCodeEnum.VALIDATION_ERROR,
        `Invalid or missing canonical department code: ${reqDept}`
      );
    }
    if (!reqDist) {
      throw new DeptException(400, ErrorCodeEnum.VALIDATION_ERROR, "districtCode is required");
    }

    if (isDeptHead) {
      const claimDept = (claims.deptCode ?? "").trim().toUpperCase();
      const claimDist = (claims.districtCode ?? "").trim().toUpperCase();
      if (!claimDept || !claimDist) {
        throw new DeptException(
          403,
          ErrorCodeEnum.CROSS_DEPARTMENT_FORBIDDEN,
          "DEPT_HEAD token is missing deptCode or districtCode scope"
        );
      }
      if (requested?.deptCode && requested.deptCode.trim().toUpperCase() !== claimDept) {
        throw new DeptException(
          403,
          ErrorCodeEnum.CROSS_DEPARTMENT_FORBIDDEN,
          `Cross-department access forbidden: token=${claimDept}, requested=${reqDept}`
        );
      }
      if (requested?.districtCode && requested.districtCode.trim().toUpperCase() !== claimDist) {
        throw new DeptException(
          403,
          ErrorCodeEnum.CROSS_DEPARTMENT_FORBIDDEN,
          `Cross-district access forbidden: token=${claimDist}, requested=${reqDist}`
        );
      }
    }

    return {
      deptCode: reqDept,
      stateCode: reqState,
      districtCode: reqDist,
    };
  }

  private assertOfficeScope(claims: UserClaimsDto, officeId: string, mode: "READ" | "WRITE"): void {
    const check = validateOfficeId(officeId);
    if (!check.valid) {
      throw new DeptException(400, ErrorCodeEnum.VALIDATION_ERROR, check.reason ?? "Invalid officeId");
    }
    const [officeDept, officeDist] = officeId.split("_");
    this.assertAuthorized(claims, mode, {
      deptCode: officeDept,
      districtCode: officeDist,
    });
  }

  private toOfficeDto(entity: OfficeEntity): OfficeDto {
    return {
      officeId: entity.officeId,
      officeCode: entity.officeCode,
      directoryKey: entity.directoryKey,
      name: entity.name,
      deptCode: entity.deptCode,
      stateCode: entity.stateCode,
      districtCode: entity.districtCode,
      headName: entity.headName,
      headDesignation: entity.headDesignation,
      headEmail: entity.headEmail,
      headPhone: entity.headPhone,
      officeType: entity.officeType,
      taluka: entity.taluka,
      categories: entity.categories ?? [],
      headAisId: entity.headAisId,
      is24x7: Boolean(entity.is24x7),
      coveredAreas: entity.coveredAreas ?? [],
      highways: entity.highways ?? [],
      status: entity.status,
      otpStatus: entity.otpStatus ?? "PENDING",
      otpResentAt: entity.otpResentAt,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }

  private toUnclaimedDto(entity: UnclaimedIssueEntity): UnclaimedIssueDto {
    return {
      semanticIssueId: entity.semanticIssueId,
      deptCode: entity.deptCode,
      stateCode: entity.stateCode,
      districtCode: entity.districtCode,
      subcategory: entity.subcategory,
      severity: entity.severity,
      status: entity.status,
      reportedAddress: entity.reportedAddress,
      areaName: entity.areaName,
      reason: entity.reason,
      reportedAt: entity.reportedAt,
      slaDeadlineEpoch: entity.slaDeadlineEpoch,
    };
  }

  private computeEscalationLevel(issue: IssueSummaryEntity): EscalationItemDto["escalationLevel"] {
    const nowSec = this.nowEpochSec();
    const deadline = issue.slaDeadlineEpoch ?? Number(issue.GSI3_SK ?? 0);
    if (!deadline) {
      return "MONITORING";
    }
    if (nowSec >= deadline) {
      return "BREACH_24H";
    }
    const remainingHours = (deadline - nowSec) / 3600;
    const elapsedHours = DEFAULT_SLA_HOURS - remainingHours;
    if (elapsedHours >= ESCALATION_THRESHOLDS_HOURS.WARNING) {
      return "WARNING_12H";
    }
    if (issue.status === "REPORTED" && elapsedHours >= ESCALATION_THRESHOLDS_HOURS.UNACK_OFFICE_HEAD) {
      return "UNACK_4H";
    }
    return "MONITORING";
  }

  private async getEffectiveEmailAllowlist(): Promise<string[]> {
    const dynamicList = await this.adminRepo.getGlobalAllowedEmailDomains();
    return dynamicList && dynamicList.length > 0 ? dynamicList : [...ALLOWED_EMAIL_DOMAINS];
  }

  private is24x7Office(office: OfficeEntity): boolean {
    const t = (office.officeType ?? "").toUpperCase();
    return Boolean(office.is24x7) || t.includes("24X7") || t.includes("DISASTER");
  }

  // ---------------------------------------------------------------------------
  // Seed Data Read Endpoints
  // ---------------------------------------------------------------------------

  async getDistricts(claims: UserClaimsDto, stateCode?: string): Promise<DistrictSeedItem[]> {
    if (!claims || !claims.userId || !claims.role) {
      throw new DeptException(401, ErrorCodeEnum.UNAUTHORIZED, "Authentication claims are missing");
    }
    if (claims.role !== "DEPT_HEAD" && claims.role !== "ADMIN") {
      throw new DeptException(
        403,
        ErrorCodeEnum.CROSS_DEPARTMENT_FORBIDDEN,
        `Role ${claims.role} is not permitted to read district seed data`
      );
    }
    return this.seedRepo.getDistricts(stateCode);
  }

  async getAreas(
    claims: UserClaimsDto,
    stateCode: string,
    districtCode: string,
    taluka?: string,
    areaType?: string
  ): Promise<AreaSeedItem[]> {
    if (!claims || !claims.userId || !claims.role) {
      throw new DeptException(401, ErrorCodeEnum.UNAUTHORIZED, "Authentication claims are missing");
    }
    if (claims.role !== "DEPT_HEAD" && claims.role !== "ADMIN") {
      throw new DeptException(
        403,
        ErrorCodeEnum.CROSS_DEPARTMENT_FORBIDDEN,
        `Role ${claims.role} is not permitted to read area seed data`
      );
    }
    const cleanDist = (districtCode ?? claims.districtCode ?? "").trim().toUpperCase();
    if (!cleanDist) {
      throw new DeptException(400, ErrorCodeEnum.VALIDATION_ERROR, "districtCode is required");
    }
    return this.seedRepo.getAreas(stateCode, cleanDist, taluka, areaType);
  }

  async getIssueCategories(
    claims: UserClaimsDto,
    query?: DeptScopeQuery
  ): Promise<IssueMapSeedItem[]> {
    if (!claims || !claims.userId || !claims.role) {
      throw new DeptException(401, ErrorCodeEnum.UNAUTHORIZED, "Authentication claims are missing");
    }
    if (claims.role !== "DEPT_HEAD" && claims.role !== "ADMIN") {
      throw new DeptException(
        403,
        ErrorCodeEnum.CROSS_DEPARTMENT_FORBIDDEN,
        `Role ${claims.role} is not permitted to read issue categories`
      );
    }
    const targetDept = (
      claims.role === "ADMIN" ? query?.deptCode || claims.deptCode : claims.deptCode
    )
      .trim()
      .toUpperCase();
    if (!targetDept || targetDept === "ALL") {
      return [];
    }
    if (
      claims.role === "DEPT_HEAD" &&
      query?.deptCode &&
      query.deptCode.trim().toUpperCase() !== targetDept
    ) {
      throw new DeptException(
        403,
        ErrorCodeEnum.CROSS_DEPARTMENT_FORBIDDEN,
        `Cross-department access forbidden: token=${targetDept}, requested=${query.deptCode}`
      );
    }
    const items = await this.seedRepo.getIssueMap(targetDept);
    return items.filter(
      (item) => !item.deptCode || item.deptCode.trim().toUpperCase() === targetDept
    );
  }

  private async resolveAutoOfficeCode(
    deptCode: string,
    stateCode: string,
    districtCode: string,
    req: CreateOfficeReq
  ): Promise<string> {
    const rawRequested = (req.officeCode ?? "").trim();
    if (rawRequested) {
      return rawRequested;
    }

    const areas = await this.seedRepo.getAreas(stateCode, districtCode);
    const coveredSet = new Set((req.coveredAreas ?? []).map((a) => a.trim().toLowerCase()));
    const matchedArea = areas.find(
      (a) =>
        coveredSet.has((a.areaName ?? "").trim().toLowerCase()) ||
        coveredSet.has((a.areaId ?? "").trim().toLowerCase()) ||
        (req.taluka && (a.taluka ?? "").trim().toLowerCase() === req.taluka.trim().toLowerCase())
    );

    const talukaSlug = (req.taluka ?? matchedArea?.taluka ?? "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "");
    const areaCode = (matchedArea?.defaultOfficeCode ?? matchedArea?.unitCode ?? "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_]/g, "");
    const nameSlug = (req.name ?? "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9 ]/g, " ")
      .split(/\s+/)
      .filter((w) => w && !["OFFICE", "DEPT", "DEPARTMENT", "SUBDIVISION", "WARD"].includes(w))
      .map((w) => w.slice(0, 3))
      .join("")
      .slice(0, 6);

    const baseCode = (areaCode || talukaSlug.slice(0, 4) || nameSlug || "HQ").slice(0, 8);
    const existingOffices = await this.adminRepo.listOffices(deptCode, districtCode);
    const existingIds = new Set(existingOffices.map((o) => o.officeId.toUpperCase()));

    let candidate = baseCode;
    let counter = 2;
    while (existingIds.has(`${deptCode}_${districtCode}_${candidate}`.toUpperCase())) {
      candidate = `${baseCode.slice(0, 6)}${counter}`;
      counter += 1;
    }
    return candidate;
  }

  // ---------------------------------------------------------------------------
  // Dashboard & Offices CRUD
  // ---------------------------------------------------------------------------

  async getDashboard(claims: UserClaimsDto, query?: DeptScopeQuery): Promise<DeptDashboardRes> {
    const scope = this.assertAuthorized(claims, "READ", query);
    const [offices, unclaimed, pendingSla] = await Promise.all([
      this.adminRepo.listOffices(scope.deptCode, scope.districtCode),
      this.adminRepo.listUnclaimedIssues(scope.deptCode, scope.districtCode),
      this.adminRepo.listPendingSlaIssues(scope.deptCode, scope.districtCode),
    ]);

    const activeOffices = offices.filter((o) => o.status === "ACTIVE");
    const disasterSquad24x7Count = activeOffices.filter((o) => this.is24x7Office(o)).length;

    let unack4h = 0;
    let warning12h = 0;
    let breach24h = 0;

    for (const issue of pendingSla) {
      const level = this.computeEscalationLevel(issue);
      if (level === "UNACK_4H") unack4h++;
      else if (level === "WARNING_12H") warning12h++;
      else if (level === "BREACH_24H") breach24h++;
    }

    return {
      deptCode: scope.deptCode,
      districtCode: scope.districtCode,
      activeOfficesCount: activeOffices.length,
      disasterSquad24x7Count,
      unclaimedCount: unclaimed.length,
      pendingSlaCount: pendingSla.length,
      escalationCounts: { unack4h, warning12h, breach24h },
      generatedAt: this.nowIso(),
    };
  }

  async listOffices(claims: UserClaimsDto, query?: DeptScopeQuery): Promise<OfficeDto[]> {
    const scope = this.assertAuthorized(claims, "READ", query);
    const offices = await this.adminRepo.listOffices(scope.deptCode, scope.districtCode);
    return offices.map((o) => this.toOfficeDto(o));
  }

  async createOffice(claims: UserClaimsDto, req: CreateOfficeReq): Promise<OfficeDto> {
    const scope = this.assertAuthorized(claims, "WRITE", {
      deptCode: req.deptCode,
      stateCode: req.stateCode,
      districtCode: req.districtCode,
    });

    if (!req.name || !req.headName || !req.headDesignation || !req.headEmail) {
      throw new DeptException(
        400,
        ErrorCodeEnum.VALIDATION_ERROR,
        "name, headName, headDesignation, and headEmail are required"
      );
    }

    const allowlist = await this.getEffectiveEmailAllowlist();
    if (!isAllowedGovEmail(req.headEmail, allowlist)) {
      throw new DeptException(
        400,
        ErrorCodeEnum.VALIDATION_ERROR,
        `Email domain is not in allowed list: ${allowlist.join(", ")}`,
        `Rejected email: ${req.headEmail}`,
        [{ field: "headEmail", message: "Must belong to an allowlisted government or utility domain" }]
      );
    }

    const resolvedOfficeCode = await this.resolveAutoOfficeCode(
      scope.deptCode,
      scope.stateCode,
      scope.districtCode,
      req
    );

    let officeId: string;
    let directoryKey: string;
    try {
      officeId = buildOfficeId(scope.deptCode, scope.districtCode, resolvedOfficeCode);
      directoryKey = buildDirectoryKey(scope.districtCode, resolvedOfficeCode, scope.deptCode);
    } catch (err: unknown) {
      throw new DeptException(
        400,
        ErrorCodeEnum.VALIDATION_ERROR,
        err instanceof Error ? err.message : "Invalid officeId"
      );
    }

    const cleanOfficeCode = officeId.slice(`${scope.deptCode}_${scope.districtCode}_`.length);
    const now = this.nowIso();
    const is24x7 =
      Boolean(req.is24x7) ||
      (req.officeType ?? "").toUpperCase().includes("24X7") ||
      (req.officeType ?? "").toUpperCase().includes("DISASTER");

    const entity: OfficeEntity = {
      PK: `OFFICE#${officeId}`,
      SK: "META",
      GSI1_PK: `DEPT#${scope.deptCode}#${scope.districtCode}`,
      GSI1_SK: `OFFICE#${officeId}`,
      entityType: "OFFICE",
      officeId,
      officeCode: cleanOfficeCode,
      directoryKey,
      name: req.name.trim(),
      deptCode: scope.deptCode,
      stateCode: scope.stateCode,
      districtCode: scope.districtCode,
      taluka: req.taluka?.trim(),
      categories: req.categories ?? [],
      headName: req.headName.trim(),
      headDesignation: req.headDesignation.trim(),
      headEmail: req.headEmail.trim().toLowerCase(),
      headPhone: req.headPhone?.trim(),
      headAisId: req.headAisId?.trim(),
      officeType: (req.officeType ?? "BOTH").trim().toUpperCase(),
      is24x7,
      coveredAreas: req.coveredAreas ?? [],
      highways: req.highways ?? [],
      status: "ACTIVE",
      otpStatus: "PENDING",
      createdAt: now,
      updatedAt: now,
      createdBy: claims.userId,
    };

    const created = await this.adminRepo.createOffice(entity);
    return this.toOfficeDto(created);
  }

  async getOfficeDetail(
    claims: UserClaimsDto,
    officeId: string
  ): Promise<{ office: OfficeDto; issueCount: number; slaCompliancePct: number; recentIssues: EscalationItemDto[] }> {
    const check = validateOfficeId(officeId);
    if (!check.valid) {
      throw new DeptException(400, ErrorCodeEnum.VALIDATION_ERROR, check.reason ?? "Invalid officeId");
    }
    const office = await this.adminRepo.getOffice(officeId);
    if (!office) {
      const [officeDept] = officeId.split("_");
      if (isCanonicalDeptCode(officeDept)) {
        this.assertOfficeScope(claims, officeId, "READ");
      } else {
        this.assertAuthorized(claims, "READ");
      }
      throw new DeptException(404, ErrorCodeEnum.ISSUE_NOT_FOUND, `Office ${officeId} not found`);
    }
    this.assertAuthorized(claims, "READ", {
      deptCode: office.deptCode,
      districtCode: office.districtCode,
    });
    const [deptIssues, indexedOfficeIssues] = await Promise.all([
      this.adminRepo.listDeptIssues(office.deptCode, office.districtCode),
      this.adminRepo.listOfficeIssues ? this.adminRepo.listOfficeIssues(officeId) : Promise.resolve([]),
    ]);

    const normalizedTarget = officeId.replace(/^OFFICE#/, "").trim().toUpperCase();
    const byId = new Map<string, IssueSummaryEntity>();
    // Prefer full METADATA rows from listDeptIssues, then backfill any OFFICE_INDEX-only rows
    for (const iss of deptIssues) {
      const issOffice = String(iss.officeId ?? "").replace(/^OFFICE#/, "").trim().toUpperCase();
      if (issOffice === normalizedTarget && iss.semanticIssueId) {
        byId.set(iss.semanticIssueId, iss);
      }
    }
    for (const idxRow of indexedOfficeIssues) {
      if (idxRow.semanticIssueId && !byId.has(idxRow.semanticIssueId)) {
        byId.set(idxRow.semanticIssueId, idxRow);
      }
    }

    const officeIssues = Array.from(byId.values()).sort((a, b) => {
      const ta = Date.parse(a.createdAt ?? a.reportedAt ?? a.updatedAt ?? "") || 0;
      const tb = Date.parse(b.createdAt ?? b.reportedAt ?? b.updatedAt ?? "") || 0;
      return tb - ta;
    });

    const closedStatuses = new Set(["CLOSED", "CLOSED_AI_VERIFIED", "RESOLVED", "VERIFIED"]);
    const nowSec = this.nowEpochSec();
    const breachedCount = officeIssues.filter((iss) => {
      const isClosed = closedStatuses.has((iss.status ?? "").toUpperCase());
      const deadline = iss.slaDeadlineEpoch ?? iss.aiDeadlineAt ?? Number(iss.GSI3_SK ?? 0);
      return !isClosed && deadline > 0 && nowSec >= deadline;
    }).length;
    const slaCompliancePct =
      officeIssues.length > 0
        ? Number((((officeIssues.length - breachedCount) / officeIssues.length) * 100).toFixed(1))
        : 0;

    const recentIssues: EscalationItemDto[] = officeIssues.slice(0, 100).map((issue) => ({
      semanticIssueId: issue.semanticIssueId,
      deptCode: issue.deptCode,
      districtCode: issue.districtCode,
      officeId: issue.officeId || office.officeId,
      subcategory: issue.subcategory,
      severity: issue.severity,
      status: issue.status,
      reportedAddress: issue.reportedAddress,
      areaName: issue.areaName,
      createdAt: issue.createdAt ?? issue.reportedAt,
      slaDeadlineEpoch: issue.slaDeadlineEpoch ?? issue.aiDeadlineAt ?? Number(issue.GSI3_SK ?? 0),
      escalationLevel: this.computeEscalationLevel(issue),
      nudgeCount: issue.nudgeCount ?? 0,
      lastNudgeAt: issue.lastNudgeAt,
    }));
    return {
      office: this.toOfficeDto(office),
      issueCount: officeIssues.length,
      slaCompliancePct,
      recentIssues,
    };
  }

  async updateOffice(
    claims: UserClaimsDto,
    officeId: string,
    req: UpdateOfficeReq
  ): Promise<OfficeDto> {
    this.assertOfficeScope(claims, officeId, "WRITE");

    if (req.headEmail) {
      const allowlist = await this.getEffectiveEmailAllowlist();
      if (!isAllowedGovEmail(req.headEmail, allowlist)) {
        throw new DeptException(
          400,
          ErrorCodeEnum.VALIDATION_ERROR,
          `Email domain is not in allowed list: ${allowlist.join(", ")}`
        );
      }
    }

    const updated = await this.adminRepo.updateOffice(officeId, {
      ...req,
      headEmail: req.headEmail ? req.headEmail.trim().toLowerCase() : undefined,
      updatedAt: this.nowIso(),
    });
    return this.toOfficeDto(updated);
  }

  async resendOfficeOtp(claims: UserClaimsDto, officeId: string): Promise<OfficeDto> {
    this.assertOfficeScope(claims, officeId, "WRITE");
    const updated = await this.adminRepo.recordOtpResend(officeId, this.nowIso());
    return this.toOfficeDto(updated);
  }

  // ---------------------------------------------------------------------------
  // Escalations & Unclaimed Queue
  // ---------------------------------------------------------------------------

  async getEscalations(
    claims: UserClaimsDto,
    query?: DeptScopeQuery
  ): Promise<{ escalations: EscalationItemDto[]; unclaimed: UnclaimedIssueDto[] }> {
    const scope = this.assertAuthorized(claims, "READ", query);
    const [pendingSla, unclaimed] = await Promise.all([
      this.adminRepo.listPendingSlaIssues(scope.deptCode, scope.districtCode),
      this.adminRepo.listUnclaimedIssues(scope.deptCode, scope.districtCode),
    ]);

    const escalations: EscalationItemDto[] = pendingSla.map((issue) => ({
      semanticIssueId: issue.semanticIssueId,
      deptCode: issue.deptCode,
      districtCode: issue.districtCode,
      officeId: issue.officeId,
      subcategory: issue.subcategory,
      severity: issue.severity,
      status: issue.status,
      slaDeadlineEpoch: issue.slaDeadlineEpoch ?? Number(issue.GSI3_SK ?? 0),
      escalationLevel: this.computeEscalationLevel(issue),
      nudgeCount: issue.nudgeCount ?? 0,
      lastNudgeAt: issue.lastNudgeAt,
    }));

    return {
      escalations,
      unclaimed: unclaimed.map((u) => this.toUnclaimedDto(u)),
    };
  }

  async assignUnclaimedIssue(
    claims: UserClaimsDto,
    semanticIssueId: string,
    req: AssignUnclaimedIssueReq
  ): Promise<{
    semanticIssueId: string;
    officeId: string;
    status: string;
    slaDeadlineEpoch: number;
  }> {
    const scope = this.assertAuthorized(claims, "WRITE");
    const officeCheck = validateOfficeId(req.officeId);
    if (!officeCheck.valid) {
      throw new DeptException(
        400,
        ErrorCodeEnum.VALIDATION_ERROR,
        officeCheck.reason ?? "Invalid officeId"
      );
    }

    const office = await this.adminRepo.getOffice(req.officeId);
    if (!office) {
      throw new DeptException(
        404,
        ErrorCodeEnum.ISSUE_NOT_FOUND,
        `Target office ${req.officeId} not found`
      );
    }
    if (office.deptCode !== scope.deptCode || office.districtCode !== scope.districtCode) {
      throw new DeptException(
        403,
        ErrorCodeEnum.CROSS_DEPARTMENT_FORBIDDEN,
        `Cannot assign issue to office ${req.officeId} outside ${scope.deptCode}/${scope.districtCode}`
      );
    }

    const slaDeadlineEpoch = this.nowEpochSec() + DEFAULT_SLA_HOURS * 3600;
    await this.adminRepo.assignUnclaimedIssue({
      deptCode: scope.deptCode,
      districtCode: scope.districtCode,
      semanticIssueId,
      officeId: req.officeId,
      slaDeadlineEpoch,
      assignedBy: claims.userId,
      note: req.note,
      nowIso: this.nowIso(),
    });

    return {
      semanticIssueId,
      officeId: req.officeId,
      status: "REPORTED",
      slaDeadlineEpoch,
    };
  }

  async nudgeEscalation(
    claims: UserClaimsDto,
    semanticIssueId: string,
    req: NudgeEscalationReq
  ): Promise<{ semanticIssueId: string; nudgeCount: number; lastNudgeAt: string }> {
    this.assertAuthorized(claims, "WRITE");
    if (req.officeId) {
      this.assertOfficeScope(claims, req.officeId, "WRITE");
    }
    return this.adminRepo.recordEscalationNudge(
      semanticIssueId,
      this.nowIso(),
      claims.userId,
      req.message
    );
  }

  // ---------------------------------------------------------------------------
  // Territory Map, Reports, & Settings
  // ---------------------------------------------------------------------------

  async getTerritoryMap(claims: UserClaimsDto, query?: DeptScopeQuery): Promise<TerritoryMapRes> {
    const scope = this.assertAuthorized(claims, "READ", query);
    const [offices, areas, highways, districts, deptIssues, boundary] = await Promise.all([
      this.adminRepo.listOffices(scope.deptCode, scope.districtCode),
      this.seedRepo.getAreas(scope.stateCode, scope.districtCode),
      this.seedRepo.getHighways(),
      this.seedRepo.getDistricts(scope.stateCode),
      this.adminRepo.listDeptIssues(scope.deptCode, scope.districtCode),
      this.seedRepo.getDistrictBoundary
        ? this.seedRepo.getDistrictBoundary(scope.districtCode)
        : Promise.resolve(null),
    ]);

    const districtMeta = districts.find(
      (d) => d.districtCode.toUpperCase() === scope.districtCode.toUpperCase()
    );
    const centerLat = districtMeta?.lat ?? 18.5204;
    const centerLng = districtMeta?.lng ?? 73.8567;
    const nowSec = this.nowEpochSec();

    return {
      deptCode: scope.deptCode,
      stateCode: scope.stateCode,
      districtCode: scope.districtCode,
      districtName: districtMeta?.districtName ?? scope.districtCode,
      districtCenter: { lat: centerLat, lng: centerLng },
      districtBounds: boundary?.bounds,
      districtBoundary: boundary?.polygon,
      offices: offices.map((o, idx) => {
        const coveredSet = new Set((o.coveredAreas ?? []).map((a) => a.trim().toLowerCase()));
        const matchedAreas = areas.filter(
          (a) =>
            (coveredSet.has((a.areaName ?? "").trim().toLowerCase()) ||
              coveredSet.has((a.unitName ?? "").trim().toLowerCase()) ||
              coveredSet.has((a.areaId ?? "").trim().toLowerCase())) &&
            typeof a.lat === "number" &&
            typeof a.lng === "number"
        );
        const officeLat =
          matchedAreas.length > 0
            ? Number(
                (
                  matchedAreas.reduce((sum, a) => sum + (a.lat ?? centerLat), 0) /
                  matchedAreas.length
                ).toFixed(5)
              )
            : Number((centerLat + ((idx % 5) - 2) * 0.015).toFixed(5));
        const officeLng =
          matchedAreas.length > 0
            ? Number(
                (
                  matchedAreas.reduce((sum, a) => sum + (a.lng ?? centerLng), 0) /
                  matchedAreas.length
                ).toFixed(5)
              )
            : Number((centerLng + ((Math.floor(idx / 5) % 5) - 2) * 0.018).toFixed(5));

        const officeIssues = deptIssues.filter((iss) => iss.officeId === o.officeId);
        const breachedCount = officeIssues.filter(
          (iss) => iss.slaDeadlineEpoch && nowSec >= iss.slaDeadlineEpoch
        ).length;
        const slaCompliancePct =
          officeIssues.length > 0
            ? Number(
                (((officeIssues.length - breachedCount) / officeIssues.length) * 100).toFixed(1)
              )
            : 0;

        return {
          officeId: o.officeId,
          officeCode: o.officeCode,
          name: o.name,
          headName: o.headName,
          officeType: o.officeType,
          is24x7: this.is24x7Office(o),
          coveredAreas: o.coveredAreas ?? [],
          categories: o.categories ?? [],
          highways: o.highways ?? [],
          status: o.status,
          slaCompliancePct,
          lat: officeLat,
          lng: officeLng,
        };
      }),
      areas,
      highways: Array.isArray(highways)
        ? highways.filter((h) => Array.isArray(h?.districtCodes) && h.districtCodes.includes(scope.districtCode))
        : [],
      issues: deptIssues
        .filter((iss) => typeof iss.latitude === "number" && typeof iss.longitude === "number")
        .map((iss) => ({
          semanticIssueId: iss.semanticIssueId,
          officeId: iss.officeId || "",
          subcategory: iss.subcategory,
          status: iss.status,
          severity: iss.severity,
          reportedAddress: iss.reportedAddress,
          lat: iss.latitude as number,
          lng: iss.longitude as number,
        })),
    };
  }

  async getReports(claims: UserClaimsDto, query?: DeptScopeQuery): Promise<DeptReportsRes> {
    const scope = this.assertAuthorized(claims, "READ", query);
    const [offices, unclaimed, pendingSla, rawAllIssues] = await Promise.all([
      this.adminRepo.listOffices(scope.deptCode, scope.districtCode),
      this.adminRepo.listUnclaimedIssues(scope.deptCode, scope.districtCode),
      this.adminRepo.listPendingSlaIssues(scope.deptCode, scope.districtCode),
      this.adminRepo.listDeptIssues(scope.deptCode, scope.districtCode),
    ]);

    const daysMatch = (query?.range ?? "").trim().toLowerCase().match(/^(\d+)d$/);
    const rangeDays = daysMatch ? Number(daysMatch[1]) : 0;
    const cutoffMs = rangeDays > 0 ? this.nowFn() - rangeDays * 86_400_000 : 0;
    const allIssues = cutoffMs > 0
      ? rawAllIssues.filter((iss) => {
          const ts = Date.parse(iss.createdAt ?? iss.reportedAt ?? iss.updatedAt ?? "");
          return Number.isNaN(ts) || ts >= cutoffMs;
        })
      : rawAllIssues;

    const bySeverity: Record<string, number> = {};
    const byStatus: Record<string, number> = {};

    for (const issue of allIssues) {
      bySeverity[issue.severity] = (bySeverity[issue.severity] ?? 0) + 1;
      byStatus[issue.status] = (byStatus[issue.status] ?? 0) + 1;
    }

    const closedStatuses = new Set(["CLOSED", "CLOSED_AI_VERIFIED", "RESOLVED", "VERIFIED"]);
    const closedIssues = allIssues.filter((i) => closedStatuses.has((i.status ?? "").toUpperCase()));
    const nowSec = this.nowEpochSec();
    const breachedPending = pendingSla.filter((i) => {
      const deadline = i.slaDeadlineEpoch ?? i.aiDeadlineAt ?? Number(i.GSI3_SK ?? 0);
      return deadline > 0 && nowSec >= deadline;
    }).length;

    const totalEvaluated = closedIssues.length + pendingSla.length;
    const onTimeSlaPct =
      totalEvaluated > 0
        ? Number((((totalEvaluated - breachedPending) / totalEvaluated) * 100).toFixed(1))
        : 0;

    const aiVerifiedCount = closedIssues.filter(
      (i) => (i.status ?? "").toUpperCase() === "CLOSED_AI_VERIFIED"
    ).length;
    const aiVerifiedPct =
      closedIssues.length > 0
        ? Number(((aiVerifiedCount / closedIssues.length) * 100).toFixed(1))
        : 0;

    const calcAvgHours = (list: IssueSummaryEntity[]): number => {
      const durations: number[] = [];
      for (const iss of list) {
        const startMs = Date.parse(iss.createdAt ?? iss.reportedAt ?? "");
        const endMs = Date.parse(iss.updatedAt ?? "");
        if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs >= startMs) {
          durations.push((endMs - startMs) / 3_600_000);
        }
      }
      if (durations.length === 0) return 0;
      return Number((durations.reduce((a, b) => a + b, 0) / durations.length).toFixed(1));
    };

    const avgResolutionHours = calcAvgHours(closedIssues);

    const areaTypeStats: Record<"Urban" | "Rural" | "Both", number[]> = {
      Urban: [],
      Rural: [],
      Both: [],
    };

    const leaderboard = offices.map((o) => {
      const oIssues = allIssues.filter(
        (i) => String(i.officeId ?? "").replace(/^OFFICE#/, "").toUpperCase() === o.officeId.toUpperCase()
      );
      const oClosedList = oIssues.filter((i) => closedStatuses.has((i.status ?? "").toUpperCase()));
      const oClosed = oClosedList.length;
      const oBreached = oIssues.filter((i) => {
        const deadline = i.slaDeadlineEpoch ?? i.aiDeadlineAt ?? Number(i.GSI3_SK ?? 0);
        return !closedStatuses.has((i.status ?? "").toUpperCase()) && deadline > 0 && nowSec >= deadline;
      }).length;
      const compliancePct =
        oIssues.length > 0
          ? Number((((oIssues.length - oBreached) / oIssues.length) * 100).toFixed(1))
          : 0;
      const rawType = (o.officeType ?? "").toUpperCase();
      const labelType: "Urban" | "Rural" | "Both" =
        rawType === "URBAN" || rawType === "WARD"
          ? "Urban"
          : rawType === "RURAL" || rawType === "SUBDIV"
            ? "Rural"
            : "Both";
      if (oIssues.length > 0) {
        areaTypeStats[labelType].push(compliancePct);
      }

      return {
        officeId: o.officeId,
        officeCode: o.officeCode,
        officeName: o.name,
        officeHeadName: o.headName,
        closedCount: oClosed,
        avgSlaHours: calcAvgHours(oClosedList),
        compliancePct,
      };
    });

    leaderboard.sort((a, b) => b.compliancePct - a.compliancePct || b.closedCount - a.closedCount);

    // Compute real monthly SLA trend from actual issue timestamps (no synthetic data)
    const monthBuckets = new Map<string, { label: string; total: number; breached: number }>();
    const shortMonths = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    for (const iss of allIssues) {
      const ms = Date.parse(iss.createdAt ?? iss.reportedAt ?? iss.updatedAt ?? "");
      if (Number.isNaN(ms)) continue;
      const d = new Date(ms);
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
      const label = `${shortMonths[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(-2)}`;
      const bucket = monthBuckets.get(key) ?? { label, total: 0, breached: 0 };
      bucket.total += 1;
      const deadline = iss.slaDeadlineEpoch ?? iss.aiDeadlineAt ?? Number(iss.GSI3_SK ?? 0);
      if (!closedStatuses.has((iss.status ?? "").toUpperCase()) && deadline > 0 && nowSec >= deadline) {
        bucket.breached += 1;
      }
      monthBuckets.set(key, bucket);
    }
    const slaTrend = Array.from(monthBuckets.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-6)
      .map(([, b]) => ({
        month: b.label,
        slaPct: b.total > 0 ? Number((((b.total - b.breached) / b.total) * 100).toFixed(1)) : 0,
      }));

    const complianceByAreaType = (["Urban", "Rural", "Both"] as const).map((areaType) => {
      const vals = areaTypeStats[areaType];
      const slaPct =
        vals.length > 0
          ? Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1))
          : 0;
      return { areaType, slaPct };
    });

    return {
      deptCode: scope.deptCode,
      districtCode: scope.districtCode,
      totalOffices: offices.length,
      activeOffices: offices.filter((o) => o.status === "ACTIVE").length,
      unclaimedBacklog: unclaimed.length,
      openSlaIssues: pendingSla.length,
      closedIssuesCount: closedIssues.length,
      avgResolutionHours,
      onTimeSlaPct,
      aiVerifiedPct,
      slaTrend,
      complianceByAreaType,
      leaderboard,
      bySeverity,
      byStatus,
      generatedAt: this.nowIso(),
    };
  }

  async getSettings(claims: UserClaimsDto, query?: DeptScopeQuery): Promise<DeptSettingsEntity> {
    const scope = this.assertAuthorized(claims, "READ", query);
    const [existing, offices] = await Promise.all([
      this.adminRepo.getDeptSettings(scope.stateCode, scope.districtCode, scope.deptCode),
      this.adminRepo.listOffices(scope.deptCode, scope.districtCode),
    ]);
    if (existing) {
      return { ...existing, totalOfficesCount: offices.length };
    }
    const allowlist = await this.getEffectiveEmailAllowlist();
    return {
      PK: `DEPT#${scope.stateCode}#${scope.districtCode}`,
      SK: `SETTINGS#${scope.deptCode}`,
      GSI1_PK: `DEPT#${scope.deptCode}#${scope.districtCode}`,
      GSI1_SK: `SETTINGS#${scope.deptCode}`,
      entityType: "DEPT_SETTINGS",
      stateCode: scope.stateCode,
      districtCode: scope.districtCode,
      deptCode: scope.deptCode,
      totalOfficesCount: offices.length,
      defaultSlaHours: DEFAULT_SLA_HOURS,
      unackEscalateHours: ESCALATION_THRESHOLDS_HOURS.UNACK_OFFICE_HEAD,
      warningEscalateHours: ESCALATION_THRESHOLDS_HOURS.WARNING,
      breachEscalateHours: ESCALATION_THRESHOLDS_HOURS.BREACH_DEPT_HEAD,
      socialEscalationEnabled: false,
      allowedEmailDomains: allowlist,
      updatedAt: this.nowIso(),
      updatedBy: "SYSTEM_DEFAULT",
    };
  }

  async updateSettings(
    claims: UserClaimsDto,
    req: UpdateDeptSettingsReq,
    query?: DeptScopeQuery
  ): Promise<DeptSettingsEntity> {
    const scope = this.assertAuthorized(claims, "WRITE", query);
    const current = await this.getSettings(claims, query);
    const next: DeptSettingsEntity = {
      ...current,
      firstName: req.firstName !== undefined ? req.firstName.trim() : current.firstName,
      lastName: req.lastName !== undefined ? req.lastName.trim() : current.lastName,
      designation: req.designation !== undefined ? req.designation.trim() : current.designation,
      mobile: req.mobile !== undefined ? req.mobile.trim() : current.mobile,
      defaultSlaHours: req.defaultSlaHours ?? current.defaultSlaHours,
      unackEscalateHours: req.unackEscalateHours ?? current.unackEscalateHours,
      warningEscalateHours: req.warningEscalateHours ?? current.warningEscalateHours,
      breachEscalateHours: req.breachEscalateHours ?? current.breachEscalateHours,
      socialEscalationEnabled: req.socialEscalationEnabled ?? current.socialEscalationEnabled,
      allowedEmailDomains: req.allowedEmailDomains ?? current.allowedEmailDomains,
      updatedAt: this.nowIso(),
      updatedBy: claims.userId,
    };
    const saved = await this.adminRepo.upsertDeptSettings(next);
    return { ...saved, totalOfficesCount: current.totalOfficesCount };
  }

  // ---------------------------------------------------------------------------
  // EventBridge Consumer: Source "jansetu.issue-core" / DetailType "issue.reported"
  // ---------------------------------------------------------------------------

  async handleIssueReportedEvent(detail: IssueReportedEventDetail): Promise<IssueRoutingResult> {
    const deptCode = (detail.deptCode ?? "").trim().toUpperCase();
    const stateCode = (detail.stateCode ?? DEFAULT_STATE_CODE).trim().toUpperCase();
    const districtCode = (detail.districtCode ?? "").trim().toUpperCase();

    if (!isCanonicalDeptCode(deptCode)) {
      throw new DeptException(
        400,
        ErrorCodeEnum.VALIDATION_ERROR,
        `Unsupported deptCode in issue.reported event: ${deptCode}`
      );
    }

    const nowIso = this.nowIso();
    const slaDeadlineEpoch =
      detail.slaDeadlineEpoch ?? detail.aiDeadlineAt ?? this.nowEpochSec() + DEFAULT_SLA_HOURS * 3600;
    const offices = await this.adminRepo.listOffices(deptCode, districtCode);
    const activeOffices = offices.filter((o) => o.status === "ACTIVE");

    // 1. Life-safety CRITICAL emergencies route immediately to a 24x7 / Disaster Squad office
    if (detail.severity === "CRITICAL") {
      const squad24x7 = activeOffices.find((o) => this.is24x7Office(o));
      if (squad24x7) {
        await this.adminRepo.routeIssueToOffice({
          deptCode,
          districtCode,
          semanticIssueId: detail.semanticIssueId,
          officeId: squad24x7.officeId,
          slaDeadlineEpoch,
          severity: detail.severity,
          subcategory: detail.subcategory,
          stateCode,
          areaName: detail.areaName,
          geohash5: detail.geohash5,
          nowIso,
        });
        return {
          semanticIssueId: detail.semanticIssueId,
          outcome: "ROUTED_24X7",
          officeId: squad24x7.officeId,
          deptCode,
          districtCode,
          reason: "CRITICAL life-safety issue routed to 24x7 Disaster Squad office",
        };
      }
    }

    // 2. Match active office by officeIdHint/officeId, directoryKeyHint, highwayCode, or coveredAreas
    let matched: OfficeEntity | undefined;
    const rawOfficeHint = (detail.officeIdHint ?? detail.officeId ?? "").replace(/^OFFICE#/, "").trim();
    if (rawOfficeHint && validateOfficeId(rawOfficeHint).valid) {
      matched = activeOffices.find((o) => o.officeId.toUpperCase() === rawOfficeHint.toUpperCase());
    }
    if (!matched && detail.directoryKeyHint) {
      matched = activeOffices.find((o) => o.directoryKey === detail.directoryKeyHint);
    }
    if (!matched && detail.highwayCode) {
      const hw = detail.highwayCode.trim().toUpperCase();
      matched = activeOffices.find((o) =>
        (o.highways ?? []).some((h) => h.trim().toUpperCase() === hw)
      );
    }
    if (!matched && detail.areaName) {
      const area = detail.areaName.trim().toLowerCase();
      matched = activeOffices.find((o) =>
        (o.coveredAreas ?? []).some((a) => a.trim().toLowerCase() === area)
      );
    }

    if (matched) {
      await this.adminRepo.routeIssueToOffice({
        deptCode,
        districtCode,
        semanticIssueId: detail.semanticIssueId,
        officeId: matched.officeId,
        slaDeadlineEpoch,
        severity: detail.severity,
        subcategory: detail.subcategory,
        stateCode,
        areaName: detail.areaName,
        geohash5: detail.geohash5,
        nowIso,
      });
      return {
        semanticIssueId: detail.semanticIssueId,
        outcome: "ROUTED_ACTIVE_OFFICE",
        officeId: matched.officeId,
        deptCode,
        districtCode,
        reason: `Matched active office ${matched.officeId}`,
      };
    }

    // 3. No active office matched -> queue in UNCLAIMED#{deptCode}#{districtCode}
    const unclaimedEntity: UnclaimedIssueEntity = {
      PK: `UNCLAIMED#${deptCode}#${districtCode}`,
      SK: `ISSUE#${detail.semanticIssueId}`,
      GSI1_PK: `DEPT#${deptCode}#${districtCode}`,
      GSI1_SK: `UNCLAIMED#${detail.semanticIssueId}`,
      entityType: "UNCLAIMED_ISSUE",
      semanticIssueId: detail.semanticIssueId,
      deptCode,
      stateCode,
      districtCode,
      subcategory: detail.subcategory,
      severity: detail.severity,
      status: detail.status ?? "REPORTED",
      reportedAddress: detail.reportedAddress ?? "Unknown location",
      areaName: detail.areaName,
      geohash5: detail.geohash5,
      latitude: detail.latitude,
      longitude: detail.longitude,
      reason:
        detail.severity === "CRITICAL"
          ? "CRITICAL issue had no active 24x7 or matching office"
          : "No active office matched area, highway, or office hint",
      reportedAt: detail.reportedAt ?? nowIso,
      slaDeadlineEpoch,
    };

    await this.adminRepo.putUnclaimedIssue(unclaimedEntity);
    return {
      semanticIssueId: detail.semanticIssueId,
      outcome: "QUEUED_UNCLAIMED",
      deptCode,
      districtCode,
      reason: unclaimedEntity.reason,
    };
  }
}
