import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import * as AWSXRay from "aws-xray-sdk-core";
import { DynamoKeys } from "../../contracts/dynamoKeys";
import { OtpSessionEntity, UserProfileEntity } from "../../entity/UserProfileEntity";
import { IUserProfileRepository } from "../interfaces/IUserProfileRepository";

export class DynamoUserRepositoryImpl implements IUserProfileRepository {
  private readonly docClient: DynamoDBDocumentClient;
  private readonly tableName: string;

  constructor() {
    const raw = process.env.AWS_XRAY_DAEMON_ADDRESS
      ? AWSXRay.captureAWSv3Client(new DynamoDBClient({}))
      : new DynamoDBClient({});
    this.docClient = DynamoDBDocumentClient.from(raw);
    this.tableName = process.env.DYNAMO_TABLE_NAME || "JanSetuMasterTable-dev";
  }

  async saveOtpSession(session: OtpSessionEntity): Promise<void> {
    await this.docClient.send(
      new PutCommand({
        TableName: this.tableName,
        Item: session,
      })
    );
  }

  async getOtpSession(sessionToken: string): Promise<OtpSessionEntity | null> {
    const resp = await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: DynamoKeys.otpPk(sessionToken), SK: "META" },
      })
    );
    return (resp.Item as OtpSessionEntity) || null;
  }

  async deleteOtpSession(sessionToken: string): Promise<void> {
    await this.docClient.send(
      new DeleteCommand({
        TableName: this.tableName,
        Key: { PK: DynamoKeys.otpPk(sessionToken), SK: "META" },
      })
    );
  }

  async incrementOtpAttempts(sessionToken: string): Promise<number> {
    const resp = await this.docClient.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { PK: DynamoKeys.otpPk(sessionToken), SK: "META" },
        UpdateExpression: "ADD attempts :inc",
        ExpressionAttributeValues: { ":inc": 1 },
        ReturnValues: "UPDATED_NEW",
      })
    );
    return Number(resp.Attributes?.attempts ?? 1);
  }

  async upsertCitizenProfile(
    userUuid: string,
    phoneHash: string,
    locale: string
  ): Promise<UserProfileEntity> {
    const now = new Date().toISOString();
    const resp = await this.docClient.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { PK: DynamoKeys.userPk(userUuid), SK: DynamoKeys.userProfileSk() },
        UpdateExpression:
          "SET #role = :role, phoneHash = :ph, locale = :loc, updatedAt = :now, reputationScore = if_not_exists(reputationScore, :initScore)",
        ExpressionAttributeNames: { "#role": "role" },
        ExpressionAttributeValues: {
          ":role": "CITIZEN",
          ":ph": phoneHash,
          ":loc": locale,
          ":now": now,
          ":initScore": 100,
        },
        ReturnValues: "ALL_NEW",
      })
    );
    return resp.Attributes as UserProfileEntity;
  }

  async findUserById(userUuid: string): Promise<UserProfileEntity | null> {
    const resp = await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: DynamoKeys.userPk(userUuid), SK: DynamoKeys.userProfileSk() },
      })
    );
    return (resp.Item as UserProfileEntity) || null;
  }

  async findOfficerByEmail(email: string): Promise<UserProfileEntity | null> {
    const normalized = email.trim().toLowerCase();
    const roles = ["ADMIN", "DEPT_HEAD", "OFFICE_HEAD", "FIELD_JE"];
    const results = await Promise.all(
      roles.map((role) => this.listOfficersByRole(role))
    );
    for (const list of results) {
      const match = list.find((item) => (item.email || "").trim().toLowerCase() === normalized);
      if (match) return match;
    }
    return null;
  }

  async findOfficerByIdentifier(identifier: string): Promise<UserProfileEntity | null> {
    const trimmed = identifier.trim();
    const lower = trimmed.toLowerCase();

    const byId = await this.findUserById(trimmed);
    if (byId) return byId;

    const jes = await this.listOfficersByRole("FIELD_JE");
    const match = jes.find(
      (item) =>
        (item.email || "").trim().toLowerCase() === lower ||
        (item.officerId || "").trim().toLowerCase() === lower ||
        (item.phone || "").trim() === trimmed
    );
    if (match) return match;

    // Also allow lookup across other officer roles if an officer signs in via identifier
    return this.findOfficerByEmail(lower);
  }

  async getAllowedEmailDomains(): Promise<string[] | null> {
    const resp = await this.docClient.send(
      new GetCommand({
        TableName: this.tableName,
        Key: { PK: DynamoKeys.globalConfigPk(), SK: "ALLOWED_EMAIL_DOMAINS" },
      })
    );
    const item = resp.Item as { domains?: unknown; value?: unknown } | undefined;
    if (!item) return null;
    if (Array.isArray(item.domains)) {
      const domains = item.domains
        .map((d) => String(d).trim().toLowerCase().replace(/^\.+/, ""))
        .filter(Boolean);
      return domains.length > 0 ? domains : null;
    }
    if (typeof item.value === "string") {
      const domains = item.value
        .split(",")
        .map((d) => d.trim().toLowerCase().replace(/^\.+/, ""))
        .filter(Boolean);
      return domains.length > 0 ? domains : null;
    }
    return null;
  }

  async saveOfficerProfile(profile: UserProfileEntity): Promise<void> {
    await this.docClient.send(
      new PutCommand({
        TableName: this.tableName,
        Item: profile,
      })
    );
  }

  async listOfficersByRole(
    role: string,
    districtCode?: string,
    deptCode?: string
  ): Promise<UserProfileEntity[]> {
    const resp = await this.docClient.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: "GSI-1",
        KeyConditionExpression: "GSI1_PK = :gpk",
        ExpressionAttributeValues: { ":gpk": `ROLE#${role}` },
      })
    );
    const items = (resp.Items as UserProfileEntity[]) || [];
    return items.filter((item) => {
      if (districtCode && districtCode !== "ALL" && item.districtCode !== districtCode) {
        return false;
      }
      if (deptCode && deptCode !== "ALL" && item.deptCode !== deptCode) {
        return false;
      }
      return true;
    });
  }

  async adjustReputationScore(userUuid: string, delta: number): Promise<number> {
    const resp = await this.docClient.send(
      new UpdateCommand({
        TableName: this.tableName,
        Key: { PK: DynamoKeys.userPk(userUuid), SK: DynamoKeys.userProfileSk() },
        UpdateExpression: "ADD reputationScore :delta",
        ExpressionAttributeValues: { ":delta": delta },
        ReturnValues: "UPDATED_NEW",
      })
    );
    return Number(resp.Attributes?.reputationScore ?? 100);
  }
}
