import { v2Request } from "./v2ApiClient";

export interface JeSubmitProofPayload {
  afterMediaTrackingId?: string;
  afterImageKey?: string;
  afterInlineBase64?: string;
  lat: number;
  lng: number;
  gpsAccuracyMeters: number;
  captureMode: "ENVIRONMENT_CAMERA";
  capturedAtEpoch?: number;
  isNightCapture?: boolean;
  remarks?: string;
}

export interface JeSubmitProofRes {
  semanticIssueId: string;
  decision: "CLOSED_AI_VERIFIED" | "PENDING_CITIZEN_VOTE" | "REJECTED_RETRY" | "REJECTED_FAKE";
  gate1Passed: boolean;
  gate1FailureReason?: string | null;
  distanceMeters: number;
  pHashDistance: number;
  clarityScore: number;
  sceneMatchScore?: number | null;
  fixConfidenceScore?: number | null;
  categoryVisibility?: "VISUAL" | "UNDERGROUND" | null;
  reasoning: string;
  nextStatus: string;
}

export interface JeSpamAiComparison {
  sameLocation?: boolean;
  sceneMatchScore?: number;
  defectStillVisibleScore?: number;
  defectStillPresent?: boolean;
  isSpamConfirmed?: boolean;
  aiReasoning?: string;
}

export const jeApi = {
  listTasks: (filter?: string) =>
    v2Request<{ stats: { assigned: number; dueToday: number; aiClosed: number }; tasks: unknown[] }>(
      `/v1/je/tasks${filter ? `?filter=${encodeURIComponent(filter)}` : ""}`
    ),

  getTaskDetail: (semanticIssueId: string) =>
    v2Request<Record<string, unknown>>(`/v1/je/tasks/${encodeURIComponent(semanticIssueId)}`),

  selectTrack: (
    semanticIssueId: string,
    body: { track: "TRACK_A_ROUTINE" | "TRACK_B_DLP" | "TRACK_C_TENDER"; estimateAmount?: number; milestoneDays?: number }
  ) =>
    v2Request<{ semanticIssueId: string; executionTrack: string; status: string; slaDeadlineAt: string }>(
      `/v1/je/tasks/${encodeURIComponent(semanticIssueId)}/select-track`,
      { method: "POST", body: JSON.stringify(body) }
    ),

  redFlag: (
    semanticIssueId: string,
    body: {
      reasonCode: string;
      proofMediaTrackingId?: string;
      proofInlineBase64?: string;
      lat: number;
      lng: number;
      remarks: string;
    }
  ) =>
    v2Request<{
      semanticIssueId: string;
      status: string;
      distanceMeters?: number;
      aiComparison?: JeSpamAiComparison;
    }>(
      `/v1/je/tasks/${encodeURIComponent(semanticIssueId)}/red-flag`,
      { method: "POST", body: JSON.stringify(body) }
    ),

  postProgress: (semanticIssueId: string, body: { status: string; note: string }) =>
    v2Request<{ semanticIssueId: string; status: string; timestamp: string }>(
      `/v1/je/tasks/${encodeURIComponent(semanticIssueId)}/progress`,
      { method: "POST", body: JSON.stringify(body) }
    ),

  submitProof: (semanticIssueId: string, body: JeSubmitProofPayload) =>
    v2Request<JeSubmitProofRes>(
      `/v1/je/tasks/${encodeURIComponent(semanticIssueId)}/submit-proof`,
      { method: "POST", body: JSON.stringify(body) }
    ),

  recordLocation: (lat: number, lng: number, accuracy: number) =>
    v2Request<{ recordedAt: string }>("/v1/je/location", {
      method: "POST",
      body: JSON.stringify({ lat, lng, accuracy }),
    }),

  getProfile: () => v2Request<Record<string, unknown>>("/v1/je/profile"),

  getLiveFrameHint: (body: {
    liveFrameBase64: string;
    beforeImageKey?: string;
    issueCategory: string;
    mode: "RESOLUTION" | "REOPEN" | "FLAG";
  }) =>
    v2Request<{ landmarksAligned: boolean; alignmentScore: number; guidanceText: string }>(
      "/v1/ai/frame-hint",
      { method: "POST", body: JSON.stringify(body) }
    ),

  quickCivicCheck: (imageBase64: string, mode: "REPORT" | "RESOLUTION" = "REPORT") =>
    v2Request<{ isCivicIssue: boolean; detectedLabel: string; reason: string }>(
      "/v1/ai/civic-check",
      { method: "POST", body: JSON.stringify({ imageBase64, mode }) }
    ),
};
