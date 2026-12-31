import time
from fastapi import APIRouter, Request
from pydantic import BaseModel
from app.pojo.req.ai_analyze_req import (
    AiAnalyzeReq,
    AiCivicCheckReq,
    AiCompareDuplicateReq,
    AiFallbackOfficeReq,
    AiFrameHintReq,
    AiVerifyFixReq,
    AiVerifyReopenReq,
)
from app.service.helper.guardrails_helper import GuardrailRejectionError
from app.service.impl.ai_gateway_impl import AiGatewayServiceImpl
from app.service.interfaces.ai_gateway_interface import IAiGatewayService
from app.shared_contracts.envelope import fastapi_error_response, ok_envelope
from app.shared_contracts.error_codes import ErrorCodeEnum
from app.shared_contracts.logger import get_correlation_id, log_structured

router = APIRouter(prefix="/internal/v1/ai", tags=["ai-gateway"])
public_router = APIRouter(prefix="/v1/ai", tags=["ai-gateway-public"])
_ai_service: IAiGatewayService | None = None


def get_ai_service() -> IAiGatewayService:
    global _ai_service
    if _ai_service is None:
        _ai_service = AiGatewayServiceImpl()
    return _ai_service


@router.post("/analyze")
def analyze_media(req: AiAnalyzeReq, request: Request):
    started = int(time.time() * 1000)
    correlation_id = get_correlation_id(dict(request.headers))
    path = str(request.url.path)

    try:
        result = get_ai_service().analyze_civic_media(req)
        log_structured(
            correlation_id=correlation_id,
            service="ai-gateway-service",
            route=path,
            status=200,
            latency_ms=int(time.time() * 1000) - started,
            extra={"provider": result.providerUsed, "dept": result.departmentCode},
        )
        return ok_envelope(
            result.model_dump(),
            "AI civic analysis completed.",
            path,
            correlation_id,
            200,
        )
    except GuardrailRejectionError as g_err:
        log_structured(
            correlation_id=correlation_id,
            service="ai-gateway-service",
            route=path,
            status=400,
            latency_ms=int(time.time() * 1000) - started,
            extra={"errorCode": g_err.code},
        )
        return fastapi_error_response(
            g_err.code, g_err.message, g_err.message, path, correlation_id, 400
        )
    except ValueError as val_err:
        return fastapi_error_response(
            ErrorCodeEnum.VALIDATION_ERROR.value,
            "Invalid AI analysis request.",
            str(val_err),
            path,
            correlation_id,
            400,
        )
    except Exception as exc:
        err_msg = str(exc)
        status = 503 if ErrorCodeEnum.AI_PROVIDER_UNAVAILABLE.value in err_msg else 500
        code = (
            ErrorCodeEnum.AI_PROVIDER_UNAVAILABLE.value
            if status == 503
            else ErrorCodeEnum.INTERNAL_ERROR.value
        )
        log_structured(
            correlation_id=correlation_id,
            service="ai-gateway-service",
            route=path,
            status=status,
            latency_ms=int(time.time() * 1000) - started,
            extra={"errorCode": code},
        )
        return fastapi_error_response(code, "AI perception failed.", err_msg, path, correlation_id, status)


@router.post("/fallback-office")
def fallback_office(req: AiFallbackOfficeReq, request: Request):
    started = int(time.time() * 1000)
    correlation_id = get_correlation_id(dict(request.headers))
    path = str(request.url.path)

    try:
        result = get_ai_service().predict_fallback_office(req)
        log_structured(
            correlation_id=correlation_id,
            service="ai-gateway-service",
            route=path,
            status=200,
            latency_ms=int(time.time() * 1000) - started,
            extra={"manualReviewRequired": result.manualReviewRequired},
        )
        return ok_envelope(
            result.model_dump(),
            "AI geographic fallback office inferred.",
            path,
            correlation_id,
            200,
        )
    except Exception as exc:
        return fastapi_error_response(
            ErrorCodeEnum.INTERNAL_ERROR.value,
            "Fallback office prediction failed.",
            str(exc),
            path,
            correlation_id,
            500,
        )


@router.post("/verify-fix")
def verify_fix(req: AiVerifyFixReq, request: Request):
    started = int(time.time() * 1000)
    correlation_id = get_correlation_id(dict(request.headers))
    path = str(request.url.path)

    try:
        result = get_ai_service().verify_fix_proof(req)
        log_structured(
            correlation_id=correlation_id,
            service="ai-gateway-service",
            route=path,
            status=200,
            latency_ms=int(time.time() * 1000) - started,
            extra={"decision": result.decision, "gate1Passed": result.gate1Passed},
        )
        return ok_envelope(
            result.model_dump(),
            "3-gate fix verification completed.",
            path,
            correlation_id,
            200,
        )
    except ValueError as val_err:
        return fastapi_error_response(
            ErrorCodeEnum.VALIDATION_ERROR.value,
            "Invalid fix verification request.",
            str(val_err),
            path,
            correlation_id,
            400,
        )
    except Exception as exc:
        err_msg = str(exc)
        status = 503 if ErrorCodeEnum.AI_PROVIDER_UNAVAILABLE.value in err_msg else 500
        code = (
            ErrorCodeEnum.AI_PROVIDER_UNAVAILABLE.value
            if status == 503
            else ErrorCodeEnum.INTERNAL_ERROR.value
        )
        return fastapi_error_response(code, "Fix verification failed.", err_msg, path, correlation_id, status)


@router.post("/verify-reopen")
def verify_reopen(req: AiVerifyReopenReq, request: Request):
    started = int(time.time() * 1000)
    correlation_id = get_correlation_id(dict(request.headers))
    path = str(request.url.path)

    try:
        result = get_ai_service().verify_reopen_proof(req)
        log_structured(
            correlation_id=correlation_id,
            service="ai-gateway-service",
            route=path,
            status=200,
            latency_ms=int(time.time() * 1000) - started,
            extra={"decision": result.decision, "reopenGate1Passed": result.reopenGate1Passed},
        )
        return ok_envelope(
            result.model_dump(),
            "Citizen reopen verification completed.",
            path,
            correlation_id,
            200,
        )
    except ValueError as val_err:
        return fastapi_error_response(
            ErrorCodeEnum.VALIDATION_ERROR.value,
            "Invalid reopen verification request.",
            str(val_err),
            path,
            correlation_id,
            400,
        )
    except Exception as exc:
        err_msg = str(exc)
        status = 503 if ErrorCodeEnum.AI_PROVIDER_UNAVAILABLE.value in err_msg else 500
        code = (
            ErrorCodeEnum.AI_PROVIDER_UNAVAILABLE.value
            if status == 503
            else ErrorCodeEnum.INTERNAL_ERROR.value
        )
        return fastapi_error_response(code, "Reopen verification failed.", err_msg, path, correlation_id, status)


@router.post("/frame-hint")
@public_router.post("/frame-hint")
def live_frame_hint(req: AiFrameHintReq, request: Request):
    started = int(time.time() * 1000)
    correlation_id = get_correlation_id(dict(request.headers))
    path = str(request.url.path)

    try:
        result = get_ai_service().analyze_live_frame_hint(req)
        log_structured(
            correlation_id=correlation_id,
            service="ai-gateway-service",
            route=path,
            status=200,
            latency_ms=int(time.time() * 1000) - started,
            extra={"landmarksAligned": result.landmarksAligned, "mode": req.mode},
        )
        return ok_envelope(
            result.model_dump(),
            "Live frame alignment hint generated.",
            path,
            correlation_id,
            200,
        )
    except ValueError as val_err:
        return fastapi_error_response(
            ErrorCodeEnum.VALIDATION_ERROR.value,
            "Invalid frame-hint request.",
            str(val_err),
            path,
            correlation_id,
            400,
        )
    except Exception as exc:
        err_msg = str(exc)
        status = 503 if ErrorCodeEnum.AI_PROVIDER_UNAVAILABLE.value in err_msg else 500
        code = (
            ErrorCodeEnum.AI_PROVIDER_UNAVAILABLE.value
            if status == 503
            else ErrorCodeEnum.INTERNAL_ERROR.value
        )
        return fastapi_error_response(code, "Frame hint failed.", err_msg, path, correlation_id, status)


@router.post("/compare-duplicate")
def compare_duplicate(req: AiCompareDuplicateReq, request: Request):
    started = int(time.time() * 1000)
    correlation_id = get_correlation_id(dict(request.headers))
    path = str(request.url.path)

    try:
        result = get_ai_service().compare_duplicate_issues(req)
        log_structured(
            correlation_id=correlation_id,
            service="ai-gateway-service",
            route=path,
            status=200,
            latency_ms=int(time.time() * 1000) - started,
            extra={"isSameIssue": result.isSameIssue, "matchedIssueId": result.matchedIssueId},
        )
        return ok_envelope(
            result.model_dump(),
            "30m duplicate visual comparison completed.",
            path,
            correlation_id,
            200,
        )
    except ValueError as val_err:
        return fastapi_error_response(
            ErrorCodeEnum.VALIDATION_ERROR.value,
            "Invalid duplicate comparison request.",
            str(val_err),
            path,
            correlation_id,
            400,
        )
    except Exception as exc:
        err_msg = str(exc)
        status = 503 if ErrorCodeEnum.AI_PROVIDER_UNAVAILABLE.value in err_msg else 500
        code = (
            ErrorCodeEnum.AI_PROVIDER_UNAVAILABLE.value
            if status == 503
            else ErrorCodeEnum.INTERNAL_ERROR.value
        )
        return fastapi_error_response(code, "Duplicate comparison failed.", err_msg, path, correlation_id, status)


class AiVerifySpamReq(BaseModel):
    s3Bucket: str = ""
    beforeImageKey: str | None = None
    proofImageKey: str | None = None
    beforeInlineBase64: str | None = None
    proofInlineBase64: str | None = None
    issueCategory: str = "POTHOLE"
    reasonCode: str = "NO_DEFECT_FOUND"
    remarks: str = ""


@router.post("/verify-spam")
def verify_spam(req: AiVerifySpamReq, request: Request):
    started = int(time.time() * 1000)
    correlation_id = get_correlation_id(dict(request.headers))
    path = str(request.url.path)
    try:
        result = get_ai_service().verify_spam_proof(
            s3_bucket=req.s3Bucket,
            before_image_key=req.beforeImageKey,
            proof_image_key=req.proofImageKey,
            before_inline_base64=req.beforeInlineBase64,
            proof_inline_base64=req.proofInlineBase64,
            issue_category=req.issueCategory,
            reason_code=req.reasonCode,
            remarks=req.remarks,
        )
        log_structured(
            correlation_id=correlation_id,
            service="ai-gateway-service",
            route=path,
            status=200,
            latency_ms=int(time.time() * 1000) - started,
            extra={"isSpamConfirmed": result.get("isSpamConfirmed")},
        )
        return ok_envelope(
            result,
            "AI spam verification completed.",
            path,
            correlation_id,
            200,
        )
    except Exception as exc:
        err_msg = str(exc)
        status = 503 if ErrorCodeEnum.AI_PROVIDER_UNAVAILABLE.value in err_msg else 500
        code = (
            ErrorCodeEnum.AI_PROVIDER_UNAVAILABLE.value
            if status == 503
            else ErrorCodeEnum.INTERNAL_ERROR.value
        )
        return fastapi_error_response(code, "Spam verification failed.", err_msg, path, correlation_id, status)


@router.post("/civic-check")
@public_router.post("/civic-check")
def quick_civic_check(req: AiCivicCheckReq, request: Request):
    started = int(time.time() * 1000)
    correlation_id = get_correlation_id(dict(request.headers))
    path = str(request.url.path)

    try:
        result = get_ai_service().quick_civic_check(req)
        log_structured(
            correlation_id=correlation_id,
            service="ai-gateway-service",
            route=path,
            status=200,
            latency_ms=int(time.time() * 1000) - started,
            extra={"isCivicIssue": result.isCivicIssue, "label": result.detectedLabel},
        )
        return ok_envelope(
            result.model_dump(),
            "Civic pre-check completed.",
            path,
            correlation_id,
            200,
        )
    except GuardrailRejectionError as rej:
        return fastapi_error_response(
            rej.code,
            rej.message,
            rej.message,
            path,
            correlation_id,
            400,
        )
    except Exception as exc:
        err_msg = str(exc)
        status = 503 if ErrorCodeEnum.AI_PROVIDER_UNAVAILABLE.value in err_msg else 500
        code = (
            ErrorCodeEnum.AI_PROVIDER_UNAVAILABLE.value
            if status == 503
            else ErrorCodeEnum.INTERNAL_ERROR.value
        )
        return fastapi_error_response(code, "Civic pre-check failed.", err_msg, path, correlation_id, status)
