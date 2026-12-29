import { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from "aws-lambda";
import { errEnvelope, lambdaJsonResponse, okEnvelope } from "../contracts/envelope";
import { ErrorCodeEnum } from "../contracts/errorCodes";
import { getCorrelationId, logStructured } from "../contracts/logger";
import { WorkforceClaims } from "../dto/WorkforceDto";
import { WorkforceException } from "../exception/WorkforceException";
import { DynamoOfficeJeRepo } from "../repository/impl/DynamoOfficeJeRepo";
import { S3SeedDataReaderRepo } from "../repository/impl/S3SeedDataReaderRepo";
import { AiVerificationClient } from "../service/helper/AiVerificationClient";
import { GisTransferClient } from "../service/helper/GisTransferClient";
import { JeServiceImpl } from "../service/impl/JeServiceImpl";
import { OfficeServiceImpl } from "../service/impl/OfficeServiceImpl";

function extractClaims(event: APIGatewayProxyEventV2): WorkforceClaims {
  const lambdaAuth = (event.requestContext as unknown as {
    authorizer?: { lambda?: WorkforceClaims };
  })?.authorizer?.lambda;

  if (lambdaAuth?.userId) {
    return lambdaAuth;
  }
  return {
    userId: "anon",
    role: "CITIZEN",
    deptCode: "NONE",
    officeId: "NONE",
    districtCode: "NONE",
  };
}

export function createWorkforceHandler(
  officeService: OfficeServiceImpl,
  jeService: JeServiceImpl
) {
  return async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> => {
    const startedAt = Date.now();
    const correlationId = getCorrelationId(event.headers);
    const path = event.rawPath || "/";
    const method = event.requestContext?.http?.method || "GET";
    const claims = extractClaims(event);
    const qs = event.queryStringParameters || {};

    try {
      const body = event.body ? JSON.parse(event.body) : {};
      let data: unknown = null;
      let message = "OK";
      let statusCode = 200;

      // ---- OFFICE HEAD ROUTES (/v1/office/*) ----
      if (method === "GET" && path === "/v1/office/dashboard") {
        data = await officeService.getDashboard(claims);
        message = "Office dashboard fetched.";
      } else if (method === "GET" && path === "/v1/office/issues") {
        data = await officeService.listIssues(claims, {
          status: qs.status,
          track: qs.track,
          jeId: qs.jeId,
          q: qs.q,
          page: qs.page ? Number(qs.page) : 1,
        });
        message = "Office issues queue fetched.";
      } else if (method === "POST" && path === "/v1/office/issues/assign") {
        data = await officeService.assignIssues(claims, body);
        message = "Issues assigned to Field JE.";
      } else if (method === "GET" && path.match(/^\/v1\/office\/issues\/([^/]+)$/)) {
        const id = decodeURIComponent(path.match(/^\/v1\/office\/issues\/([^/]+)$/)![1]);
        data = await officeService.getIssueDetail(claims, id);
        message = "Office issue detail fetched.";
      } else if (method === "POST" && path.match(/^\/v1\/office\/issues\/([^/]+)\/acknowledge$/)) {
        const id = decodeURIComponent(path.match(/^\/v1\/office\/issues\/([^/]+)\/acknowledge$/)![1]);
        data = await officeService.acknowledgeIssue(claims, id, body.note);
        message = "Issue acknowledged.";
      } else if (method === "POST" && path.match(/^\/v1\/office\/issues\/([^/]+)\/transfer$/)) {
        const id = decodeURIComponent(path.match(/^\/v1\/office\/issues\/([^/]+)\/transfer$/)![1]);
        data = await officeService.transferIssue(claims, id, body, correlationId);
        message = "Issue transferred.";
      } else if (method === "POST" && path.match(/^\/v1\/office\/issues\/([^/]+)\/block-dependency$/)) {
        const id = decodeURIComponent(path.match(/^\/v1\/office\/issues\/([^/]+)\/block-dependency$/)![1]);
        data = await officeService.blockDependency(claims, id, body);
        message = "Issue marked BLOCKED_DEPENDENCY.";
      } else if (method === "POST" && path.match(/^\/v1\/office\/issues\/([^/]+)\/unblock$/)) {
        const id = decodeURIComponent(path.match(/^\/v1\/office\/issues\/([^/]+)\/unblock$/)![1]);
        data = await officeService.unblockDependency(claims, id, body);
        message = "Dependency cleared and SLA resumed.";
      } else if (method === "POST" && path.match(/^\/v1\/office\/issues\/([^/]+)\/discard$/)) {
        const id = decodeURIComponent(path.match(/^\/v1\/office\/issues\/([^/]+)\/discard$/)![1]);
        data = await officeService.discardOrRejectFlag(claims, id, body);
        message = "Red-flag triage recorded.";
      } else if (method === "GET" && path === "/v1/office/officers") {
        data = await officeService.listOfficers(claims, { trackingStatus: qs.trackingStatus, q: qs.q });
        message = "Field officers fetched.";
      } else if (method === "POST" && path === "/v1/office/officers") {
        data = await officeService.createOfficer(claims, body);
        message = "Field JE created.";
        statusCode = 201;
      } else if (method === "GET" && path.match(/^\/v1\/office\/officers\/([^/]+)$/)) {
        const empId = decodeURIComponent(path.match(/^\/v1\/office\/officers\/([^/]+)$/)![1]);
        data = await officeService.getOfficerDetail(claims, empId);
        message = "Officer profile fetched.";
      } else if (method === "PATCH" && path.match(/^\/v1\/office\/officers\/([^/]+)\/status$/)) {
        const empId = decodeURIComponent(path.match(/^\/v1\/office\/officers\/([^/]+)\/status$/)![1]);
        data = await officeService.updateOfficerStatus(claims, empId, body.status);
        message = "Officer status updated.";
      } else if (method === "GET" && path === "/v1/office/transfers") {
        data = await officeService.listTransfersAndDependencies(claims);
        message = "Transfers and dependencies fetched.";
      } else if (method === "POST" && path.match(/^\/v1\/office\/transfers\/([^/]+)\/respond$/)) {
        const id = decodeURIComponent(path.match(/^\/v1\/office\/transfers\/([^/]+)\/respond$/)![1]);
        data = await officeService.respondToTransfer(claims, id, body);
        message = "Transfer response recorded.";
      } else if (method === "GET" && path === "/v1/office/territory-map") {
        data = await officeService.getTerritoryMap(claims, qs.filter);
        message = "Territory map data fetched.";
      } else if (method === "GET" && path === "/v1/office/reports") {
        data = await officeService.getReports(claims);
        message = "Office reports fetched.";
      } else if (method === "PUT" && path === "/v1/office/settings") {
        data = await officeService.updateSettings(claims, body);
        message = "Office settings saved.";

        // ---- FIELD JE MOBILE ROUTES (/v1/je/*) ----
      } else if (method === "GET" && path === "/v1/je/tasks") {
        data = await jeService.listTasks(claims, qs.filter);
        message = "JE tasks fetched.";
      } else if (method === "GET" && path.match(/^\/v1\/je\/tasks\/([^/]+)$/)) {
        const id = decodeURIComponent(path.match(/^\/v1\/je\/tasks\/([^/]+)$/)![1]);
        data = await jeService.getTaskDetail(claims, id);
        message = "JE task detail fetched.";
      } else if (method === "POST" && path.match(/^\/v1\/je\/tasks\/([^/]+)\/select-track$/)) {
        const id = decodeURIComponent(path.match(/^\/v1\/je\/tasks\/([^/]+)\/select-track$/)![1]);
        data = await jeService.selectTrack(claims, id, body);
        message = "Execution track selected.";
      } else if (method === "POST" && path.match(/^\/v1\/je\/tasks\/([^/]+)\/red-flag$/)) {
        const id = decodeURIComponent(path.match(/^\/v1\/je\/tasks\/([^/]+)\/red-flag$/)![1]);
        data = await jeService.redFlag(claims, id, body);
        message = "Issue red-flagged for Office Head review.";
      } else if (method === "POST" && path.match(/^\/v1\/je\/tasks\/([^/]+)\/progress$/)) {
        const id = decodeURIComponent(path.match(/^\/v1\/je\/tasks\/([^/]+)\/progress$/)![1]);
        data = await jeService.postProgress(claims, id, body);
        message = "Progress update recorded.";
      } else if (method === "POST" && path.match(/^\/v1\/je\/tasks\/([^/]+)\/submit-proof$/)) {
        const id = decodeURIComponent(path.match(/^\/v1\/je\/tasks\/([^/]+)\/submit-proof$/)![1]);
        data = await jeService.submitProof(claims, id, body, correlationId);
        message = "AI 3-gate verification completed.";
      } else if (method === "POST" && path === "/v1/je/location") {
        data = await jeService.recordLocation(claims, body);
        message = "JE location recorded.";
      } else if (method === "GET" && path === "/v1/je/profile") {
        data = await jeService.getProfile(claims);
        message = "JE profile fetched.";
      } else {
        return lambdaJsonResponse(
          errEnvelope(ErrorCodeEnum.VALIDATION_ERROR, "Route not found.", path, path, correlationId, 404)
        );
      }

      logStructured({
        correlationId,
        service: "workforce-service",
        route: path,
        status: statusCode,
        latencyMs: Date.now() - startedAt,
      });
      return lambdaJsonResponse(okEnvelope(data, message, path, correlationId, statusCode));
    } catch (err) {
      if (err instanceof WorkforceException) {
        logStructured({
          correlationId,
          service: "workforce-service",
          route: path,
          status: err.statusCode,
          latencyMs: Date.now() - startedAt,
          extra: { errorCode: err.errorCode },
        });
        return lambdaJsonResponse(
          errEnvelope(err.errorCode, err.message, err.message, path, correlationId, err.statusCode)
        );
      }

      const details = err instanceof Error ? err.message : "Unknown workforce error";
      logStructured({
        correlationId,
        service: "workforce-service",
        route: path,
        status: 500,
        latencyMs: Date.now() - startedAt,
        extra: { error: details },
      });
      return lambdaJsonResponse(
        errEnvelope(ErrorCodeEnum.INTERNAL_ERROR, "Workforce service error.", details, path, correlationId, 500)
      );
    }
  };
}

const repo = new DynamoOfficeJeRepo();
const seedRepo = new S3SeedDataReaderRepo();
export const handler = createWorkforceHandler(
  new OfficeServiceImpl(repo, new GisTransferClient(), seedRepo),
  new JeServiceImpl(repo, new AiVerificationClient())
);
