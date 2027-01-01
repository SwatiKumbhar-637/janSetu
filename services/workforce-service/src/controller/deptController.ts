import { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from "aws-lambda";
import { errEnvelope, lambdaJsonResponse, okEnvelope } from "../contracts/envelope";
import { ErrorCodeEnum } from "../contracts/errorCodes";
import { getCorrelationId, logStructured } from "../contracts/logger";
import { UserClaimsDto, UserRole } from "../contracts/types";
import {
  AssignUnclaimedIssueReq,
  CreateOfficeReq,
  NudgeEscalationReq,
  UpdateDeptSettingsReq,
  UpdateOfficeReq,
} from "../dto/DeptModels";
import { DeptException } from "../exception/DeptException";
import { DynamoDeptAdminRepo } from "../repository/impl/DynamoDeptAdminRepo";
import { S3SeedDataReaderRepo } from "../repository/impl/S3SeedDataReaderRepo";
import { DeptServiceImpl } from "../service/impl/DeptServiceImpl";
import { IDeptService } from "../service/interfaces/IDeptService";
import { IAdminService } from "../service/interfaces/IAdminService";
import { handleAdminRequest } from "./adminController";

const defaultDeptService: IDeptService = new DeptServiceImpl(
  new DynamoDeptAdminRepo(),
  new S3SeedDataReaderRepo()
);

function extractClaims(event: APIGatewayProxyEventV2): UserClaimsDto {
  const ctx = event.requestContext as unknown as {
    authorizer?: { lambda?: Record<string, string | undefined> };
  };
  const auth = ctx.authorizer?.lambda ?? {};

  const userId = auth.userId ?? event.headers?.["x-user-id"] ?? "";
  const role = (auth.role ?? event.headers?.["x-user-role"] ?? "") as UserRole;
  const deptCode = auth.deptCode ?? event.headers?.["x-dept-code"] ?? "";
  const officeId = auth.officeId ?? event.headers?.["x-office-id"] ?? "";
  const districtCode = auth.districtCode ?? event.headers?.["x-district-code"] ?? "";

  if (!userId || !role) {
    throw new DeptException(401, ErrorCodeEnum.UNAUTHORIZED, "Missing authorizer claims");
  }

  return { userId, role, deptCode, officeId, districtCode };
}

function parseJsonBody<T>(rawBody?: string): T {
  if (!rawBody) {
    return {} as T;
  }
  try {
    return JSON.parse(rawBody) as T;
  } catch {
    throw new DeptException(400, ErrorCodeEnum.VALIDATION_ERROR, "Invalid JSON request body");
  }
}

export function createDeptHandler(
  service: IDeptService = defaultDeptService,
  adminService?: IAdminService
) {
  return async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> => {
    const startMs = Date.now();
    const method = (event.requestContext?.http?.method ?? "GET").toUpperCase();
    const path = event.rawPath ?? event.requestContext?.http?.path ?? "/";
    const query = event.queryStringParameters ?? {};
    const correlationId = getCorrelationId(event.headers);

    const finish = <T>(statusCode: number, data: T, message: string) => {
      logStructured({
        correlationId,
        service: "workforce-service",
        route: `${method} ${path}`,
        status: statusCode,
        latencyMs: Date.now() - startMs,
      });
      return lambdaJsonResponse(okEnvelope(data, message, path, correlationId, statusCode));
    };

    try {
      const claims = extractClaims(event);

      // 0. Dispatch Admin Portal routes (/v1/admin/*)
      if (path === "/v1/admin" || path.startsWith("/v1/admin/")) {
        return await handleAdminRequest(event, correlationId, claims, adminService);
      }

      // 1. Static S3 Seed Lookup Endpoints
      if (method === "GET" && path === "/v1/dept/districts") {
        const data = await service.getDistricts(claims, query.stateCode);
        return finish(200, data, "District seed data loaded");
      }

      if (method === "GET" && path === "/v1/dept/areas") {
        const stateCode = query.stateCode ?? "MH";
        const districtCode = query.districtCode ?? claims.districtCode;
        const data = await service.getAreas(
          claims,
          stateCode,
          districtCode,
          query.taluka,
          query.areaType
        );
        return finish(200, data, "Area seed data loaded");
      }

      if (method === "GET" && path === "/v1/dept/issue-categories") {
        const data = await service.getIssueCategories(claims, {
          deptCode: query.deptCode,
          stateCode: query.stateCode,
          districtCode: query.districtCode,
        });
        return finish(200, data, "Department issue categories loaded");
      }

      // 2. Dashboard
      if (method === "GET" && path === "/v1/dept/dashboard") {
        const data = await service.getDashboard(claims, {
          deptCode: query.deptCode,
          stateCode: query.stateCode,
          districtCode: query.districtCode,
        });
        return finish(200, data, "Department dashboard fetched");
      }

      // 3. Offices CRUD
      if (method === "GET" && path === "/v1/dept/offices") {
        const data = await service.listOffices(claims, {
          deptCode: query.deptCode,
          stateCode: query.stateCode,
          districtCode: query.districtCode,
        });
        return finish(200, data, "Department offices fetched");
      }

      if (method === "POST" && path === "/v1/dept/offices") {
        const body = parseJsonBody<CreateOfficeReq>(event.body);
        const data = await service.createOffice(claims, body);
        return finish(201, data, "Office created");
      }

      const resendOtpMatch = path.match(/^\/v1\/dept\/offices\/([^/]+)\/resend-otp$/);
      if (method === "POST" && resendOtpMatch) {
        const officeId = decodeURIComponent(resendOtpMatch[1]);
        const data = await service.resendOfficeOtp(claims, officeId);
        return finish(200, data, "Office OTP resent");
      }

      const officeDetailMatch = path.match(/^\/v1\/dept\/offices\/([^/]+)$/);
      if (officeDetailMatch) {
        const officeId = decodeURIComponent(officeDetailMatch[1]);
        if (method === "GET") {
          const data = await service.getOfficeDetail(claims, officeId);
          return finish(200, data, "Office details fetched");
        }
        if (method === "PATCH" || method === "PUT") {
          const body = parseJsonBody<UpdateOfficeReq>(event.body);
          const data = await service.updateOffice(claims, officeId, body);
          return finish(200, data, "Office updated");
        }
      }

      // 4. Escalations & Unclaimed Queue
      if (method === "GET" && path === "/v1/dept/escalations") {
        const data = await service.getEscalations(claims, {
          deptCode: query.deptCode,
          stateCode: query.stateCode,
          districtCode: query.districtCode,
        });
        return finish(200, data, "Escalations and unclaimed queue fetched");
      }

      const assignUnclaimedMatch = path.match(/^\/v1\/dept\/unclaimed\/([^/]+)\/assign-office$/);
      if (method === "POST" && assignUnclaimedMatch) {
        const semanticIssueId = decodeURIComponent(assignUnclaimedMatch[1]);
        const body = parseJsonBody<AssignUnclaimedIssueReq>(event.body);
        const data = await service.assignUnclaimedIssue(claims, semanticIssueId, body);
        return finish(200, data, "Unclaimed issue assigned to office");
      }

      const nudgeMatch = path.match(/^\/v1\/dept\/escalations\/([^/]+)\/nudge$/);
      if (method === "POST" && nudgeMatch) {
        const semanticIssueId = decodeURIComponent(nudgeMatch[1]);
        const body = parseJsonBody<NudgeEscalationReq>(event.body);
        const data = await service.nudgeEscalation(claims, semanticIssueId, body);
        return finish(200, data, "Escalation nudge recorded");
      }

      // 5. Territory Map & Reports
      if (method === "GET" && path === "/v1/dept/territory-map") {
        const data = await service.getTerritoryMap(claims, {
          deptCode: query.deptCode,
          stateCode: query.stateCode,
          districtCode: query.districtCode,
        });
        return finish(200, data, "Territory map fetched");
      }

      if (method === "GET" && path === "/v1/dept/reports") {
        const data = await service.getReports(claims, {
          deptCode: query.deptCode,
          stateCode: query.stateCode,
          districtCode: query.districtCode,
          range: query.range,
        });
        return finish(200, data, "Department reports fetched");
      }

      // 6. Settings
      if (method === "GET" && path === "/v1/dept/settings") {
        const data = await service.getSettings(claims, {
          deptCode: query.deptCode,
          stateCode: query.stateCode,
          districtCode: query.districtCode,
        });
        return finish(200, data, "Department settings fetched");
      }

      if ((method === "PATCH" || method === "PUT") && path === "/v1/dept/settings") {
        const body = parseJsonBody<UpdateDeptSettingsReq>(event.body);
        const data = await service.updateSettings(claims, body, {
          deptCode: query.deptCode,
          stateCode: query.stateCode,
          districtCode: query.districtCode,
        });
        return finish(200, data, "Department settings updated");
      }

      return lambdaJsonResponse(
        errEnvelope(
          ErrorCodeEnum.ISSUE_NOT_FOUND,
          "Route not found",
          `No handler for ${method} ${path}`,
          path,
          correlationId,
          404
        )
      );
    } catch (err: unknown) {
      if (err instanceof DeptException) {
        logStructured({
          correlationId,
          service: "workforce-service",
          route: `${method} ${path}`,
          status: err.statusCode,
          latencyMs: Date.now() - startMs,
          extra: { errorCode: err.errorCode },
        });
        return lambdaJsonResponse(
          errEnvelope(
            err.errorCode,
            err.message,
            err.details,
            path,
            correlationId,
            err.statusCode,
            err.fieldErrors
          )
        );
      }

      const details = err instanceof Error ? err.message : "Unexpected internal error";
      logStructured({
        correlationId,
        service: "workforce-service",
        route: `${method} ${path}`,
        status: 500,
        latencyMs: Date.now() - startMs,
        extra: { error: details },
      });
      return lambdaJsonResponse(
        errEnvelope(
          ErrorCodeEnum.INTERNAL_ERROR,
          "Internal server error",
          details,
          path,
          correlationId,
          500
        )
      );
    }
  };
}

export const handler = createDeptHandler();
