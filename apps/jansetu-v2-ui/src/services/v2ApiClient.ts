/// <reference types="vite/client" />

export interface ApiEnvelope<T> {
  success: boolean;
  statusCode: number;
  message: string;
  data: T | null;
  error: {
    errorCode: string;
    details: string;
    fieldErrors?: Array<{ field: string; message: string }>;
  } | null;
}

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL ||
  "";

export function getAuthToken(): string {
  return localStorage.getItem("jansetu_v2_token") || "";
}

export function setAuthToken(token: string) {
  localStorage.setItem("jansetu_v2_token", token);
}

export async function v2Request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const correlationId =
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `corr_${Date.now()}`;

  const token = getAuthToken();
  const devOfficeId = localStorage.getItem("jansetu_dev_office_id") || "";
  const devEmployeeId = localStorage.getItem("jansetu_dev_employee_id") || "";
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Correlation-ID": correlationId,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(devOfficeId ? { "X-Dev-Office-Id": devOfficeId } : {}),
    ...(devEmployeeId ? { "X-Dev-Employee-Id": devEmployeeId } : {}),
    ...((options.headers as Record<string, string>) || {}),
  };

  const resp = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  const json = (await resp.json()) as ApiEnvelope<T>;
  if (!resp.ok || !json.success) {
    throw new Error(json.error?.details || json.message || `Request failed (${resp.status})`);
  }
  return json.data as T;
}

export function isApiConfigured(): boolean {
  return Boolean(API_BASE_URL);
}
