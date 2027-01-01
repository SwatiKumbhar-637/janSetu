import { EventBridgeClient, PutEventsCommand } from "@aws-sdk/client-eventbridge";
import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import * as ngeohash from "ngeohash";
import { DynamoKeys } from "../../contracts/dynamoKeys";
import { ErrorCodeEnum } from "../../contracts/errorCodes";
import { DuplicateCandidateSummary, AiPerceptionResult, DepartmentCode } from "../../contracts/types";
import {
  IssueCreateDto,
  IssueDto,
  PreviewRoutingDto,
  ReopenIssueDto,
  ReopenIssueResDto,
  RoutingPreviewResDto,
} from "../../dto/IssueDto";
import { IssueMasterEntity, MediaRecordEntity, OfficeIndexEntity } from "../../entity/IssueMasterEntity";
import { IssueException } from "../../exception/IssueException";
import { AiGatewayClient } from "../../http/AiGatewayClient";
import { GisServiceClient } from "../../http/GisServiceClient";
import { IIssueRepository } from "../../repository/interfaces/IIssueRepository";
import { findActiveDuplicatesWithinRadius } from "../helper/DuplicateClusterHelper";
import { SemanticIdHelper } from "../helper/SemanticIdHelper";
import { IIssueService } from "../interfaces/IIssueService";

const BASELINE_HOURS: Record<DepartmentCode, number> = {
  RD: 48,
  WS: 24,
  DS: 6,
  EL: 12,
  SW: 12,
  EN: 72,
};

const DEPT_LABELS: Record<DepartmentCode, string> = {
  RD: "Roads & Bridges Department",
  WS: "Water Supply Department",
  DS: "Drainage & Sewerage Department",
  EL: "Electricity & Streetlights",
  SW: "Solid Waste Management",
  EN: "Encroachment & Safety",
};

export class IssueServiceImpl implements IIssueService {
  private readonly s3 = new S3Client({});
  private readonly eb = new EventBridgeClient({});
  private readonly processedBucket = process.env.PROCESSED_BUCKET || "";
  private readonly eventBusName = process.env.EVENT_BUS_NAME || "jansetu-bus-dev";
  private readonly semanticHelper: SemanticIdHelper;

  constructor(
    private readonly issueRepo: IIssueRepository,
    private readonly aiClient: AiGatewayClient,
    private readonly gisClient: GisServiceClient
  ) {
    this.semanticHelper = new SemanticIdHelper(issueRepo);
  }

  private async findNearbyIssuesIncludingNeighbors(
    geohash5: string,
    deptCode: string
  ): Promise<IssueMasterEntity[]> {
    const cells = Array.from(new Set([geohash5, ...ngeohash.neighbors(geohash5)]));
    const lists = await Promise.all(
      cells.map((cell) => this.issueRepo.findNearbyIssuesByGeohash(cell, deptCode))
    );
    const deduped = new Map<string, IssueMasterEntity>();
    for (const items of lists) {
      for (const item of items) {
        deduped.set(item.semanticIssueId, item);
      }
    }
    return Array.from(deduped.values());
  }

  private async signProcessedKey(key?: string): Promise<string> {
    if (!key || !this.processedBucket) return "";
    if (key.startsWith("http")) return key;
    return getSignedUrl(
      this.s3,
      new GetObjectCommand({ Bucket: this.processedBucket, Key: key }),
      { expiresIn: 3600 }
    );
  }

  private async resolveVerifiedDuplicate(params: {
    nearby: IssueMasterEntity[];
    media: MediaRecordEntity;
    subcategory: string;
    latitude: number;
    longitude: number;
    correlationId: string;
  }): Promise<DuplicateCandidateSummary | null> {
    const candidates = findActiveDuplicatesWithinRadius(
      params.nearby,
      params.latitude,
      params.longitude,
      30,
      3
    );
    if (candidates.length === 0) return null;

    const newImageKey =
      params.media.processedKey ||
      params.media.keyframeKeys?.[0] ||
      params.media.thumbnailKey ||
      "";
    const visualCandidates = candidates.filter((c) => Boolean(c.mediaKey));

    let chosen = candidates[0];
    let similarityScore: number | undefined;
    let aiMatchReasoning: string | undefined;

    if (newImageKey && visualCandidates.length > 0 && this.processedBucket) {
      try {
        const cmp = await this.aiClient.compareDuplicate(
          {
            s3Bucket: this.processedBucket,
            newImageKey,
            newSubcategory: params.subcategory,
            candidates: visualCandidates.map((c) => ({
              semanticIssueId: c.semanticIssueId,
              subcategory: c.subcategory,
              reportedAddress: c.reportedAddress,
              distanceMeters: c.distanceMeters,
              s3Key: c.mediaKey,
            })),
          },
          params.correlationId
        );
        if (!cmp.isSameIssue) {
          return null;
        }
        const matched = candidates.find((c) => c.semanticIssueId === cmp.matchedIssueId);
        if (matched) chosen = matched;
        similarityScore = cmp.similarityScore;
        aiMatchReasoning = cmp.reasoning;
      } catch {
        // Fallback to nearest same-department candidate within 30m if visual comparison fails
      }
    }

    const thumbnailUrl = await this.signProcessedKey(chosen.thumbnailKey).catch(() => "");
    return {
      semanticIssueId: chosen.semanticIssueId,
      departmentCode: chosen.departmentCode,
      subcategory: chosen.subcategory,
      status: chosen.status,
      supportCount: chosen.supportCount,
      distanceMeters: chosen.distanceMeters,
      reportedAddress: chosen.reportedAddress,
      thumbnailUrl,
      createdAt: chosen.createdAt,
      similarityScore,
      aiMatchReasoning,
    };
  }

  private async resolveRouting(params: {
    ai: AiPerceptionResult;
    deptCode: DepartmentCode;
    assetHint: string;
    latitude: number;
    longitude: number;
    reportedAddress?: string;
    correlationId: string;
  }) {
    const gis = await this.gisClient.resolveCoordinates(
      {
        latitude: params.latitude,
        longitude: params.longitude,
        departmentCode: params.deptCode,
        aiAssetHint: params.assetHint,
        reportedAddress: params.reportedAddress,
      },
      params.correlationId
    );

    if (gis.territoryMatched && gis.responsibleOffice && gis.district && gis.department && gis.hierarchyType) {
      return {
        resolutionSource: "GIS_EXACT" as const,
        hierarchyType: gis.hierarchyType,
        districtCode: gis.district.code,
        districtName: gis.district.name,
        officeCode: gis.responsibleOffice.officeCode,
        officeId: gis.responsibleOffice.officeId.replace(/^OFFICE#/, ""),
        officeName: gis.responsibleOffice.name,
        departmentName: gis.department.name,
        deptHeadUserId: gis.department.headOfficerId,
        deptHeadName: gis.department.headName || "Department Head",
        officeHeadUserId: gis.responsibleOffice.headOfficerId,
        officeHeadName: gis.responsibleOffice.headName || "Responsible Office Head",
        geohash5: gis.geohash5,
        socialHandles: gis.socialHandles,
      };
    }

    // Outside pilot polygons -> invoke AI Geographic Fallback
    const fb = await this.aiClient.predictFallbackOffice(
      {
        latitude: params.latitude,
        longitude: params.longitude,
        reverseGeocodedAddress: params.reportedAddress,
        departmentCode: params.deptCode,
        departmentName: DEPT_LABELS[params.deptCode],
        infrastructureAssetHint: params.assetHint,
        predictedOfficeType: params.ai.predictedOfficeType,
      },
      params.correlationId
    );

    return {
      resolutionSource: "AI_GEO_FALLBACK" as const,
      hierarchyType: fb.hierarchyType,
      districtCode: fb.districtCode,
      districtName: fb.districtName,
      officeCode: fb.officeCode,
      officeId: fb.officeId.replace(/^OFFICE#/, ""),
      officeName: fb.officeName,
      departmentName: fb.departmentName,
      deptHeadUserId: "off_sunil_desai_ce",
      deptHeadName: "District Department Head",
      officeHeadUserId: "off_sneha_kulkarni_amc",
      officeHeadName: "Local Office Head",
      geohash5: ngeohash.encode(params.latitude, params.longitude, 5),
      socialHandles: ["@JanSetuOfficial"],
    };
  }

  async previewRouting(dto: PreviewRoutingDto, correlationId: string): Promise<RoutingPreviewResDto> {
    const media = await this.issueRepo.getMediaRecord(dto.mediaTrackingId);
    if (!media) {
      throw new IssueException(ErrorCodeEnum.ISSUE_NOT_FOUND, "Media tracking record not found.", 404);
    }
    if (media.status !== "READY") {
      throw new IssueException(
        ErrorCodeEnum.MEDIA_STILL_PROCESSING,
        "Media is still processing keyframes. Retrying automatically...",
        202
      );
    }

    let ai = media.aiCachedPerception;
    if (!ai) {
      ai = await this.aiClient.analyze(
        {
          mediaTrackingId: media.trackingId,
          mediaType: media.mediaType,
          s3Bucket: this.processedBucket,
          keyframeKeys: media.keyframeKeys || (media.processedKey ? [media.processedKey] : []),
          citizenDescription: dto.description,
          reverseGeocodedAddress: dto.reportedAddress,
          latitude: dto.latitude,
          longitude: dto.longitude,
        },
        correlationId
      );
      await this.issueRepo.cacheAiOnMedia(media.trackingId, ai);
    }

    const routed = await this.resolveRouting({
      ai,
      deptCode: ai.departmentCode,
      assetHint: ai.infrastructureAssetHint,
      latitude: dto.latitude,
      longitude: dto.longitude,
      reportedAddress: dto.reportedAddress,
      correlationId,
    });

    const nearby = await this.findNearbyIssuesIncludingNeighbors(routed.geohash5, ai.departmentCode);
    const duplicateCandidate = await this.resolveVerifiedDuplicate({
      nearby,
      media,
      subcategory: ai.subcategory,
      latitude: dto.latitude,
      longitude: dto.longitude,
      correlationId,
    });

    return {
      departmentCode: ai.departmentCode,
      departmentName: routed.departmentName,
      subcategory: ai.subcategory,
      severity: ai.severity,
      infrastructureAssetHint: ai.infrastructureAssetHint,
      predictedOfficeType: ai.predictedOfficeType,
      officeId: routed.officeId,
      officeName: routed.officeName,
      districtName: routed.districtName,
      hierarchyType: routed.hierarchyType,
      resolutionSource: routed.resolutionSource,
      aiRoutingReasoning: ai.aiRoutingReasoning,
      aiEstimatedHours: ai.aiEstimatedHours,
      confidence: ai.confidence,
      duplicateCandidate,
    };
  }

  async reportIssue(dto: IssueCreateDto, userId: string, correlationId: string): Promise<IssueDto> {
    const media = await this.issueRepo.getMediaRecord(dto.mediaTrackingId);
    if (!media) {
      throw new IssueException(ErrorCodeEnum.ISSUE_NOT_FOUND, "Media record not found.", 404);
    }
    if (media.status !== "READY") {
      throw new IssueException(
        ErrorCodeEnum.MEDIA_STILL_PROCESSING,
        "Media processing has not completed yet.",
        202
      );
    }

    let ai = media.aiCachedPerception;
    if (!ai) {
      ai = await this.aiClient.analyze(
        {
          mediaTrackingId: media.trackingId,
          mediaType: media.mediaType,
          s3Bucket: this.processedBucket,
          keyframeKeys: media.keyframeKeys || (media.processedKey ? [media.processedKey] : []),
          citizenDescription: dto.description,
          reverseGeocodedAddress: dto.reportedAddress,
          latitude: dto.latitude,
          longitude: dto.longitude,
        },
        correlationId
      );
      await this.issueRepo.cacheAiOnMedia(media.trackingId, ai);
    }

    // Handle citizen override cleanly (clear incompatible road hints & adjust SLA baseline)
    const effectiveDept: DepartmentCode = dto.citizenCategoryOverride || ai.departmentCode;
    const isOverridden = Boolean(dto.citizenCategoryOverride && dto.citizenCategoryOverride !== ai.departmentCode);
    const effectiveAssetHint =
      isOverridden && effectiveDept !== "RD" ? "MUNICIPAL_GENERAL" : ai.infrastructureAssetHint;
    const estimatedHours = isOverridden ? BASELINE_HOURS[effectiveDept] : ai.aiEstimatedHours;

    const routed = await this.resolveRouting({
      ai,
      deptCode: effectiveDept,
      assetHint: effectiveAssetHint,
      latitude: dto.latitude,
      longitude: dto.longitude,
      reportedAddress: dto.reportedAddress,
      correlationId,
    });

    // 30m Duplicate Check on GSI-2 (same-dept + visual photo comparison)
    if (!dto.forceNewIssue) {
      const nearby = await this.findNearbyIssuesIncludingNeighbors(routed.geohash5, effectiveDept);
      const existingIssue = await this.resolveVerifiedDuplicate({
        nearby,
        media,
        subcategory: ai.subcategory,
        latitude: dto.latitude,
        longitude: dto.longitude,
        correlationId,
      });
      if (existingIssue) {
        await this.issueRepo
          .recordAiAudit({
            semanticIssueId: existingIssue.semanticIssueId,
            outcome: "AI_FLAG",
            deptCode: effectiveDept,
            districtCode: routed.districtCode,
            officeId: routed.officeId,
            gate: "DUPLICATE_DETECTION",
            confidence: existingIssue.similarityScore ?? 0.9,
            modelProvider: "amazon-bedrock",
            reason:
              existingIssue.aiMatchReasoning ||
              `Duplicate ${effectiveDept} report blocked (${existingIssue.distanceMeters}m from ${existingIssue.semanticIssueId})`,
          })
          .catch(() => {});
        throw new IssueException(
          ErrorCodeEnum.DUPLICATE_ISSUE_DETECTED,
          `Similar ${effectiveDept} issue (${existingIssue.semanticIssueId}) already reported ${existingIssue.distanceMeters}m away.`,
          409,
          { duplicateFound: true, duplicateCandidate: existingIssue, existingIssue }
        );
      }
    }

    const semanticIssueId = await this.semanticHelper.generate(
      routed.districtCode,
      routed.officeCode,
      effectiveDept
    );

    const nowEpoch = Math.floor(Date.now() / 1000);
    const nowIso = new Date(nowEpoch * 1000).toISOString();
    const aiDeadlineAt = nowEpoch + estimatedHours * 3600;
    const aiResolutionDeadline = new Date(aiDeadlineAt * 1000).toISOString();

    const issueEntity: IssueMasterEntity = {
      PK: DynamoKeys.issuePk(semanticIssueId),
      SK: DynamoKeys.metaSk(),
      GSI1_PK: DynamoKeys.deptGsi1Pk(effectiveDept, routed.districtCode),
      GSI1_SK: `REPORTED#${nowEpoch}`,
      GSI2_PK: DynamoKeys.geoGsi2Pk(routed.geohash5),
      GSI2_SK: `${effectiveDept}#REPORTED`,
      // Sparse GSI-3: attached on REPORTED/REOPENED ONLY
      GSI3_PK: DynamoKeys.slaGsi3Pk(),
      GSI3_SK: String(aiDeadlineAt),
      semanticIssueId,
      status: "REPORTED",
      deptCode: effectiveDept,
      departmentName: routed.departmentName,
      subcategory: isOverridden ? `${effectiveDept} Citizen Categorized` : ai.subcategory,
      severity: ai.severity,
      aiConfidenceScore: ai.confidence,
      aiEstimatedHours: estimatedHours,
      aiDeadlineAt,
      aiResolutionDeadline,
      aiRoutingReasoning: ai.aiRoutingReasoning,
      hierarchyType: routed.hierarchyType,
      districtCode: routed.districtCode,
      districtName: routed.districtName,
      officeCode: routed.officeCode,
      officeId: routed.officeId,
      officeName: routed.officeName,
      deptHeadUserId: routed.deptHeadUserId,
      deptHeadName: routed.deptHeadName,
      officeHeadUserId: routed.officeHeadUserId,
      officeHeadName: routed.officeHeadName,
      resolutionSource: routed.resolutionSource,
      latitude: dto.latitude,
      longitude: dto.longitude,
      geohash5: routed.geohash5,
      reportedAddress: dto.reportedAddress || `${routed.officeName}, ${routed.districtName}`,
      description: dto.description || "",
      createdByUserId: userId,
      supportCount: 1,
      evidenceCount: 1,
      viewedAt: null,
      mediaType: media.mediaType,
      processedKey: media.processedKey || "",
      thumbnailKey: media.thumbnailKey || media.processedKey || "",
      socialHandles: routed.socialHandles,
      timeline: [{ status: "REPORTED", actor: "Verified Citizen", timestamp: nowIso }],
      createdAt: nowIso,
    };

    const officeIndex: OfficeIndexEntity = {
      PK: DynamoKeys.issuePk(semanticIssueId),
      SK: DynamoKeys.officeIndexSk(),
      GSI1_PK: DynamoKeys.officeGsi1Pk(routed.officeId),
      GSI1_SK: `${effectiveDept}#REPORTED#${nowEpoch}`,
      semanticIssueId,
      deptCode: effectiveDept,
      status: "REPORTED",
      officeId: routed.officeId,
      severity: ai.severity,
      createdAt: nowIso,
    };

    await this.issueRepo.saveIssueWithCreatorSupport(issueEntity, officeIndex, userId);

    // Record autonomous AI intake & routing decision in AUDIT#AI for Admin Agentic AI Monitor
    await this.issueRepo
      .recordAiAudit({
        semanticIssueId,
        outcome: "AUTO_ROUTE",
        deptCode: effectiveDept,
        districtCode: routed.districtCode,
        officeId: routed.officeId,
        gate:
          routed.resolutionSource === "AI_GEO_FALLBACK"
            ? "AI_GEO_FALLBACK"
            : "AI_PERCEPTION_AND_ROUTE",
        confidence: ai.confidence,
        modelProvider: "amazon-bedrock",
        reason: isOverridden
          ? `Citizen overrode AI category (${ai.departmentCode} -> ${effectiveDept}); routed to ${routed.officeName} (${routed.resolutionSource})`
          : ai.aiRoutingReasoning ||
            `Classified as ${ai.subcategory} (${ai.severity}) and routed to ${routed.officeName} via ${routed.resolutionSource}`,
        createdAt: nowIso,
      })
      .catch(() => {});

    // Emit issue.reported to EventBridge (routed cleanly to SQS NotificationQueue & WorkforceEventConsumer)
    await this.eb.send(
      new PutEventsCommand({
        Entries: [
          {
            EventBusName: this.eventBusName,
            Source: "jansetu.issue-core",
            DetailType: "issue.reported",
            Detail: JSON.stringify({
              semanticIssueId,
              deptCode: effectiveDept,
              departmentName: routed.departmentName,
              stateCode: "MH",
              districtCode: routed.districtCode,
              districtName: routed.districtName,
              officeId: routed.officeId,
              officeIdHint: routed.officeId,
              officeCode: routed.officeCode,
              officeName: routed.officeName,
              deptHeadUserId: routed.deptHeadUserId,
              officeHeadUserId: routed.officeHeadUserId,
              subcategory: issueEntity.subcategory,
              severity: issueEntity.severity,
              status: issueEntity.status,
              aiEstimatedHours: estimatedHours,
              aiDeadlineAt,
              slaDeadlineEpoch: aiDeadlineAt,
              geohash5: routed.geohash5,
              latitude: dto.latitude,
              longitude: dto.longitude,
              reportedAddress: issueEntity.reportedAddress,
              areaName: issueEntity.reportedAddress,
              reportedAt: nowIso,
            }),
          },
        ],
      })
    );

    return this.toIssueDto(issueEntity);
  }

  async getIssueBySemanticId(semanticIssueId: string): Promise<IssueDto> {
    const entity = await this.issueRepo.findBySemanticId(semanticIssueId);
    if (!entity) {
      throw new IssueException(ErrorCodeEnum.ISSUE_NOT_FOUND, `Issue ${semanticIssueId} not found.`, 404);
    }
    return this.toIssueDto(entity);
  }

  async addSupport(semanticIssueId: string, userId: string) {
    const { supportCount, severity } = await this.issueRepo.atomicIncrementSupport(semanticIssueId, userId);
    let bumped = false;
    if (supportCount >= 50 && severity !== "CRITICAL") {
      await this.issueRepo.bumpPriorityToCritical(semanticIssueId);
      bumped = true;
    }
    return {
      semanticIssueId,
      updatedSupportCount: supportCount,
      isPriorityBumped: bumped || severity === "CRITICAL",
    };
  }

  async addEvidence(
    semanticIssueId: string,
    mediaTrackingId: string,
    caption: string,
    userId: string
  ) {
    const issue = await this.issueRepo.findBySemanticId(semanticIssueId);
    if (!issue) {
      throw new IssueException(ErrorCodeEnum.ISSUE_NOT_FOUND, `Issue ${semanticIssueId} not found.`, 404);
    }
    const media = await this.issueRepo.getMediaRecord(mediaTrackingId);
    if (!media || media.status !== "READY") {
      throw new IssueException(
        ErrorCodeEnum.MEDIA_STILL_PROCESSING,
        "Evidence media is missing or still processing.",
        400
      );
    }
    // Photo-only civic relevance check (no area/officer/GIS routing)
    await this.aiClient.analyze(
      {
        mediaTrackingId,
        mediaType: media.mediaType,
        s3Bucket: this.processedBucket,
        keyframeKeys: media.keyframeKeys || (media.processedKey ? [media.processedKey] : []),
        citizenDescription: caption || "Civic issue evidence photo",
        latitude: issue.latitude,
        longitude: issue.longitude,
      },
      `ev-${Date.now()}`
    );
    const evidenceCount = await this.issueRepo.addCorroboratingEvidence(semanticIssueId, {
      mediaTrackingId,
      mediaType: media.mediaType,
      processedKey: media.processedKey,
      thumbnailKey: media.thumbnailKey,
      caption,
      uploadedBy: userId,
      createdAt: new Date().toISOString(),
    });
    return { semanticIssueId, evidenceCount, supportCount: issue.supportCount };
  }

  async getMyIssues(userId: string): Promise<IssueDto[]> {
    const [reported, supported] = await Promise.all([
      this.issueRepo.findIssuesByReporter(userId),
      this.issueRepo.findIssuesSupportedByUser(userId),
    ]);
    const reportedIds = new Set(reported.map((e) => e.semanticIssueId));
    const supportedIds = new Set(supported.map((e) => e.semanticIssueId));

    const combined = new Map<string, IssueMasterEntity>();
    for (const item of [...reported, ...supported]) {
      combined.set(item.semanticIssueId, item);
    }

    const sorted = Array.from(combined.values()).sort((a, b) =>
      (b.createdAt || "").localeCompare(a.createdAt || "")
    );

    return Promise.all(
      sorted.map(async (e) => {
        const dto = await this.toIssueDto(e);
        return {
          ...dto,
          isReportedByMe: reportedIds.has(e.semanticIssueId),
          hasCurrentUserSupported: supportedIds.has(e.semanticIssueId),
        };
      })
    );
  }

  async verifyCivicPhoto(
    mediaTrackingId: string,
    correlationId: string
  ): Promise<{ isCivicIssue: boolean; confidence: number }> {
    const media = await this.issueRepo.getMediaRecord(mediaTrackingId);
    if (!media || media.status !== "READY") {
      throw new IssueException(
        ErrorCodeEnum.MEDIA_STILL_PROCESSING,
        "Photo is still processing or missing.",
        400
      );
    }
    const ai = await this.aiClient.analyze(
      {
        mediaTrackingId,
        mediaType: media.mediaType,
        s3Bucket: this.processedBucket,
        keyframeKeys: media.keyframeKeys || (media.processedKey ? [media.processedKey] : []),
        citizenDescription: "Verify outdoor civic issue or repair photo",
        latitude: 19.076,
        longitude: 72.8777,
      },
      correlationId
    );
    return {
      isCivicIssue: Boolean(ai.confidence > 0),
      confidence: Number(ai.confidence ?? 0.9),
    };
  }

  async reopenIssue(
    semanticIssueId: string,
    dto: ReopenIssueDto,
    userId: string,
    correlationId: string
  ): Promise<ReopenIssueResDto> {
    const issue = await this.issueRepo.findBySemanticId(semanticIssueId);
    if (!issue) {
      throw new IssueException(ErrorCodeEnum.ISSUE_NOT_FOUND, `Issue ${semanticIssueId} not found.`, 404);
    }

    const media = await this.issueRepo.getMediaRecord(dto.mediaTrackingId);
    if (!media || media.status !== "READY") {
      throw new IssueException(
        ErrorCodeEnum.MEDIA_STILL_PROCESSING,
        "Reopen media is missing or still processing.",
        400
      );
    }

    const reopenImageKey = media.processedKey || media.keyframeKeys?.[0] || media.thumbnailKey || "";
    const beforeImageKey = issue.processedKey || issue.thumbnailKey || "";
    if (!beforeImageKey || !reopenImageKey) {
      throw new IssueException(
        ErrorCodeEnum.VALIDATION_ERROR,
        "Before and Reopen images are required for AI verification.",
        400
      );
    }

    const closedAtEpoch = issue.afterSubmittedAt
      ? Math.floor(Date.parse(issue.afterSubmittedAt) / 1000)
      : Math.floor(Date.parse(issue.createdAt) / 1000);
    const capturedAtEpoch = dto.capturedAtEpoch || Math.floor(Date.now() / 1000);

    const verification = await this.aiClient.verifyReopen(
      {
        s3Bucket: this.processedBucket,
        beforeImageKey,
        reopenImageKey,
        afterImageKey: issue.afterProcessedKey || undefined,
        beforeLat: issue.latitude,
        beforeLng: issue.longitude,
        reopenLat: dto.latitude,
        reopenLng: dto.longitude,
        captureMode: dto.captureMode || "ENVIRONMENT_CAMERA",
        closedAtEpoch,
        capturedAtEpoch,
        issueCategory: issue.subcategory || issue.departmentName,
      },
      correlationId
    );

    if (verification.decision === "REOPENED") {
      const nextDeadlineEpoch =
        Math.floor(Date.now() / 1000) + Number(issue.aiEstimatedHours || 48) * 3600;
      await this.issueRepo.reopenIssueWithSla({
        semanticIssueId,
        deptCode: issue.deptCode,
        nextDeadlineEpoch,
        actor: `Citizen Reopen AI Verified (${userId})`,
        reopenMediaKey: reopenImageKey,
      });

      await this.eb.send(
        new PutEventsCommand({
          Entries: [
            {
              EventBusName: this.eventBusName,
              Source: "jansetu.issue-core",
              DetailType: "issue.reopened",
              Detail: JSON.stringify({
                semanticIssueId,
                deptCode: issue.deptCode,
                officeId: issue.officeId,
                deptHeadUserId: issue.deptHeadUserId,
                officeHeadUserId: issue.officeHeadUserId,
                sceneMatchScore: verification.sceneMatchScore,
                defectStillVisibleScore: verification.defectStillVisibleScore,
                nextDeadlineEpoch,
              }),
            },
          ],
        })
      );

      return {
        semanticIssueId,
        reopened: true,
        status: "REOPENED",
        decision: "REOPENED",
        reopenGate1Passed: verification.reopenGate1Passed,
        gate1FailureReason: verification.gate1FailureReason,
        distanceMeters: verification.distanceMeters,
        sceneMatchScore: verification.sceneMatchScore,
        defectStillVisibleScore: verification.defectStillVisibleScore,
        reasoning: verification.reasoning,
      };
    }

    if (issue.status === "CLOSED_AI_VERIFIED" || issue.status === "PENDING_CITIZEN_VOTE") {
      await this.issueRepo.finalizeCitizenApprovedClose({
        semanticIssueId,
        deptCode: issue.deptCode,
        actor: `Reopen Rejected by AI (${verification.reasoning})`,
      });
    }

    return {
      semanticIssueId,
      reopened: false,
      status: "CLOSED",
      decision: "REJECTED_KEEP_CLOSED",
      reopenGate1Passed: verification.reopenGate1Passed,
      gate1FailureReason: verification.gate1FailureReason,
      distanceMeters: verification.distanceMeters,
      sceneMatchScore: verification.sceneMatchScore,
      defectStillVisibleScore: verification.defectStillVisibleScore,
      reasoning: verification.reasoning,
    };
  }

  async approveAiVerifiedClosure(
    semanticIssueId: string,
    userId: string
  ): Promise<{ semanticIssueId: string; status: "CLOSED" }> {
    const issue = await this.issueRepo.findBySemanticId(semanticIssueId);
    if (!issue) {
      throw new IssueException(ErrorCodeEnum.ISSUE_NOT_FOUND, `Issue ${semanticIssueId} not found.`, 404);
    }
    await this.issueRepo.finalizeCitizenApprovedClose({
      semanticIssueId,
      deptCode: issue.deptCode,
      actor: `Citizen Approved AI Fix (${userId})`,
    });
    return { semanticIssueId, status: "CLOSED" };
  }

  private async toIssueDto(entity: IssueMasterEntity): Promise<IssueDto> {
    const [mediaUrl, thumbUrl, afterUrl, afterThumb] = await Promise.all([
      this.signProcessedKey(entity.processedKey),
      this.signProcessedKey(entity.thumbnailKey),
      this.signProcessedKey(entity.afterProcessedKey),
      this.signProcessedKey(entity.afterThumbnailKey),
    ]);

    return {
      semanticIssueId: entity.semanticIssueId,
      status: entity.status,
      categoryCode: entity.deptCode,
      category: entity.departmentName,
      subcategory: entity.subcategory,
      severity: entity.severity,
      description: entity.description,
      reportedAddress: entity.reportedAddress,
      latitude: entity.latitude,
      longitude: entity.longitude,
      aiConfidenceScore: entity.aiConfidenceScore,
      aiEstimatedHours: entity.aiEstimatedHours,
      aiResolutionDeadline: entity.aiResolutionDeadline,
      aiRoutingReasoning: entity.aiRoutingReasoning,
      hierarchyType: entity.hierarchyType,
      districtName: entity.districtName,
      responsibleOffice: entity.officeName,
      officeId: entity.officeId,
      resolutionSource: entity.resolutionSource,
      supportCount: entity.supportCount,
      evidenceCount: entity.evidenceCount,
      media: { mediaType: entity.mediaType, mediaUrl, thumbnailUrl: thumbUrl },
      beforeMedia: { type: entity.mediaType, url: mediaUrl, thumbnail: thumbUrl },
      ...(afterUrl
        ? {
            afterMedia: {
              type: entity.afterMediaType || "IMAGE",
              url: afterUrl,
              thumbnail: afterThumb,
              submittedBy: entity.afterSubmittedBy,
              submittedAt: entity.afterSubmittedAt,
              geofenceDistanceMeters: entity.afterGeofenceMeters,
            },
          }
        : {}),
      socialMediaPostUrl: entity.socialMediaPostUrl,
      notificationsDispatchedTo: [entity.deptHeadName, entity.officeHeadName],
      timeline: entity.timeline || [],
      createdAt: entity.createdAt,
      ...(entity.citizenVotingDeadline ? { citizenVotingDeadline: entity.citizenVotingDeadline } : {}),
    };
  }
}
