import base64
import os
from typing import List
import boto3
from app.dto.ai_perception_dto import (
    AiAnalyzeRequestDto,
    AiPerceptionResultDto,
    FallbackOfficeDto,
    FallbackOfficeReqDto,
    FrameHintRequestDto,
    FrameHintResultDto,
    VerifyFixRequestDto,
    VerifyFixResultDto,
    VerifyReopenRequestDto,
    VerifyReopenResultDto,
)
from app.repository.impl.dynamo_semantic_cache_repo import (
    DynamoSemanticCacheRepo,
    compute_average_phash,
)
from app.repository.interfaces.semantic_cache_interface import ISemanticCacheRepo
from app.service.helper.guardrails_helper import GuardrailsHelper, ensure_jpeg_bytes
from app.service.helper.msi_router_helper import MsiRouterHelper
from app.service.helper.timeline_predictor import predict_resolution_hours
from app.service.helper.verification_gate_helper import (
    decide_fix_gate3,
    decide_reopen_gate2,
    evaluate_fix_gate1,
    evaluate_reopen_gate1,
)
from app.service.interfaces.ai_gateway_interface import IAiGatewayService


class AiGatewayServiceImpl(IAiGatewayService):
    def __init__(
        self,
        s3_client=None,
        guardrails: GuardrailsHelper | None = None,
        cache_repo: ISemanticCacheRepo | None = None,
        router: MsiRouterHelper | None = None,
    ) -> None:
        region = os.getenv("AWS_REGION", "ap-south-1")
        self.s3 = s3_client if s3_client is not None else boto3.client("s3", region_name=region)
        self.guardrails = guardrails if guardrails is not None else GuardrailsHelper()
        self.cache_repo = cache_repo if cache_repo is not None else DynamoSemanticCacheRepo()
        self.router = router if router is not None else MsiRouterHelper()

    def _download_jpeg_frames(self, bucket: str, keys: List[str]) -> List[bytes]:
        frames: List[bytes] = []
        for k in keys[:5]:
            obj = self.s3.get_object(Bucket=bucket, Key=k)
            raw = obj["Body"].read()
            frames.append(ensure_jpeg_bytes(raw))
        return frames

    def analyze_civic_media(self, dto: AiAnalyzeRequestDto) -> AiPerceptionResultDto:
        if dto.inlineImageBase64:
            raw = base64.b64decode(dto.inlineImageBase64)
            jpeg_frames = [ensure_jpeg_bytes(raw)]
        else:
            if not dto.keyframeKeys:
                raise ValueError("No keyframeKeys provided for AI inspection.")
            jpeg_frames = self._download_jpeg_frames(dto.s3Bucket, dto.keyframeKeys)
        primary_jpeg = jpeg_frames[0]

        # Stage 1: Amazon Rekognition Guardrails (blocks NSFW & selfies/food/screens)
        detected_labels = self.guardrails.moderate_and_validate(primary_jpeg)

        # Stage 2: DynamoDB Perceptual Hash Cache (24h TTL)
        phash = compute_average_phash(primary_jpeg)
        cached = self.cache_repo.lookup_by_phash(phash)
        if cached and not dto.citizenDescription:
            return AiPerceptionResultDto(
                **cached,
                providerUsed="CACHE",
                cacheHit=True,
                detectedLabels=detected_labels,
            )

        # Stage 3: Bedrock -> Gemini Flash failover
        llm_res, provider = self.router.classify_with_failover(
            jpeg_frames=jpeg_frames,
            citizen_description=dto.citizenDescription or "",
            address=dto.reverseGeocodedAddress or "",
        )

        # Stage 4: Dynamic Complexity Timeline Predictor
        estimated_hours = predict_resolution_hours(
            llm_res.departmentCode, llm_res.severity, llm_res.visualScale
        )

        result_dict = {
            **llm_res.model_dump(),
            "aiEstimatedHours": estimated_hours,
        }
        self.cache_repo.put_cache_entry(phash, result_dict, ttl_seconds=86400)

        return AiPerceptionResultDto(
            **result_dict,
            providerUsed=provider,  # type: ignore[arg-type]
            cacheHit=False,
            detectedLabels=detected_labels,
        )

    def predict_fallback_office(self, dto: FallbackOfficeReqDto) -> FallbackOfficeDto:
        return self.router.infer_fallback_office(dto)

    def _resolve_jpeg(self, bucket: str, key: str | None, inline_b64: str | None, label: str) -> bytes:
        if inline_b64:
            return ensure_jpeg_bytes(base64.b64decode(inline_b64))
        if not key or not bucket:
            raise ValueError(f"Missing {label} S3 key or inlineImageBase64.")
        return self._download_jpeg_frames(bucket, [key])[0]

    def verify_fix_proof(self, dto: VerifyFixRequestDto) -> VerifyFixResultDto:
        before_jpeg = self._resolve_jpeg(
            dto.s3Bucket, dto.beforeImageKey, dto.beforeInlineBase64, "beforeImage"
        )
        after_jpeg = self._resolve_jpeg(
            dto.s3Bucket, dto.afterImageKey, dto.afterInlineBase64, "afterImage"
        )

        before_phash = compute_average_phash(before_jpeg)
        after_phash = compute_average_phash(after_jpeg)

        # Gate 1: Deterministic Telemetry & Anti-Cheat
        gate1_ok, fail_reason, dist_m, phash_dist, clarity = evaluate_fix_gate1(
            dto, before_phash, after_phash, after_jpeg
        )
        if not gate1_ok:
            return VerifyFixResultDto(
                decision="REJECTED_RETRY",
                gate1Passed=False,
                gate1FailureReason=fail_reason,
                distanceMeters=dist_m,
                pHashDistance=phash_dist,
                clarityScore=clarity,
                reasoning=fail_reason or "Failed Gate 1 telemetry checks.",
                providerUsed=None,
            )

        # Gate 2: Multimodal AI Visual Comparison
        vision, provider = self.router.compare_before_after(
            before_jpeg=before_jpeg,
            after_jpeg=after_jpeg,
            issue_category=dto.issueCategory,
        )

        # Gate 3: Deterministic Confidence Policy Decision
        decision = decide_fix_gate3(dto, dist_m, vision)
        return VerifyFixResultDto(
            decision=decision,
            gate1Passed=True,
            gate1FailureReason=None,
            distanceMeters=dist_m,
            pHashDistance=phash_dist,
            clarityScore=clarity,
            sceneMatchScore=vision.sceneMatchScore,
            fixConfidenceScore=vision.fixConfidenceScore,
            categoryVisibility=vision.categoryVisibility,
            reasoning=vision.reasoning,
            providerUsed=provider,  # type: ignore[arg-type]
        )

    def verify_reopen_proof(self, dto: VerifyReopenRequestDto) -> VerifyReopenResultDto:
        before_jpeg = self._resolve_jpeg(
            dto.s3Bucket, dto.beforeImageKey, dto.beforeInlineBase64, "beforeImage"
        )
        reopen_jpeg = self._resolve_jpeg(
            dto.s3Bucket, dto.reopenImageKey, dto.reopenInlineBase64, "reopenImage"
        )
        after_jpeg = None
        if dto.afterInlineBase64 or (dto.afterImageKey and dto.s3Bucket):
            after_jpeg = self._resolve_jpeg(
                dto.s3Bucket, dto.afterImageKey, dto.afterInlineBase64, "afterImage"
            )

        old_phashes = [compute_average_phash(before_jpeg)]
        if after_jpeg is not None:
            old_phashes.append(compute_average_phash(after_jpeg))
        reopen_phash = compute_average_phash(reopen_jpeg)

        # Reopen Gate 1: Telemetry & Anti-Cheat
        gate1_ok, fail_reason, dist_m, phash_dist, clarity = evaluate_reopen_gate1(
            dto, old_phashes, reopen_phash, reopen_jpeg
        )
        if not gate1_ok:
            return VerifyReopenResultDto(
                decision="REJECTED_KEEP_CLOSED",
                reopenGate1Passed=False,
                gate1FailureReason=fail_reason,
                distanceMeters=dist_m,
                pHashDistance=phash_dist,
                clarityScore=clarity,
                reasoning=fail_reason or "Failed Reopen Gate 1 telemetry checks.",
                providerUsed=None,
            )

        # Reopen Gate 2: AI Landmark + Defect-Still-Visible Check
        vision, provider = self.router.compare_reopen_evidence(
            before_jpeg=before_jpeg,
            reopen_jpeg=reopen_jpeg,
            issue_category=dto.issueCategory,
            after_jpeg=after_jpeg,
        )
        decision = decide_reopen_gate2(vision)
        return VerifyReopenResultDto(
            decision=decision,
            reopenGate1Passed=True,
            gate1FailureReason=None,
            distanceMeters=dist_m,
            pHashDistance=phash_dist,
            clarityScore=clarity,
            sceneMatchScore=vision.sceneMatchScore,
            defectStillVisibleScore=vision.defectStillVisibleScore,
            reasoning=vision.reasoning,
            providerUsed=provider,  # type: ignore[arg-type]
        )

    def analyze_live_frame_hint(self, dto: FrameHintRequestDto) -> FrameHintResultDto:
        before_jpeg = self._resolve_jpeg(
            dto.s3Bucket, dto.beforeImageKey, dto.beforeInlineBase64, "beforeImage"
        )
        live_jpeg = ensure_jpeg_bytes(base64.b64decode(dto.liveFrameBase64))
        vision, provider = self.router.check_live_frame_alignment(
            before_jpeg=before_jpeg,
            live_jpeg=live_jpeg,
            issue_category=dto.issueCategory,
            mode=dto.mode,
        )
        return FrameHintResultDto(
            landmarksAligned=vision.landmarksAligned,
            alignmentScore=vision.alignmentScore,
            guidanceText=vision.guidanceText,
            providerUsed=provider,  # type: ignore[arg-type]
        )
