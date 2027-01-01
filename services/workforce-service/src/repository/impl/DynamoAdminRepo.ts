import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import { DynamoKeys } from "../../contracts/dynamoKeys";
import { ErrorCodeEnum } from "../../contracts/errorCodes";
import {
  AiAuditEntity,
  DepartmentEntity,
  KillSwitchEntity,
} from "../../dto/AdminModels";
import { OfficeEntity } from "../../dto/DeptModels";
import { DeptException } from "../../exception/DeptException";
import { IAdminRepo } from "../interfaces/IAdminRepo";

const GSI1_NAME = "GSI-1";
const GSI3_NAME = "GSI-3";

export interface DynamoAdminRepoOptions {
  tableName?: string;
  docClient?: Pick<DynamoDBDocumentClient, "send">;
}

export class DynamoAdminRepo implements IAdminRepo {
  private readonly tableName: string;
  private readonly docClient: Pick<DynamoDBDocumentClient, "send">;

  constructor(options: DynamoAdminRepoOptions = {}) {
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

  async listAllDepartments(): Promise<DepartmentEntity[]> {
    const result = await this.docClient.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: GSI1_NAME,
        KeyConditionExpression: "GSI1_PK = :pk",
        ExpressionAttributeValues: {
          ":pk": "DEPT#ALL",
        },
      })
    );
    return (result.Items ?? []) as DepartmentEntity[];
  }

  async getDepartment(
    stateCode: string,
    districtCode: string,
    deptCode: string
  ): Promise<DepartmentEntity | null> {
    const state = stateCode.trim().toUpperCase();
    const dist = districtCode.trim().toUpperCase();
    const dept = deptCode.trim().toUpperCase();
    const result = await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: {
          PK: `DEPT#${state}#${dist}`,
          SK: `CODE#${dept}`,
        },
      })
    );
    return (result.Item as DepartmentEntity | undefined) ?? null;
  }

  async findDepartmentsByCode(
    deptCode: string,
    districtCode?: string
  ): Promise<DepartmentEntity[]> {
    const dept = deptCode.trim().toUpperCase();
    const dist = districtCode?.trim().toUpperCase();
    const all = await this.listAllDepartments();
    return all.filter(
      (item) =>
        item.deptCode?.toUpperCase() === dept &&
        (!dist || item.districtCode?.toUpperCase() === dist)
    );
  }

  async createDepartment(entity: DepartmentEntity): Promise<DepartmentEntity> {
    const state = entity.stateCode.trim().toUpperCase();
    const dist = entity.districtCode.trim().toUpperCase();
    const dept = entity.deptCode.trim().toUpperCase();

    const item: DepartmentEntity = {
      ...entity,
      PK: `DEPT#${state}#${dist}`,
      SK: `CODE#${dept}`,
      GSI1_PK: "DEPT#ALL",
      GSI1_SK: `${state}#${dist}#${dept}`,
      entityType: "DEPARTMENT",
      stateCode: state,
      districtCode: dist,
      deptCode: dept,
    };

    try {
      await this.docClient.send(
        new PutCommand({
          TableName: this.tableName,
          Item: item,
          ConditionExpression: "attribute_not_exists(PK) AND attribute_not_exists(SK)",
        })
      );
    } catch (err: unknown) {
      const name = err instanceof Error ? err.name : "";
      if (name === "ConditionalCheckFailedException") {
        throw new DeptException(
          409,
          ErrorCodeEnum.VALIDATION_ERROR,
          `Department ${dept} already exists in ${state}/${dist}`
        );
      }
      throw err;
    }

    return item;
  }

  async updateDepartment(
    stateCode: string,
    districtCode: string,
    deptCode: string,
    updates: Partial<DepartmentEntity>
  ): Promise<DepartmentEntity> {
    const state = stateCode.trim().toUpperCase();
    const dist = districtCode.trim().toUpperCase();
    const dept = deptCode.trim().toUpperCase();

    const allowedFields: Array<keyof DepartmentEntity> = [
      "deptName",
      "headName",
      "headDesignation",
      "headEmail",
      "headPhone",
      "headOfficerId",
      "status",
      "otpStatus",
      "otpResentAt",
      "socialEscalationPolicy",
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
      const existing = await this.getDepartment(state, dist, dept);
      if (!existing) {
        throw new DeptException(
          404,
          ErrorCodeEnum.ISSUE_NOT_FOUND,
          `Department ${dept} not found in ${state}/${dist}`
        );
      }
      return existing;
    }

    const result = await this.docClient.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: {
          PK: `DEPT#${state}#${dist}`,
          SK: `CODE#${dept}`,
        },
        UpdateExpression: `SET ${expressions.join(", ")}`,
        ConditionExpression: "attribute_exists(PK) AND attribute_exists(SK)",
        ExpressionAttributeNames: names,
        ExpressionAttributeValues: values,
        ReturnValues: "ALL_NEW",
      })
    );

    return result.Attributes as DepartmentEntity;
  }

  async listOfficesByDepartment(
    deptCode: string,
    districtCode: string
  ): Promise<OfficeEntity[]> {
    const gsi1Pk = DynamoKeys.deptGsi1Pk(deptCode.trim().toUpperCase(), districtCode.trim().toUpperCase());
    const items: OfficeEntity[] = [];
    let lastKey: Record<string, unknown> | undefined;
    do {
      const result = await this.docClient.send(
        new QueryCommand({
          TableName: this.tableName,
          IndexName: GSI1_NAME,
          KeyConditionExpression: "GSI1_PK = :pk AND begins_with(GSI1_SK, :skPrefix)",
          ExpressionAttributeValues: {
            ":pk": gsi1Pk,
            ":skPrefix": "OFFICE#",
          },
          ExclusiveStartKey: lastKey,
        })
      );
      if (result.Items?.length) {
        items.push(...(result.Items as OfficeEntity[]));
      }
      lastKey = result.LastEvaluatedKey as Record<string, unknown> | undefined;
    } while (lastKey);
    return items;
  }

  async listIssuesByDepartment(
    deptCode: string,
    districtCode: string
  ): Promise<Array<Record<string, unknown>>> {
    const gsi1Pk = DynamoKeys.deptGsi1Pk(deptCode.trim().toUpperCase(), districtCode.trim().toUpperCase());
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
      for (const raw of (result.Items ?? []) as Array<Record<string, unknown>>) {
        const pk = String(raw.PK ?? "");
        const sk = String(raw.SK ?? "");
        if (pk.startsWith("ISSUE#") && sk === "META") {
          items.push(raw);
        }
      }
      lastKey = result.LastEvaluatedKey as Record<string, unknown> | undefined;
    } while (lastKey);
    return items;
  }

  async listAiAudits(filters?: {
    outcome?: string;
    q?: string;
    limit?: number;
  }): Promise<AiAuditEntity[]> {
    const result = await this.docClient.send(
      new QueryCommand({
        TableName: this.tableName,
        KeyConditionExpression: "PK = :pk",
        ExpressionAttributeValues: {
          ":pk": "AUDIT#AI",
        },
        ScanIndexForward: false,
        Limit: filters?.limit ?? 200,
      })
    );

    let items = (result.Items ?? []) as AiAuditEntity[];

    if (filters?.outcome && filters.outcome.trim()) {
      const target = filters.outcome.trim().toUpperCase();
      const aliasMap: Record<string, Set<string>> = {
        AI_FLAG: new Set(["AI_FLAG", "INSTANT_REJECT", "REJECTED_FAKE", "DUPLICATE_DETECTED"]),
        AUTO_CLOSE: new Set(["AUTO_CLOSE", "AUTO_VERIFIED", "CLOSED_AI_VERIFIED", "AUTO_APPROVED"]),
        SOCIAL_ESCALATION: new Set(["SOCIAL_ESCALATION"]),
        AUTO_ROUTE: new Set(["AUTO_ROUTE", "GIS_EXACT", "AI_GEO_FALLBACK"]),
      };
      const allowed = aliasMap[target];
      items = items.filter((item) => {
        const out = (item.outcome ?? "").toUpperCase();
        return allowed ? allowed.has(out) : out === target;
      });
    }

    if (filters?.q && filters.q.trim()) {
      const needle = filters.q.trim().toLowerCase();
      items = items.filter((item) => {
        const haystack = [
          item.semanticIssueId,
          item.outcome,
          item.deptCode,
          item.districtCode,
          item.officeId,
          item.gate,
          item.modelProvider,
          item.reason,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return haystack.includes(needle);
      });
    }

    return items;
  }

  async getKillSwitch(): Promise<KillSwitchEntity | null> {
    const result = await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: {
          PK: DynamoKeys.globalConfigPk(),
          SK: "SOCIAL_KILL_SWITCH",
        },
      })
    );
    return (result.Item as KillSwitchEntity | undefined) ?? null;
  }

  async putKillSwitch(entity: KillSwitchEntity): Promise<KillSwitchEntity> {
    const item: KillSwitchEntity = {
      ...entity,
      PK: "CONFIG#GLOBAL",
      SK: "SOCIAL_KILL_SWITCH",
      entityType: "GLOBAL_CONFIG",
    };

    await this.docClient.send(
      new PutCommand({
        TableName: this.tableName,
        Item: item,
      })
    );
    return item;
  }

  async countFraudQueue(): Promise<number> {
    const result = await this.docClient.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: GSI1_NAME,
        KeyConditionExpression: "GSI1_PK = :pk",
        ExpressionAttributeValues: {
          ":pk": DynamoKeys.fraudQueueGsi1Pk(),
        },
        Select: "COUNT",
      })
    );
    return result.Count ?? (result.Items?.length ?? 0);
  }

  async countPendingSlaIssues(): Promise<number> {
    const result = await this.docClient.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: GSI3_NAME,
        KeyConditionExpression: "GSI3_PK = :slaPk",
        ExpressionAttributeValues: {
          ":slaPk": DynamoKeys.slaGsi3Pk(),
        },
        Select: "COUNT",
      })
    );
    return result.Count ?? (result.Items?.length ?? 0);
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
