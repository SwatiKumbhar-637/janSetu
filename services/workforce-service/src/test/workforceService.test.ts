import test from "node:test";
import assert from "node:assert/strict";
import { OfficeServiceImpl } from "../service/impl/OfficeServiceImpl";
import { JeServiceImpl } from "../service/impl/JeServiceImpl";
import { IOfficeJeRepository } from "../repository/interfaces/IOfficeJeRepository";
import {
  AiVerificationResult,
  BlockedDependencyItem,
  FieldOfficerItem,
  IssueRecord,
  OfficeMetadata,
  WorkforceClaims,
} from "../dto/WorkforceDto";

function makeMockRepo(seedIssue?: IssueRecord) {
  const issues = new Map<string, IssueRecord>();
  if (seedIssue) issues.set(seedIssue.semanticIssueId, seedIssue);
  const officers = new Map<string, FieldOfficerItem>();
  const deps: BlockedDependencyItem[] = [];
  const events: Array<{ detailType: string; detail: Record<string, unknown> }> = [];
  let lastVerificationParams: Record<string, unknown> | null = null;

  const repo: IOfficeJeRepository = {
    async getOfficeMetadata(officeId): Promise<OfficeMetadata> {
      return {
        officeId,
        officeName: "Miraj Block Panchayat Samiti - Roads Cell",
        deptCode: "RD",
        departmentName: "Roads & Bridges Department",
        state: "Maharashtra (MH)",
        district: "Sangli (SAN)",
        districtCode: "SAN",
        areaType: "BOTH",
        officeHeadName: "Pravin Shinde (BDO)",
        officeHeadUserId: "off_pravin_shinde_bdo",
      };
    },
    async saveOfficeSettings() {},
    async listOfficeIssues(officeId) {
      return Array.from(issues.values()).filter((i) => i.officeId === officeId);
    },
    async getIssueById(id) {
      return issues.get(id) || null;
    },
    async getMediaKeyByTrackingId(id) {
      return { s3Bucket: "jansetu-media-raw", s3RawKey: `raw/MH/SAN/RD/RD_SAN_MIR/RD-SAN-0142/${id}.jpg` };
    },
    async signS3Key(key) {
      return key ? `https://signed.example/${key}` : undefined;
    },
    async acknowledgeIssue(id) {
      const it = issues.get(id)!;
      it.status = "ACKNOWLEDGED";
      return "2026-12-29T10:00:00Z";
    },
    async assignIssuesToJe(ids, officer) {
      for (const id of ids) {
        const it = issues.get(id)!;
        it.status = "WORK_ASSIGNED";
        it.assignedJeId = officer.employeeId;
      }
      return ids.length;
    },
    async transferIssue() {},
    async respondToTransfer() {
      return "ACKNOWLEDGED";
    },
    async createBlockedDependency(params) {
      deps.push({
        linkedTicketId: params.linkedTicketId,
        parentIssueId: params.parentIssueId,
        requesterOfficeId: params.requesterOfficeId,
        blockingOfficeId: params.blockingOfficeId,
        blockerReason: params.blockerReason,
        slaPausedAt: params.slaPausedAt,
        depSlaDeadline: params.depSlaDeadline,
        status: "WAITING_ACK",
      });
      const it = issues.get(params.parentIssueId)!;
      it.status = "BLOCKED_DEPENDENCY";
    },
    async clearBlockedDependency(params) {
      const d = deps.find((x) => x.linkedTicketId === params.linkedTicketId);
      if (d) d.status = "CLEARED";
      const it = issues.get(params.parentIssueId)!;
      it.status = "WORK_ASSIGNED";
    },
    async listOfficeDependencies() {
      return { waitingOnOthers: deps, blockingOthers: [] };
    },
    async discardOrRejectFlag(id, action) {
      return action === "DISCARD" ? "DISCARDED" : "WORK_ASSIGNED";
    },
    async listFieldOfficers() {
      return Array.from(officers.values());
    },
    async getFieldOfficer(_officeId, employeeId) {
      return officers.get(employeeId) || null;
    },
    async createFieldOfficer(o) {
      officers.set(o.employeeId, o);
    },
    async updateFieldOfficerStatus(_officeId, empId, status) {
      officers.get(empId)!.status = status;
    },
    async updateFieldOfficerLocation() {},
    async listJeTasks(officeId, employeeId) {
      return Array.from(issues.values()).filter(
        (i) => i.officeId === officeId && i.assignedJeId === employeeId
      );
    },
    async selectJeExecutionTrack(id, track, nextStatus, slaDeadlineAt) {
      const it = issues.get(id)!;
      it.executionTrack = track;
      it.status = nextStatus;
      it.slaDeadlineAt = slaDeadlineAt;
    },
    async markJeRedFlagged(id) {
      issues.get(id)!.status = "RED_FLAGGED";
    },
    async postJeProgressUpdate(id, nextStatus, note, actor) {
      const it = issues.get(id)!;
      const timestamp = new Date().toISOString();
      it.status = nextStatus;
      it.timeline = [...(it.timeline || []), { status: nextStatus, actor, timestamp, note }];
      return { status: nextStatus, timestamp };
    },
    async recordAiVerificationOutcome(params) {
      lastVerificationParams = params as unknown as Record<string, unknown>;
      const it = issues.get(params.semanticIssueId)!;
      it.status = params.nextStatus;
      it.aiVerificationResult = params.result;
    },
    async listAiAuditHistoryForJe() {
      return [];
    },
    async publishWorkforceEvent(detailType, detail) {
      events.push({ detailType, detail });
    },
  };

  return { repo, officers, deps, events, getLastVerification: () => lastVerificationParams };
}

const officeHeadClaims: WorkforceClaims = {
  userId: "off_pravin_shinde_bdo",
  role: "OFFICE_HEAD",
  deptCode: "RD",
  officeId: "RD_SAN_MIR",
  districtCode: "SAN",
};

const jeClaims: WorkforceClaims = {
  userId: "MH-SAN-JE-042",
  employeeId: "MH-SAN-JE-042",
  role: "FIELD_JE",
  deptCode: "RD",
  officeId: "RD_SAN_MIR",
  districtCode: "SAN",
};

test("OFFICE_HEAD creates Field JE with auto-fetched office metadata & assigns issue", async () => {
  const { repo, officers } = makeMockRepo({
    semanticIssueId: "RD-SAN-0142",
    category: "POTHOLE",
    deptCode: "RD",
    officeId: "RD_SAN_MIR",
    districtCode: "SAN",
    status: "REPORTED",
    beforeLat: 16.8742,
    beforeLng: 74.6191,
    createdAt: "2026-12-28T10:00:00Z",
  });

  const officeSvc = new OfficeServiceImpl(repo, {
    async resolveOfficeForDept() {
      return null;
    },
  });

  const created = await officeSvc.createOfficer(officeHeadClaims, {
    fullName: "Amit Kulkarni",
    designation: "Junior Engineer - Roads",
    employeeId: "MH-SAN-JE-042",
    officialEmail: "amit.kulkarni@maharashtra.gov.in",
    mobileNumber: "+919822011145",
    assignedScope: ["Budhagaon (CT)", "Kupwad"],
    trackingEnabled: true,
  });

  assert.equal(created.officeId, "RD_SAN_MIR");
  assert.equal(officers.get("MH-SAN-JE-042")?.officeHeadName, "Pravin Shinde (BDO)");

  const assigned = await officeSvc.assignIssues(officeHeadClaims, {
    semanticIssueIds: ["RD-SAN-0142"],
    fieldJeEmployeeId: "MH-SAN-JE-042",
  });
  assert.equal(assigned.assignedCount, 1);
  assert.equal(assigned.status, "WORK_ASSIGNED");
});

test("Cross-office access is blocked with 403 CROSS_DEPARTMENT_FORBIDDEN", async () => {
  const { repo } = makeMockRepo({
    semanticIssueId: "RD-MUS-0001",
    category: "POTHOLE",
    deptCode: "RD",
    officeId: "RD_MUS_KW",
    districtCode: "MUS",
    status: "REPORTED",
    beforeLat: 19.12,
    beforeLng: 72.83,
    createdAt: "2026-12-28T10:00:00Z",
  });

  const officeSvc = new OfficeServiceImpl(repo, {
    async resolveOfficeForDept() {
      return null;
    },
  });

  await assert.rejects(
    () => officeSvc.acknowledgeIssue(officeHeadClaims, "RD-MUS-0001"),
    (err: { statusCode: number; errorCode: string }) =>
      err.statusCode === 403 && err.errorCode === "CROSS_DEPARTMENT_FORBIDDEN"
  );
});

test("JE red-flag enforces <=30m geofence", async () => {
  const { repo } = makeMockRepo({
    semanticIssueId: "RD-SAN-0150",
    category: "POTHOLE",
    deptCode: "RD",
    officeId: "RD_SAN_MIR",
    districtCode: "SAN",
    status: "WORK_ASSIGNED",
    assignedJeId: "MH-SAN-JE-042",
    beforeLat: 16.8742,
    beforeLng: 74.6191,
    createdAt: "2026-12-28T10:00:00Z",
  });

  const jeSvc = new JeServiceImpl(repo, {
    async verifyFix(): Promise<AiVerificationResult> {
      throw new Error("should not run");
    },
  });

  await assert.rejects(
    () =>
      jeSvc.redFlag(jeClaims, "RD-SAN-0150", {
        reasonCode: "NO_DEFECT_FOUND",
        lat: 16.876,
        lng: 74.621,
        remarks: "Too far",
      }),
    (err: { statusCode: number; errorCode: string }) =>
      err.statusCode === 403 && err.errorCode === "GEOFENCE_DISTANCE_EXCEEDED"
  );
});

test("JE submit-proof branches cleanly on CLOSED_AI_VERIFIED", async () => {
  const { repo, events, getLastVerification } = makeMockRepo({
    semanticIssueId: "RD-SAN-0142",
    category: "POTHOLE",
    deptCode: "RD",
    officeId: "RD_SAN_MIR",
    districtCode: "SAN",
    status: "WORK_IN_PROGRESS",
    assignedJeId: "MH-SAN-JE-042",
    beforeImageKey: "raw/MH/SAN/RD/RD_SAN_MIR/RD-SAN-0142/before.jpg",
    beforeLat: 16.8742,
    beforeLng: 74.6191,
    createdAt: "2026-12-28T10:00:00Z",
  });

  const jeSvc = new JeServiceImpl(repo, {
    async verifyFix(): Promise<AiVerificationResult> {
      return {
        decision: "CLOSED_AI_VERIFIED",
        gate1Passed: true,
        distanceMeters: 14,
        pHashDistance: 24,
        clarityScore: 0.94,
        sceneMatchScore: 92,
        fixConfidenceScore: 88,
        categoryVisibility: "VISUAL",
        reasoning: "Landmarks match and pothole resurfaced.",
        providerUsed: "GEMINI_FLASH",
      };
    },
  });

  const res = await jeSvc.submitProof(
    jeClaims,
    "RD-SAN-0142",
    {
      afterMediaTrackingId: "trk_after_01",
      lat: 16.8743,
      lng: 74.6192,
      gpsAccuracyMeters: 9,
      captureMode: "ENVIRONMENT_CAMERA",
    },
    "corr-1"
  );

  assert.equal(res.nextStatus, "CLOSED_AI_VERIFIED");
  assert.equal(getLastVerification()?.removeSla, true);
  assert.equal(events[0]?.detailType, "issue.closed_ai_verified");
});
