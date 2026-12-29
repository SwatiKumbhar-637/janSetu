import { InvokeCommand, LambdaClient } from "@aws-sdk/client-lambda";
import { AiVerificationResult } from "../../dto/WorkforceDto";
import { WorkforceException } from "../../exception/WorkforceException";
import { ErrorCodeEnum } from "../../contracts/errorCodes";

export interface VerifyFixPayload {
  s3Bucket: string;
  beforeImageKey?: string;
  afterImageKey?: string;
  beforeInlineBase64?: string;
  afterInlineBase64?: string;
  beforeLat: number;
  beforeLng: number;
  afterLat: number;
  afterLng: number;
  gpsAccuracyMeters: number;
  captureMode: string;
  assignedAtEpoch: number;
  capturedAtEpoch: number;
  issueCategory: string;
  departmentCode: string;
  isNightCapture: boolean;
}

export interface IAiVerificationClient {
  verifyFix(payload: VerifyFixPayload, correlationId: string): Promise<AiVerificationResult>;
}

export class AiVerificationClient implements IAiVerificationClient {
  private readonly lambda = new LambdaClient({});
  private readonly functionName = process.env.AI_GATEWAY_FUNCTION_NAME || "jansetu-ai-gateway-dev";
  private readonly localUrl = process.env.AI_GATEWAY_URL || process.env.AI_GATEWAY_LOCAL_URL;

  async verifyFix(payload: VerifyFixPayload, correlationId: string): Promise<AiVerificationResult> {
    const path = "/internal/v1/ai/verify-fix";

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
        data: AiVerificationResult;
        error?: { errorCode: string };
      };
      if (!json.success) {
        throw new WorkforceException(
          json.error?.errorCode || ErrorCodeEnum.AI_PROVIDER_UNAVAILABLE,
          json.message || "AI fix verification failed.",
          json.statusCode || 502
        );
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
      throw new WorkforceException(
        body.error?.errorCode || ErrorCodeEnum.AI_PROVIDER_UNAVAILABLE,
        body.message || "AI fix verification failed.",
        body.statusCode || 502
      );
    }
    return body.data as AiVerificationResult;
  }
}
