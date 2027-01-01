import { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from "aws-lambda";
import { errEnvelope, lambdaJsonResponse, okEnvelope } from "../contracts/envelope";
import { ErrorCodeEnum } from "../contracts/errorCodes";
import { getCorrelationId, logStructured } from "../contracts/logger";
import { UserClaimsDto, UserRole } from "../contracts/types";
import {
  CreateDepartmentReq,
  ReassignDepartmentHeadReq,
  ResendDepartmentOtpReq,
  UpdateKillSwitchReq,
} from "../dto/AdminModels";
import { DeptException } from "../exception/DeptException";
import { DynamoAdminRepo } from "../repository/impl/DynamoAdminRepo";
import { AdminServiceImpl } from "../service/impl/AdminServiceImpl";
import { IAdminService } from "../service/interfaces/IAdminService";

const defaultAdminService: IAdminService = new AdminServiceImpl(new DynamoAdminRepo());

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

export async function handleAdminRequest(
  event: APIGatewayProxyEventV2,
  correlationId: string,
  claims: UserClaimsDto,
  service: IAdminService = defaultAdminService
): Promise<APIGatewayProxyResultV2> {
  const startMs = Date.now();
  const method = (event.requestContext?.http?.method ?? "GET").toUpperCase();
  const path = event.rawPath ?? event.requestContext?.http?.path ?? "/";
  const query = event.queryStringParameters ?? {};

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

  // 1. GET /v1/admin/dashboard
  if (method === "GET" && path === "/v1/admin/dashboard") {
    const data = await service.getDashboard(claims, query.range);
    return finish(200, data, "Admin dashboard fetched");
  }

  // 2. GET /v1/admin/departments
  if (method === "GET" && path === "/v1/admin/departments") {
    const data = await service.listDepartments(
      claims,
      query.status,
      query.q,
      query.districtCode,
      query.areaType
    );
    return finish(200, data, "Departments fetched");
  }

  // 3. POST /v1/admin/departments
  if (method === "POST" && path === "/v1/admin/departments") {
    const body = parseJsonBody<CreateDepartmentReq>(event.body);
    const data = await service.createDepartment(claims, body);
    return finish(201, data, "Department created");
  }

  // 4. POST /v1/admin/departments/{deptCode}/resend-otp
  const resendOtpMatch = path.match(/^\/v1\/admin\/departments\/([^/]+)\/resend-otp$/);
  if (method === "POST" && resendOtpMatch) {
    const deptCode = decodeURIComponent(resendOtpMatch[1]);
    const body = parseJsonBody<ResendDepartmentOtpReq>(event.body);
    const districtCode = body.districtCode ?? query.districtCode;
    const data = await service.resendDepartmentOtp(claims, deptCode, districtCode);
    return finish(200, data, "Department OTP resent");
  }

  // 5. POST /v1/admin/departments/{deptCode}/reassign-head
  const reassignMatch = path.match(/^\/v1\/admin\/departments\/([^/]+)\/reassign-head$/);
  if (method === "POST" && reassignMatch) {
    const deptCode = decodeURIComponent(reassignMatch[1]);
    const body = parseJsonBody<ReassignDepartmentHeadReq>(event.body);
    const data = await service.reassignDepartmentHead(claims, deptCode, body);
    return finish(200, data, "Department head reassigned");
  }

  // 6. GET /v1/admin/departments/{deptCode}
  const deptDetailMatch = path.match(/^\/v1\/admin\/departments\/([^/]+)$/);
  if (method === "GET" && deptDetailMatch) {
    const deptCode = decodeURIComponent(deptDetailMatch[1]);
    const data = await service.getDepartmentDetail(claims, deptCode, query.districtCode);
    return finish(200, data, "Department details fetched");
  }

  // 7. GET /v1/admin/ai-oversight
  if (method === "GET" && path === "/v1/admin/ai-oversight") {
    const data = await service.getAiOversight(claims, query.outcome, query.q);
    return finish(200, data, "AI oversight audit log fetched");
  }

  // 8. GET /v1/admin/social-escalation/kill-switch
  if (method === "GET" && path === "/v1/admin/social-escalation/kill-switch") {
    const data = await service.getKillSwitch(claims);
    return finish(200, data, "Social escalation kill-switch fetched");
  }

  // 9. POST /v1/admin/social-escalation/kill-switch
  if (method === "POST" && path === "/v1/admin/social-escalation/kill-switch") {
    const body = parseJsonBody<UpdateKillSwitchReq>(event.body);
    const data = await service.updateKillSwitch(claims, body);
    return finish(200, data, "Social escalation kill-switch updated");
  }

  // 10. GET /v1/admin/reports
  if (method === "GET" && path === "/v1/admin/reports") {
    const data = await service.getReports(claims, query.range);
    return finish(200, data, "Admin reports fetched");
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
}

export function createAdminHandler(service: IAdminService = defaultAdminService) {
  return async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> => {
    const startMs = Date.now();
    const method = (event.requestContext?.http?.method ?? "GET").toUpperCase();
    const path = event.rawPath ?? event.requestContext?.http?.path ?? "/";
    const correlationId = getCorrelationId(event.headers);

    try {
      const claims = extractClaims(event);
      return await handleAdminRequest(event, correlationId, claims, service);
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

export const handler = createAdminHandler();
