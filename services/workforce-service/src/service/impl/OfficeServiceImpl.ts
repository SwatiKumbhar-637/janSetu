import { ErrorCodeEnum } from "../../contracts/errorCodes";
import {
  CreateFieldOfficerReq,
  FieldOfficerItem,
  IssueRecord,
  OfficeSettingsReq,
  WorkforceClaims,
} from "../../dto/WorkforceDto";
import { WorkforceException } from "../../exception/WorkforceException";
import { IOfficeJeRepository } from "../../repository/interfaces/IOfficeJeRepository";
import { ISeedDataReaderRepo } from "../../repository/interfaces/ISeedDataReaderRepo";
import { haversineDistanceMeters, IGisTransferClient } from "../helper/GisTransferClient";

export class OfficeServiceImpl {
  constructor(
    private readonly repo: IOfficeJeRepository,
    private readonly gisClient: IGisTransferClient,
    private readonly seedRepo?: ISeedDataReaderRepo
  ) {}

  private assertOfficeHead(claims: WorkforceClaims): string {
    if (claims.role !== "OFFICE_HEAD") {
      throw new WorkforceException(
        ErrorCodeEnum.CROSS_DEPARTMENT_FORBIDDEN,
        "Only OFFICE_HEAD may access office management endpoints.",
        403
      );
    }
    if (!claims.officeId || claims.officeId === "NONE") {
      throw new WorkforceException(
        ErrorCodeEnum.UNAUTHORIZED,
        "Missing officeId claim for OFFICE_HEAD.",
        401
      );
    }
    return claims.officeId;
  }

  private async assertIssueBelongsToOffice(
    semanticIssueId: string,
    officeId: string
  ): Promise<IssueRecord> {
    const issue = await this.repo.getIssueById(semanticIssueId);
    if (!issue) {
      throw new WorkforceException(
        ErrorCodeEnum.ISSUE_NOT_FOUND,
        `Issue ${semanticIssueId} not found.`,
        404
      );
    }
    if (issue.officeId !== officeId) {
      throw new WorkforceException(
        ErrorCodeEnum.CROSS_DEPARTMENT_FORBIDDEN,
        `Issue ${semanticIssueId} belongs to office ${issue.officeId}, not ${officeId}.`,
        403
      );
    }
    return issue;
  }

  async getDashboard(claims: WorkforceClaims) {
    const officeId = this.assertOfficeHead(claims);
    const [office, issues, officers] = await Promise.all([
      this.repo.getOfficeMetadata(officeId),
      this.repo.listOfficeIssues(officeId),
      this.repo.listFieldOfficers(officeId),
    ]);

    const nowMs = Date.now();
    const openReported = issues.filter((i) => i.status === "REPORTED" || i.status === "ACKNOWLEDGED").length;
    const inProgress = issues.filter((i) =>
      ["WORK_ASSIGNED", "WORK_IN_PROGRESS", "ESTIMATE_PENDING", "BUDGET_APPROVED"].includes(i.status)
    ).length;
    const aiClosed30d = issues.filter((i) =>
      ["CLOSED_AI_VERIFIED", "CLOSED"].includes(i.status)
    ).length;
    const pendingVoteDispute = issues.filter((i) => i.status === "PENDING_CITIZEN_VOTE").length;
    const slaBreachRisk = issues.filter((i) => {
      if (!i.slaDeadlineAt) return false;
      const msLeft = Date.parse(i.slaDeadlineAt) - nowMs;
      return msLeft < 6 * 3600 * 1000 && !["CLOSED", "CLOSED_AI_VERIFIED", "DISCARDED"].includes(i.status);
    }).length;

    const priorityQueue = issues
      .filter((i) => !["CLOSED", "CLOSED_AI_VERIFIED", "DISCARDED"].includes(i.status))
      .slice(0, 10);

    const recentAlerts = issues
      .filter(
        (i) =>
          i.status === "REOPENED" ||
          i.aiVerificationResult?.decision === "REJECTED_FAKE" ||
          i.status === "RED_FLAGGED"
      )
      .slice(0, 5)
      .map((i) => ({
        semanticIssueId: i.semanticIssueId,
        type: i.status === "REOPENED" ? "CITIZEN_REOPEN" : "AI_OR_REDFLAG",
        message:
          i.status === "REOPENED"
            ? `Citizen reopen proof verified on ${i.semanticIssueId}`
            : `AI/JE flagged ${i.semanticIssueId} for Office Head review`,
      }));

    return {
      office,
      kpis: { openReported, inProgress, aiClosed30d, pendingVoteDispute, slaBreachRisk },
      priorityQueue,
      jeWorkload: officers,
      recentAlerts,
    };
  }

  async listIssues(
    claims: WorkforceClaims,
    query: { status?: string; track?: string; jeId?: string; q?: string; page?: number }
  ) {
    const officeId = this.assertOfficeHead(claims);
    const all = await this.repo.listOfficeIssues(officeId);

    const countsByStatus: Record<string, number> = { ALL: all.length };
    for (const iss of all) {
      countsByStatus[iss.status] = (countsByStatus[iss.status] || 0) + 1;
    }

    let filtered = all;
    if (query.status && query.status !== "ALL") {
      filtered = filtered.filter((i) => i.status === query.status);
    }
    if (query.track) {
      filtered = filtered.filter((i) => i.executionTrack === query.track);
    }
    if (query.jeId) {
      filtered = filtered.filter((i) => i.assignedJeId === query.jeId);
    }
    if (query.q) {
      const needle = query.q.toLowerCase();
      filtered = filtered.filter(
        (i) =>
          i.semanticIssueId.toLowerCase().includes(needle) ||
          (i.title || "").toLowerCase().includes(needle) ||
          (i.villageOrCity || "").toLowerCase().includes(needle) ||
          (i.category || "").toLowerCase().includes(needle)
      );
    }

    const page = Math.max(1, Number(query.page || 1));
    const pageSize = 20;
    const start = (page - 1) * pageSize;
    return {
      countsByStatus,
      items: filtered.slice(start, start + pageSize),
      total: filtered.length,
    };
  }

  async getIssueDetail(claims: WorkforceClaims, semanticIssueId: string) {
    const officeId = this.assertOfficeHead(claims);
    const issue = await this.assertIssueBelongsToOffice(semanticIssueId, officeId);

    const rawIssue = issue as unknown as { processedKey?: string; afterProcessedKey?: string };
    const [beforePhotoUrl, afterPhotoUrl, assignedJe] = await Promise.all([
      this.repo.signS3Key(issue.beforeImageKey || rawIssue.processedKey),
      this.repo.signS3Key(issue.afterImageKey || rawIssue.afterProcessedKey),
      issue.assignedJeId ? this.repo.getFieldOfficer(officeId, issue.assignedJeId) : Promise.resolve(null),
    ]);

    return {
      issue,
      beforePhotoUrl,
      afterPhotoUrl,
      aiVerification4Group: issue.aiVerificationResult || null,
      timeline: issue.timeline || [],
      citizenDisputeWindow: issue.citizenDisputeDeadline
        ? {
            active: Date.now() < Date.parse(issue.citizenDisputeDeadline),
            closesAt: issue.citizenDisputeDeadline,
          }
        : null,
      assignedJe,
    };
  }

  async acknowledgeIssue(claims: WorkforceClaims, semanticIssueId: string, note?: string) {
    const officeId = this.assertOfficeHead(claims);
    await this.assertIssueBelongsToOffice(semanticIssueId, officeId);
    const acknowledgedAt = await this.repo.acknowledgeIssue(semanticIssueId, claims.userId, note);
    return { semanticIssueId, status: "ACKNOWLEDGED", acknowledgedAt };
  }

  async assignIssues(
    claims: WorkforceClaims,
    body: { semanticIssueIds: string[]; fieldJeEmployeeId: string }
  ) {
    const officeId = this.assertOfficeHead(claims);
    if (!body.semanticIssueIds?.length || !body.fieldJeEmployeeId) {
      throw new WorkforceException(
        ErrorCodeEnum.VALIDATION_ERROR,
        "semanticIssueIds and fieldJeEmployeeId are required.",
        400
      );
    }

    const officer = await this.repo.getFieldOfficer(officeId, body.fieldJeEmployeeId);
    if (!officer || officer.status !== "ACTIVE") {
      throw new WorkforceException(
        ErrorCodeEnum.VALIDATION_ERROR,
        `Active Field JE ${body.fieldJeEmployeeId} not found in office ${officeId}.`,
        404
      );
    }

    for (const id of body.semanticIssueIds) {
      await this.assertIssueBelongsToOffice(id, officeId);
    }

    const assignedCount = await this.repo.assignIssuesToJe(
      body.semanticIssueIds,
      officer,
      claims.userId
    );
    return {
      assignedCount,
      status: "WORK_ASSIGNED",
      assignedAtEpoch: Math.floor(Date.now() / 1000),
    };
  }

  async transferIssue(
    claims: WorkforceClaims,
    semanticIssueId: string,
    body: { targetDeptCode: string; targetOfficeId?: string; reason: string },
    correlationId: string
  ) {
    const officeId = this.assertOfficeHead(claims);
    const issue = await this.assertIssueBelongsToOffice(semanticIssueId, officeId);

    if (!body.targetDeptCode || !body.reason) {
      throw new WorkforceException(
        ErrorCodeEnum.VALIDATION_ERROR,
        "targetDeptCode and reason are required.",
        400
      );
    }

    let toOfficeId = body.targetOfficeId;
    if (!toOfficeId) {
      const gisMatch = await this.gisClient.resolveOfficeForDept(
        issue.beforeLat,
        issue.beforeLng,
        body.targetDeptCode,
        correlationId
      );
      toOfficeId = gisMatch?.officeId || `${body.targetDeptCode}_${issue.districtCode}_HQ`;
    }

    await this.repo.transferIssue(
      semanticIssueId,
      officeId,
      toOfficeId,
      body.targetDeptCode,
      body.reason,
      claims.userId
    );
    return { semanticIssueId, fromOfficeId: officeId, toOfficeId, status: "TRANSFERRED" };
  }

  async blockDependency(
    claims: WorkforceClaims,
    semanticIssueId: string,
    body: { blockingOfficeId: string; blockingDeptCode: string; blockerReason: string }
  ) {
    const officeId = this.assertOfficeHead(claims);
    await this.assertIssueBelongsToOffice(semanticIssueId, officeId);

    if (!body.blockingOfficeId || !body.blockerReason) {
      throw new WorkforceException(
        ErrorCodeEnum.VALIDATION_ERROR,
        "blockingOfficeId and blockerReason are required.",
        400
      );
    }

    const linkedTicketId = `DEP-${body.blockingDeptCode || "EXT"}-${semanticIssueId.split("-").pop()}`;
    const slaPausedAt = new Date().toISOString();
    const depSlaDeadline = new Date(Date.now() + 48 * 3600 * 1000).toISOString();

    await this.repo.createBlockedDependency({
      linkedTicketId,
      parentIssueId: semanticIssueId,
      requesterOfficeId: officeId,
      blockingOfficeId: body.blockingOfficeId,
      blockingDeptCode: body.blockingDeptCode || "EXT",
      blockerReason: body.blockerReason,
      slaPausedAt,
      depSlaDeadline,
      actor: claims.userId,
    });

    await this.repo.publishWorkforceEvent("dependency.blocked", {
      linkedTicketId,
      parentIssueId: semanticIssueId,
      requesterOfficeId: officeId,
      blockingOfficeId: body.blockingOfficeId,
    });

    return {
      linkedTicketId,
      parentIssueId: semanticIssueId,
      blockingOfficeId: body.blockingOfficeId,
      slaPausedAt,
      depSlaDeadline,
      status: "BLOCKED_DEPENDENCY",
    };
  }

  async unblockDependency(
    claims: WorkforceClaims,
    semanticIssueId: string,
    body: { linkedTicketId: string; remarks?: string }
  ) {
    this.assertOfficeHead(claims);
    if (!body.linkedTicketId) {
      throw new WorkforceException(ErrorCodeEnum.VALIDATION_ERROR, "linkedTicketId is required.", 400);
    }

    await this.repo.clearBlockedDependency({
      parentIssueId: semanticIssueId,
      linkedTicketId: body.linkedTicketId,
      remarks: body.remarks,
      actor: claims.userId,
    });

    return {
      linkedTicketId: body.linkedTicketId,
      parentStatus: "WORK_ASSIGNED",
      dependencyStatus: "CLEARED",
      slaResumed: true,
    };
  }

  async discardOrRejectFlag(
    claims: WorkforceClaims,
    semanticIssueId: string,
    body: { action: "DISCARD" | "REJECT_FLAG"; remarks: string }
  ) {
    const officeId = this.assertOfficeHead(claims);
    await this.assertIssueBelongsToOffice(semanticIssueId, officeId);
    const status = await this.repo.discardOrRejectFlag(
      semanticIssueId,
      body.action,
      body.remarks || "",
      claims.userId
    );
    return { semanticIssueId, status };
  }

  async listOfficers(claims: WorkforceClaims, query: { trackingStatus?: string; q?: string }) {
    const officeId = this.assertOfficeHead(claims);
    const all = await this.repo.listFieldOfficers(officeId);

    let items = all;
    if (query.trackingStatus === "ON") {
      items = items.filter((o) => o.trackingEnabled);
    } else if (query.trackingStatus === "OFF") {
      items = items.filter((o) => !o.trackingEnabled);
    }
    if (query.q) {
      const needle = query.q.toLowerCase();
      items = items.filter(
        (o) =>
          o.fullName.toLowerCase().includes(needle) ||
          o.employeeId.toLowerCase().includes(needle) ||
          o.designation.toLowerCase().includes(needle)
      );
    }

    return {
      kpis: {
        total: all.length,
        onlineTracking: all.filter((o) => o.trackingEnabled && o.status === "ACTIVE").length,
        avgAiPassRate: all.length
          ? Math.round(all.reduce((s, o) => s + o.aiPassRate, 0) / all.length)
          : 100,
        totalActiveCaseload: all.reduce((s, o) => s + o.activeIssuesCount, 0),
      },
      items,
    };
  }

  async createOfficer(claims: WorkforceClaims, body: CreateFieldOfficerReq) {
    const officeId = this.assertOfficeHead(claims);
    if (!body.fullName || !body.employeeId || !body.officialEmail || !body.mobileNumber) {
      throw new WorkforceException(
        ErrorCodeEnum.VALIDATION_ERROR,
        "fullName, employeeId, officialEmail, and mobileNumber are required.",
        400
      );
    }

    const officeMeta = await this.repo.getOfficeMetadata(officeId);
    const officer: FieldOfficerItem = {
      employeeId: body.employeeId.trim(),
      fullName: body.fullName.trim(),
      designation: body.designation || "Junior Engineer",
      role: "FIELD_JE",
      officialEmail: body.officialEmail.trim(),
      mobileNumber: body.mobileNumber.trim(),
      departmentName: officeMeta.departmentName,
      officeId,
      officeName: officeMeta.officeName,
      state: officeMeta.state,
      district: officeMeta.district,
      areaType: officeMeta.areaType,
      officeHeadName: officeMeta.officeHeadName,
      assignedScope: body.assignedScope || [],
      trackingEnabled: Boolean(body.trackingEnabled),
      status: "ACTIVE",
      liveStatus: "OFF_DUTY",
      activeIssuesCount: 0,
      aiPassRate: 100,
    };

    await this.repo.createFieldOfficer(officer);
    return { employeeId: officer.employeeId, officeId, status: "ACTIVE", inviteSent: true };
  }

  async getOfficerDetail(claims: WorkforceClaims, employeeId: string) {
    const officeId = this.assertOfficeHead(claims);
    const officer = await this.repo.getFieldOfficer(officeId, employeeId);
    if (!officer) {
      throw new WorkforceException(ErrorCodeEnum.ISSUE_NOT_FOUND, `Officer ${employeeId} not found.`, 404);
    }

    const [assignedIssues, aiVerificationHistory] = await Promise.all([
      this.repo.listJeTasks(officeId, employeeId),
      this.repo.listAiAuditHistoryForJe(officeId, employeeId),
    ]);

    return {
      officer,
      kpis: {
        assignedActive: assignedIssues.filter(
          (i) => !["CLOSED", "CLOSED_AI_VERIFIED", "DISCARDED"].includes(i.status)
        ).length,
        closed30d: officer.closed30d || 0,
        aiPassRate: officer.aiPassRate,
        rejectedProofs: officer.rejectedProofs || 0,
      },
      assignedIssues,
      liveLocation:
        officer.lastLat !== undefined && officer.lastLng !== undefined
          ? { lat: officer.lastLat, lng: officer.lastLng, lastPingAt: officer.lastPingAt }
          : null,
      aiVerificationHistory,
    };
  }

  async updateOfficerStatus(
    claims: WorkforceClaims,
    employeeId: string,
    status: "ACTIVE" | "PAUSED"
  ) {
    const officeId = this.assertOfficeHead(claims);
    await this.repo.updateFieldOfficerStatus(officeId, employeeId, status);
    return { employeeId, status };
  }

  async listTransfersAndDependencies(claims: WorkforceClaims) {
    const officeId = this.assertOfficeHead(claims);
    const [issues, deps] = await Promise.all([
      this.repo.listOfficeIssues(officeId),
      this.repo.listOfficeDependencies(officeId),
    ]);

    return {
      incoming: issues.filter((i) => i.status === "TRANSFERRED"),
      outgoing: [],
      blockedDependencies: deps.waitingOnOthers,
      blockingOthers: deps.blockingOthers,
    };
  }

  async respondToTransfer(
    claims: WorkforceClaims,
    semanticIssueId: string,
    body: { action: "ACCEPT" | "RETURN"; fieldJeEmployeeId?: string; reason?: string }
  ) {
    const officeId = this.assertOfficeHead(claims);
    await this.assertIssueBelongsToOffice(semanticIssueId, officeId);
    const officer = body.fieldJeEmployeeId
      ? await this.repo.getFieldOfficer(officeId, body.fieldJeEmployeeId)
      : null;

    const status = await this.repo.respondToTransfer(
      semanticIssueId,
      officeId,
      body.action,
      officer,
      body.reason,
      claims.userId
    );
    return { semanticIssueId, status };
  }

  async getTerritoryMap(claims: WorkforceClaims, filter?: string) {
    const officeId = this.assertOfficeHead(claims);
    const [office, issues, officers] = await Promise.all([
      this.repo.getOfficeMetadata(officeId),
      this.repo.listOfficeIssues(officeId),
      this.repo.listFieldOfficers(officeId),
    ]);

    const districtCode = (office.districtCode || claims.districtCode || "SAN").trim().toUpperCase();
    const [boundary, districtAreas, districtsList] = this.seedRepo
      ? await Promise.all([
          this.seedRepo.getDistrictBoundary
            ? this.seedRepo.getDistrictBoundary(districtCode)
            : Promise.resolve(null),
          this.seedRepo.getAreas("MH", districtCode),
          this.seedRepo.getDistricts("MH"),
        ])
      : [null, [], []];

    const coveredSet = new Set(
      (office.villagesOrCitiesCovered || []).map((v) => v.trim().toLowerCase())
    );
    const nowMs = Date.now();
    const activeIssuesAll = issues.filter(
      (i) => !["CLOSED", "CLOSED_AI_VERIFIED", "DISCARDED"].includes(i.status)
    );

    const villages = districtAreas
      .filter((a) => typeof a.lat === "number" && typeof a.lng === "number")
      .map((a) => {
        const lowerName = (a.areaName || "").trim().toLowerCase();
        const lowerUnit = (a.unitName || "").trim().toLowerCase();
        const isResponsible =
          coveredSet.size === 0
            ? (a.defaultOfficeCode || "").toUpperCase() === (officeId.split("_")[2] || "").toUpperCase()
            : coveredSet.has(lowerName) || (Boolean(lowerUnit) && coveredSet.has(lowerUnit));

        const matchedIssues = activeIssuesAll.filter((iss) => {
          const issArea = (iss.villageOrCity || "").trim().toLowerCase();
          if (issArea && (issArea === lowerName || issArea === lowerUnit)) return true;
          if (typeof iss.beforeLat === "number" && typeof iss.beforeLng === "number") {
            return haversineDistanceMeters(iss.beforeLat, iss.beforeLng, a.lat!, a.lng!) <= 2500;
          }
          return false;
        });

        const unassignedIssuesCount = matchedIssues.filter((iss) => !iss.assignedJeId).length;
        const slaRiskCount = matchedIssues.filter(
          (iss) => iss.slaDeadlineAt && Date.parse(iss.slaDeadlineAt) - nowMs < 6 * 3600 * 1000
        ).length;
        const coveringJe = officers.find((o) =>
          (o.assignedScope || []).some((s) => {
            const sc = s.trim().toLowerCase();
            return sc === lowerName || sc === lowerUnit || lowerName.includes(sc);
          })
        );

        return {
          areaId: a.areaId,
          areaName: a.areaName,
          taluka: a.taluka,
          areaType: a.areaType,
          lat: a.lat!,
          lng: a.lng!,
          isResponsible,
          openIssuesCount: matchedIssues.length,
          unassignedIssuesCount,
          slaRiskCount,
          assignedJeId: coveringJe?.employeeId,
          assignedJeName: coveringJe?.fullName,
        };
      });

    const responsiblePoints = villages.filter((v) => v.isResponsible);
    const boxPoints =
      responsiblePoints.length > 0
        ? responsiblePoints.map((v) => [v.lat, v.lng] as [number, number])
        : activeIssuesAll
            .filter((i) => typeof i.beforeLat === "number" && typeof i.beforeLng === "number")
            .map((i) => [i.beforeLat, i.beforeLng] as [number, number]);

    const officeCoveredBounds: [[number, number], [number, number]] | undefined =
      boxPoints.length > 0
        ? [
            [
              Math.min(...boxPoints.map((p) => p[0])) - 0.025,
              Math.min(...boxPoints.map((p) => p[1])) - 0.025,
            ],
            [
              Math.max(...boxPoints.map((p) => p[0])) + 0.025,
              Math.max(...boxPoints.map((p) => p[1])) + 0.025,
            ],
          ]
        : boundary?.bounds;

    const districtMeta = districtsList.find((d) => d.districtCode === districtCode);

    let filteredIssues = issues;
    if (filter === "ACTIVE") {
      filteredIssues = activeIssuesAll;
    } else if (filter === "CLOSED") {
      filteredIssues = issues.filter((i) => ["CLOSED", "CLOSED_AI_VERIFIED"].includes(i.status));
    }

    return {
      districtCode,
      districtName: districtMeta?.districtName || boundary?.name || districtCode,
      districtBounds: boundary?.bounds,
      districtBoundary: boundary?.polygon,
      officeCoveredBounds,
      villages,
      issues: filteredIssues,
      liveOfficers: officers.filter((o) => o.trackingEnabled),
    };
  }

  async getReports(claims: WorkforceClaims) {
    const officeId = this.assertOfficeHead(claims);
    const [issues, officers] = await Promise.all([
      this.repo.listOfficeIssues(officeId),
      this.repo.listFieldOfficers(officeId),
    ]);

    const resolved = issues.filter((i) => ["CLOSED", "CLOSED_AI_VERIFIED"].includes(i.status));
    return {
      kpis: {
        overallSlaCompliance: issues.length
          ? Math.round((resolved.length / issues.length) * 1000) / 10
          : 100,
        resolvedCount: resolved.length,
        totalIssues: issues.length,
      },
      slaTrend: [],
      trackBreakdown: {
        TRACK_A_ROUTINE: issues.filter((i) => i.executionTrack === "TRACK_A_ROUTINE").length,
        TRACK_B_DLP: issues.filter((i) => i.executionTrack === "TRACK_B_DLP").length,
        TRACK_C_TENDER: issues.filter((i) => i.executionTrack === "TRACK_C_TENDER").length,
      },
      officerLeaderboard: officers,
    };
  }

  async updateSettings(claims: WorkforceClaims, settings: OfficeSettingsReq) {
    const officeId = this.assertOfficeHead(claims);
    await this.repo.saveOfficeSettings(officeId, settings);
    return { updated: true };
  }
}
