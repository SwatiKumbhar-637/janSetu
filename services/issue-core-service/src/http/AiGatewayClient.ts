import { InvokeCommand, LambdaClient } from "@aws-sdk/client-lambda";
import { AiPerceptionResult, DepartmentCode } from "../contracts/types";
import { IssueException } from "../exception/IssueException";

export interface FallbackOfficeRes {
  territoryMatched: false;
  resolutionSource: "AI_GEO_FALLBACK";
  hierarchyType: "URBAN" | "RURAL";
  stateCode: string;
  districtCode: string;
  districtName: string;
  officeId: string;
  officeCode: string;
  officeName: string;
  departmentCode: DepartmentCode;
  departmentName: string;
}

export interface CompareDuplicateRes {
  isSameIssue: boolean;
  matchedIssueId: string | null;
  similarityScore: number;
  reasoning: string;
}

export interface VerifyReopenRes {
  decision: "REOPENED" | "REJECTED_KEEP_CLOSED";
  reopenGate1Passed: boolean;
  gate1FailureReason?: string | null;
  distanceMeters: number;
  pHashDistance: number;
  clarityScore: number;
  sceneMatchScore?: number | null;
  defectStillVisibleScore?: number | null;
  reasoning: string;
}

export class AiGatewayClient {
  private readonly lambda = new LambdaClient({});
  private readonly functionName = process.env.AI_GATEWAY_FUNCTION_NAME || "jansetu-ai-gateway-dev";
  private readonly localUrl = process.env.AI_GATEWAY_LOCAL_URL;

  private async invokeEndpoint<T>(path: string, payload: unknown, correlationId: string): Promise<T> {
    if (this.localUrl) {
      const resp = await fetch(`${this.localUrl}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Correlation-ID": correlationId },
        body: JSON.stringify(payload),
      });
      const json = (await resp.json()) as {
        success: boolean;
        statusCode: number;
        message: string;
        data: T;
        error?: { errorCode: string };
      };
      if (!json.success) {
        throw new IssueException(json.error?.errorCode || "AI_ERROR", json.message, json.statusCode || 500);
      }
      return json.data;
    }

    const apiGwEvent = {
      version: "2.0",
      routeKey: `POST ${path}`,
      rawPath: path,
      headers: { "content-type": "application/json", "x-correlation-id": correlationId },
      requestContext: { http: { method: "POST", path } },
      body: JSON.stringify(payload),
      isBase64Encoded: false,
    };

    const invokeResp = await this.lambda.send(
      new InvokeCommand({
        FunctionName: this.functionName,
        Payload: Buffer.from(JSON.stringify(apiGwEvent)),
      })
    );

    const parsedLambda = JSON.parse(Buffer.from(invokeResp.Payload || []).toString("utf8"));
    const body = typeof parsedLambda.body === "string" ? JSON.parse(parsedLambda.body) : parsedLambda;
    if (!body.success) {
      throw new IssueException(
        body.error?.errorCode || "AI_PROVIDER_UNAVAILABLE",
        body.message || "AI analysis failed.",
        body.statusCode || 500
      );
    }
    return body.data as T;
  }

  async analyze(
    params: {
      mediaTrackingId: string;
      mediaType: "IMAGE" | "VIDEO";
      s3Bucket: string;
      keyframeKeys: string[];
      citizenDescription?: string;
      reverseGeocodedAddress?: string;
      latitude: number;
      longitude: number;
    },
    correlationId: string
  ): Promise<AiPerceptionResult> {
    return this.invokeEndpoint<AiPerceptionResult>("/internal/v1/ai/analyze", params, correlationId);
  }

  async predictFallbackOffice(
    params: {
      latitude: number;
      longitude: number;
      reverseGeocodedAddress?: string;
      departmentCode: DepartmentCode;
      departmentName?: string;
      infrastructureAssetHint: string;
      predictedOfficeType: string;
    },
    correlationId: string
  ): Promise<FallbackOfficeRes> {
    return this.invokeEndpoint<FallbackOfficeRes>("/internal/v1/ai/fallback-office", params, correlationId);
  }

  async compareDuplicate(
    params: {
      s3Bucket: string;
      newImageKey: string;
      newSubcategory: string;
      candidates: Array<{
        semanticIssueId: string;
        subcategory: string;
        reportedAddress: string;
        distanceMeters: number;
        s3Key: string;
      }>;
    },
    correlationId: string
  ): Promise<CompareDuplicateRes> {
    return this.invokeEndpoint<CompareDuplicateRes>("/internal/v1/ai/compare-duplicate", params, correlationId);
  }

  async verifyReopen(
    params: {
      s3Bucket: string;
      beforeImageKey: string;
      reopenImageKey: string;
      afterImageKey?: string;
      beforeLat: number;
      beforeLng: number;
      reopenLat: number;
      reopenLng: number;
      captureMode: string;
      closedAtEpoch: number;
      capturedAtEpoch: number;
      issueCategory: string;
    },
    correlationId: string
  ): Promise<VerifyReopenRes> {
    return this.invokeEndpoint<VerifyReopenRes>("/internal/v1/ai/verify-reopen", params, correlationId);
  }
}
