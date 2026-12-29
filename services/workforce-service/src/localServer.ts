import * as http from "node:http";
import { createWorkforceHandler } from "./controller/workforceController";
import {
  AiVerificationResult,
  BlockedDependencyItem,
  ExecutionTrack,
  FieldOfficerItem,
  IssueRecord,
  OfficeMetadata,
} from "./dto/WorkforceDto";
import { IOfficeJeRepository } from "./repository/interfaces/IOfficeJeRepository";
import { OfficeServiceImpl } from "./service/impl/OfficeServiceImpl";
import { JeServiceImpl } from "./service/impl/JeServiceImpl";

const PORT = Number(process.env.PORT || 4002);

// In-memory store for local end-to-end testing (seeded via POST /dev/seed-office)
const offices = new Map<string, OfficeMetadata>();
const issues = new Map<string, IssueRecord>();
const officers = new Map<string, FieldOfficerItem>();
const deps: BlockedDependencyItem[] = [];

const inMemoryRepo: IOfficeJeRepository = {
  async getOfficeMetadata(officeId) {
    return (
      offices.get(officeId) || {
        officeId,
        officeName: `${officeId} (Not Seeded)`,
        deptCode: officeId.split("_")[0] || "RD",
        departmentName: "Roads & Bridges Department",
        state: "Maharashtra (MH)",
        district: "Sangli (SAN)",
        districtCode: "SAN",
        areaType: "BOTH",
        officeHeadName: "Office Head",
        officeHeadUserId: "off_head",
      }
    );
  },
  async saveOfficeSettings(officeId, settings) {
    const meta = await this.getOfficeMetadata(officeId);
    meta.settings = settings;
    offices.set(officeId, meta);
  },
  async listOfficeIssues(officeId) {
    return Array.from(issues.values()).filter((i) => i.officeId === officeId);
  },
  async getIssueById(id) {
    return issues.get(id) || null;
  },
  async getMediaKeyByTrackingId(id) {
    return { s3Bucket: "local-dev", s3RawKey: `raw/local/${id}.jpg` };
  },
  async signS3Key(key) {
    return key;
  },
  async acknowledgeIssue(id, actor, note) {
    const it = issues.get(id)!;
    const now = new Date().toISOString();
    it.status = "ACKNOWLEDGED";
    it.acknowledgedAt = now;
    it.timeline = [...(it.timeline || []), { status: "ACKNOWLEDGED", actor, timestamp: now, note }];
    return now;
  },
  async assignIssuesToJe(ids, officer, actor) {
    const nowIso = new Date().toISOString();
    for (const id of ids) {
      const it = issues.get(id)!;
      it.status = "WORK_ASSIGNED";
      it.assignedJeId = officer.employeeId;
      it.assignedJeName = officer.fullName;
      it.assignedAtEpoch = Math.floor(Date.now() / 1000);
      it.timeline = [
        ...(it.timeline || []),
        { status: "WORK_ASSIGNED", actor, timestamp: nowIso, note: `Assigned to ${officer.fullName}` },
      ];
      officer.activeIssuesCount += 1;
    }
    return ids.length;
  },
  async transferIssue(id, fromOff, toOff, dept, reason, actor) {
    const it = issues.get(id)!;
    it.status = "TRANSFERRED";
    it.officeId = toOff;
    it.deptCode = dept;
    it.timeline = [...(it.timeline || []), { status: "TRANSFERRED", actor, timestamp: new Date().toISOString(), note: reason }];
  },
  async respondToTransfer(id, _off, action, officer, reason, actor) {
    const it = issues.get(id)!;
    it.status = action === "ACCEPT" ? (officer ? "WORK_ASSIGNED" : "ACKNOWLEDGED") : "RETURNED";
    if (officer) {
      it.assignedJeId = officer.employeeId;
      it.assignedJeName = officer.fullName;
    }
    it.timeline = [...(it.timeline || []), { status: it.status, actor, timestamp: new Date().toISOString(), note: reason }];
    return it.status;
  },
  async createBlockedDependency(params) {
    deps.push({
      linkedTicketId: params.linkedTicketId,
      parentIssueId: params.parentIssueId,
      requesterOfficeId: params.requesterOfficeId,
      blockingOfficeId: params.blockingOfficeId,
      blockingDeptCode: params.blockingDeptCode,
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
    const it = issues.get(params.parentIssueId);
    if (it) it.status = "WORK_ASSIGNED";
  },
  async listOfficeDependencies(officeId) {
    return {
      waitingOnOthers: deps.filter((d) => d.requesterOfficeId === officeId && d.status !== "CLEARED"),
      blockingOthers: deps.filter((d) => d.blockingOfficeId === officeId && d.status !== "CLEARED"),
    };
  },
  async discardOrRejectFlag(id, action, remarks, actor) {
    const it = issues.get(id)!;
    it.status = action === "DISCARD" ? "DISCARDED" : "WORK_ASSIGNED";
    it.timeline = [...(it.timeline || []), { status: it.status, actor, timestamp: new Date().toISOString(), note: remarks }];
    return it.status;
  },
  async listFieldOfficers(officeId) {
    return Array.from(officers.values()).filter((o) => o.officeId === officeId);
  },
  async getFieldOfficer(officeId, empId) {
    const o = officers.get(empId);
    return o && o.officeId === officeId ? o : null;
  },
  async createFieldOfficer(o) {
    officers.set(o.employeeId, o);
  },
  async updateFieldOfficerStatus(_off, empId, status) {
    const o = officers.get(empId);
    if (o) o.status = status;
  },
  async updateFieldOfficerLocation(_off, empId, lat, lng, ts) {
    const o = officers.get(empId);
    if (o) {
      o.lastLat = lat;
      o.lastLng = lng;
      o.lastPingAt = ts;
      o.liveStatus = "ON_DUTY";
    }
  },
  async listJeTasks(officeId, empId) {
    return Array.from(issues.values()).filter(
      (i) => i.officeId === officeId && i.assignedJeId === empId
    );
  },
  async selectJeExecutionTrack(id, track, nextStatus, slaDeadlineAt, slaDeadlineEpoch, actor) {
    const it = issues.get(id)!;
    it.executionTrack = track;
    it.status = nextStatus;
    it.slaDeadlineAt = slaDeadlineAt;
    it.slaDeadlineEpoch = slaDeadlineEpoch;
    it.timeline = [...(it.timeline || []), { status: nextStatus, actor, timestamp: new Date().toISOString(), note: `Track ${track}` }];
  },
  async markJeRedFlagged(id, reasonCode, remarks, _pk, actor) {
    const it = issues.get(id)!;
    it.status = "RED_FLAGGED";
    it.timeline = [...(it.timeline || []), { status: "RED_FLAGGED", actor, timestamp: new Date().toISOString(), note: `${reasonCode}: ${remarks}` }];
  },
  async postJeProgressUpdate(id, nextStatus, note, actor) {
    const it = issues.get(id)!;
    const now = new Date().toISOString();
    it.status = nextStatus;
    it.timeline = [...(it.timeline || []), { status: nextStatus, actor, timestamp: now, note }];
    return { status: nextStatus, timestamp: now };
  },
  async recordAiVerificationOutcome(params) {
    const it = issues.get(params.semanticIssueId)!;
    it.status = params.nextStatus;
    it.aiVerificationResult = params.result;
    if (params.afterImageKey) it.afterImageKey = params.afterImageKey;
    if (params.citizenDisputeDeadline) it.citizenDisputeDeadline = params.citizenDisputeDeadline;
    it.timeline = [...(it.timeline || []), { status: params.nextStatus, actor: params.actor, timestamp: new Date().toISOString(), note: params.remarks || params.result.reasoning }];
  },
  async listAiAuditHistoryForJe(officeId, empId) {
    return Array.from(issues.values())
      .filter((i) => i.officeId === officeId && i.assignedJeId === empId && i.aiVerificationResult)
      .map((i) => ({
        semanticIssueId: i.semanticIssueId,
        decision: i.aiVerificationResult!.decision,
        distanceMeters: i.aiVerificationResult!.distanceMeters,
        sceneMatchScore: i.aiVerificationResult!.sceneMatchScore,
        fixConfidenceScore: i.aiVerificationResult!.fixConfidenceScore,
      }));
  },
  async publishWorkforceEvent(detailType, detail) {
    console.log("[EventBridge:local]", detailType, JSON.stringify(detail));
  },
};

const handler = createWorkforceHandler(
  new OfficeServiceImpl(inMemoryRepo, { async resolveOfficeForDept() { return null; } }),
  new JeServiceImpl(inMemoryRepo, {
    async verifyFix(payload): Promise<AiVerificationResult> {
      const dist = Math.hypot(payload.afterLat - payload.beforeLat, payload.afterLng - payload.beforeLng) * 111000;
      if (dist > 30) {
        return {
          decision: "REJECTED_FAKE",
          gate1Passed: false,
          gate1FailureReason: "GPS distance > 30m",
          distanceMeters: Math.round(dist),
          pHashDistance: 20,
          clarityScore: 0.9,
          reasoning: "Outside 30m geofence.",
        };
      }
      if (payload.isNightCapture) {
        return {
          decision: "PENDING_CITIZEN_VOTE",
          gate1Passed: true,
          distanceMeters: Math.round(dist),
          pHashDistance: 22,
          clarityScore: 0.68,
          sceneMatchScore: 76,
          fixConfidenceScore: 62,
          categoryVisibility: "VISUAL",
          reasoning: "Night/glare detected; routed to 48h citizen vote.",
          providerUsed: "GEMINI_FLASH",
        };
      }
      return {
        decision: "CLOSED_AI_VERIFIED",
        gate1Passed: true,
        distanceMeters: Math.round(dist),
        pHashDistance: 26,
        clarityScore: 0.94,
        sceneMatchScore: 92,
        fixConfidenceScore: 89,
        categoryVisibility: "VISUAL",
        reasoning: "Landmarks match and defect visibly resolved.",
        providerUsed: "GEMINI_FLASH",
      };
    },
  })
);

const server = http.createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization,X-Correlation-ID,X-Dev-Role,X-Dev-Office-Id,X-Dev-Employee-Id");
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c);
  const rawBody = Buffer.concat(chunks).toString("utf8");
  const url = new URL(req.url || "/", `http://localhost:${PORT}`);

  // Local helper endpoint to insert an office + optional issues without hardcoding
  if (req.method === "POST" && url.pathname === "/dev/seed-office") {
    const payload = JSON.parse(rawBody || "{}") as {
      office: OfficeMetadata;
      issues?: IssueRecord[];
    };
    if (!payload.office?.officeId) {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ success: false, message: "office.officeId is required" }));
      return;
    }
    offices.set(payload.office.officeId, payload.office);
    for (const iss of payload.issues || []) {
      issues.set(iss.semanticIssueId, iss);
    }
    res.writeHead(201, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ success: true, officeId: payload.office.officeId, issuesAdded: (payload.issues || []).length }));
    return;
  }

  const defaultRole = url.pathname.startsWith("/v1/je") ? "FIELD_JE" : "OFFICE_HEAD";
  const role = (req.headers["x-dev-role"] as string) || defaultRole;
  const officeId = (req.headers["x-dev-office-id"] as string) || Array.from(offices.keys())[0] || "RD_SAN_MIR";
  const employeeId = (req.headers["x-dev-employee-id"] as string) || Array.from(officers.keys())[0] || "MH-SAN-JE-042";

  const qsObj: Record<string, string> = {};
  url.searchParams.forEach((v, k) => {
    qsObj[k] = v;
  });

  const lambdaRes = (await handler({
    version: "2.0",
    routeKey: `${req.method} ${url.pathname}`,
    rawPath: url.pathname,
    rawQueryString: url.search.replace(/^\?/, ""),
    headers: req.headers as Record<string, string>,
    queryStringParameters: qsObj,
    requestContext: {
      http: { method: req.method || "GET", path: url.pathname },
      authorizer: {
        lambda: {
          userId: role === "FIELD_JE" ? employeeId : "off_head_local",
          employeeId,
          role,
          deptCode: officeId.split("_")[0] || "RD",
          officeId,
          districtCode: officeId.split("_")[1] || "SAN",
        },
      },
    } as never,
    body: rawBody || undefined,
    isBase64Encoded: false,
  } as never)) as { statusCode: number; body: string };

  res.writeHead(lambdaRes.statusCode || 200, { "Content-Type": "application/json" });
  res.end(lambdaRes.body);
});

server.listen(PORT, () => {
  console.log(`JanSetu local workforce-service listening on http://localhost:${PORT}`);
  console.log(`Seed an office anytime via POST http://localhost:${PORT}/dev/seed-office`);
});
