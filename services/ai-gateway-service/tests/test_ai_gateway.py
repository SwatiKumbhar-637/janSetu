import io
import json
import sys
import time
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient
from PIL import Image

SERVICE_ROOT = Path(__file__).resolve().parents[1]
if str(SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(SERVICE_ROOT))

import app.controller.ai_controller as ai_controller  # noqa: E402
from app.dto.ai_perception_dto import (  # noqa: E402
    AiAnalyzeRequestDto,
    FallbackOfficeReqDto,
)
from app.main import app, lambda_handler  # noqa: E402
from app.repository.impl.dynamo_semantic_cache_repo import (  # noqa: E402
    DynamoSemanticCacheRepo,
    compute_average_phash,
)
from app.service.helper.guardrails_helper import (  # noqa: E402
    GuardrailRejectionError,
    GuardrailsHelper,
    ensure_jpeg_bytes,
)
from app.service.helper.msi_router_helper import MsiRouterHelper  # noqa: E402
from app.service.helper.timeline_predictor import predict_resolution_hours  # noqa: E402
from app.service.impl.ai_gateway_impl import AiGatewayServiceImpl  # noqa: E402


def _make_image_bytes(fmt: str = "PNG", color: tuple = (120, 130, 140)) -> bytes:
    img = Image.new("RGB", (64, 64), color=color)
    buf = io.BytesIO()
    img.save(buf, format=fmt)
    return buf.getvalue()


def _valid_llm_json(dept: str = "RD", severity: str = "HIGH", scale: str = "MEDIUM") -> str:
    return json.dumps(
        {
            "departmentCode": dept,
            "departmentName": "Roads & Bridges Department",
            "subcategory": "Deep Pothole",
            "infrastructureAssetHint": "MUNICIPAL_STREET",
            "predictedOfficeType": "Municipal Ward Office",
            "aiRoutingReasoning": "Visible asphalt crater on urban road.",
            "severity": severity,
            "visualScale": scale,
            "confidence": 0.92,
        }
    )


def test_health_and_mangum_handler():
    assert lambda_handler is not None
    client = TestClient(app)
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok", "service": "ai-gateway-service"}


def test_ensure_jpeg_bytes_and_corrupt_rejection():
    webp_bytes = _make_image_bytes("WEBP")
    jpeg_bytes = ensure_jpeg_bytes(webp_bytes)
    with Image.open(io.BytesIO(jpeg_bytes)) as img:
        assert img.format == "JPEG"

    with pytest.raises(GuardrailRejectionError) as exc_info:
        ensure_jpeg_bytes(b"not-an-image")
    assert exc_info.value.code == "VALIDATION_ERROR"


def test_phash_and_dynamo_semantic_cache_repo():
    jpg = ensure_jpeg_bytes(_make_image_bytes("JPEG", (20, 40, 60)))
    phash = compute_average_phash(jpg)
    assert len(phash) == 16

    mock_table = MagicMock()
    repo = DynamoSemanticCacheRepo(table=mock_table)

    entry = {"departmentCode": "RD", "confidence": 0.91234, "aiEstimatedHours": 48}
    repo.put_cache_entry(phash, entry, ttl_seconds=3600)
    put_item = mock_table.put_item.call_args.kwargs["Item"]
    assert put_item["PK"] == f"CACHE#PHASH#{phash}"
    assert put_item["SK"] == "CACHE"

    # Valid cache hit
    mock_table.get_item.return_value = {
        "Item": {"cachedResult": put_item["cachedResult"], "expiresAt": int(time.time()) + 600}
    }
    hit = repo.lookup_by_phash(phash)
    assert hit is not None
    assert hit["departmentCode"] == "RD"
    assert isinstance(hit["confidence"], float)

    # Expired TTL miss
    mock_table.get_item.return_value = {
        "Item": {"cachedResult": put_item["cachedResult"], "expiresAt": int(time.time()) - 10}
    }
    assert repo.lookup_by_phash(phash) is None


def test_guardrails_moderation_and_civic_filtering():
    rek = MagicMock()
    helper = GuardrailsHelper(rekognition_client=rek)

    # 1. Moderation label blocks image
    rek.detect_moderation_labels.return_value = {"ModerationLabels": [{"Name": "Explicit"}]}
    with pytest.raises(GuardrailRejectionError) as exc:
        helper.moderate_and_validate(b"jpg")
    assert exc.value.code == "NON_CIVIC_IMAGE_REJECTED"

    # 2. Non-civic label (Coffee Cup / Mug) without civic label blocks image
    rek.detect_moderation_labels.return_value = {"ModerationLabels": []}
    rek.detect_labels.return_value = {"Labels": [{"Name": "Coffee Cup"}, {"Name": "Mug"}]}
    with pytest.raises(GuardrailRejectionError) as exc2:
        helper.moderate_and_validate(b"jpg")
    assert exc2.value.code == "NON_CIVIC_IMAGE_REJECTED"

    # 3. Valid civic outdoor labels pass
    rek.detect_labels.return_value = {"Labels": [{"Name": "Road"}, {"Name": "Pothole"}]}
    labels = helper.moderate_and_validate(b"jpg")
    assert labels == ["Road", "Pothole"]


def test_timeline_predictor():
    assert predict_resolution_hours("RD", "HIGH", "MEDIUM") == 48
    assert predict_resolution_hours("EL", "CRITICAL", "SMALL") == 2  # clamped min 2
    assert predict_resolution_hours("EN", "LOW", "LARGE_INFRA") == 480  # clamped max 480


def test_msi_router_bedrock_primary_and_gemini_failover():
    bedrock = MagicMock()
    gemini = MagicMock()
    router = MsiRouterHelper(bedrock_client=bedrock, gemini_client=gemini)

    # 1. Bedrock primary success (with markdown fences stripped)
    bedrock.converse.return_value = {
        "output": {"message": {"content": [{"text": f"```json\n{_valid_llm_json()}\n```"}]}}
    }
    res, provider = router.classify_with_failover([b"frame1", b"frame2"])
    assert provider == "BEDROCK_HAIKU"
    assert res.departmentCode == "RD"

    # 2. Bedrock fails -> Gemini failover
    bedrock.converse.side_effect = RuntimeError("ThrottlingException")
    gemini.models.generate_content.return_value = SimpleNamespace(text=_valid_llm_json(dept="WS", severity="CRITICAL"))
    res2, provider2 = router.classify_with_failover([b"frame1"])
    assert provider2 == "GEMINI_FLASH"
    assert res2.departmentCode == "WS"

    # 3. Both fail -> AI_PROVIDER_UNAVAILABLE
    router_no_gem = MsiRouterHelper(bedrock_client=bedrock, gemini_client=None)
    with pytest.raises(RuntimeError, match="AI_PROVIDER_UNAVAILABLE"):
        router_no_gem.classify_with_failover([b"frame1"])


def test_fallback_office_verified_and_manual_review():
    bedrock = MagicMock()
    bedrock.converse.side_effect = RuntimeError("Bedrock unavailable")
    router = MsiRouterHelper(bedrock_client=bedrock, gemini_client=None)

    # 1. Verified office_directory.json match
    verified_req = FallbackOfficeReqDto(
        latitude=19.1198,
        longitude=72.8465,
        reverseGeocodedAddress="Andheri West, Ward K-West, Mumbai",
        departmentCode="RD",
    )
    verified_res = router.infer_fallback_office(verified_req)
    assert verified_res.territoryMatched is True
    assert verified_res.officeId == "MUM_KW"
    assert verified_res.manualReviewRequired is False

    # 2. Unverified location with no AI provider -> flagged for manual review, never invented
    unknown_req = FallbackOfficeReqDto(
        latitude=21.1458,
        longitude=79.0882,
        reverseGeocodedAddress="Sitabuldi Main Road, Nagpur",
        departmentCode="RD",
    )
    manual_res = router.infer_fallback_office(unknown_req)
    assert manual_res.territoryMatched is False
    assert manual_res.officeId == "UNVERIFIED_MANUAL_REVIEW"
    assert manual_res.manualReviewRequired is True

    # 3. AI fallback strips OFFICE# prefix and flags manualReviewRequired=True
    bedrock.converse.side_effect = None
    bedrock.converse.return_value = {
        "output": {
            "message": {
                "content": [
                    {
                        "text": json.dumps(
                            {
                                "hierarchyType": "URBAN",
                                "stateCode": "MH",
                                "districtCode": "NGP",
                                "districtName": "Nagpur",
                                "officeId": "OFFICE#NGP_Z1",
                                "officeCode": "Z1",
                                "officeName": "Nagpur Municipal Corporation Zone 1",
                                "departmentName": "Roads Department",
                            }
                        )
                    }
                ]
            }
        }
    }
    ai_res = router.infer_fallback_office(unknown_req)
    assert ai_res.officeId == "NGP_Z1"
    assert not ai_res.officeId.startswith("OFFICE#")
    assert ai_res.manualReviewRequired is True


def test_ai_gateway_service_and_controller_envelopes(monkeypatch):
    jpg = ensure_jpeg_bytes(_make_image_bytes("JPEG", (90, 90, 90)))
    s3 = MagicMock()
    s3.get_object.side_effect = lambda **kwargs: {"Body": io.BytesIO(jpg)}

    guardrails = MagicMock()
    guardrails.moderate_and_validate.return_value = ["Road", "Pothole"]

    cache_repo = MagicMock()
    cache_repo.lookup_by_phash.return_value = None

    bedrock = MagicMock()
    bedrock.converse.return_value = {
        "output": {"message": {"content": [{"text": _valid_llm_json()}]}}
    }
    router = MsiRouterHelper(bedrock_client=bedrock, gemini_client=None)

    service = AiGatewayServiceImpl(s3_client=s3, guardrails=guardrails, cache_repo=cache_repo, router=router)
    monkeypatch.setattr(ai_controller, "get_ai_service", lambda: service)

    client = TestClient(app)

    # 1. First call -> cache miss, BEDROCK_HAIKU, writes to cache
    payload = {
        "mediaTrackingId": "med_trk_unit_1",
        "mediaType": "VIDEO",
        "s3Bucket": "jansetu-media-processed-test",
        "keyframeKeys": ["keyframes/med_trk_unit_1/kf_1.jpg", "keyframes/med_trk_unit_1/kf_2.jpg"],
    }
    r1 = client.post("/internal/v1/ai/analyze", json=payload, headers={"x-correlation-id": "corr-ai-1"})
    assert r1.status_code == 200
    body1 = r1.json()
    assert body1["success"] is True
    assert body1["data"]["providerUsed"] == "BEDROCK_HAIKU"
    assert body1["data"]["cacheHit"] is False
    assert body1["data"]["aiEstimatedHours"] == 48
    assert body1["metadata"]["correlationId"] == "corr-ai-1"
    cache_repo.put_cache_entry.assert_called_once()

    # 2. Second call -> cache hit
    cached_entry = {**json.loads(_valid_llm_json()), "aiEstimatedHours": 48}
    cache_repo.lookup_by_phash.return_value = cached_entry
    r2 = client.post("/internal/v1/ai/analyze", json=payload)
    assert r2.status_code == 200
    assert r2.json()["data"]["providerUsed"] == "CACHE"
    assert r2.json()["data"]["cacheHit"] is True

    # 3. Guardrail rejection -> 400 NON_CIVIC_IMAGE_REJECTED
    guardrails.moderate_and_validate.side_effect = GuardrailRejectionError(
        "NON_CIVIC_IMAGE_REJECTED", "Not a civic issue"
    )
    r3 = client.post("/internal/v1/ai/analyze", json=payload)
    assert r3.status_code == 400
    assert r3.json()["error"]["errorCode"] == "NON_CIVIC_IMAGE_REJECTED"

    # 3b. Vision LLM rejection (even if Rekognition passes/falls back) -> 400 NON_CIVIC_IMAGE_REJECTED
    from app.dto.ai_perception_dto import LlmClassificationSchema

    cache_repo.lookup_by_phash.return_value = None
    guardrails.moderate_and_validate.side_effect = None
    guardrails.moderate_and_validate.return_value = ["Outdoors", "Civic"]
    monkeypatch.setattr(
        router,
        "classify_with_failover",
        lambda **_kw: (
            LlmClassificationSchema.model_validate_json(
                json.dumps(
                    {
                        "isCivicIssue": False,
                        "rejectionReason": "Selfie or portrait detected — capture the outdoor civic defect.",
                        "departmentCode": "EN",
                        "departmentName": "Encroachment & Safety",
                        "subcategory": "Selfie or Portrait Error",
                        "infrastructureAssetHint": "PUBLIC_ENCROACHMENT",
                        "predictedOfficeType": "Municipal Ward Office",
                        "aiRoutingReasoning": "Person selfie detected.",
                        "severity": "LOW",
                        "visualScale": "SMALL",
                        "confidence": 0.95,
                    }
                )
            ),
            "GEMINI_FLASH",
        ),
    )
    r3b = client.post("/internal/v1/ai/analyze", json=payload)
    assert r3b.status_code == 400
    assert r3b.json()["error"]["errorCode"] == "NON_CIVIC_IMAGE_REJECTED"

    # 3c. Fast /v1/ai/civic-check returns isCivicIssue=False cleanly without heavy dept routing
    import base64
    from app.dto.ai_perception_dto import CivicCheckVisionSchema

    monkeypatch.setattr(
        router,
        "quick_civic_check",
        lambda _jpeg: (
            CivicCheckVisionSchema(
                isCivicIssue=False,
                reason="Selfie or portrait detected — point camera at road defect.",
                detectedLabel="Selfie",
            ),
            "GEMINI_FLASH",
        ),
    )
    r3c = client.post(
        "/v1/ai/civic-check",
        json={"imageBase64": base64.b64encode(jpg).decode("ascii")},
    )
    assert r3c.status_code == 200
    assert r3c.json()["data"]["isCivicIssue"] is False

    # 4. Fallback office endpoint -> 200
    r4 = client.post(
        "/internal/v1/ai/fallback-office",
        json={
            "latitude": 19.1198,
            "longitude": 72.8465,
            "reverseGeocodedAddress": "Ward K-West, Andheri West",
            "departmentCode": "RD",
        },
    )
    assert r4.status_code == 200
    assert r4.json()["data"]["officeId"] == "MUM_KW"


def _make_textured_image_b64(seed: int = 1) -> str:
    import base64
    from PIL import ImageDraw

    img = Image.new("RGB", (160, 120), color=(90, 95, 100))
    draw = ImageDraw.Draw(img)
    for i in range(0, 160, 12):
        color = (220, 220, 220) if (i + seed * 7) % 24 == 0 else (25, 30, 35)
        draw.rectangle([i, (i * seed) % 80, i + 8, ((i * seed) % 80) + 28], fill=color)
    buf = io.BytesIO()
    img.save(buf, format="JPEG")
    return base64.b64encode(buf.getvalue()).decode("ascii")


def test_verify_fix_gate1_and_3_tier_decisions(monkeypatch):
    import base64

    before_b64 = _make_textured_image_b64(seed=1)
    # Use a distinct checkerboard/vertical pattern for after image so pHash differs >= 4 bits
    from PIL import ImageDraw
    after_img = Image.new("RGB", (160, 120), color=(210, 215, 220))
    draw = ImageDraw.Draw(after_img)
    for y in range(0, 120, 20):
        draw.rectangle([0, y, 160, y + 8], fill=(30, 35, 40))
    buf = io.BytesIO()
    after_img.save(buf, format="JPEG")
    after_b64 = base64.b64encode(buf.getvalue()).decode("ascii")

    mock_router = MagicMock()
    svc = AiGatewayServiceImpl(
        s3_client=MagicMock(),
        guardrails=MagicMock(),
        cache_repo=MagicMock(),
        router=mock_router,
    )
    monkeypatch.setattr(ai_controller, "get_ai_service", lambda: svc)
    client = TestClient(app)

    base_payload = {
        "beforeInlineBase64": before_b64,
        "afterInlineBase64": after_b64,
        "beforeLat": 19.1198,
        "beforeLng": 72.8465,
        "afterLat": 19.11985,
        "afterLng": 72.84655,
        "gpsAccuracyMeters": 12.0,
        "captureMode": "ENVIRONMENT_CAMERA",
        "assignedAtEpoch": 1000,
        "capturedAtEpoch": 2000,
        "issueCategory": "Deep Pothole",
        "departmentCode": "RD",
        "isNightCapture": False,
    }

    # 1. Gate 1 reject: GPS > 30m
    far_payload = {**base_payload, "afterLat": 19.1205}
    r_far = client.post("/internal/v1/ai/verify-fix", json=far_payload)
    assert r_far.status_code == 200
    assert r_far.json()["data"]["gate1Passed"] is False
    assert r_far.json()["data"]["decision"] == "REJECTED_RETRY"
    mock_router.compare_before_after.assert_not_called()

    # 2. Gate 3 High confidence -> CLOSED_AI_VERIFIED
    from app.dto.ai_perception_dto import VerifyFixVisionSchema, VerifyReopenVisionSchema

    mock_router.compare_before_after.return_value = (
        VerifyFixVisionSchema(
            sceneMatchScore=92,
            fixConfidenceScore=89,
            categoryVisibility="VISUAL",
            reasoning="Same corner pole and freshly patched asphalt.",
        ),
        "GEMINI_FLASH",
    )
    r_high = client.post("/internal/v1/ai/verify-fix", json=base_payload)
    assert r_high.status_code == 200
    assert r_high.json()["data"]["gate1Passed"] is True
    assert r_high.json()["data"]["decision"] == "CLOSED_AI_VERIFIED"

    # 3. Gate 3 Underground -> PENDING_CITIZEN_VOTE
    mock_router.compare_before_after.return_value = (
        VerifyFixVisionSchema(
            sceneMatchScore=88,
            fixConfidenceScore=90,
            categoryVisibility="UNDERGROUND",
            reasoning="Subsurface drain repair requires community confirmation.",
        ),
        "GEMINI_FLASH",
    )
    r_med = client.post("/internal/v1/ai/verify-fix", json=base_payload)
    assert r_med.status_code == 200
    assert r_med.json()["data"]["decision"] == "PENDING_CITIZEN_VOTE"

    # 4. Gate 3 Low/Fake -> REJECTED_FAKE
    mock_router.compare_before_after.return_value = (
        VerifyFixVisionSchema(
            sceneMatchScore=35,
            fixConfidenceScore=40,
            categoryVisibility="VISUAL",
            reasoning="Landmarks do not match Before photo.",
        ),
        "GEMINI_FLASH",
    )
    r_fake = client.post("/internal/v1/ai/verify-fix", json=base_payload)
    assert r_fake.status_code == 200
    assert r_fake.json()["data"]["decision"] == "REJECTED_FAKE"

    # 5. Citizen Reopen Gate 2 -> REOPENED
    mock_router.compare_reopen_evidence.return_value = (
        VerifyReopenVisionSchema(
            sceneMatchScore=82,
            defectStillVisibleScore=85,
            reasoning="Same junction and pothole remains open.",
        ),
        "GEMINI_FLASH",
    )
    r_reopen = client.post(
        "/internal/v1/ai/verify-reopen",
        json={
            "beforeInlineBase64": before_b64,
            "reopenInlineBase64": after_b64,
            "beforeLat": 19.1198,
            "beforeLng": 72.8465,
            "reopenLat": 19.11984,
            "reopenLng": 72.84654,
            "captureMode": "ENVIRONMENT_CAMERA",
            "closedAtEpoch": 3000,
            "capturedAtEpoch": 4000,
            "issueCategory": "Deep Pothole",
        },
    )
    assert r_reopen.status_code == 200
    assert r_reopen.json()["data"]["reopenGate1Passed"] is True
    assert r_reopen.json()["data"]["decision"] == "REOPENED"

    # 6. Live frame-hint for continuous area alignment
    from app.dto.ai_perception_dto import FrameHintVisionSchema

    mock_router.check_live_frame_alignment.return_value = (
        FrameHintVisionSchema(
            landmarksAligned=True,
            alignmentScore=88,
            guidanceText="Landmarks aligned — ready to capture",
        ),
        "GEMINI_FLASH",
    )
    r_hint = client.post(
        "/v1/ai/frame-hint",
        json={
            "liveFrameBase64": after_b64,
            "beforeInlineBase64": before_b64,
            "issueCategory": "Deep Pothole",
            "mode": "REOPEN",
        },
    )
    assert r_hint.status_code == 200
    assert r_hint.json()["data"]["landmarksAligned"] is True
    assert r_hint.json()["data"]["alignmentScore"] == 88

    # 7. 30m visual duplicate comparison
    from app.dto.ai_perception_dto import CompareDuplicateVisionSchema

    mock_router.compare_duplicate_candidates.return_value = (
        CompareDuplicateVisionSchema(
            isSameIssue=True,
            matchedIssueId="RD-SAN-0142",
            similarityScore=93,
            reasoning="Both photos show the exact same pothole next to the bus shelter.",
        ),
        "GEMINI_FLASH",
    )
    r_dup = client.post(
        "/internal/v1/ai/compare-duplicate",
        json={
            "newInlineBase64": before_b64,
            "newSubcategory": "Deep Pothole",
            "candidates": [
                {
                    "semanticIssueId": "RD-SAN-0142",
                    "subcategory": "Deep Pothole",
                    "reportedAddress": "Budhagaon Bus Stand",
                    "distanceMeters": 12.0,
                    "inlineBase64": after_b64,
                }
            ],
        },
    )
    assert r_dup.status_code == 200
    assert r_dup.json()["data"]["isSameIssue"] is True
    assert r_dup.json()["data"]["matchedIssueId"] == "RD-SAN-0142"

    # 8. Live frame-hint works when frontend passes presigned S3 beforeImage URL & omits s3Bucket
    class FakeS3Body:
        def __init__(self, payload: bytes):
            self._payload = payload

        def read(self) -> bytes:
            return self._payload

    class FakeS3Client:
        def get_object(self, Bucket: str, Key: str):
            assert Bucket == "jansetu-media-processed-test"
            assert Key == "processed/RD-SAN-0142/before.jpg"
            return {"Body": FakeS3Body(base64.b64decode(before_b64))}

    monkeypatch.setattr(svc, "s3", FakeS3Client())
    r_hint_url = client.post(
        "/v1/ai/frame-hint",
        json={
            "liveFrameBase64": after_b64,
            "beforeImageKey": "https://jansetu-media-processed-test.s3.ap-south-1.amazonaws.com/processed/RD-SAN-0142/before.jpg?X-Amz-Signature=dummy",
            "issueCategory": "Deep Pothole",
            "mode": "REOPEN",
        },
    )
    assert r_hint_url.status_code == 200
    assert r_hint_url.json()["data"]["landmarksAligned"] is True
