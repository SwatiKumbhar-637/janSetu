import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { APIGatewayProxyEventV2, EventBridgeEvent } from "aws-lambda";
import {
  buildDirectoryKey,
  buildOfficeId,
  isAllowedGovEmail,
  normalizeOfficeCode,
  validateOfficeId,
} from "../src/config/deptConstants";
import { ErrorCodeEnum } from "../src/contracts/errorCodes";
import { UserClaimsDto } from "../src/contracts/types";
import { createDeptHandler } from "../src/controller/deptController";
import { createEventConsumerHandler } from "../src/controller/eventConsumer";
import {
  DeptSettingsEntity,
  IssueReportedEventDetail,
  IssueSummaryEntity,
  OfficeEntity,
  UnclaimedIssueEntity,
} from "../src/dto/DeptModels";
import { DeptException } from "../src/exception/DeptException";
import { DynamoDeptAdminRepo } from "../src/repository/impl/DynamoDeptAdminRepo";
import { S3SeedDataReaderRepo } from "../src/repository/impl/S3SeedDataReaderRepo";
import { IDeptAdminRepo } from "../src/repository/interfaces/IDeptAdminRepo";
import { ISeedDataReaderRepo } from "../src/repository/interfaces/ISeedDataReaderRepo";
import { DeptServiceImpl } from "../src/service/impl/DeptServiceImpl";

class InMemoryDeptAdminRepo implements IDeptAdminRepo {
  offices = new Map<string, OfficeEntity>();
  unclaimed = new Map<string, UnclaimedIssueEntity>();
  issues: IssueSummaryEntity[] = [];
  settings = new Map<string, DeptSettingsEntity>();
  allowedDomains: string[] | null = null;
  routedCalls: Array<{ semanticIssueId: string; officeId: string; slaDeadlineEpoch: number }> = [];
  assignedCalls: Array<{ semanticIssueId: string; officeId: string; slaDeadlineEpoch: number }> = [];

  async listOffices(deptCode: string, districtCode: string): Promise<OfficeEntity[]> {
    return [...this.offices.values()].filter(
      (o) => o.deptCode === deptCode.toUpperCase() && o.districtCode === districtCode.toUpperCase()
    );
  }
  async getOffice(officeId: string): Promise<OfficeEntity | null> {
    return this.offices.get(officeId) ?? null;
  }
  async createOffice(entity: OfficeEntity): Promise<OfficeEntity> {
    this.offices.set(entity.officeId, entity);
    return entity;
  }
  async updateOffice(officeId: string, updates: Partial<OfficeEntity>): Promise<OfficeEntity> {
    const existing = this.offices.get(officeId);
    if (!existing) throw new Error("Not found");
    const next = { ...existing, ...updates };
    this.offices.set(officeId, next);
    return next;
  }
  async recordOtpResend(officeId: string, timestampIso: string): Promise<OfficeEntity> {
    return this.updateOffice(officeId, { otpStatus: "RESENT", otpResentAt: timestampIso });
  }
  async listUnclaimedIssues(deptCode: string, districtCode: string): Promise<UnclaimedIssueEntity[]> {
    return [...this.unclaimed.values()].filter(
      (u) => u.deptCode === deptCode.toUpperCase() && u.districtCode === districtCode.toUpperCase()
    );
  }
  async getUnclaimedIssue(
    deptCode: string,
    districtCode: string,
    semanticIssueId: string
  ): Promise<UnclaimedIssueEntity | null> {
    return this.unclaimed.get(`${deptCode}|${districtCode}|${semanticIssueId}`) ?? null;
  }
  async putUnclaimedIssue(entity: UnclaimedIssueEntity): Promise<void> {
    this.unclaimed.set(`${entity.deptCode}|${entity.districtCode}|${entity.semanticIssueId}`, entity);
  }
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
    this.unclaimed.delete(`${params.deptCode}|${params.districtCode}|${params.semanticIssueId}`);
    this.assignedCalls.push({
      semanticIssueId: params.semanticIssueId,
      officeId: params.officeId,
      slaDeadlineEpoch: params.slaDeadlineEpoch,
    });
  }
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
    this.routedCalls.push({
      semanticIssueId: params.semanticIssueId,
      officeId: params.officeId,
      slaDeadlineEpoch: params.slaDeadlineEpoch,
    });
  }
  async listDeptIssues(deptCode: string, districtCode: string): Promise<IssueSummaryEntity[]> {
    return this.issues.filter(
      (i) => i.deptCode === deptCode.toUpperCase() && i.districtCode === districtCode.toUpperCase()
    );
  }
  async listPendingSlaIssues(
    deptCode?: string,
    districtCode?: string
  ): Promise<IssueSummaryEntity[]> {
    return this.issues.filter(
      (i) =>
        (!deptCode || i.deptCode === deptCode.toUpperCase()) &&
        (!districtCode || i.districtCode === districtCode.toUpperCase())
    );
  }
  async recordEscalationNudge(semanticIssueId: string, nowIso: string) {
    return { semanticIssueId, nudgeCount: 1, lastNudgeAt: nowIso };
  }
  async getDeptSettings(
    stateCode: string,
    districtCode: string,
    deptCode: string
  ): Promise<DeptSettingsEntity | null> {
    return this.settings.get(`${stateCode}|${districtCode}|${deptCode}`) ?? null;
  }
  async upsertDeptSettings(entity: DeptSettingsEntity): Promise<DeptSettingsEntity> {
    this.settings.set(`${entity.stateCode}|${entity.districtCode}|${entity.deptCode}`, entity);
    return entity;
  }
  async getGlobalAllowedEmailDomains(): Promise<string[] | null> {
    return this.allowedDomains;
  }
}

class StubSeedRepo implements ISeedDataReaderRepo {
  async getDistricts(stateCode?: string) {
    const rows = [
      { stateCode: "MH", districtCode: "MUS", districtName: "Mumbai Suburban", lat: 19.1136, lng: 72.8697 },
      { stateCode: "MH", districtCode: "MUC", districtName: "Mumbai City", lat: 18.975, lng: 72.8258 },
    ];
    return stateCode ? rows.filter((r) => r.stateCode === stateCode.toUpperCase()) : rows;
  }
  async getAreas() {
    return [
      {
        areaId: "K_WEST",
        areaName: "Andheri West",
        taluka: "Andheri",
        areaType: "URBAN",
        districtCode: "MUS",
        stateCode: "MH",
        defaultOfficeCode: "KW",
        unitCode: "KW",
        lat: 19.1197,
        lng: 72.8464,
      },
    ];
  }
  async getIssueMap(deptCode?: string) {
    const all = [
      { deptCode: "RD" as const, issueCode: "POTHOLE", issueName: "Potholes and road damage", subcategory: "Potholes and road damage", defaultSlaHours: 48 },
      { deptCode: "WS" as const, issueCode: "PIPE_LEAK", issueName: "Drinking water pipe leakage", subcategory: "Drinking water pipe leakage", defaultSlaHours: 24 },
    ];
    return deptCode ? all.filter((i) => i.deptCode === deptCode.toUpperCase()) : all;
  }
  async getHighways() {
    return [];
  }
}

const deptHeadRdMus: UserClaimsDto = {
  userId: "user-dept-rd-mus",
  role: "DEPT_HEAD",
  deptCode: "RD",
  officeId: "",
  districtCode: "MUS",
};

const deptHeadElMus: UserClaimsDto = {
  userId: "user-dept-el-mus",
  role: "DEPT_HEAD",
  deptCode: "EL",
  officeId: "",
  districtCode: "MUS",
};

const adminUser: UserClaimsDto = {
  userId: "user-admin",
  role: "ADMIN",
  deptCode: "",
  officeId: "",
  districtCode: "",
};

describe("workforce-service dept portal & consumer", () => {
  it("enforces cross-department 403 CROSS_DEPARTMENT_FORBIDDEN and fail-closed roles", async () => {
    const service = new DeptServiceImpl(new InMemoryDeptAdminRepo(), new StubSeedRepo());

    await assert.rejects(
      () => service.listOffices(deptHeadRdMus, { deptCode: "WS", districtCode: "MUS" }),
      (err: unknown) =>
        err instanceof DeptException &&
        err.statusCode === 403 &&
        err.errorCode === ErrorCodeEnum.CROSS_DEPARTMENT_FORBIDDEN
    );

    await assert.rejects(
      () => service.listOffices(deptHeadRdMus, { deptCode: "RD", districtCode: "MUC" }),
      (err: unknown) =>
        err instanceof DeptException &&
        err.statusCode === 403 &&
        err.errorCode === ErrorCodeEnum.CROSS_DEPARTMENT_FORBIDDEN
    );

    const citizen: UserClaimsDto = {
      userId: "cit-1",
      role: "CITIZEN",
      deptCode: "",
      officeId: "",
      districtCode: "MUS",
    };
    await assert.rejects(
      () => service.getDashboard(citizen, { deptCode: "RD", districtCode: "MUS" }),
      (err: unknown) => err instanceof DeptException && err.statusCode === 403
    );

    // ADMIN allowed on read
    const adminDash = await service.getDashboard(adminUser, {
      deptCode: "RD",
      districtCode: "MUS",
    });
    assert.equal(adminDash.deptCode, "RD");
    assert.equal(adminDash.districtCode, "MUS");
  });

  it("explicitly rejects OFFICE# prefix in officeId", async () => {
    assert.equal(validateOfficeId("OFFICE#RD_MUS_KW").valid, false);
    assert.match(validateOfficeId("OFFICE#RD_MUS_KW").reason ?? "", /OFFICE#/i);
    assert.equal(validateOfficeId("RD_MUS_KW").valid, true);
    assert.throws(() => buildOfficeId("RD", "MUS", "OFFICE#KW"), /OFFICE#/i);

    const service = new DeptServiceImpl(new InMemoryDeptAdminRepo(), new StubSeedRepo());
    await assert.rejects(
      () =>
        service.createOffice(deptHeadRdMus, {
          officeCode: "OFFICE#KW",
          name: "K-West Ward",
          headName: "A. Officer",
          headDesignation: "EE",
          headEmail: "ee.kw@maharashtra.gov.in",
        }),
      (err: unknown) => err instanceof DeptException && err.statusCode === 400
    );
  });

  it("normalizes duplicate dept prefix like EL_SUBDIV into canonical officeId & directoryKey", async () => {
    assert.equal(normalizeOfficeCode("EL", "EL_SUBDIV"), "SUBDIV");
    assert.equal(buildOfficeId("EL", "MUS", "EL_SUBDIV"), "EL_MUS_SUBDIV");
    assert.equal(buildDirectoryKey("MUS", "EL_SUBDIV", "EL"), "MUS|SUBDIV|EL");

    const repo = new InMemoryDeptAdminRepo();
    const service = new DeptServiceImpl(repo, new StubSeedRepo());

    const created = await service.createOffice(deptHeadElMus, {
      officeCode: "EL_SUBDIV",
      name: "Electrical Sub-Division",
      headName: "B. Engineer",
      headDesignation: "Executive Engineer",
      headEmail: "ee.subdiv@nic.in",
    });

    assert.equal(created.officeId, "EL_MUS_SUBDIV");
    assert.equal(created.officeCode, "SUBDIV");
    assert.equal(created.directoryKey, "MUS|SUBDIV|EL");
    assert.equal(created.officeId.startsWith("OFFICE#"), false);
  });

  it("accepts nhai.org email addresses and rejects non-gov domains", async () => {
    assert.equal(isAllowedGovEmail("pd.weh@nhai.org"), true);
    assert.equal(isAllowedGovEmail("ee@maharashtra.gov.in"), true);
    assert.equal(isAllowedGovEmail("officer@nic.in"), true);
    assert.equal(isAllowedGovEmail("random@gmail.com"), false);

    const repo = new InMemoryDeptAdminRepo();
    const service = new DeptServiceImpl(repo, new StubSeedRepo());

    const nhaiOffice = await service.createOffice(deptHeadRdMus, {
      officeCode: "WEH_PIU",
      name: "NHAI WEH PIU",
      headName: "Project Director",
      headDesignation: "PD NHAI",
      headEmail: "pd.weh@nhai.org",
      officeType: "HIGHWAY_PIU",
      highways: ["NH-48"],
    });
    assert.equal(nhaiOffice.officeId, "RD_MUS_WEH_PIU");
    assert.equal(nhaiOffice.headEmail, "pd.weh@nhai.org");

    await assert.rejects(
      () =>
        service.createOffice(deptHeadRdMus, {
          officeCode: "BAD_OFF",
          name: "Bad Office",
          headName: "No One",
          headDesignation: "EE",
          headEmail: "fake@gmail.com",
        }),
      (err: unknown) => err instanceof DeptException && err.statusCode === 400
    );
  });

  it("uses underscore GSI1_PK / OFFICE_INDEX co-transaction & GSI3_PK=SLA#PENDING in assignUnclaimedIssue", async () => {
    let capturedCommand: Record<string, unknown> | undefined;
    const fakeDocClient = {
      send: async (cmd: { input: Record<string, unknown> }) => {
        capturedCommand = cmd.input;
        return {};
      },
    };

    const repo = new DynamoDeptAdminRepo({
      tableName: "JanSetuMasterTable",
      docClient: fakeDocClient as never,
    });

    await repo.assignUnclaimedIssue({
      deptCode: "RD",
      districtCode: "MUS",
      semanticIssueId: "MUS-KW-RD-2026-0042",
      officeId: "RD_MUS_KW",
      slaDeadlineEpoch: 1767000000,
      assignedBy: "user-dept-rd-mus",
      nowIso: "2026-12-29T10:00:00.000Z",
    });

    assert.ok(capturedCommand);
    const items = capturedCommand.TransactItems as Array<Record<string, Record<string, unknown>>>;
    assert.equal(items.length, 3);

    // 1. Delete UNCLAIMED# item
    assert.deepEqual(items[0].Delete.Key, {
      PK: "UNCLAIMED#RD#MUS",
      SK: "ISSUE#MUS-KW-RD-2026-0042",
    });

    // 2. Update METADATA preserving GSI1_PK = DEPT#RD#MUS + attaching GSI3_PK = SLA#PENDING
    const metaUpdate = items[1].Update;
    assert.deepEqual(metaUpdate.Key, {
      PK: "ISSUE#MUS-KW-RD-2026-0042",
      SK: "METADATA",
    });
    const metaExpr = String(metaUpdate.UpdateExpression);
    assert.match(metaExpr, /GSI1_PK = if_not_exists\(GSI1_PK, :deptGsi1Pk\)/);
    assert.match(metaExpr, /GSI3_PK = :slaPk/);
    const metaVals = metaUpdate.ExpressionAttributeValues as Record<string, unknown>;
    assert.equal(metaVals[":deptGsi1Pk"], "DEPT#RD#MUS");
    assert.equal(metaVals[":slaPk"], "SLA#PENDING");
    assert.equal(metaVals[":slaSkStr"], "1767000000");
    assert.equal(metaVals[":slaEpoch"], 1767000000);

    // 3. Co-transacted OFFICE_INDEX row holding GSI1_PK = OFFICE#RD_MUS_KW
    const officePut = items[2].Put.Item as Record<string, unknown>;
    assert.equal(officePut.PK, "ISSUE#MUS-KW-RD-2026-0042");
    assert.equal(officePut.SK, "OFFICE_INDEX");
    assert.equal(officePut.GSI1_PK, "OFFICE#RD_MUS_KW");
    assert.equal(officePut.GSI3_PK, "SLA#PENDING");
    assert.equal(officePut.GSI3_SK, "1767000000");
    // Ensure non-underscore names are NEVER emitted
    assert.equal("GSI1PK" in officePut, false);
    assert.equal("GSI3PK" in officePut, false);
  });

  it("routes EventBridge issue.reported events (CRITICAL 24x7 / active / unclaimed)", async () => {
    const repo = new InMemoryDeptAdminRepo();
    const service = new DeptServiceImpl(repo, new StubSeedRepo());
    const consumer = createEventConsumerHandler(service);

    await service.createOffice(deptHeadRdMus, {
      officeCode: "DISASTER",
      name: "24x7 Road Disaster Squad",
      headName: "Duty Officer",
      headDesignation: "DO",
      headEmail: "duty.rd@maharashtra.gov.in",
      officeType: "DISASTER_SQUAD_24X7",
      is24x7: true,
    });

    await service.createOffice(deptHeadRdMus, {
      officeCode: "KW",
      name: "K-West Roads Office",
      headName: "EE KW",
      headDesignation: "EE",
      headEmail: "ee.kw@maharashtra.gov.in",
      coveredAreas: ["Andheri West"],
    });

    const wrapEvent = (
      detail: IssueReportedEventDetail
    ): EventBridgeEvent<string, IssueReportedEventDetail> => ({
      version: "0",
      id: `evt-${detail.semanticIssueId}`,
      "detail-type": "issue.reported",
      source: "jansetu.issue-core",
      account: "000000000000",
      time: "2026-12-29T10:00:00Z",
      region: "ap-south-1",
      resources: [],
      detail,
    });

    // CRITICAL -> 24x7 office
    const critRes = await consumer(
      wrapEvent({
        semanticIssueId: "MUS-KW-RD-2026-0101",
        deptCode: "RD",
        stateCode: "MH",
        districtCode: "MUS",
        subcategory: "Bridge Collapse",
        severity: "CRITICAL",
      })
    );
    assert.ok("outcome" in critRes);
    assert.equal(critRes.outcome, "ROUTED_24X7");
    assert.equal(critRes.officeId, "RD_MUS_DISASTER");

    // Area match -> active office
    const activeRes = await consumer(
      wrapEvent({
        semanticIssueId: "MUS-KW-RD-2026-0102",
        deptCode: "RD",
        stateCode: "MH",
        districtCode: "MUS",
        subcategory: "Pothole",
        severity: "HIGH",
        areaName: "Andheri West",
      })
    );
    assert.ok("outcome" in activeRes);
    assert.equal(activeRes.outcome, "ROUTED_ACTIVE_OFFICE");
    assert.equal(activeRes.officeId, "RD_MUS_KW");

    // Unmatched -> UNCLAIMED# queue
    const unclaimedRes = await consumer(
      wrapEvent({
        semanticIssueId: "MUS-XX-RD-2026-0103",
        deptCode: "RD",
        stateCode: "MH",
        districtCode: "MUS",
        subcategory: "Road Crack",
        severity: "MEDIUM",
        areaName: "Unmapped Sector 99",
      })
    );
    assert.ok("outcome" in unclaimedRes);
    assert.equal(unclaimedRes.outcome, "QUEUED_UNCLAIMED");
    assert.equal((await repo.listUnclaimedIssues("RD", "MUS")).length, 1);
  });

  it("caches S3 seed data for 60s and returns [] on NoSuchKey for highways.json", async () => {
    let s3Calls = 0;
    let fakeNow = 1_000_000;
    const fakeS3 = {
      send: async (cmd: { input: { Key: string } }) => {
        s3Calls++;
        if (cmd.input.Key.endsWith("highways.json")) {
          const err = new Error("Not found") as Error & { name: string };
          err.name = "NoSuchKey";
          throw err;
        }
        return {
          Body: {
            transformToString: async () =>
              JSON.stringify([{ stateCode: "MH", districtCode: "MUS", districtName: "Mumbai Suburban" }]),
          },
        };
      },
    };

    const seedRepo = new S3SeedDataReaderRepo({
      bucketName: "test-bucket",
      s3Client: fakeS3 as never,
      nowFn: () => fakeNow,
      ttlMs: 60_000,
    });

    const first = await seedRepo.getDistricts("MH");
    const second = await seedRepo.getDistricts("MH");
    assert.equal(first.length, 1);
    assert.equal(second.length, 1);
    assert.equal(s3Calls, 1); // cache hit!

    fakeNow += 61_000;
    await seedRepo.getDistricts("MH");
    assert.equal(s3Calls, 2); // cache expired after 60s

    const highways = await seedRepo.getHighways();
    assert.deepEqual(highways, []); // graceful NoSuchKey fallback
  });

  it("serves GET /v1/dept/settings through ApiEnvelope HTTP controller", async () => {
    const service = new DeptServiceImpl(new InMemoryDeptAdminRepo(), new StubSeedRepo());
    const handler = createDeptHandler(service);

    const event = {
      rawPath: "/v1/dept/settings",
      headers: { "x-correlation-id": "corr-test-1" },
      queryStringParameters: {},
      requestContext: {
        http: { method: "GET", path: "/v1/dept/settings" },
        authorizer: {
          lambda: {
            userId: "user-dept-rd-mus",
            role: "DEPT_HEAD",
            deptCode: "RD",
            officeId: "",
            districtCode: "MUS",
          },
        },
      },
    } as unknown as APIGatewayProxyEventV2;

    const res = (await handler(event)) as { statusCode: number; body: string };
    assert.equal(res.statusCode, 200);
    const parsed = JSON.parse(res.body);
    assert.equal(parsed.success, true);
    assert.equal(parsed.data.deptCode, "RD");
    assert.deepEqual(parsed.data.allowedEmailDomains, ["gov.in", "nic.in", "nhai.org"]);
    assert.equal(parsed.metadata.correlationId, "corr-test-1");
  });

  it("auto-generates unique officeCode, saves taluka/categories/headAisId, filters issue categories by dept, and returns map coords & reports", async () => {
    const repo = new InMemoryDeptAdminRepo();
    const service = new DeptServiceImpl(repo, new StubSeedRepo());

    // Dept-filtered categories only
    const rdCategories = await service.getIssueCategories(deptHeadRdMus);
    assert.equal(rdCategories.length, 1);
    assert.equal(rdCategories[0].deptCode, "RD");

    // Create office without providing officeCode -> derives KW from Andheri West defaultOfficeCode
    const first = await service.createOffice(deptHeadRdMus, {
      name: "Andheri Roads Office",
      taluka: "Andheri",
      officeType: "URBAN",
      coveredAreas: ["Andheri West"],
      categories: ["POTHOLE"],
      headName: "Sneha Kulkarni",
      headDesignation: "AMC",
      headEmail: "sneha.kw@maharashtra.gov.in",
      headAisId: "MH-RD-KW-01",
    });
    assert.equal(first.officeCode, "KW");
    assert.equal(first.officeId, "RD_MUS_KW");
    assert.equal(first.taluka, "Andheri");
    assert.deepEqual(first.categories, ["POTHOLE"]);
    assert.equal(first.headAisId, "MH-RD-KW-01");

    // Second office in same area -> auto-suffixes KW2 to prevent collision
    const second = await service.createOffice(deptHeadRdMus, {
      name: "Andheri West Zone 2",
      taluka: "Andheri",
      officeType: "URBAN",
      coveredAreas: ["Andheri West"],
      categories: ["POTHOLE"],
      headName: "Raj Kale",
      headDesignation: "EE",
      headEmail: "raj.kw2@maharashtra.gov.in",
    });
    assert.equal(second.officeCode, "KW2");
    assert.equal(second.officeId, "RD_MUS_KW2");

    // Territory map resolves districtCenter and real area coords
    const tmap = await service.getTerritoryMap(deptHeadRdMus);
    assert.deepEqual(tmap.districtCenter, { lat: 19.1136, lng: 72.8697 });
    assert.equal(tmap.offices[0].lat, 19.1197);
    assert.equal(tmap.offices[0].lng, 72.8464);

    // Reports return real (non-fabricated) trend, leaderboard, and compliance metrics
    const reports = await service.getReports(deptHeadRdMus);
    assert.equal(reports.totalOffices, 2);
    assert.equal(reports.leaderboard.length, 2);
    assert.equal(reports.slaTrend.length, 0);
    assert.equal(reports.complianceByAreaType.length, 3);
  });
});
