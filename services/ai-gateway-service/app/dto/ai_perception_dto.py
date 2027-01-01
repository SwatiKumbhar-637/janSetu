from typing import List, Literal, Optional
from pydantic import BaseModel, Field

DeptCode = Literal["RD", "WS", "DS", "EL", "SW", "EN"]
SeverityType = Literal["CRITICAL", "HIGH", "MEDIUM", "LOW"]
ScaleType = Literal["SMALL", "MEDIUM", "LARGE_INFRA"]


class AiAnalyzeRequestDto(BaseModel):
    mediaTrackingId: str
    mediaType: Literal["IMAGE", "VIDEO"] = "IMAGE"
    s3Bucket: str
    keyframeKeys: List[str] = Field(min_length=1)
    citizenDescription: Optional[str] = None
    reverseGeocodedAddress: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    inlineImageBase64: Optional[str] = None


class LlmClassificationSchema(BaseModel):
    isCivicIssue: bool = True
    rejectionReason: Optional[str] = None
    departmentCode: DeptCode
    departmentName: str
    subcategory: str
    infrastructureAssetHint: str = Field(
        description=(
            "One of: MUNICIPAL_STREET, NATIONAL_HIGHWAY, STATE_HIGHWAY, RURAL_VILLAGE_ROAD, "
            "DISCOM_HT_GRID, MUNICIPAL_STREETLIGHT, MUNICIPAL_WATER_MAIN, RURAL_WATER_SCHEME, "
            "SEWER_MANHOLE, SOLID_WASTE_DUMP, PUBLIC_ENCROACHMENT"
        )
    )
    predictedOfficeType: str
    aiRoutingReasoning: str
    severity: SeverityType
    visualScale: ScaleType
    confidence: float = Field(ge=0.0, le=1.0)


class AiPerceptionResultDto(LlmClassificationSchema):
    aiEstimatedHours: int
    providerUsed: Literal["BEDROCK_HAIKU", "GEMINI_FLASH", "CACHE"]
    cacheHit: bool
    detectedLabels: List[str] = []


class FallbackOfficeReqDto(BaseModel):
    latitude: float = Field(ge=-90.0, le=90.0)
    longitude: float = Field(ge=-180.0, le=180.0)
    reverseGeocodedAddress: Optional[str] = None
    departmentCode: DeptCode
    departmentName: Optional[str] = None
    infrastructureAssetHint: str = "MUNICIPAL_STREET"
    predictedOfficeType: str = "Municipal Ward Office"


class FallbackOfficeDto(BaseModel):
    territoryMatched: bool = False
    resolutionSource: Literal["AI_GEO_FALLBACK"] = "AI_GEO_FALLBACK"
    hierarchyType: Literal["URBAN", "RURAL"]
    stateCode: str
    districtCode: str
    districtName: str
    officeId: str
    officeCode: str
    officeName: str
    departmentCode: DeptCode
    departmentName: str
    manualReviewRequired: bool = False
    uncertaintyReason: Optional[str] = None


VerifyFixDecision = Literal[
    "CLOSED_AI_VERIFIED",
    "PENDING_CITIZEN_VOTE",
    "REJECTED_RETRY",
    "REJECTED_FAKE",
]


class VerifyFixRequestDto(BaseModel):
    s3Bucket: str = ""
    beforeImageKey: Optional[str] = None
    afterImageKey: Optional[str] = None
    beforeInlineBase64: Optional[str] = None
    afterInlineBase64: Optional[str] = None
    beforeLat: float = Field(ge=-90.0, le=90.0)
    beforeLng: float = Field(ge=-180.0, le=180.0)
    afterLat: float = Field(ge=-90.0, le=90.0)
    afterLng: float = Field(ge=-180.0, le=180.0)
    gpsAccuracyMeters: float = Field(ge=0.0)
    captureMode: str = "ENVIRONMENT_CAMERA"
    assignedAtEpoch: int
    capturedAtEpoch: int
    issueCategory: str
    departmentCode: DeptCode = "RD"
    isNightCapture: bool = False


class VerifyFixVisionSchema(BaseModel):
    sceneMatchScore: int = Field(ge=0, le=100)
    fixConfidenceScore: int = Field(ge=0, le=100)
    categoryVisibility: Literal["VISUAL", "UNDERGROUND"]
    reasoning: str


class VerifyFixResultDto(BaseModel):
    decision: VerifyFixDecision
    gate1Passed: bool
    gate1FailureReason: Optional[str] = None
    distanceMeters: float
    pHashDistance: int
    clarityScore: float
    sceneMatchScore: Optional[int] = None
    fixConfidenceScore: Optional[int] = None
    categoryVisibility: Optional[Literal["VISUAL", "UNDERGROUND"]] = None
    reasoning: str
    providerUsed: Optional[Literal["BEDROCK_HAIKU", "GEMINI_FLASH"]] = None


VerifyReopenDecision = Literal["REOPENED", "REJECTED_KEEP_CLOSED"]


class VerifyReopenRequestDto(BaseModel):
    s3Bucket: str = ""
    beforeImageKey: Optional[str] = None
    reopenImageKey: Optional[str] = None
    beforeInlineBase64: Optional[str] = None
    reopenInlineBase64: Optional[str] = None
    afterImageKey: Optional[str] = None
    afterInlineBase64: Optional[str] = None
    beforeLat: float = Field(ge=-90.0, le=90.0)
    beforeLng: float = Field(ge=-180.0, le=180.0)
    reopenLat: float = Field(ge=-90.0, le=90.0)
    reopenLng: float = Field(ge=-180.0, le=180.0)
    captureMode: str = "ENVIRONMENT_CAMERA"
    closedAtEpoch: int
    capturedAtEpoch: int
    issueCategory: str


class VerifyReopenVisionSchema(BaseModel):
    sceneMatchScore: int = Field(ge=0, le=100)
    defectStillVisibleScore: int = Field(ge=0, le=100)
    reasoning: str


class VerifyReopenResultDto(BaseModel):
    decision: VerifyReopenDecision
    reopenGate1Passed: bool
    gate1FailureReason: Optional[str] = None
    distanceMeters: float
    pHashDistance: int
    clarityScore: float
    sceneMatchScore: Optional[int] = None
    defectStillVisibleScore: Optional[int] = None
    reasoning: str
    providerUsed: Optional[Literal["BEDROCK_HAIKU", "GEMINI_FLASH"]] = None


class FrameHintRequestDto(BaseModel):
    liveFrameBase64: str
    s3Bucket: str = ""
    beforeImageKey: Optional[str] = None
    beforeInlineBase64: Optional[str] = None
    issueCategory: str = "Civic Issue"
    mode: Literal["REOPEN", "RESOLUTION", "FLAG"] = "REOPEN"


class FrameHintVisionSchema(BaseModel):
    landmarksAligned: bool
    alignmentScore: int = Field(ge=0, le=100)
    guidanceText: str


class FrameHintResultDto(FrameHintVisionSchema):
    providerUsed: Literal["BEDROCK_HAIKU", "GEMINI_FLASH"]


class CivicCheckRequestDto(BaseModel):
    imageBase64: str
    mode: Literal["REPORT", "RESOLUTION"] = "REPORT"


class CivicCheckVisionSchema(BaseModel):
    isCivicIssue: bool
    reason: str
    detectedLabel: str = "Civic Issue"


class CivicCheckResultDto(CivicCheckVisionSchema):
    providerUsed: Literal["BEDROCK_HAIKU", "GEMINI_FLASH", "REKOGNITION"]


class DuplicateCandidateInputDto(BaseModel):
    semanticIssueId: str
    subcategory: str = ""
    reportedAddress: str = ""
    distanceMeters: float = 0.0
    s3Key: Optional[str] = None
    inlineBase64: Optional[str] = None


class CompareDuplicateRequestDto(BaseModel):
    s3Bucket: str = ""
    newImageKey: Optional[str] = None
    newInlineBase64: Optional[str] = None
    newSubcategory: str = ""
    candidates: List[DuplicateCandidateInputDto] = Field(min_length=1, max_length=3)


class CompareDuplicateVisionSchema(BaseModel):
    isSameIssue: bool
    matchedIssueId: Optional[str] = None
    similarityScore: int = Field(ge=0, le=100)
    reasoning: str


class CompareDuplicateResultDto(CompareDuplicateVisionSchema):
    providerUsed: Literal["BEDROCK_HAIKU", "GEMINI_FLASH"]
