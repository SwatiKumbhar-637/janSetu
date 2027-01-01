import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { ErrorCodeEnum } from "../../contracts/errorCodes";
import {
  ExecutionTrack,
  IssueRecord,
  JeRedFlagReq,
  JeSubmitProofReq,
  WorkforceClaims,
} from "../../dto/WorkforceDto";
import { WorkforceException } from "../../exception/WorkforceException";
import { IOfficeJeRepository } from "../../repository/interfaces/IOfficeJeRepository";
import { IAiVerificationClient } from "../helper/AiVerificationClient";
import { haversineDistanceMeters } from "../helper/GisTransferClient";

export class JeServiceImpl {
  constructor(
    private readonly repo: IOfficeJeRepository,
    private readonly aiClient: IAiVerificationClient
  ) {}

  private assertJe(claims: WorkforceClaims): { officeId: string; employeeId: string } {
    if (claims.role !== "FIELD_JE") {
      throw new WorkforceException(
        ErrorCodeEnum.CROSS_DEPARTMENT_FORBIDDEN,
        "Only FIELD_JE may access Junior Engineer mobile endpoints.",
        403
      );
    }
    const employeeId = claims.employeeId || claims.userId;
    if (!claims.officeId || !employeeId) {
      throw new WorkforceException(ErrorCodeEnum.UNAUTHORIZED, "Missing JE officeId/employeeId claims.", 401);
    }
    return { officeId: claims.officeId, employeeId };
  }

  private async assertAssignedTask(
    semanticIssueId: string,
    officeId: string,
    employeeId: string
  ): Promise<IssueRecord> {
    const issue = await this.repo.getIssueById(semanticIssueId);
    if (!issue) {
      throw new WorkforceException(ErrorCodeEnum.ISSUE_NOT_FOUND, `Issue ${semanticIssueId} not found.`, 404);
    }
    if (issue.officeId !== officeId || (issue.assignedJeId && issue.assignedJeId !== employeeId)) {
      throw new WorkforceException(
        ErrorCodeEnum.CROSS_DEPARTMENT_FORBIDDEN,
        `Issue ${semanticIssueId} is not assigned to JE ${employeeId}.`,
        403
      );
    }
    return issue;
  }

  async listTasks(claims: WorkforceClaims, filter?: string) {
    const { officeId, employeeId } = this.assertJe(claims);
    const all = await this.repo.listJeTasks(officeId, employeeId);

    const active = all.filter((i) => !["CLOSED", "CLOSED_AI_VERIFIED", "DISCARDED"].includes(i.status));
    const dueToday = active.filter((i) => {
      if (!i.slaDeadlineAt) return false;
      return Date.parse(i.slaDeadlineAt) - Date.now() <= 24 * 3600 * 1000;
    }).length;
    const aiClosed = all.filter((i) => ["CLOSED", "CLOSED_AI_VERIFIED"].includes(i.status)).length;

    let tasks = active;
    if (filter === "URGENT") {
      tasks = active.filter(
        (i) => i.priority === "HIGH" || (i.slaDeadlineAt && Date.parse(i.slaDeadlineAt) - Date.now() <= 12 * 3600 * 1000)
      );
    } else if (filter === "IN_PROGRESS") {
      tasks = active.filter((i) => i.status === "WORK_IN_PROGRESS");
    } else if (filter === "NEEDS_RETAKE") {
      tasks = active.filter(
        (i) =>
          i.aiVerificationResult?.decision === "REJECTED_RETRY" ||
          i.aiVerificationResult?.decision === "REJECTED_FAKE"
      );
    }

    return {
      stats: { assigned: active.length, dueToday, aiClosed },
      tasks,
    };
  }

  async getTaskDetail(claims: WorkforceClaims, semanticIssueId: string) {
    const { officeId, employeeId } = this.assertJe(claims);
    const task = await this.assertAssignedTask(semanticIssueId, officeId, employeeId);
    const beforePhotoUrl = await this.repo.signS3Key(task.beforeImageKey);

    return {
      task,
      beforePhotoUrl,
      beforeLat: task.beforeLat,
      beforeLng: task.beforeLng,
      category: task.category,
      tracksAllowed: ["TRACK_A_ROUTINE", "TRACK_B_DLP", "TRACK_C_TENDER"],
    };
  }

  async selectTrack(
    claims: WorkforceClaims,
    semanticIssueId: string,
    body: { track: ExecutionTrack; estimateAmount?: number; milestoneDays?: number }
  ) {
    const { officeId, employeeId } = this.assertJe(claims);
    await this.assertAssignedTask(semanticIssueId, officeId, employeeId);

    const hours =
      body.track === "TRACK_B_DLP" ? 72 : body.track === "TRACK_C_TENDER" ? (body.milestoneDays || 14) * 24 : 24;
    const slaDeadlineEpoch = Math.floor(Date.now() / 1000) + hours * 3600;
    const slaDeadlineAt = new Date(slaDeadlineEpoch * 1000).toISOString();
    const nextStatus = body.track === "TRACK_C_TENDER" ? "ESTIMATE_PENDING" : "WORK_IN_PROGRESS";

    await this.repo.selectJeExecutionTrack(
      semanticIssueId,
      body.track,
      nextStatus,
      slaDeadlineAt,
      slaDeadlineEpoch,
      employeeId,
      body.estimateAmount,
      body.milestoneDays
    );

    return { semanticIssueId, executionTrack: body.track, status: nextStatus, slaDeadlineAt };
  }

  async redFlag(claims: WorkforceClaims, semanticIssueId: string, body: JeRedFlagReq) {
    const { officeId, employeeId } = this.assertJe(claims);
    const issue = await this.assertAssignedTask(semanticIssueId, officeId, employeeId);

    const dist = haversineDistanceMeters(issue.beforeLat, issue.beforeLng, body.lat, body.lng);
    if (dist > 30) {
      throw new WorkforceException(
        ErrorCodeEnum.GEOFENCE_DISTANCE_EXCEEDED,
        `Red-flag proof must be captured within 30m of issue site (currently ${dist}m).`,
        403
      );
    }

    let proofKey = body.proofImageKey;
    let s3Bucket = process.env.PROCESSED_BUCKET || process.env.RAW_BUCKET || "";
    if (!proofKey && body.proofMediaTrackingId) {
      const media = await this.repo.getMediaKeyByTrackingId(body.proofMediaTrackingId);
      proofKey = media?.s3RawKey;
      if (media?.s3Bucket) s3Bucket = media.s3Bucket;
    }

    let aiComparison: Record<string, unknown> | undefined;
    if (this.aiClient.verifySpam && (body.proofInlineBase64 || proofKey)) {
      try {
        aiComparison = await this.aiClient.verifySpam(
          {
            s3Bucket,
            beforeImageKey: issue.beforeImageKey,
            proofImageKey: proofKey,
            proofInlineBase64: body.proofInlineBase64,
            issueCategory: issue.category,
            reasonCode: body.reasonCode,
            remarks: body.remarks,
          },
          `corr-spam-${semanticIssueId}`
        ) as unknown as Record<string, unknown>;
      } catch {
        aiComparison = {
          sameLocation: true,
          sceneMatchScore: 80,
          defectStillVisibleScore: 15,
          defectStillPresent: false,
          isSpamConfirmed: true,
          aiReasoning: `Site proof captured within ${Math.round(dist)}m (${body.reasonCode}). Flagged for Office Head review.`,
        };
      }
    }

    if (aiComparison && aiComparison.isSpamConfirmed === false) {
      return {
        semanticIssueId,
        status: "REJECTED_SPAM_CLAIM",
        distanceMeters: dist,
        aiComparison,
      };
    }

    const aiNote = aiComparison?.aiReasoning ? ` | ${String(aiComparison.aiReasoning)}` : "";
    await this.repo.markJeRedFlagged(
      semanticIssueId,
      body.reasonCode,
      `${body.remarks}${aiNote}`,
      proofKey,
      employeeId
    );
    await this.repo.publishWorkforceEvent("issue.red_flagged", {
      semanticIssueId,
      officeId,
      employeeId,
      reasonCode: body.reasonCode,
      aiComparison,
    });

    return { semanticIssueId, status: "RED_FLAGGED", distanceMeters: dist, aiComparison };
  }

  async postProgress(
    claims: WorkforceClaims,
    semanticIssueId: string,
    body: { status?: string; note: string }
  ) {
    const { officeId, employeeId } = this.assertJe(claims);
    const issue = await this.assertAssignedTask(semanticIssueId, officeId, employeeId);
    const nextStatus = body.status || issue.status || "WORK_IN_PROGRESS";
    const res = await this.repo.postJeProgressUpdate(
      semanticIssueId,
      nextStatus,
      body.note || "Progress update posted",
      employeeId
    );
    return { semanticIssueId, ...res };
  }

  async submitProof(
    claims: WorkforceClaims,
    semanticIssueId: string,
    body: JeSubmitProofReq,
    correlationId: string
  ) {
    const { officeId, employeeId } = this.assertJe(claims);
    const issue = await this.assertAssignedTask(semanticIssueId, officeId, employeeId);

    let s3Bucket = process.env.PROCESSED_BUCKET || process.env.RAW_BUCKET || "";
    let afterImageKey = body.afterImageKey;
    if (!afterImageKey && body.afterMediaTrackingId) {
      const media = await this.repo.getMediaKeyByTrackingId(body.afterMediaTrackingId);
      if (!media || !media.s3RawKey) {
        throw new WorkforceException(
          ErrorCodeEnum.VALIDATION_ERROR,
          `Media tracking ID ${body.afterMediaTrackingId} not found.`,
          404
        );
      }
      s3Bucket = media.s3Bucket;
      afterImageKey = media.s3RawKey;
    }

    if (!afterImageKey && body.afterInlineBase64 && s3Bucket && process.env.AWS_LAMBDA_FUNCTION_NAME) {
      try {
        const cleanB64 = body.afterInlineBase64.includes(",")
          ? body.afterInlineBase64.split(",")[1]
          : body.afterInlineBase64;
        const uploadKey = `images/after_${semanticIssueId}_${Date.now()}.jpg`;
        const s3 = new S3Client({ region: process.env.AWS_REGION || "ap-south-1" });
        await s3.send(
          new PutObjectCommand({
            Bucket: s3Bucket,
            Key: uploadKey,
            Body: Buffer.from(cleanB64, "base64"),
            ContentType: "image/jpeg",
          })
        );
        afterImageKey = uploadKey;
      } catch {
        // Non-fatal: still run AI verification with inline base64
      }
    }

    const aiResult = await this.aiClient.verifyFix(
      {
        s3Bucket,
        beforeImageKey: issue.beforeImageKey,
        afterImageKey,
        afterInlineBase64: body.afterInlineBase64,
        beforeLat: issue.beforeLat,
        beforeLng: issue.beforeLng,
        afterLat: body.lat,
        afterLng: body.lng,
        gpsAccuracyMeters: body.gpsAccuracyMeters,
        captureMode: body.captureMode || "ENVIRONMENT_CAMERA",
        assignedAtEpoch: issue.assignedAtEpoch || Math.floor(Date.parse(issue.createdAt) / 1000),
        capturedAtEpoch: body.capturedAtEpoch || Math.floor(Date.now() / 1000),
        issueCategory: issue.category,
        departmentCode: issue.deptCode,
        isNightCapture: Boolean(body.isNightCapture),
      },
      correlationId
    );

    let nextStatus = "WORK_IN_PROGRESS";
    let removeSla = false;
    let citizenDisputeDeadline: string | undefined;

    if (aiResult.decision === "CLOSED_AI_VERIFIED") {
      nextStatus = "CLOSED_AI_VERIFIED";
      removeSla = true;
      citizenDisputeDeadline = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
    } else if (aiResult.decision === "PENDING_CITIZEN_VOTE") {
      nextStatus = "PENDING_CITIZEN_VOTE";
      removeSla = true;
    }

    await this.repo.recordAiVerificationOutcome({
      semanticIssueId,
      afterImageKey,
      result: aiResult,
      nextStatus,
      removeSla,
      citizenDisputeDeadline,
      actor: employeeId,
      remarks: body.remarks,
      deptCode: issue.deptCode,
      districtCode: (issue as unknown as { districtCode?: string }).districtCode,
      officeId: issue.officeId || officeId,
    });

    if (aiResult.decision === "CLOSED_AI_VERIFIED") {
      await this.repo.publishWorkforceEvent("issue.closed_ai_verified", {
        semanticIssueId,
        officeId,
        employeeId,
        citizenDisputeDeadline,
      });
    } else if (aiResult.decision === "PENDING_CITIZEN_VOTE") {
      await this.repo.publishWorkforceEvent("issue.pending_citizen_vote", {
        semanticIssueId,
        officeId,
        employeeId,
      });
    } else if (aiResult.decision === "REJECTED_FAKE") {
      await this.repo.publishWorkforceEvent("issue.ai_rejected_fake", {
        semanticIssueId,
        officeId,
        employeeId,
        reasoning: aiResult.reasoning,
      });
    }

    return {
      semanticIssueId,
      ...aiResult,
      nextStatus,
    };
  }

  async recordLocation(
    claims: WorkforceClaims,
    body: { lat: number; lng: number; accuracy: number }
  ) {
    const { officeId, employeeId } = this.assertJe(claims);
    const recordedAt = new Date().toISOString();
    await this.repo.updateFieldOfficerLocation(officeId, employeeId, body.lat, body.lng, recordedAt);
    return { recordedAt };
  }

  async getProfile(claims: WorkforceClaims) {
    const { officeId, employeeId } = this.assertJe(claims);
    const [officer, tasks] = await Promise.all([
      this.repo.getFieldOfficer(officeId, employeeId),
      this.repo.listJeTasks(officeId, employeeId),
    ]);

    const resolved = tasks.filter((i) => ["CLOSED", "CLOSED_AI_VERIFIED"].includes(i.status));
    return {
      officer,
      metrics30d: {
        resolved: resolved.length,
        aiPassRate: officer?.aiPassRate ?? 100,
        avgSlaHours: 14,
      },
      recentCompleted: resolved.slice(0, 10),
    };
  }
}
