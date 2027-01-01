import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { EventBridgeClient, PutEventsCommand } from "@aws-sdk/client-eventbridge";
import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { DynamoKeys } from "../../contracts/dynamoKeys";
import {
  AiVerificationResult,
  BlockedDependencyItem,
  ExecutionTrack,
  FieldOfficerItem,
  IssueRecord,
  OfficeMetadata,
  OfficeSettingsReq,
} from "../../dto/WorkforceDto";
import { IOfficeJeRepository } from "../interfaces/IOfficeJeRepository";

export class DynamoOfficeJeRepo implements IOfficeJeRepository {
  private readonly docClient: DynamoDBDocumentClient;
  private readonly s3Client = new S3Client({});
  private readonly ebClient = new EventBridgeClient({});
  private readonly tableName = process.env.DYNAMO_TABLE_NAME || "JanSetuMasterTable-dev";
  private readonly processedBucket = process.env.PROCESSED_BUCKET || "";
  private readonly rawBucket = process.env.RAW_BUCKET || "";
  private readonly eventBusName = process.env.EVENT_BUS_NAME || "default";

  constructor() {
    const client = new DynamoDBClient({});
    this.docClient = DynamoDBDocumentClient.from(client, {
      marshallOptions: { removeUndefinedValues: true },
    });
  }

  async getOfficeMetadata(officeId: string): Promise<OfficeMetadata> {
    const [metaResp, settingsResp] = await Promise.all([
      this.docClient.send(
        new GetCommand({
          TableName: this.tableName,
          Key: { PK: DynamoKeys.officeGsi1Pk(officeId), SK: "META" },
        })
      ),
      this.docClient.send(
        new GetCommand({
          TableName: this.tableName,
          Key: { PK: DynamoKeys.officeGsi1Pk(officeId), SK: "SETTINGS" },
        })
      ),
    ]);

    const item = metaResp.Item || {};
    const deptCode = String(item.deptCode || officeId.split("_")[0] || "RD");
    const districtCode = String(item.districtCode || officeId.split("_")[1] || "SAN");
    const rawAreaType = String(item.areaType || item.officeType || "BOTH").toUpperCase();
    const normalizedAreaType: "URBAN" | "RURAL" | "BOTH" =
      rawAreaType === "URBAN" || rawAreaType === "WARD"
        ? "URBAN"
        : rawAreaType === "RURAL" || rawAreaType === "BLOCK" || rawAreaType === "SUBDIV"
        ? "RURAL"
        : "BOTH";
    const villages =
      Array.isArray(item.villagesOrCitiesCovered) && item.villagesOrCitiesCovered.length > 0
        ? item.villagesOrCitiesCovered.map(String)
        : Array.isArray(item.coveredAreas)
        ? item.coveredAreas.map(String)
        : [];
    const issuesSolved =
      Array.isArray(item.issuesSolved) && item.issuesSolved.length > 0
        ? item.issuesSolved.map(String)
        : Array.isArray(item.categories)
        ? item.categories.map(String)
        : [];

    return {
      officeId,
      officeName: String(item.officeName || item.name || `${officeId} Civic Office`),
      deptCode,
      departmentName: String(item.departmentName || `${deptCode} Department`),
      state: String(item.state || item.stateCode || "Maharashtra (MH)"),
      district: String(item.district || item.districtName || districtCode),
      districtCode,
      areaType: normalizedAreaType,
      officeHeadName: String(item.officeHeadName || item.headName || "Office Head"),
      officeHeadUserId: String(item.officeHeadUserId || item.headOfficerId || "OFFICE_HEAD"),
      villagesOrCitiesCovered: villages,
      issuesSolved,
      settings: settingsResp.Item
        ? {
            workingHours: String(settingsResp.Item.workingHours || "09:30 - 18:00"),
            slaWarningSms: Boolean(settingsResp.Item.slaWarningSms ?? true),
            aiRejectEmail: Boolean(settingsResp.Item.aiRejectEmail ?? true),
            citizenDisputePush: Boolean(settingsResp.Item.citizenDisputePush ?? true),
            defaultLiveTracking: Boolean(settingsResp.Item.defaultLiveTracking ?? true),
          }
        : undefined,
    };
  }

  async saveOfficeSettings(officeId: string, settings: OfficeSettingsReq): Promise<void> {
    await this.docClient.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          PK: DynamoKeys.officeGsi1Pk(officeId),
          SK: "SETTINGS",
          ...settings,
          updatedAt: new Date().toISOString(),
        },
      })
    );
  }

  async listOfficeIssues(officeId: string): Promise<IssueRecord[]> {
    const normalizedTarget = officeId.replace(/^OFFICE#/, "").trim().toUpperCase();
    const rawItems: Array<Record<string, unknown>> = [];
    let lastKey: Record<string, unknown> | undefined;
    do {
      const resp = await this.docClient.send(
        new QueryCommand({
          TableName: this.tableName,
          IndexName: "GSI-1",
          KeyConditionExpression: "GSI1_PK = :pk",
          ExpressionAttributeValues: {
            ":pk": DynamoKeys.officeGsi1Pk(officeId),
          },
          ExclusiveStartKey: lastKey,
        })
      );
      if (resp.Items) {
        rawItems.push(...(resp.Items as Array<Record<string, unknown>>));
      }
      lastKey = resp.LastEvaluatedKey as Record<string, unknown> | undefined;
    } while (lastKey);

    const byIssueId = new Map<string, Record<string, unknown>>();
    for (const it of rawItems) {
      if (
        !String(it.PK || "").startsWith("ISSUE#") ||
        (it.SK !== "OFFICE_INDEX" && it.SK !== "METADATA")
      ) {
        continue;
      }
      const id = String(it.semanticIssueId || String(it.PK || "").replace(/^ISSUE#/, ""));
      if (!id) continue;
      const existing = byIssueId.get(id);
      if (!existing || it.SK === "METADATA") {
        byIssueId.set(id, it);
      }
    }

    const resolved = await Promise.all(
      Array.from(byIssueId.values()).map(async (it) => {
        const mapped = this.mapIssue(it);
        if ((it.SK === "OFFICE_INDEX" || !it.reportedAddress) && mapped.semanticIssueId) {
          const full = await this.getIssueById(mapped.semanticIssueId);
          if (full) return full;
        }
        return mapped;
      })
    );

    return resolved
      .filter((iss) => {
        const issOffice = (iss.officeId || "").replace(/^OFFICE#/, "").trim().toUpperCase();
        return !issOffice || issOffice === normalizedTarget;
      })
      .sort((a, b) => Date.parse(b.createdAt || "") - Date.parse(a.createdAt || ""));
  }

  async getIssueById(semanticIssueId: string): Promise<IssueRecord | null> {
    const resp = await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: DynamoKeys.issuePk(semanticIssueId), SK: DynamoKeys.metaSk() },
      })
    );
    return resp.Item ? this.mapIssue(resp.Item) : null;
  }

  async getMediaKeyByTrackingId(
    mediaTrackingId: string
  ): Promise<{ s3Bucket: string; s3RawKey: string } | null> {
    const resp = await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: DynamoKeys.mediaPk(mediaTrackingId), SK: DynamoKeys.mediaMetaSk() },
      })
    );
    if (!resp.Item) return null;
    return {
      s3Bucket: String(resp.Item.s3Bucket || this.rawBucket),
      s3RawKey: String(resp.Item.s3RawKey || ""),
    };
  }

  async signS3Key(key?: string, bucket?: string): Promise<string | undefined> {
    if (!key) return undefined;
    const targetBucket = bucket || (key.startsWith("raw/") ? this.rawBucket : this.processedBucket);
    if (!targetBucket) return key;
    return getSignedUrl(
      this.s3Client,
      new GetObjectCommand({ Bucket: targetBucket, Key: key }),
      { expiresIn: 3600 }
    );
  }

  async acknowledgeIssue(semanticIssueId: string, actor: string, note?: string): Promise<string> {
    const now = new Date().toISOString();
    await this.docClient.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { PK: DynamoKeys.issuePk(semanticIssueId), SK: DynamoKeys.metaSk() },
        UpdateExpression:
          "SET #st = :st, GSI1_SK = :g1sk, acknowledgedAt = :now, timeline = list_append(if_not_exists(timeline, :empty), :entry)",
        ExpressionAttributeNames: { "#st": "status" },
        ExpressionAttributeValues: {
          ":st": "ACKNOWLEDGED",
          ":g1sk": `STATUS#ACKNOWLEDGED#${now}`,
          ":now": now,
          ":empty": [],
          ":entry": [{ status: "ACKNOWLEDGED", actor, timestamp: now, ...(note ? { note } : {}) }],
        },
      })
    );
    return now;
  }

  async assignIssuesToJe(
    semanticIssueIds: string[],
    officer: FieldOfficerItem,
    actor: string
  ): Promise<number> {
    const nowEpoch = Math.floor(Date.now() / 1000);
    const nowIso = new Date(nowEpoch * 1000).toISOString();
    for (const id of semanticIssueIds) {
      await this.docClient.send(
        new UpdateCommand({
          TableName: this.tableName,
          Key: { PK: DynamoKeys.issuePk(id), SK: DynamoKeys.metaSk() },
          UpdateExpression:
            "SET #st = :st, GSI1_SK = :g1sk, assignedJeId = :jeId, assignedJeName = :jeName, assignedAtEpoch = :ep, timeline = list_append(if_not_exists(timeline, :empty), :entry)",
          ExpressionAttributeNames: { "#st": "status" },
          ExpressionAttributeValues: {
            ":st": "WORK_ASSIGNED",
            ":g1sk": `STATUS#WORK_ASSIGNED#${nowIso}`,
            ":jeId": officer.employeeId,
            ":jeName": officer.fullName,
            ":ep": nowEpoch,
            ":empty": [],
            ":entry": [
              {
                status: "WORK_ASSIGNED",
                actor,
                timestamp: nowIso,
                note: `Assigned to ${officer.fullName} (${officer.employeeId})`,
              },
            ],
          },
        })
      );
    }
    return semanticIssueIds.length;
  }

  async transferIssue(
    semanticIssueId: string,
    fromOfficeId: string,
    toOfficeId: string,
    targetDeptCode: string,
    reason: string,
    actor: string
  ): Promise<void> {
    const now = new Date().toISOString();
    const existing = await this.getIssueById(semanticIssueId);
    const districtCode = existing?.districtCode || toOfficeId.split("_")[1] || "SAN";
    const deptGsi1Pk = DynamoKeys.deptGsi1Pk(targetDeptCode.toUpperCase(), districtCode.toUpperCase());

    await this.docClient.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Update: {
              TableName: this.tableName,
              Key: { PK: DynamoKeys.issuePk(semanticIssueId), SK: DynamoKeys.metaSk() },
              UpdateExpression:
                "SET #st = :st, officeId = :toOff, deptCode = :dept, transferredFromOfficeId = :fromOff, transferReason = :reason, GSI1_PK = :deptGsi1Pk, GSI1_SK = :g1sk, updatedAt = :now, timeline = list_append(if_not_exists(timeline, :empty), :entry)",
              ExpressionAttributeNames: { "#st": "status" },
              ExpressionAttributeValues: {
                ":st": "TRANSFERRED",
                ":toOff": toOfficeId,
                ":dept": targetDeptCode.toUpperCase(),
                ":fromOff": fromOfficeId,
                ":reason": reason,
                ":deptGsi1Pk": deptGsi1Pk,
                ":g1sk": `STATUS#TRANSFERRED#${now}`,
                ":now": now,
                ":empty": [],
                ":entry": [{ status: "TRANSFERRED", actor, timestamp: now, note: reason }],
              },
            },
          },
          {
            Put: {
              TableName: this.tableName,
              Item: {
                PK: DynamoKeys.issuePk(semanticIssueId),
                SK: DynamoKeys.officeIndexSk(),
                GSI1_PK: DynamoKeys.officeGsi1Pk(toOfficeId),
                GSI1_SK: `${targetDeptCode.toUpperCase()}#TRANSFERRED#${Math.floor(Date.now() / 1000)}`,
                entityType: "OFFICE_INDEX",
                semanticIssueId,
                deptCode: targetDeptCode.toUpperCase(),
                districtCode: districtCode.toUpperCase(),
                officeId: toOfficeId,
                status: "TRANSFERRED",
                updatedAt: now,
              },
            },
          },
        ],
      })
    );
  }

  async respondToTransfer(
    semanticIssueId: string,
    officeId: string,
    action: "ACCEPT" | "RETURN",
    officer: FieldOfficerItem | null,
    reason: string | undefined,
    actor: string
  ): Promise<string> {
    const now = new Date().toISOString();
    const nextStatus = action === "ACCEPT" ? (officer ? "WORK_ASSIGNED" : "ACKNOWLEDGED") : "RETURNED";
    await this.docClient.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { PK: DynamoKeys.issuePk(semanticIssueId), SK: DynamoKeys.metaSk() },
        UpdateExpression:
          "SET #st = :st, GSI1_SK = :g1sk, timeline = list_append(if_not_exists(timeline, :empty), :entry)" +
          (officer ? ", assignedJeId = :jeId, assignedJeName = :jeName" : ""),
        ExpressionAttributeNames: { "#st": "status" },
        ExpressionAttributeValues: {
          ":st": nextStatus,
          ":g1sk": `STATUS#${nextStatus}#${now}`,
          ":empty": [],
          ":entry": [{ status: nextStatus, actor, timestamp: now, ...(reason ? { note: reason } : {}) }],
          ...(officer ? { ":jeId": officer.employeeId, ":jeName": officer.fullName } : {}),
        },
      })
    );
    return nextStatus;
  }

  async createBlockedDependency(params: {
    linkedTicketId: string;
    parentIssueId: string;
    requesterOfficeId: string;
    blockingOfficeId: string;
    blockingDeptCode: string;
    blockerReason: string;
    slaPausedAt: string;
    depSlaDeadline: string;
    actor: string;
  }): Promise<void> {
    await this.docClient.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Put: {
              TableName: this.tableName,
              Item: {
                PK: DynamoKeys.issuePk(params.parentIssueId),
                SK: `DEP#${params.linkedTicketId}`,
                GSI1_PK: DynamoKeys.officeGsi1Pk(params.blockingOfficeId),
                GSI1_SK: "DEP#WAITING_ACK",
                linkedTicketId: params.linkedTicketId,
                parentIssueId: params.parentIssueId,
                requesterOfficeId: params.requesterOfficeId,
                blockingOfficeId: params.blockingOfficeId,
                blockingDeptCode: params.blockingDeptCode,
                blockerReason: params.blockerReason,
                slaPausedAt: params.slaPausedAt,
                depSlaDeadline: params.depSlaDeadline,
                assignedBlockingJE: "Unassigned",
                status: "WAITING_ACK",
              },
            },
          },
          {
            Update: {
              TableName: this.tableName,
              Key: { PK: DynamoKeys.issuePk(params.parentIssueId), SK: DynamoKeys.metaSk() },
              UpdateExpression:
                "SET #st = :st, GSI1_SK = :g1sk, slaPausedAt = :paused, timeline = list_append(if_not_exists(timeline, :empty), :entry) REMOVE GSI3_PK, GSI3_SK",
              ExpressionAttributeNames: { "#st": "status" },
              ExpressionAttributeValues: {
                ":st": "BLOCKED_DEPENDENCY",
                ":g1sk": `STATUS#BLOCKED_DEPENDENCY#${params.slaPausedAt}`,
                ":paused": params.slaPausedAt,
                ":empty": [],
                ":entry": [
                  {
                    status: "BLOCKED_DEPENDENCY",
                    actor: params.actor,
                    timestamp: params.slaPausedAt,
                    note: `Blocked by ${params.blockingOfficeId}: ${params.blockerReason}`,
                  },
                ],
              },
            },
          },
        ],
      })
    );
  }

  async clearBlockedDependency(params: {
    parentIssueId: string;
    linkedTicketId: string;
    remarks?: string;
    actor: string;
  }): Promise<void> {
    const nowEpoch = Math.floor(Date.now() / 1000);
    const nowIso = new Date(nowEpoch * 1000).toISOString();
    const nextSlaEpoch = nowEpoch + 24 * 3600;

    await this.docClient.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Update: {
              TableName: this.tableName,
              Key: { PK: DynamoKeys.issuePk(params.parentIssueId), SK: `DEP#${params.linkedTicketId}` },
              UpdateExpression: "SET #st = :st, GSI1_SK = :g1sk, clearedAt = :now",
              ExpressionAttributeNames: { "#st": "status" },
              ExpressionAttributeValues: {
                ":st": "CLEARED",
                ":g1sk": "DEP#CLEARED",
                ":now": nowIso,
              },
            },
          },
          {
            Update: {
              TableName: this.tableName,
              Key: { PK: DynamoKeys.issuePk(params.parentIssueId), SK: DynamoKeys.metaSk() },
              UpdateExpression:
                "SET #st = :st, GSI1_SK = :g1sk, GSI3_PK = :g3pk, GSI3_SK = :g3sk, timeline = list_append(if_not_exists(timeline, :empty), :entry)",
              ExpressionAttributeNames: { "#st": "status" },
              ExpressionAttributeValues: {
                ":st": "WORK_ASSIGNED",
                ":g1sk": `STATUS#WORK_ASSIGNED#${nowIso}`,
                ":g3pk": DynamoKeys.slaGsi3Pk(),
                ":g3sk": String(nextSlaEpoch),
                ":empty": [],
                ":entry": [
                  {
                    status: "WORK_ASSIGNED",
                    actor: params.actor,
                    timestamp: nowIso,
                    note: params.remarks || `Dependency ${params.linkedTicketId} cleared; SLA resumed`,
                  },
                ],
              },
            },
          },
        ],
      })
    );
  }

  async listOfficeDependencies(officeId: string): Promise<{
    waitingOnOthers: BlockedDependencyItem[];
    blockingOthers: BlockedDependencyItem[];
  }> {
    const [blockingResp, issues] = await Promise.all([
      this.docClient.send(
        new QueryCommand({
          TableName: this.tableName,
          IndexName: "GSI-1",
          KeyConditionExpression: "GSI1_PK = :pk AND begins_with(GSI1_SK, :prefix)",
          ExpressionAttributeValues: {
            ":pk": DynamoKeys.officeGsi1Pk(officeId),
            ":prefix": "DEP#",
          },
        })
      ),
      this.listOfficeIssues(officeId),
    ]);

    const blockedIssues = issues.filter((i) => i.status === "BLOCKED_DEPENDENCY");
    const waitingOnOthers: BlockedDependencyItem[] = [];
    for (const iss of blockedIssues) {
      const deps = await this.docClient.send(
        new QueryCommand({
          TableName: this.tableName,
          KeyConditionExpression: "PK = :pk AND begins_with(SK, :prefix)",
          ExpressionAttributeValues: {
            ":pk": DynamoKeys.issuePk(iss.semanticIssueId),
            ":prefix": "DEP#",
          },
        })
      );
      for (const d of deps.Items || []) {
        waitingOnOthers.push(this.mapDep(d));
      }
    }

    return {
      waitingOnOthers,
      blockingOthers: (blockingResp.Items || []).map((d) => this.mapDep(d)),
    };
  }

  async discardOrRejectFlag(
    semanticIssueId: string,
    action: "DISCARD" | "REJECT_FLAG",
    remarks: string,
    actor: string
  ): Promise<string> {
    const now = new Date().toISOString();
    const nextStatus = action === "DISCARD" ? "DISCARDED" : "WORK_ASSIGNED";
    const removeSla = action === "DISCARD" ? " REMOVE GSI3_PK, GSI3_SK" : "";

    await this.docClient.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { PK: DynamoKeys.issuePk(semanticIssueId), SK: DynamoKeys.metaSk() },
        UpdateExpression:
          `SET #st = :st, GSI1_SK = :g1sk, timeline = list_append(if_not_exists(timeline, :empty), :entry)${removeSla}`,
        ExpressionAttributeNames: { "#st": "status" },
        ExpressionAttributeValues: {
          ":st": nextStatus,
          ":g1sk": `STATUS#${nextStatus}#${now}`,
          ":empty": [],
          ":entry": [{ status: nextStatus, actor, timestamp: now, note: remarks }],
        },
      })
    );
    return nextStatus;
  }

  async listFieldOfficers(officeId: string): Promise<FieldOfficerItem[]> {
    const resp = await this.docClient.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: "PK = :pk AND begins_with(SK, :prefix)",
        ExpressionAttributeValues: {
          ":pk": DynamoKeys.officeGsi1Pk(officeId),
          ":prefix": "OFFICER#",
        },
      })
    );
    return (resp.Items || []).map((o) => this.mapOfficer(o));
  }

  async getFieldOfficer(officeId: string, employeeId: string): Promise<FieldOfficerItem | null> {
    const resp = await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: DynamoKeys.officeGsi1Pk(officeId), SK: `OFFICER#${employeeId}` },
      })
    );
    return resp.Item ? this.mapOfficer(resp.Item) : null;
  }

  async createFieldOfficer(officer: FieldOfficerItem): Promise<void> {
    await this.docClient.send(
      new PutCommand({
        TableName: this.tableName,
        Item: {
          PK: DynamoKeys.officeGsi1Pk(officer.officeId),
          SK: `OFFICER#${officer.employeeId}`,
          GSI1_PK: `OFFICER#${officer.employeeId}`,
          GSI1_SK: "META",
          ...officer,
          createdAt: new Date().toISOString(),
        },
        ConditionExpression: "attribute_not_exists(SK)",
      })
    );
  }

  async updateFieldOfficerStatus(
    officeId: string,
    employeeId: string,
    status: "ACTIVE" | "PAUSED"
  ): Promise<void> {
    await this.docClient.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { PK: DynamoKeys.officeGsi1Pk(officeId), SK: `OFFICER#${employeeId}` },
        UpdateExpression: "SET #st = :st",
        ExpressionAttributeNames: { "#st": "status" },
        ExpressionAttributeValues: { ":st": status },
      })
    );
  }

  async updateFieldOfficerLocation(
    officeId: string,
    employeeId: string,
    lat: number,
    lng: number,
    recordedAt: string
  ): Promise<void> {
    await this.docClient.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { PK: DynamoKeys.officeGsi1Pk(officeId), SK: `OFFICER#${employeeId}` },
        UpdateExpression: "SET lastLat = :lat, lastLng = :lng, lastPingAt = :ts, liveStatus = :ls",
        ExpressionAttributeValues: {
          ":lat": lat,
          ":lng": lng,
          ":ts": recordedAt,
          ":ls": "ON_DUTY",
        },
      })
    );
  }

  async listJeTasks(officeId: string, employeeId: string): Promise<IssueRecord[]> {
    const issues = await this.listOfficeIssues(officeId);
    return issues.filter((i) => i.assignedJeId === employeeId);
  }

  async selectJeExecutionTrack(
    semanticIssueId: string,
    track: ExecutionTrack,
    nextStatus: "WORK_IN_PROGRESS" | "ESTIMATE_PENDING",
    slaDeadlineAt: string,
    slaDeadlineEpoch: number,
    actor: string,
    estimateAmount?: number,
    milestoneDays?: number
  ): Promise<void> {
    const now = new Date().toISOString();
    await this.docClient.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { PK: DynamoKeys.issuePk(semanticIssueId), SK: DynamoKeys.metaSk() },
        UpdateExpression:
          "SET #st = :st, GSI1_SK = :g1sk, executionTrack = :tr, slaDeadlineAt = :dl, slaDeadlineEpoch = :ep, GSI3_PK = :g3pk, GSI3_SK = :g3sk, timeline = list_append(if_not_exists(timeline, :empty), :entry)" +
          (estimateAmount !== undefined ? ", estimateAmount = :est" : "") +
          (milestoneDays !== undefined ? ", milestoneDays = :md" : ""),
        ExpressionAttributeNames: { "#st": "status" },
        ExpressionAttributeValues: {
          ":st": nextStatus,
          ":g1sk": `STATUS#${nextStatus}#${now}`,
          ":tr": track,
          ":dl": slaDeadlineAt,
          ":ep": slaDeadlineEpoch,
          ":g3pk": DynamoKeys.slaGsi3Pk(),
          ":g3sk": String(slaDeadlineEpoch),
          ":empty": [],
          ":entry": [{ status: nextStatus, actor, timestamp: now, note: `Selected ${track}` }],
          ...(estimateAmount !== undefined ? { ":est": estimateAmount } : {}),
          ...(milestoneDays !== undefined ? { ":md": milestoneDays } : {}),
        },
      })
    );
  }

  async markJeRedFlagged(
    semanticIssueId: string,
    reasonCode: string,
    remarks: string,
    proofKey: string | undefined,
    actor: string
  ): Promise<void> {
    const now = new Date().toISOString();
    await this.docClient.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { PK: DynamoKeys.issuePk(semanticIssueId), SK: DynamoKeys.metaSk() },
        UpdateExpression:
          "SET #st = :st, GSI1_SK = :g1sk, redFlagReason = :rc, redFlagRemarks = :rm, timeline = list_append(if_not_exists(timeline, :empty), :entry)" +
          (proofKey ? ", redFlagProofKey = :pk" : ""),
        ExpressionAttributeNames: { "#st": "status" },
        ExpressionAttributeValues: {
          ":st": "RED_FLAGGED",
          ":g1sk": `STATUS#RED_FLAGGED#${now}`,
          ":rc": reasonCode,
          ":rm": remarks,
          ":empty": [],
          ":entry": [{ status: "RED_FLAGGED", actor, timestamp: now, note: `${reasonCode}: ${remarks}` }],
          ...(proofKey ? { ":pk": proofKey } : {}),
        },
      })
    );
  }

  async postJeProgressUpdate(
    semanticIssueId: string,
    nextStatus: string,
    note: string,
    actor: string
  ): Promise<{ status: string; timestamp: string }> {
    const now = new Date().toISOString();
    await this.docClient.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { PK: DynamoKeys.issuePk(semanticIssueId), SK: DynamoKeys.metaSk() },
        UpdateExpression:
          "SET #st = :st, GSI1_SK = :g1sk, timeline = list_append(if_not_exists(timeline, :empty), :entry)",
        ExpressionAttributeNames: { "#st": "status" },
        ExpressionAttributeValues: {
          ":st": nextStatus,
          ":g1sk": `STATUS#${nextStatus}#${now}`,
          ":empty": [],
          ":entry": [{ status: nextStatus, actor, timestamp: now, note }],
        },
      })
    );
    return { status: nextStatus, timestamp: now };
  }

  async recordAiVerificationOutcome(params: {
    semanticIssueId: string;
    afterImageKey?: string;
    result: AiVerificationResult;
    nextStatus: string;
    removeSla: boolean;
    citizenDisputeDeadline?: string;
    actor: string;
    remarks?: string;
    deptCode?: string;
    districtCode?: string;
    officeId?: string;
  }): Promise<void> {
    const nowEpoch = Math.floor(Date.now() / 1000);
    const nowIso = new Date(nowEpoch * 1000).toISOString();
    const removeClause = params.removeSla ? " REMOVE GSI3_PK, GSI3_SK" : "";

    const auditOutcome =
      params.result.decision === "CLOSED_AI_VERIFIED"
        ? "AUTO_CLOSE"
        : params.result.decision === "PENDING_CITIZEN_VOTE"
        ? "PENDING_CITIZEN_VOTE"
        : "AI_FLAG";

    const rawConf =
      params.result.fixConfidenceScore ??
      params.result.sceneMatchScore ??
      0;
    const normalizedConf = rawConf > 1 ? Number((rawConf / 100).toFixed(3)) : rawConf;

    await this.docClient.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Put: {
              TableName: this.tableName,
              Item: {
                PK: DynamoKeys.issuePk(params.semanticIssueId),
                SK: `AUDIT#AI#${nowEpoch}`,
                employeeId: params.actor,
                timestamp: nowIso,
                ...params.result,
              },
            },
          },
          {
            Put: {
              TableName: this.tableName,
              Item: {
                PK: "AUDIT#AI",
                SK: `${nowIso}#${params.semanticIssueId}`,
                entityType: "AI_AUDIT",
                semanticIssueId: params.semanticIssueId,
                outcome: auditOutcome,
                deptCode: params.deptCode,
                districtCode: params.districtCode,
                officeId: params.officeId,
                gate: "AI_4GROUP_PROOF_VERIFICATION",
                confidence: normalizedConf,
                modelProvider: "amazon-bedrock",
                reason:
                  params.result.reasoning ||
                  `${params.result.decision} (${params.result.distanceMeters}m from reported site)`,
                createdAt: nowIso,
              },
            },
          },
          {
            Update: {
              TableName: this.tableName,
              Key: { PK: DynamoKeys.issuePk(params.semanticIssueId), SK: DynamoKeys.metaSk() },
              UpdateExpression:
                `SET #st = :st, GSI1_SK = :g1sk, aiVerificationResult = :ai, timeline = list_append(if_not_exists(timeline, :empty), :entry)` +
                (params.afterImageKey
                  ? ", afterImageKey = :afterKey, afterProcessedKey = :afterKey, afterThumbnailKey = :afterKey, afterMediaType = :afterType, afterSubmittedBy = :afterActor, afterSubmittedAt = :afterTs, afterGeofenceMeters = :afterDist"
                  : "") +
                (params.citizenDisputeDeadline ? ", citizenDisputeDeadline = :dl" : "") +
                removeClause,
              ExpressionAttributeNames: { "#st": "status" },
              ExpressionAttributeValues: {
                ":st": params.nextStatus,
                ":g1sk": `STATUS#${params.nextStatus}#${nowIso}`,
                ":ai": params.result,
                ":empty": [],
                ":entry": [
                  {
                    status: params.nextStatus,
                    actor: params.actor,
                    timestamp: nowIso,
                    note: params.remarks || params.result.reasoning,
                  },
                ],
                ...(params.afterImageKey
                  ? {
                      ":afterKey": params.afterImageKey,
                      ":afterType": "IMAGE",
                      ":afterActor": params.actor,
                      ":afterTs": nowIso,
                      ":afterDist": Number((params.result.distanceMeters ?? 0).toFixed(1)),
                    }
                  : {}),
                ...(params.citizenDisputeDeadline ? { ":dl": params.citizenDisputeDeadline } : {}),
              },
            },
          },
        ],
      })
    );
  }

  async listAiAuditHistoryForJe(
    officeId: string,
    employeeId: string
  ): Promise<Array<Record<string, unknown>>> {
    const issues = await this.listJeTasks(officeId, employeeId);
    const out: Array<Record<string, unknown>> = [];
    for (const iss of issues) {
      if (iss.aiVerificationResult) {
        out.push({
          semanticIssueId: iss.semanticIssueId,
          timestamp: iss.timeline?.[iss.timeline.length - 1]?.timestamp || iss.createdAt,
          distanceMeters: iss.aiVerificationResult.distanceMeters,
          sceneMatchScore: iss.aiVerificationResult.sceneMatchScore,
          fixConfidenceScore: iss.aiVerificationResult.fixConfidenceScore,
          decision: iss.aiVerificationResult.decision,
        });
      }
    }
    return out;
  }

  async publishWorkforceEvent(detailType: string, detail: Record<string, unknown>): Promise<void> {
    await this.ebClient.send(
      new PutEventsCommand({
        Entries: [
          {
            EventBusName: this.eventBusName,
            Source: "jansetu.workforce",
            DetailType: detailType,
            Detail: JSON.stringify(detail),
          },
        ],
      })
    );
  }

  private mapIssue(it: Record<string, unknown>): IssueRecord {
    const rawDeadlineEpoch =
      it.slaDeadlineEpoch !== undefined
        ? Number(it.slaDeadlineEpoch)
        : it.aiDeadlineAt !== undefined
        ? Number(it.aiDeadlineAt)
        : undefined;
    const slaDeadlineAt = it.slaDeadlineAt
      ? String(it.slaDeadlineAt)
      : it.aiResolutionDeadline
      ? String(it.aiResolutionDeadline)
      : rawDeadlineEpoch
      ? new Date(rawDeadlineEpoch * 1000).toISOString()
      : undefined;

    return {
      semanticIssueId: String(it.semanticIssueId || String(it.PK || "").replace("ISSUE#", "")),
      title: it.title ? String(it.title) : it.subcategory ? String(it.subcategory) : undefined,
      description: it.description ? String(it.description) : undefined,
      category: String(it.category || it.subcategory || "POTHOLE"),
      deptCode: String(it.deptCode || "RD"),
      officeId: String(it.officeId || ""),
      officeName: it.officeName ? String(it.officeName) : undefined,
      districtCode: String(it.districtCode || ""),
      villageOrCity: it.villageOrCity
        ? String(it.villageOrCity)
        : it.areaName
        ? String(it.areaName)
        : it.reportedAddress
        ? String(it.reportedAddress)
        : undefined,
      reportedAddress: it.reportedAddress ? String(it.reportedAddress) : undefined,
      status: String(it.status || "REPORTED"),
      priority: it.priority ? String(it.priority) : it.severity ? String(it.severity) : undefined,
      executionTrack: it.executionTrack as ExecutionTrack | undefined,
      beforeImageKey: it.beforeImageKey
        ? String(it.beforeImageKey)
        : it.processedKey
        ? String(it.processedKey)
        : undefined,
      beforeThumbnailKey: it.beforeThumbnailKey
        ? String(it.beforeThumbnailKey)
        : it.thumbnailKey
        ? String(it.thumbnailKey)
        : it.processedKey
        ? String(it.processedKey)
        : undefined,
      afterImageKey: it.afterImageKey
        ? String(it.afterImageKey)
        : it.afterProcessedKey
        ? String(it.afterProcessedKey)
        : undefined,
      afterThumbnailKey: it.afterThumbnailKey ? String(it.afterThumbnailKey) : undefined,
      beforeLat: Number(it.beforeLat ?? it.latitude ?? 0),
      beforeLng: Number(it.beforeLng ?? it.longitude ?? 0),
      createdAt: String(it.createdAt || new Date().toISOString()),
      acknowledgedAt: it.acknowledgedAt ? String(it.acknowledgedAt) : undefined,
      assignedJeId: it.assignedJeId ? String(it.assignedJeId) : undefined,
      assignedJeName: it.assignedJeName ? String(it.assignedJeName) : undefined,
      assignedAtEpoch: it.assignedAtEpoch !== undefined ? Number(it.assignedAtEpoch) : undefined,
      slaDeadlineAt,
      slaDeadlineEpoch: rawDeadlineEpoch,
      supportersCount:
        it.supportersCount !== undefined
          ? Number(it.supportersCount)
          : it.supportCount !== undefined
          ? Number(it.supportCount)
          : 1,
      aiVerificationResult: it.aiVerificationResult as AiVerificationResult | undefined,
      timeline: Array.isArray(it.timeline) ? it.timeline : [],
      citizenDisputeDeadline: it.citizenDisputeDeadline ? String(it.citizenDisputeDeadline) : undefined,
      repeatDefectFlag: Boolean(it.repeatDefectFlag),
    };
  }

  private mapOfficer(o: Record<string, unknown>): FieldOfficerItem {
    return {
      employeeId: String(o.employeeId || ""),
      fullName: String(o.fullName || ""),
      designation: String(o.designation || "Junior Engineer"),
      role: "FIELD_JE",
      officialEmail: String(o.officialEmail || ""),
      mobileNumber: String(o.mobileNumber || ""),
      departmentName: String(o.departmentName || ""),
      officeId: String(o.officeId || ""),
      officeName: String(o.officeName || ""),
      state: String(o.state || "MH"),
      district: String(o.district || ""),
      areaType: (o.areaType as "URBAN" | "RURAL" | "BOTH") || "BOTH",
      officeHeadName: String(o.officeHeadName || ""),
      assignedScope: Array.isArray(o.assignedScope) ? o.assignedScope : [],
      trackingEnabled: Boolean(o.trackingEnabled ?? true),
      status: (o.status as "ACTIVE" | "PAUSED") || "ACTIVE",
      liveStatus: (o.liveStatus as FieldOfficerItem["liveStatus"]) || "ON_DUTY",
      lastLat: o.lastLat !== undefined ? Number(o.lastLat) : undefined,
      lastLng: o.lastLng !== undefined ? Number(o.lastLng) : undefined,
      lastPingAt: o.lastPingAt ? String(o.lastPingAt) : undefined,
      activeIssuesCount: Number(o.activeIssuesCount || 0),
      aiPassRate: Number(o.aiPassRate ?? 100),
      closed30d: Number(o.closed30d || 0),
      rejectedProofs: Number(o.rejectedProofs || 0),
    };
  }

  private mapDep(d: Record<string, unknown>): BlockedDependencyItem {
    return {
      linkedTicketId: String(d.linkedTicketId || ""),
      parentIssueId: String(d.parentIssueId || ""),
      requesterOfficeId: String(d.requesterOfficeId || ""),
      blockingOfficeId: String(d.blockingOfficeId || ""),
      blockingDeptCode: d.blockingDeptCode ? String(d.blockingDeptCode) : undefined,
      blockerReason: String(d.blockerReason || ""),
      slaPausedAt: String(d.slaPausedAt || ""),
      depSlaDeadline: String(d.depSlaDeadline || ""),
      assignedBlockingJE: d.assignedBlockingJE ? String(d.assignedBlockingJE) : undefined,
      unblockProofS3Key: d.unblockProofS3Key ? String(d.unblockProofS3Key) : undefined,
      status: (d.status as BlockedDependencyItem["status"]) || "WAITING_ACK",
    };
  }
}
