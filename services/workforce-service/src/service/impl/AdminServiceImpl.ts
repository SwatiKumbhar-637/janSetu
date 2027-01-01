import {
  ALLOWED_EMAIL_DOMAINS,
  DEPARTMENT_NAMES,
  isAllowedGovEmail,
  isCanonicalDeptCode,
} from "../../config/deptConstants";
import { ErrorCodeEnum } from "../../contracts/errorCodes";
import { UserClaimsDto } from "../../contracts/types";
import {
  AdminDashboardRes,
  AdminReportsRes,
  AiAuditEntity,
  AiAuditItemDto,
  AiOversightRes,
  CreateDepartmentReq,
  DepartmentDetailRes,
  DepartmentDto,
  DepartmentEntity,
  DepartmentOfficeSummaryDto,
  KillSwitchEntity,
  KillSwitchRes,
  ReassignDepartmentHeadReq,
  UpdateKillSwitchReq,
} from "../../dto/AdminModels";
import { OfficeEntity } from "../../dto/DeptModels";
import { DeptException } from "../../exception/DeptException";
import { IAdminRepo } from "../../repository/interfaces/IAdminRepo";
import { IAdminService } from "../interfaces/IAdminService";

const DEFAULT_STATE_CODE = "MH";
const DEPT_CODE_REGEX = /^[A-Z0-9_]{2,10}$/;

export class AdminServiceImpl implements IAdminService {
  private readonly adminRepo: IAdminRepo;
  private readonly nowFn: () => number;

  constructor(adminRepo: IAdminRepo, nowFn: () => number = () => Date.now()) {
    this.adminRepo = adminRepo;
    this.nowFn = nowFn;
  }

  private nowIso(): string {
    return new Date(this.nowFn()).toISOString();
  }

  /**
   * Fail-closed RBAC: only ADMIN role is permitted on /v1/admin/*.
   */
  private assertAdmin(claims: UserClaimsDto | undefined): UserClaimsDto {
    if (!claims || !claims.userId || !claims.role) {
      throw new DeptException(401, ErrorCodeEnum.UNAUTHORIZED, "Authentication claims are missing");
    }
    if (claims.role !== "ADMIN") {
      throw new DeptException(
        403,
        ErrorCodeEnum.CROSS_DEPARTMENT_FORBIDDEN,
        `Role ${claims.role} is not permitted to access Admin Portal`
      );
    }
    return claims;
  }

  private normalizeDeptCode(raw: string): string {
    const code = (raw ?? "").trim().toUpperCase();
    if (!code || (!isCanonicalDeptCode(code) && !DEPT_CODE_REGEX.test(code))) {
      throw new DeptException(
        400,
        ErrorCodeEnum.VALIDATION_ERROR,
        `Invalid department code: ${raw}. Must be canonical (RD, WS, DS, EL, SW, EN) or match ^[A-Z0-9_]{2,10}$`
      );
    }
    return code;
  }

  private normalizeDistrictCode(raw: string): string {
    const dist = (raw ?? "").trim().toUpperCase();
    if (!dist) {
      throw new DeptException(400, ErrorCodeEnum.VALIDATION_ERROR, "districtCode is required");
    }
    if (dist === "MUM") {
      throw new DeptException(
        400,
        ErrorCodeEnum.VALIDATION_ERROR,
        "Shared district code MUM is forbidden for new records; use MUS or MUC"
      );
    }
    return dist;
  }

  private async getEffectiveEmailAllowlist(): Promise<string[]> {
    const dynamic = await this.adminRepo.getGlobalAllowedEmailDomains();
    return dynamic && dynamic.length > 0 ? dynamic : [...ALLOWED_EMAIL_DOMAINS];
  }

  private async assertAllowedEmail(email: string): Promise<string> {
    const allowlist = await this.getEffectiveEmailAllowlist();
    if (!isAllowedGovEmail(email, allowlist)) {
      throw new DeptException(
        400,
        ErrorCodeEnum.VALIDATION_ERROR,
        `Email domain is not in allowed list: ${allowlist.join(", ")}`,
        `Rejected email: ${email}`,
        [{ field: "headEmail", message: "Must belong to an allowlisted government or utility domain" }]
      );
    }
    return email.trim().toLowerCase();
  }

  private toDepartmentDto(entity: DepartmentEntity): DepartmentDto {
    return {
      deptCode: entity.deptCode,
      deptName: entity.deptName,
      stateCode: entity.stateCode,
      districtCode: entity.districtCode,
      headName: entity.headName,
      headDesignation: entity.headDesignation,
      headEmail: entity.headEmail,
      headPhone: entity.headPhone,
      headAisId: entity.headAisId,
      areaType: entity.areaType ?? "BOTH",
      categories: entity.categories ?? [],
      status: entity.status,
      otpStatus: entity.otpStatus ?? "PENDING",
      otpResentAt: entity.otpResentAt,
      socialEscalationPolicy: Boolean(entity.socialEscalationPolicy),
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }

  private toOfficeSummaryDto(office: OfficeEntity): DepartmentOfficeSummaryDto {
    const officeType = (office.officeType ?? "").toUpperCase();
    return {
      officeId: office.officeId,
      officeCode: office.officeCode,
      name: office.name,
      headName: office.headName,
      headEmail: office.headEmail,
      officeType: office.officeType,
      is24x7: Boolean(office.is24x7) || officeType.includes("24X7") || officeType.includes("DISASTER"),
      status: office.status,
      otpStatus: office.otpStatus ?? "PENDING",
    };
  }

  private toAiAuditItemDto(item: AiAuditEntity): AiAuditItemDto {
    return {
      semanticIssueId: item.semanticIssueId,
      timestamp: item.timestamp,
      gate: item.gate,
      outcome: item.outcome,
      deptCode: item.deptCode,
      districtCode: item.districtCode,
      officeId: item.officeId,
      modelProvider: item.modelProvider,
      sceneMatchScore: item.sceneMatchScore,
      fixConfidenceScore: item.fixConfidenceScore,
      confidence:
        (item as unknown as { confidence?: number }).confidence ??
        item.fixConfidenceScore ??
        item.sceneMatchScore,
      categoryVisibility: item.categoryVisibility,
      reason: item.reason,
      latencyMs: item.latencyMs,
    };
  }

  private toKillSwitchRes(entity: KillSwitchEntity | null): KillSwitchRes {
    if (!entity) {
      return {
        enabled: false,
        reason: "Default active state (no kill-switch override set)",
        updatedBy: "SYSTEM_DEFAULT",
        updatedAt: this.nowIso(),
      };
    }
    return {
      enabled: Boolean(entity.enabled),
      reason: entity.reason ?? "",
      updatedBy: entity.updatedBy ?? "SYSTEM",
      updatedAt: entity.updatedAt,
    };
  }

  private async resolveSingleDepartment(
    deptCode: string,
    districtCode?: string,
    stateCode?: string
  ): Promise<DepartmentEntity> {
    const cleanDept = this.normalizeDeptCode(deptCode);
    const cleanDist = districtCode?.trim().toUpperCase();

    if (cleanDist && stateCode) {
      const exact = await this.adminRepo.getDepartment(
        stateCode.trim().toUpperCase(),
        cleanDist,
        cleanDept
      );
      if (!exact) {
        throw new DeptException(
          404,
          ErrorCodeEnum.ISSUE_NOT_FOUND,
          `Department ${cleanDept} not found in ${stateCode.toUpperCase()}/${cleanDist}`
        );
      }
      return exact;
    }

    const matches = await this.adminRepo.findDepartmentsByCode(cleanDept, cleanDist);
    if (matches.length === 0) {
      throw new DeptException(
        404,
        ErrorCodeEnum.ISSUE_NOT_FOUND,
        `Department ${cleanDept}${cleanDist ? ` in ${cleanDist}` : ""} not found`
      );
    }
    if (matches.length > 1) {
      throw new DeptException(
        400,
        ErrorCodeEnum.VALIDATION_ERROR,
        `Multiple districts found for department ${cleanDept}; specify districtCode`
      );
    }
    return matches[0];
  }

  private filterByRange<T extends { timestamp?: string }>(items: T[], range?: string): T[] {
    if (!range) return items;
    const daysMatch = range.trim().toLowerCase().match(/^(\d+)d$/);
    if (!daysMatch) return items;
    const days = Number(daysMatch[1]);
    if (!Number.isFinite(days) || days <= 0) return items;

    const cutoffMs = this.nowFn() - days * 86_400_000;
    return items.filter((item) => {
      if (!item.timestamp) return true;
      const ms = Date.parse(item.timestamp);
      return Number.isNaN(ms) || ms >= cutoffMs;
    });
  }

  // ---------------------------------------------------------------------------
  // Admin Service Methods
  // ---------------------------------------------------------------------------

  async getDashboard(claims: UserClaimsDto, range?: string): Promise<AdminDashboardRes> {
    this.assertAdmin(claims);
    const effectiveRange = range?.trim() || "30d";

    const [departments, fraudQueueCount, rawAudits, pendingSlaCount, killSwitch] =
      await Promise.all([
        this.adminRepo.listAllDepartments(),
        this.adminRepo.countFraudQueue(),
        this.adminRepo.listAiAudits({ limit: 500 }),
        this.adminRepo.countPendingSlaIssues(),
        this.adminRepo.getKillSwitch(),
      ]);

    const officesPerDept = await Promise.all(
      departments.map((d) =>
        this.adminRepo.listOfficesByDepartment(d.deptCode, d.districtCode).catch(() => [] as OfficeEntity[])
      )
    );

    let totalOffices = 0;
    const coveredVillageSet = new Set<string>();
    const enrichedDepts: DepartmentDto[] = departments.map((dept, idx) => {
      const deptOffices = officesPerDept[idx] ?? [];
      totalOffices += deptOffices.length;
      const deptVillageSet = new Set<string>();
      for (const off of deptOffices) {
        for (const area of off.coveredAreas ?? []) {
          const norm = area.trim().toLowerCase();
          if (norm) {
            deptVillageSet.add(norm);
            coveredVillageSet.add(`${dept.districtCode.toUpperCase()}:${norm}`);
          }
        }
      }
      return {
        ...this.toDepartmentDto(dept),
        officesCount: deptOffices.length,
        villagesCount: deptVillageSet.size,
      };
    });

    const audits = this.filterByRange(rawAudits, effectiveRange);
    const aiOutcomeBreakdown: Record<string, number> = {};
    for (const audit of audits) {
      const key = (audit.outcome ?? "UNKNOWN").toUpperCase();
      aiOutcomeBreakdown[key] = (aiOutcomeBreakdown[key] ?? 0) + 1;
    }

    const departmentsByDistrict: Record<string, number> = {};
    for (const dept of departments) {
      const dist = dept.districtCode.toUpperCase();
      departmentsByDistrict[dist] = (departmentsByDistrict[dist] ?? 0) + 1;
    }

    return {
      range: effectiveRange,
      totalDepartments: departments.length,
      activeDepartments: departments.filter((d) => d.status === "ACTIVE").length,
      totalOffices,
      villagesCovered: coveredVillageSet.size,
      fraudQueueCount,
      aiAuditCount: audits.length,
      pendingSlaCount,
      killSwitchEnabled: Boolean(killSwitch?.enabled),
      aiOutcomeBreakdown,
      departmentsByDistrict,
      departments: enrichedDepts,
      generatedAt: this.nowIso(),
    };
  }

  async listDepartments(
    claims: UserClaimsDto,
    status?: string,
    q?: string,
    districtCode?: string,
    areaType?: string
  ): Promise<DepartmentDto[]> {
    this.assertAdmin(claims);
    let departments = await this.adminRepo.listAllDepartments();

    if (districtCode && districtCode.trim() && districtCode.trim().toUpperCase() !== "ALL") {
      const targetDist = districtCode.trim().toUpperCase();
      departments = departments.filter((d) => (d.districtCode ?? "").toUpperCase() === targetDist);
    }

    if (areaType && areaType.trim() && areaType.trim().toUpperCase() !== "ALL") {
      const targetArea = areaType.trim().toUpperCase();
      departments = departments.filter((d) => (d.areaType ?? "BOTH").toUpperCase() === targetArea);
    }

    if (status && status.trim() && status.trim().toUpperCase() !== "ALL") {
      const target = status.trim().toUpperCase();
      departments = departments.filter((d) => (d.status ?? "").toUpperCase() === target);
    }

    if (q && q.trim()) {
      const needle = q.trim().toLowerCase();
      departments = departments.filter((d) => {
        const haystack = [
          d.deptCode,
          d.deptName,
          d.stateCode,
          d.districtCode,
          d.headName,
          d.headEmail,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return haystack.includes(needle);
      });
    }

    const officesPerDept = await Promise.all(
      departments.map((d) =>
        this.adminRepo.listOfficesByDepartment(d.deptCode, d.districtCode).catch(() => [] as OfficeEntity[])
      )
    );

    return departments.map((d, idx) => {
      const deptOffices = officesPerDept[idx] ?? [];
      const villageSet = new Set<string>();
      for (const off of deptOffices) {
        for (const area of off.coveredAreas ?? []) {
          if (area.trim()) villageSet.add(area.trim().toLowerCase());
        }
      }
      return {
        ...this.toDepartmentDto(d),
        officesCount: deptOffices.length,
        villagesCount: villageSet.size,
      };
    });
  }

  async createDepartment(
    claims: UserClaimsDto,
    req: CreateDepartmentReq
  ): Promise<DepartmentDto> {
    this.assertAdmin(claims);

    const deptCode = this.normalizeDeptCode(req.deptCode);
    const stateCode = (req.stateCode ?? DEFAULT_STATE_CODE).trim().toUpperCase();
    const districtCode = this.normalizeDistrictCode(req.districtCode);

    if (!req.headName?.trim() || !req.headEmail?.trim()) {
      throw new DeptException(
        400,
        ErrorCodeEnum.VALIDATION_ERROR,
        "deptCode, districtCode, headName, and headEmail are required"
      );
    }

    const normalizedEmail = await this.assertAllowedEmail(req.headEmail);

    const existing = await this.adminRepo.getDepartment(stateCode, districtCode, deptCode);
    if (existing) {
      throw new DeptException(
        409,
        ErrorCodeEnum.VALIDATION_ERROR,
        `Department ${deptCode} already exists in ${stateCode}/${districtCode}`
      );
    }

    const defaultName = isCanonicalDeptCode(deptCode) ? DEPARTMENT_NAMES[deptCode] : deptCode;
    const now = this.nowIso();

    const entity: DepartmentEntity = {
      PK: `DEPT#${stateCode}#${districtCode}`,
      SK: `CODE#${deptCode}`,
      GSI1_PK: "DEPT#ALL",
      GSI1_SK: `${stateCode}#${districtCode}#${deptCode}`,
      entityType: "DEPARTMENT",
      deptCode,
      deptName: req.deptName?.trim() || defaultName,
      stateCode,
      districtCode,
      headName: req.headName.trim(),
      headDesignation: req.headDesignation?.trim() || "Department Head",
      headEmail: normalizedEmail,
      headPhone: req.headPhone?.trim(),
      headAisId: req.headAisId?.trim(),
      areaType: req.areaType?.trim().toUpperCase() || "BOTH",
      categories: req.categories ?? [],
      status: "ACTIVE",
      otpStatus: "PENDING",
      socialEscalationPolicy: Boolean(req.socialEscalationPolicy),
      createdAt: now,
      updatedAt: now,
      createdBy: claims.userId,
    };

    const created = await this.adminRepo.createDepartment(entity);
    return this.toDepartmentDto(created);
  }

  async getDepartmentDetail(
    claims: UserClaimsDto,
    deptCode: string,
    districtCode?: string
  ): Promise<DepartmentDetailRes> {
    this.assertAdmin(claims);
    const dept = await this.resolveSingleDepartment(deptCode, districtCode);
    const offices = await this.adminRepo.listOfficesByDepartment(dept.deptCode, dept.districtCode);
    const officeSummaries = offices.map((o) => this.toOfficeSummaryDto(o));

    return {
      department: this.toDepartmentDto(dept),
      offices: officeSummaries,
      officeCount: officeSummaries.length,
      activeOfficeCount: officeSummaries.filter((o) => o.status === "ACTIVE").length,
    };
  }

  async resendDepartmentOtp(
    claims: UserClaimsDto,
    deptCode: string,
    districtCode?: string
  ): Promise<DepartmentDto> {
    this.assertAdmin(claims);
    const dept = await this.resolveSingleDepartment(deptCode, districtCode);
    const now = this.nowIso();
    const updated = await this.adminRepo.updateDepartment(
      dept.stateCode,
      dept.districtCode,
      dept.deptCode,
      {
        otpStatus: "RESENT",
        otpResentAt: now,
        updatedAt: now,
      }
    );
    return this.toDepartmentDto(updated);
  }

  async reassignDepartmentHead(
    claims: UserClaimsDto,
    deptCode: string,
    req: ReassignDepartmentHeadReq
  ): Promise<DepartmentDto> {
    this.assertAdmin(claims);
    if (!req.districtCode?.trim() || !req.headName?.trim() || !req.headEmail?.trim()) {
      throw new DeptException(
        400,
        ErrorCodeEnum.VALIDATION_ERROR,
        "districtCode, headName, and headEmail are required"
      );
    }

    const normalizedEmail = await this.assertAllowedEmail(req.headEmail);
    const dept = await this.resolveSingleDepartment(deptCode, req.districtCode, req.stateCode);
    const now = this.nowIso();

    const updated = await this.adminRepo.updateDepartment(
      dept.stateCode,
      dept.districtCode,
      dept.deptCode,
      {
        headName: req.headName.trim(),
        headDesignation: req.headDesignation?.trim() || dept.headDesignation,
        headEmail: normalizedEmail,
        headPhone: req.headPhone !== undefined ? req.headPhone.trim() : dept.headPhone,
        headAisId: req.headAisId !== undefined ? req.headAisId.trim() : dept.headAisId,
        otpStatus: "PENDING",
        updatedAt: now,
      }
    );
    return this.toDepartmentDto(updated);
  }

  async getAiOversight(
    claims: UserClaimsDto,
    outcome?: string,
    q?: string
  ): Promise<AiOversightRes> {
    this.assertAdmin(claims);
    const items = await this.adminRepo.listAiAudits({ outcome, q });
    const byOutcome: Record<string, number> = {};
    for (const item of items) {
      const key = (item.outcome ?? "UNKNOWN").toUpperCase();
      byOutcome[key] = (byOutcome[key] ?? 0) + 1;
    }

    return {
      items: items.map((i) => this.toAiAuditItemDto(i)),
      total: items.length,
      byOutcome,
      filters: {
        outcome: outcome?.trim() || undefined,
        q: q?.trim() || undefined,
      },
      generatedAt: this.nowIso(),
    };
  }

  async getKillSwitch(claims: UserClaimsDto): Promise<KillSwitchRes> {
    this.assertAdmin(claims);
    const existing = await this.adminRepo.getKillSwitch();
    return this.toKillSwitchRes(existing);
  }

  async updateKillSwitch(
    claims: UserClaimsDto,
    req: UpdateKillSwitchReq
  ): Promise<KillSwitchRes> {
    this.assertAdmin(claims);
    if (typeof req.enabled !== "boolean") {
      throw new DeptException(
        400,
        ErrorCodeEnum.VALIDATION_ERROR,
        "enabled must be a boolean"
      );
    }

    const now = this.nowIso();
    const entity: KillSwitchEntity = {
      PK: "CONFIG#GLOBAL",
      SK: "SOCIAL_KILL_SWITCH",
      entityType: "GLOBAL_CONFIG",
      enabled: req.enabled,
      reason: req.reason?.trim() || (req.enabled ? "Enabled by Admin" : "Disabled by Admin"),
      updatedBy: claims.userId,
      updatedAt: now,
    };

    const saved = await this.adminRepo.putKillSwitch(entity);
    return this.toKillSwitchRes(saved);
  }

  async getReports(claims: UserClaimsDto, range?: string): Promise<AdminReportsRes> {
    this.assertAdmin(claims);
    const effectiveRange = range?.trim() || "30d";

    const [departments, officesList, fraudQueueCount, rawAudits, pendingSlaCount, killSwitch] =
      await Promise.all([
        this.adminRepo.listAllDepartments(),
        Promise.resolve([] as OfficeEntity[]),
        this.adminRepo.countFraudQueue(),
        this.adminRepo.listAiAudits({ limit: 500 }),
        this.adminRepo.countPendingSlaIssues(),
        this.adminRepo.getKillSwitch(),
      ]);

    const audits = this.filterByRange(rawAudits, effectiveRange);
    const aiOutcomes: Record<string, number> = {};
    for (const audit of audits) {
      const key = (audit.outcome ?? "UNKNOWN").toUpperCase();
      aiOutcomes[key] = (aiOutcomes[key] ?? 0) + 1;
    }

    const nowEpoch = Math.floor(Date.now() / 1000);
    const closedStatuses = new Set(["CLOSED", "CLOSED_AI_VERIFIED", "RESOLVED", "CLOSED_AUTO"]);

    const departmentBreakdown = await Promise.all(
      departments.map(async (dept) => {
        const [offices, issues] = await Promise.all([
          this.adminRepo.listOfficesByDepartment(dept.deptCode, dept.districtCode),
          this.adminRepo.listIssuesByDepartment
            ? this.adminRepo.listIssuesByDepartment(dept.deptCode, dept.districtCode)
            : Promise.resolve([]),
        ]);
        const activeCount = offices.filter((o) => o.status === "ACTIVE").length;
        let slaPct: number | null = null;
        if (issues.length > 0) {
          let withinSla = 0;
          for (const iss of issues) {
            const st = String(iss.status ?? "").toUpperCase();
            const dlEpoch = Number(iss.slaDeadlineEpoch ?? iss.aiDeadlineAt ?? 0);
            if (closedStatuses.has(st)) {
              const resolvedIso = String(iss.resolvedAt ?? iss.updatedAt ?? "");
              const resolvedEpoch = resolvedIso ? Math.floor(Date.parse(resolvedIso) / 1000) : 0;
              if (!dlEpoch || !resolvedEpoch || resolvedEpoch <= dlEpoch) {
                withinSla += 1;
              }
            } else if (!dlEpoch || dlEpoch >= nowEpoch) {
              withinSla += 1;
            }
          }
          slaPct = Number(((withinSla / issues.length) * 100).toFixed(1));
        }
        return {
          deptCode: dept.deptCode,
          deptName: dept.deptName,
          stateCode: dept.stateCode,
          districtCode: dept.districtCode,
          status: dept.status,
          otpStatus: dept.otpStatus ?? "PENDING",
          officeCount: offices.length,
          activeOfficeCount: activeCount,
          slaPct,
        };
      })
    );

    const activeDepartments = departments.filter((d) => d.status === "ACTIVE").length;
    const validSlaDepts = departmentBreakdown.filter(
      (d): d is typeof d & { slaPct: number } => typeof d.slaPct === "number"
    );
    const stateAvgSlaPct =
      validSlaDepts.length > 0
        ? Number(
            (
              validSlaDepts.reduce((acc, item) => acc + item.slaPct, 0) / validSlaDepts.length
            ).toFixed(1)
          )
        : 0;
    const slaByDepartment = departmentBreakdown.map((d) => ({
      deptCode: d.deptCode,
      label: d.deptCode,
      value: d.slaPct ?? 0,
      highlight: (d.slaPct ?? 0) >= 92,
    }));

    return {
      range: effectiveRange,
      totalDepartments: departments.length,
      activeDepartments,
      inactiveDepartments: departments.length - activeDepartments,
      fraudQueueCount,
      pendingSlaCount,
      totalAiAudits: audits.length,
      stateAvgSlaPct,
      aiOutcomes,
      slaByDepartment,
      departmentBreakdown,
      killSwitch: this.toKillSwitchRes(killSwitch),
      generatedAt: this.nowIso(),
    };
  }
}
