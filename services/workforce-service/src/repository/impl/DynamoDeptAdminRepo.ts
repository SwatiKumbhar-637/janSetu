import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import { DynamoKeys } from "../../contracts/dynamoKeys";
import { ErrorCodeEnum } from "../../contracts/errorCodes";
import {
  DeptSettingsEntity,
  IssueSummaryEntity,
  OfficeEntity,
  UnclaimedIssueEntity,
} from "../../dto/DeptModels";
import { DeptException } from "../../exception/DeptException";
import { IDeptAdminRepo } from "../interfaces/IDeptAdminRepo";

const GSI1_NAME = "GSI-1";
const GSI3_NAME = "GSI-3";

export interface DynamoDeptAdminRepoOptions {
  tableName?: string;
  docClient?: Pick<DynamoDBDocumentClient, "send">;
}

export class DynamoDeptAdminRepo implements IDeptAdminRepo {
  private readonly tableName: string;
  private readonly docClient: Pick<DynamoDBDocumentClient, "send">;

  constructor(options: DynamoDeptAdminRepoOptions = {}) {
    this.tableName = options.tableName ?? process.env.TABLE_NAME ?? "JanSetuMasterTable";
    if (options.docClient) {
      this.docClient = options.docClient;
    } else {
      const client = new DynamoDBClient({});
      this.docClient = DynamoDBDocumentClient.from(client, {
        marshallOptions: { removeUndefinedValues: true },
      });
    }
  }

  async listOffices(deptCode: string, districtCode: string): Promise<OfficeEntity[]> {
    const gsi1Pk = DynamoKeys.deptGsi1Pk(deptCode.toUpperCase(), districtCode.toUpperCase());
    const result = await this.docClient.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: GSI1_NAME,
        KeyConditionExpression: "GSI1_PK = :pk AND begins_with(GSI1_SK, :skPrefix)",
        ExpressionAttributeValues: {
          ":pk": gsi1Pk,
          ":skPrefix": "OFFICE#",
        },
      })
    );
    return (result.Items ?? []) as OfficeEntity[];
  }

  async getOffice(officeId: string): Promise<OfficeEntity | null> {
    const result = await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: {
          PK: DynamoKeys.officeGsi1Pk(officeId),
          SK: "META",
        },
      })
    );
    return (result.Item as OfficeEntity | undefined) ?? null;
  }

  async createOffice(entity: OfficeEntity): Promise<OfficeEntity> {
    const item: OfficeEntity = {
      ...entity,
      PK: DynamoKeys.officeGsi1Pk(entity.officeId),
      SK: "META",
      GSI1_PK: DynamoKeys.deptGsi1Pk(entity.deptCode, entity.districtCode),
      GSI1_SK: `OFFICE#${entity.officeId}`,
      entityType: "OFFICE",
    };

    await this.docClient.send(
      new PutCommand({
        TableName: this.tableName,
        Item: item,
        ConditionExpression: "attribute_not_exists(PK)",
      })
    );
    return item;
  }

  async updateOffice(officeId: string, updates: Partial<OfficeEntity>): Promise<OfficeEntity> {
    const allowedFields: Array<keyof OfficeEntity> = [
      "name",
      "headName",
      "headDesignation",
      "headEmail",
      "headPhone",
      "headOfficerId",
      "officeType",
      "is24x7",
      "coveredAreas",
      "highways",
      "status",
      "otpStatus",
      "otpResentAt",
      "updatedAt",
    ];

    const expressions: string[] = [];
    const names: Record<string, string> = {};
    const values: Record<string, unknown> = {};

    for (const field of allowedFields) {
      if (updates[field] !== undefined) {
        const nameKey = `#${field}`;
        const valKey = `:${field}`;
        names[nameKey] = field;
        values[valKey] = updates[field];
        expressions.push(`${nameKey} = ${valKey}`);
      }
    }

    if (expressions.length === 0) {
      const existing = await this.getOffice(officeId);
      if (!existing) {
        throw new DeptException(404, ErrorCodeEnum.ISSUE_NOT_FOUND, `Office ${officeId} not found`);
      }
      return existing;
    }

    const result = await this.docClient.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: {
          PK: DynamoKeys.officeGsi1Pk(officeId),
          SK: "META",
        },
        UpdateExpression: `SET ${expressions.join(", ")}`,
        ConditionExpression: "attribute_exists(PK)",
        ExpressionAttributeNames: names,
        ExpressionAttributeValues: values,
        ReturnValues: "ALL_NEW",
      })
    );
    return result.Attributes as OfficeEntity;
  }

  async recordOtpResend(officeId: string, timestampIso: string): Promise<OfficeEntity> {
    return this.updateOffice(officeId, {
      otpStatus: "RESENT",
      otpResentAt: timestampIso,
      updatedAt: timestampIso,
    });
  }

  async listUnclaimedIssues(
    deptCode: string,
    districtCode: string
  ): Promise<UnclaimedIssueEntity[]> {
    const pk = `UNCLAIMED#${deptCode.toUpperCase()}#${districtCode.toUpperCase()}`;
    const result = await this.docClient.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: "PK = :pk AND begins_with(SK, :skPrefix)",
        ExpressionAttributeValues: {
          ":pk": pk,
          ":skPrefix": "ISSUE#",
        },
      })
    );
    return (result.Items ?? []) as UnclaimedIssueEntity[];
  }

  async getUnclaimedIssue(
    deptCode: string,
    districtCode: string,
    semanticIssueId: string
  ): Promise<UnclaimedIssueEntity | null> {
    const result = await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: {
          PK: `UNCLAIMED#${deptCode.toUpperCase()}#${districtCode.toUpperCase()}`,
          SK: DynamoKeys.issuePk(semanticIssueId),
        },
      })
    );
    return (result.Item as UnclaimedIssueEntity | undefined) ?? null;
  }

  async putUnclaimedIssue(entity: UnclaimedIssueEntity): Promise<void> {
    const item: UnclaimedIssueEntity = {
      ...entity,
      PK: `UNCLAIMED#${entity.deptCode.toUpperCase()}#${entity.districtCode.toUpperCase()}`,
      SK: DynamoKeys.issuePk(entity.semanticIssueId),
      GSI1_PK: DynamoKeys.deptGsi1Pk(entity.deptCode.toUpperCase(), entity.districtCode.toUpperCase()),
      GSI1_SK: `UNCLAIMED#${entity.semanticIssueId}`,
      entityType: "UNCLAIMED_ISSUE",
    };

    await this.docClient.send(
      new PutCommand({
        TableName: this.tableName,
        Item: item,
      })
    );
  }

  /**
   * Atomically:
   * 1. Deletes UNCLAIMED#{dept}#{dist} / ISSUE#{semanticIssueId}
   * 2. Updates ISSUE#{semanticIssueId} / METADATA (PRESERVING GSI1_PK = DEPT#{dept}#{dist}!)
   *    and attaches GSI3_PK = SLA#PENDING + GSI3_SK = slaDeadlineEpoch
   * 3. Writes co-transacted SK = OFFICE_INDEX with GSI1_PK = OFFICE#{officeId}
   */
  async assignUnclaimedIssue(params: {
    deptCode: string;
    districtCode: string;
    semanticIssueId: string;
    officeId: string;
    slaDeadlineEpoch: number;
    assignedBy: string;
    note?: string;
    nowIso: string;
  }): Promise<void> {
    const dept = params.deptCode.toUpperCase();
    const dist = params.districtCode.toUpperCase();
    const deptGsi1Pk = DynamoKeys.deptGsi1Pk(dept, dist);
    const officeGsi1Pk = DynamoKeys.officeGsi1Pk(params.officeId);

    await this.docClient.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Delete: {
              TableName: this.tableName,
              Key: {
                PK: `UNCLAIMED#${dept}#${dist}`,
                SK: DynamoKeys.issuePk(params.semanticIssueId),
              },
              ConditionExpression: "attribute_exists(PK)",
            },
          },
          {
            Update: {
              TableName: this.tableName,
              Key: {
                PK: DynamoKeys.issuePk(params.semanticIssueId),
                SK: DynamoKeys.metaSk(),
              },
              // CRITICAL: Preserve GSI1_PK = DEPT#{dept}#{dist}; NEVER overwrite with OFFICE#
              UpdateExpression:
                "SET #officeId = :officeId, #status = :status, #updatedAt = :updatedAt, " +
                "#assignedBy = :assignedBy, #assignmentNote = :note, " +
                "GSI1_PK = if_not_exists(GSI1_PK, :deptGsi1Pk), " +
                "GSI1_SK = if_not_exists(GSI1_SK, :issueGsi1Sk), " +
                "GSI3_PK = :slaPk, GSI3_SK = :slaSkStr, slaDeadlineEpoch = :slaEpoch",
              ExpressionAttributeNames: {
                "#officeId": "officeId",
                "#status": "status",
                "#updatedAt": "updatedAt",
                "#assignedBy": "assignedBy",
                "#assignmentNote": "assignmentNote",
              },
              ExpressionAttributeValues: {
                ":officeId": params.officeId,
                ":status": "REPORTED",
                ":updatedAt": params.nowIso,
                ":assignedBy": params.assignedBy,
                ":note": params.note ?? "Assigned from unclaimed queue by DEPT_HEAD",
                ":deptGsi1Pk": deptGsi1Pk,
                ":issueGsi1Sk": DynamoKeys.issuePk(params.semanticIssueId),
                ":slaPk": DynamoKeys.slaGsi3Pk(),
                ":slaSkStr": String(params.slaDeadlineEpoch),
                ":slaEpoch": params.slaDeadlineEpoch,
              },
            },
          },
          {
            Put: {
              TableName: this.tableName,
              Item: {
                PK: DynamoKeys.issuePk(params.semanticIssueId),
                SK: DynamoKeys.officeIndexSk(),
                GSI1_PK: officeGsi1Pk,
                GSI1_SK: DynamoKeys.issuePk(params.semanticIssueId),
                GSI3_PK: DynamoKeys.slaGsi3Pk(),
                GSI3_SK: String(params.slaDeadlineEpoch),
                entityType: "OFFICE_INDEX",
                semanticIssueId: params.semanticIssueId,
                deptCode: dept,
                districtCode: dist,
                officeId: params.officeId,
                status: "REPORTED",
                slaDeadlineEpoch: params.slaDeadlineEpoch,
                updatedAt: params.nowIso,
              },
            },
          },
        ],
      })
    );
  }

  /**
   * Routes an incoming EventBridge issue.reported event to an active office
   * via co-transacted METADATA update (preserving GSI1_PK = DEPT#...) + OFFICE_INDEX write.
   */
  async routeIssueToOffice(params: {
    deptCode: string;
    districtCode: string;
    semanticIssueId: string;
    officeId: string;
    slaDeadlineEpoch: number;
    severity: string;
    subcategory: string;
    stateCode: string;
    areaName?: string;
    geohash5?: string;
    nowIso: string;
  }): Promise<void> {
    const dept = params.deptCode.toUpperCase();
    const dist = params.districtCode.toUpperCase();
    const deptGsi1Pk = DynamoKeys.deptGsi1Pk(dept, dist);
    const officeGsi1Pk = DynamoKeys.officeGsi1Pk(params.officeId);

    await this.docClient.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Update: {
              TableName: this.tableName,
              Key: {
                PK: DynamoKeys.issuePk(params.semanticIssueId),
                SK: DynamoKeys.metaSk(),
              },
              UpdateExpression:
                "SET #officeId = :officeId, #status = if_not_exists(#status, :status), " +
                "#updatedAt = :updatedAt, " +
                "GSI1_PK = if_not_exists(GSI1_PK, :deptGsi1Pk), " +
                "GSI1_SK = if_not_exists(GSI1_SK, :issueGsi1Sk), " +
                "GSI3_PK = :slaPk, GSI3_SK = :slaSkStr, slaDeadlineEpoch = :slaEpoch",
              ExpressionAttributeNames: {
                "#officeId": "officeId",
                "#status": "status",
                "#updatedAt": "updatedAt",
              },
              ExpressionAttributeValues: {
                ":officeId": params.officeId,
                ":status": "REPORTED",
                ":updatedAt": params.nowIso,
                ":deptGsi1Pk": deptGsi1Pk,
                ":issueGsi1Sk": DynamoKeys.issuePk(params.semanticIssueId),
                ":slaPk": DynamoKeys.slaGsi3Pk(),
                ":slaSkStr": String(params.slaDeadlineEpoch),
                ":slaEpoch": params.slaDeadlineEpoch,
              },
            },
          },
          {
            Put: {
              TableName: this.tableName,
              Item: {
                PK: DynamoKeys.issuePk(params.semanticIssueId),
                SK: DynamoKeys.officeIndexSk(),
                GSI1_PK: officeGsi1Pk,
                GSI1_SK: DynamoKeys.issuePk(params.semanticIssueId),
                GSI2_PK: params.geohash5 ? DynamoKeys.geoGsi2Pk(params.geohash5) : undefined,
                GSI3_PK: DynamoKeys.slaGsi3Pk(),
                GSI3_SK: String(params.slaDeadlineEpoch),
                entityType: "OFFICE_INDEX",
                semanticIssueId: params.semanticIssueId,
                deptCode: dept,
                stateCode: params.stateCode.toUpperCase(),
                districtCode: dist,
                officeId: params.officeId,
                severity: params.severity,
                subcategory: params.subcategory,
                areaName: params.areaName,
                status: "REPORTED",
                slaDeadlineEpoch: params.slaDeadlineEpoch,
                updatedAt: params.nowIso,
              },
            },
          },
        ],
      })
    );
  }

  async listDeptIssues(deptCode: string, districtCode: string): Promise<IssueSummaryEntity[]> {
    const gsi1Pk = DynamoKeys.deptGsi1Pk(deptCode.toUpperCase(), districtCode.toUpperCase());
    const items: Array<Record<string, unknown>> = [];
    let lastKey: Record<string, unknown> | undefined;
    do {
      const result = await this.docClient.send(
        new QueryCommand({
          TableName: this.tableName,
          IndexName: GSI1_NAME,
          KeyConditionExpression: "GSI1_PK = :pk",
          ExpressionAttributeValues: {
            ":pk": gsi1Pk,
          },
          ExclusiveStartKey: lastKey,
        })
      );
      if (result.Items) {
        items.push(...(result.Items as Array<Record<string, unknown>>));
      }
      lastKey = result.LastEvaluatedKey as Record<string, unknown> | undefined;
    } while (lastKey);

    return items.filter(
      (it) => String(it.PK || "").startsWith("ISSUE#") && it.SK === "METADATA"
    ) as unknown as IssueSummaryEntity[];
  }

  async listOfficeIssues(officeId: string): Promise<IssueSummaryEntity[]> {
    const cleanId = officeId.replace(/^OFFICE#/, "");
    const gsi1Pk = DynamoKeys.officeGsi1Pk(cleanId);
    const items: Array<Record<string, unknown>> = [];
    let lastKey: Record<string, unknown> | undefined;
    do {
      const result = await this.docClient.send(
        new QueryCommand({
          TableName: this.tableName,
          IndexName: GSI1_NAME,
          KeyConditionExpression: "GSI1_PK = :pk",
          ExpressionAttributeValues: {
            ":pk": gsi1Pk,
          },
          ExclusiveStartKey: lastKey,
        })
      );
      if (result.Items) {
        items.push(...(result.Items as Array<Record<string, unknown>>));
      }
      lastKey = result.LastEvaluatedKey as Record<string, unknown> | undefined;
    } while (lastKey);

    return items.filter(
      (it) =>
        String(it.PK || "").startsWith("ISSUE#") &&
        (it.SK === DynamoKeys.officeIndexSk() || it.SK === DynamoKeys.metaSk())
    ) as unknown as IssueSummaryEntity[];
  }

  async listPendingSlaIssues(
    deptCode?: string,
    districtCode?: string
  ): Promise<IssueSummaryEntity[]> {
    const result = await this.docClient.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: GSI3_NAME,
        KeyConditionExpression: "GSI3_PK = :slaPk",
        ExpressionAttributeValues: {
          ":slaPk": DynamoKeys.slaGsi3Pk(),
        },
      })
    );
    let items = (result.Items ?? []) as IssueSummaryEntity[];
    if (deptCode) {
      const targetDept = deptCode.toUpperCase();
      items = items.filter((i) => (i.deptCode ?? "").toUpperCase() === targetDept);
    }
    if (districtCode) {
      const targetDist = districtCode.toUpperCase();
      items = items.filter((i) => (i.districtCode ?? "").toUpperCase() === targetDist);
    }
    // Prefer METADATA rows if both METADATA and OFFICE_INDEX appear in GSI-3
    return items.filter((i) => i.SK === DynamoKeys.metaSk() || !i.SK);
  }

  async recordEscalationNudge(
    semanticIssueId: string,
    nowIso: string,
    nudgedBy: string,
    message?: string
  ): Promise<{ semanticIssueId: string; nudgeCount: number; lastNudgeAt: string }> {
    const result = await this.docClient.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: {
          PK: DynamoKeys.issuePk(semanticIssueId),
          SK: DynamoKeys.metaSk(),
        },
        UpdateExpression:
          "SET lastNudgeAt = :now, lastNudgedBy = :by, lastNudgeMessage = :msg, " +
          "nudgeCount = if_not_exists(nudgeCount, :zero) + :one, updatedAt = :now",
        ExpressionAttributeValues: {
          ":now": nowIso,
          ":by": nudgedBy,
          ":msg": message ?? "Department Head SLA follow-up nudge",
          ":zero": 0,
          ":one": 1,
        },
        ReturnValues: "ALL_NEW",
      })
    );

    const attrs = (result.Attributes ?? {}) as { nudgeCount?: number; lastNudgeAt?: string };
    return {
      semanticIssueId,
      nudgeCount: attrs.nudgeCount ?? 1,
      lastNudgeAt: attrs.lastNudgeAt ?? nowIso,
    };
  }

  async getDeptSettings(
    stateCode: string,
    districtCode: string,
    deptCode: string
  ): Promise<DeptSettingsEntity | null> {
    const result = await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: {
          PK: `DEPT#${stateCode.toUpperCase()}#${districtCode.toUpperCase()}`,
          SK: `SETTINGS#${deptCode.toUpperCase()}`,
        },
      })
    );
    return (result.Item as DeptSettingsEntity | undefined) ?? null;
  }

  async upsertDeptSettings(entity: DeptSettingsEntity): Promise<DeptSettingsEntity> {
    const item: DeptSettingsEntity = {
      ...entity,
      PK: `DEPT#${entity.stateCode.toUpperCase()}#${entity.districtCode.toUpperCase()}`,
      SK: `SETTINGS#${entity.deptCode.toUpperCase()}`,
      GSI1_PK: DynamoKeys.deptGsi1Pk(entity.deptCode.toUpperCase(), entity.districtCode.toUpperCase()),
      GSI1_SK: `SETTINGS#${entity.deptCode.toUpperCase()}`,
      entityType: "DEPT_SETTINGS",
    };

    await this.docClient.send(
      new PutCommand({
        TableName: this.tableName,
        Item: item,
      })
    );
    return item;
  }

  async getGlobalAllowedEmailDomains(): Promise<string[] | null> {
    const result = await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: {
          PK: DynamoKeys.globalConfigPk(),
          SK: "ALLOWED_EMAIL_DOMAINS",
        },
      })
    );
    const domains = (result.Item as { domains?: string[] } | undefined)?.domains;
    return Array.isArray(domains) && domains.length > 0 ? domains : null;
  }
}
