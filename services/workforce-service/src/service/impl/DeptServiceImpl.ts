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

    if (!req.officeCode || !req.name || !req.headName || !req.headDesignation || !req.headEmail) {
      throw new DeptException(
        400,
        ErrorCodeEnum.VALIDATION_ERROR,
        "officeCode, name, headName, headDesignation, and headEmail are required"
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

    let officeId: string;
    let directoryKey: string;
    try {
      officeId = buildOfficeId(scope.deptCode, scope.districtCode, req.officeCode);
      directoryKey = buildDirectoryKey(scope.districtCode, req.officeCode, scope.deptCode);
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
      headName: req.headName.trim(),
      headDesignation: req.headDesignation.trim(),
      headEmail: req.headEmail.trim().toLowerCase(),
      headPhone: req.headPhone?.trim(),
      officeType: (req.officeType ?? "SUBDIV").trim().toUpperCase(),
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
  ): Promise<{ office: OfficeDto; issueCount: number }> {
    this.assertOfficeScope(claims, officeId, "READ");
    const office = await this.adminRepo.getOffice(officeId);
    if (!office) {
      throw new DeptException(404, ErrorCodeEnum.ISSUE_NOT_FOUND, `Office ${officeId} not found`);
    }
    const issues = await this.adminRepo.listDeptIssues(office.deptCode, office.districtCode);
    const issueCount = issues.filter((i) => i.officeId === officeId).length;
    return { office: this.toOfficeDto(office), issueCount };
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
    const [offices, areas, highways] = await Promise.all([
      this.adminRepo.listOffices(scope.deptCode, scope.districtCode),
      this.seedRepo.getAreas(scope.stateCode, scope.districtCode),
      this.seedRepo.getHighways(),
    ]);

    return {
      deptCode: scope.deptCode,
      stateCode: scope.stateCode,
      districtCode: scope.districtCode,
      offices: offices.map((o) => ({
        officeId: o.officeId,
        name: o.name,
        officeType: o.officeType,
        is24x7: this.is24x7Office(o),
        coveredAreas: o.coveredAreas ?? [],
        highways: o.highways ?? [],
        status: o.status,
      })),
      areas,
      highways: highways.filter((h) => h.districtCodes.includes(scope.districtCode)),
    };
  }

  async getReports(claims: UserClaimsDto, query?: DeptScopeQuery): Promise<DeptReportsRes> {
    const scope = this.assertAuthorized(claims, "READ", query);
    const [offices, unclaimed, pendingSla] = await Promise.all([
      this.adminRepo.listOffices(scope.deptCode, scope.districtCode),
      this.adminRepo.listUnclaimedIssues(scope.deptCode, scope.districtCode),
      this.adminRepo.listPendingSlaIssues(scope.deptCode, scope.districtCode),
    ]);

    const bySeverity: Record<string, number> = {};
    const byStatus: Record<string, number> = {};

    for (const issue of pendingSla) {
      bySeverity[issue.severity] = (bySeverity[issue.severity] ?? 0) + 1;
      byStatus[issue.status] = (byStatus[issue.status] ?? 0) + 1;
    }

    return {
      deptCode: scope.deptCode,
      districtCode: scope.districtCode,
      totalOffices: offices.length,
      activeOffices: offices.filter((o) => o.status === "ACTIVE").length,
      unclaimedBacklog: unclaimed.length,
      openSlaIssues: pendingSla.length,
      bySeverity,
      byStatus,
      generatedAt: this.nowIso(),
    };
  }

  async getSettings(claims: UserClaimsDto, query?: DeptScopeQuery): Promise<DeptSettingsEntity> {
    const scope = this.assertAuthorized(claims, "READ", query);
    const existing = await this.adminRepo.getDeptSettings(
      scope.stateCode,
      scope.districtCode,
      scope.deptCode
    );
    if (existing) {
      return existing;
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
      defaultSlaHours: req.defaultSlaHours ?? current.defaultSlaHours,
      unackEscalateHours: req.unackEscalateHours ?? current.unackEscalateHours,
      warningEscalateHours: req.warningEscalateHours ?? current.warningEscalateHours,
      breachEscalateHours: req.breachEscalateHours ?? current.breachEscalateHours,
      socialEscalationEnabled: req.socialEscalationEnabled ?? current.socialEscalationEnabled,
      allowedEmailDomains: req.allowedEmailDomains ?? current.allowedEmailDomains,
      updatedAt: this.nowIso(),
      updatedBy: claims.userId,
    };
    return this.adminRepo.upsertDeptSettings(next);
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
    const slaDeadlineEpoch = detail.slaDeadlineEpoch ?? this.nowEpochSec() + DEFAULT_SLA_HOURS * 3600;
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

    // 2. Match active office by officeIdHint, directoryKeyHint, highwayCode, or coveredAreas
    let matched: OfficeEntity | undefined;
    if (detail.officeIdHint && validateOfficeId(detail.officeIdHint).valid) {
      matched = activeOffices.find((o) => o.officeId === detail.officeIdHint);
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
