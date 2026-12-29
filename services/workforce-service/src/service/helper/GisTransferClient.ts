import { InvokeCommand, LambdaClient } from "@aws-sdk/client-lambda";

export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
}

export interface IGisTransferClient {
  resolveOfficeForDept(
    lat: number,
    lng: number,
    deptCode: string,
    correlationId: string
  ): Promise<{ officeId: string; officeName?: string } | null>;
}

export class GisTransferClient implements IGisTransferClient {
  private readonly lambda = new LambdaClient({});
  private readonly functionName = process.env.GIS_FUNCTION_NAME || "jansetu-gis-dev";
  private readonly localUrl = process.env.GIS_SERVICE_URL;

  async resolveOfficeForDept(
    lat: number,
    lng: number,
    deptCode: string,
    correlationId: string
  ): Promise<{ officeId: string; officeName?: string } | null> {
    const path = "/internal/v1/gis/resolve";
    const payload = { latitude: lat, longitude: lng, departmentCode: deptCode };

    try {
      if (this.localUrl) {
        const resp = await fetch(`${this.localUrl}${path}`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Correlation-ID": correlationId },
          body: JSON.stringify(payload),
        });
        const json = (await resp.json()) as {
          success: boolean;
          data?: { responsibleOffice?: { officeId: string; officeName?: string } };
        };
        return json.data?.responsibleOffice || null;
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
      const resp = await this.lambda.send(
        new InvokeCommand({
          FunctionName: this.functionName,
          Payload: Buffer.from(JSON.stringify(apiGwEvent)),
        })
      );
      const parsed = JSON.parse(Buffer.from(resp.Payload || []).toString("utf8"));
      const body = typeof parsed.body === "string" ? JSON.parse(parsed.body) : parsed;
      return body.data?.responsibleOffice || null;
    } catch {
      return null;
    }
  }
}
