import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { APIGatewayProxyEventV2 } from "aws-lambda";
import { ErrorCodeEnum } from "../src/contracts/errorCodes";
import { UserClaimsDto } from "../src/contracts/types";
import { createDeptHandler } from "../src/controller/deptController";
import {
  AiAuditEntity,
  DepartmentEntity,
  KillSwitchEntity,
} from "../src/dto/AdminModels";
import { OfficeEntity } from "../src/dto/DeptModels";
import { DeptException } from "../src/exception/DeptException";
import { DynamoAdminRepo } from "../src/repository/impl/DynamoAdminRepo";
import { IAdminRepo } from "../src/repository/interfaces/IAdminRepo";
import { AdminServiceImpl } from "../src/service/impl/AdminServiceImpl";

class InMemoryAdminRepo implements IAdminRepo {
  departments = new Map<string, DepartmentEntity>();
  offices: OfficeEntity[] = [];
  aiAudits: AiAuditEntity[] = [];
  killSwitch: KillSwitchEntity | null = null;
  fraudQueueCount = 0;
  pendingSlaCount = 0;
  allowedDomains: string[] | null = null;

  private key(stateCode: string, districtCode: string, deptCode: string): string {
    return `${stateCode.toUpperCase()}#${districtCode.toUpperCase()}#${deptCode.toUpperCase()}`;
  }

  async listAllDepartments(): Promise<DepartmentEntity[]> {
    return [...this.departments.values()];
  }

  async getDepartment(
    stateCode: string,
    districtCode: string,
    deptCode: string
  ): Promise<DepartmentEntity | null> {
    return this.departments.get(this.key(stateCode, districtCode, deptCode)) ?? null;
  }

  async findDepartmentsByCode(
    deptCode: string,
    districtCode?: string
  ): Promise<DepartmentEntity[]> {
    const d = deptCode.toUpperCase();
    const dist = districtCode?.toUpperCase();
    return [...this.departments.values()].filter(
      (item) => item.deptCode === d && (!dist || item.districtCode === dist)
    );
  }

  async createDepartment(entity: DepartmentEntity): Promise<DepartmentEntity> {
    const k = this.key(entity.stateCode, entity.districtCode, entity.deptCode);
    if (this.departments.has(k)) {
      throw new DeptException(409, ErrorCodeEnum.VALIDATION_ERROR, "Duplicate department");
    }
    const stored: DepartmentEntity = {
      ...entity,
      PK: `DEPT#${entity.stateCode}#${entity.districtCode}`,
      SK: `CODE#${entity.deptCode}`,
      GSI1_PK: "DEPT#ALL",
      GSI1_SK: `${entity.stateCode}#${entity.districtCode}#${entity.deptCode}`,
      entityType: "DEPARTMENT",
    };
    this.departments.set(k, stored);
    return stored;
  }

  async updateDepartment(
    stateCode: string,
    districtCode: string,
    deptCode: string,
    updates: Partial<DepartmentEntity>
  ): Promise<DepartmentEntity> {
    const k = this.key(stateCode, districtCode, deptCode);
    const existing = this.departments.get(k);
    if (!existing) {
      throw new DeptException(404, ErrorCodeEnum.ISSUE_NOT_FOUND, "Not found");
    }
    const next = { ...existing, ...updates };
    this.departments.set(k, next);
    return next;
  }

  async listOfficesByDepartment(
    deptCode: string,
    districtCode: string
  ): Promise<OfficeEntity[]> {
    return this.offices.filter(
      (o) =>
        o.deptCode === deptCode.toUpperCase() &&
        o.districtCode === districtCode.toUpperCase()
    );
  }

  async listAiAudits(filters?: {
    outcome?: string;
    q?: string;
    limit?: number;
  }): Promise<AiAuditEntity[]> {
    let items = [...this.aiAudits];
    if (filters?.outcome) {
      const target = filters.outcome.trim().toUpperCase();
      items = items.filter((i) => i.outcome.toUpperCase() === target);
    }
    if (filters?.q) {
      const needle = filters.q.trim().toLowerCase();
      items = items.filter((i) =>
        [i.semanticIssueId, i.outcome, i.deptCode, i.districtCode, i.officeId, i.reason, i.modelProvider]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(needle)
      );
    }
    return items;
  }

  async getKillSwitch(): Promise<KillSwitchEntity | null> {
    return this.killSwitch;
  }

  async putKillSwitch(entity: KillSwitchEntity): Promise<KillSwitchEntity> {
    this.killSwitch = { ...entity };
    return this.killSwitch;
  }

  async countFraudQueue(): Promise<number> {
    return this.fraudQueueCount;
  }

  async countPendingSlaIssues(): Promise<number> {
    return this.pendingSlaCount;
  }

  async getGlobalAllowedEmailDomains(): Promise<string[] | null> {
    return this.allowedDomains;
  }
}

const adminClaims: UserClaimsDto = {
  userId: "admin-1",
  role: "ADMIN",
  deptCode: "",
  officeId: "",
  districtCode: "",
};

const deptHeadClaims: UserClaimsDto = {
  userId: "dept-1",
  role: "DEPT_HEAD",
  deptCode: "RD",
  officeId: "",
  districtCode: "MUS",
};

const citizenClaims: UserClaimsDto = {
  userId: "cit-1",
  role: "CITIZEN",
  deptCode: "",
  officeId: "",
  districtCode: "MUS",
};

function makeEvent(
  method: string,
  path: string,
  claims: Partial<UserClaimsDto>,
  body?: unknown,
  queryStringParameters: Record<string, string> = {}
): APIGatewayProxyEventV2 {
  return {
    rawPath: path,
    headers: { "x-correlation-id": "corr-admin-test" },
    queryStringParameters,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    requestContext: {
      http: { method, path },
      authorizer: {
        lambda: {
          userId: claims.userId,
          role: claims.role,
          deptCode: claims.deptCode ?? "",
          officeId: claims.officeId ?? "",
          districtCode: claims.districtCode ?? "",
        },
      },
    },
  } as unknown as APIGatewayProxyEventV2;
}

describe("workforce-service admin portal backend", () => {
  it("rejects non-ADMIN roles with 403 CROSS_DEPARTMENT_FORBIDDEN and missing claims with 401", async () => {
    const service = new AdminServiceImpl(new InMemoryAdminRepo());

    await assert.rejects(
      () => service.getDashboard(deptHeadClaims),
      (err: unknown) =>
        err instanceof DeptException &&
        err.statusCode === 403 &&
        err.errorCode === ErrorCodeEnum.CROSS_DEPARTMENT_FORBIDDEN
    );

    await assert.rejects(
      () => service.listDepartments(citizenClaims),
      (err: unknown) =>
        err instanceof DeptException &&
        err.statusCode === 403 &&
        err.errorCode === ErrorCodeEnum.CROSS_DEPARTMENT_FORBIDDEN
    );

    await assert.rejects(
      () =>
        service.updateKillSwitch(deptHeadClaims, {
          enabled: true,
          reason: "Unauthorized attempt",
        }),
      (err: unknown) => err instanceof DeptException && err.statusCode === 403
    );

    await assert.rejects(
      () => service.getKillSwitch(undefined as unknown as UserClaimsDto),
      (err: unknown) =>
        err instanceof DeptException &&
        err.statusCode === 401 &&
        err.errorCode === ErrorCodeEnum.UNAUTHORIZED
    );
  });

  it("validates allowlisted email (nhai.org accepted, gmail.com rejected) and writes GSI1_PK = DEPT#ALL", async () => {
    let capturedItem: Record<string, unknown> | undefined;
    const fakeDocClient = {
      send: async (cmd: { input: Record<string, unknown> }) => {
        if (cmd.input.Item) {
          capturedItem = cmd.input.Item as Record<string, unknown>;
        }
        return {};
      },
    };

    const dynamoRepo = new DynamoAdminRepo({
      tableName: "JanSetuMasterTable",
      docClient: fakeDocClient as never,
    });
    const service = new AdminServiceImpl(dynamoRepo);

    const created = await service.createDepartment(adminClaims, {
      deptCode: "RD",
      stateCode: "MH",
      districtCode: "MUS",
      headName: "Project Director WEH",
      headDesignation: "Chief Engineer",
      headEmail: "pd.weh@nhai.org",
    });

    assert.equal(created.deptCode, "RD");
    assert.equal(created.headEmail, "pd.weh@nhai.org");
    assert.ok(capturedItem);
    assert.equal(capturedItem.PK, "DEPT#MH#MUS");
    assert.equal(capturedItem.SK, "CODE#RD");
    assert.equal(capturedItem.GSI1_PK, "DEPT#ALL");
    assert.equal(capturedItem.GSI1_SK, "MH#MUS#RD");
    assert.equal("GSI1PK" in capturedItem, false);
    assert.equal("GSI3PK" in capturedItem, false);

    // Reject non-allowlisted email
    await assert.rejects(
      () =>
        service.createDepartment(adminClaims, {
          deptCode: "WS",
          stateCode: "MH",
          districtCode: "MUS",
          headName: "Fake Officer",
          headEmail: "someone@gmail.com",
        }),
      (err: unknown) => err instanceof DeptException && err.statusCode === 400
    );
  });

  it("rejects duplicate department creation with 409", async () => {
    const repo = new InMemoryAdminRepo();
    const service = new AdminServiceImpl(repo);

    await service.createDepartment(adminClaims, {
      deptCode: "RD",
      stateCode: "MH",
      districtCode: "MUS",
      headName: "Officer One",
      headEmail: "head.rd@maharashtra.gov.in",
    });

    await assert.rejects(
      () =>
        service.createDepartment(adminClaims, {
          deptCode: "RD",
          stateCode: "MH",
          districtCode: "MUS",
          headName: "Officer Two",
          headEmail: "head2.rd@nic.in",
        }),
      (err: unknown) => err instanceof DeptException && err.statusCode === 409
    );
  });

  it("reassigns department head with email validation and updates record", async () => {
    const repo = new InMemoryAdminRepo();
    const service = new AdminServiceImpl(repo);

    await service.createDepartment(adminClaims, {
      deptCode: "EL",
      stateCode: "MH",
      districtCode: "MUS",
      headName: "Old Head",
      headDesignation: "SE",
      headEmail: "old.el@maharashtra.gov.in",
    });

    await assert.rejects(
      () =>
        service.reassignDepartmentHead(adminClaims, "EL", {
          districtCode: "MUS",
          headName: "Bad Email Head",
          headEmail: "bad@yahoo.com",
        }),
      (err: unknown) => err instanceof DeptException && err.statusCode === 400
    );

    const updated = await service.reassignDepartmentHead(adminClaims, "EL", {
      districtCode: "MUS",
      headName: "New Head",
      headDesignation: "Chief Electrical Engineer",
      headEmail: "new.el@nic.in",
    });

    assert.equal(updated.headName, "New Head");
    assert.equal(updated.headEmail, "new.el@nic.in");
    assert.equal(updated.headDesignation, "Chief Electrical Engineer");
    assert.equal(updated.otpStatus, "PENDING");
  });

  it("filters AI oversight audits by outcome and search query q", async () => {
    const repo = new InMemoryAdminRepo();
    repo.aiAudits = [
      {
        PK: "AUDIT#AI",
        SK: "2026-12-29T09:00:00Z#MUS-KW-RD-2026-0001",
        entityType: "AI_AUDIT",
        semanticIssueId: "MUS-KW-RD-2026-0001",
        timestamp: "2026-12-29T09:00:00Z",
        gate: "GATE_3",
        outcome: "AUTO_VERIFIED",
        deptCode: "RD",
        districtCode: "MUS",
        modelProvider: "bedrock-nova-lite",
        sceneMatchScore: 92,
        fixConfidenceScore: 95,
      },
      {
        PK: "AUDIT#AI",
        SK: "2026-12-29T10:00:00Z#MUS-KW-WS-2026-0002",
        entityType: "AI_AUDIT",
        semanticIssueId: "MUS-KW-WS-2026-0002",
        timestamp: "2026-12-29T10:00:00Z",
        gate: "GATE_3",
        outcome: "INSTANT_REJECT",
        deptCode: "WS",
        districtCode: "MUS",
        modelProvider: "gemini-2.0-flash",
        sceneMatchScore: 30,
        fixConfidenceScore: 22,
        reason: "Mismatched landmark detected",
      },
    ];

    const service = new AdminServiceImpl(repo);

    const byOutcome = await service.getAiOversight(adminClaims, "INSTANT_REJECT");
    assert.equal(byOutcome.total, 1);
    assert.equal(byOutcome.items[0].semanticIssueId, "MUS-KW-WS-2026-0002");

    const byQuery = await service.getAiOversight(adminClaims, undefined, "nova-lite");
    assert.equal(byQuery.total, 1);
    assert.equal(byQuery.items[0].semanticIssueId, "MUS-KW-RD-2026-0001");
  });

  it("persists social escalation kill-switch GET/POST state", async () => {
    const repo = new InMemoryAdminRepo();
    const service = new AdminServiceImpl(repo);

    const initial = await service.getKillSwitch(adminClaims);
    assert.equal(initial.enabled, false);
    assert.equal(initial.updatedBy, "SYSTEM_DEFAULT");

    const updated = await service.updateKillSwitch(adminClaims, {
      enabled: true,
      reason: "Election code of conduct pause",
    });
    assert.equal(updated.enabled, true);
    assert.equal(updated.reason, "Election code of conduct pause");
    assert.equal(updated.updatedBy, "admin-1");

    const fetched = await service.getKillSwitch(adminClaims);
    assert.equal(fetched.enabled, true);
    assert.equal(fetched.reason, "Election code of conduct pause");
  });

  it("routes /v1/admin/social-escalation/kill-switch and /v1/admin/dashboard via deptController.handler", async () => {
    const repo = new InMemoryAdminRepo();
    repo.fraudQueueCount = 3;
    repo.pendingSlaCount = 7;
    const adminService = new AdminServiceImpl(repo);
    const handler = createDeptHandler(undefined, adminService);

    // POST kill-switch
    const postRes = (await handler(
      makeEvent("POST", "/v1/admin/social-escalation/kill-switch", adminClaims, {
        enabled: true,
        reason: "Emergency maintenance",
      })
    )) as { statusCode: number; body: string };
    assert.equal(postRes.statusCode, 200);
    const postBody = JSON.parse(postRes.body);
    assert.equal(postBody.success, true);
    assert.equal(postBody.data.enabled, true);
    assert.equal(postBody.metadata.correlationId, "corr-admin-test");

    // GET kill-switch
    const getKsRes = (await handler(
      makeEvent("GET", "/v1/admin/social-escalation/kill-switch", adminClaims)
    )) as { statusCode: number; body: string };
    assert.equal(getKsRes.statusCode, 200);
    const getKsBody = JSON.parse(getKsRes.body);
    assert.equal(getKsBody.data.enabled, true);
    assert.equal(getKsBody.data.reason, "Emergency maintenance");

    // GET dashboard
    const dashRes = (await handler(
      makeEvent("GET", "/v1/admin/dashboard", adminClaims, undefined, { range: "7d" })
    )) as { statusCode: number; body: string };
    assert.equal(dashRes.statusCode, 200);
    const dashBody = JSON.parse(dashRes.body);
    assert.equal(dashBody.success, true);
    assert.equal(dashBody.data.fraudQueueCount, 3);
    assert.equal(dashBody.data.pendingSlaCount, 7);
    assert.equal(dashBody.data.killSwitchEnabled, true);
    assert.equal(dashBody.data.range, "7d");

    // Non-admin blocked via HTTP route too
    const forbiddenRes = (await handler(
      makeEvent("GET", "/v1/admin/dashboard", deptHeadClaims)
    )) as { statusCode: number; body: string };
    assert.equal(forbiddenRes.statusCode, 403);
    const forbiddenBody = JSON.parse(forbiddenRes.body);
    assert.equal(forbiddenBody.success, false);
    assert.equal(forbiddenBody.error.errorCode, ErrorCodeEnum.CROSS_DEPARTMENT_FORBIDDEN);
  });
});
