import io
import math
from typing import Optional, Tuple
from PIL import Image, ImageFilter, ImageStat

from app.dto.ai_perception_dto import (
    VerifyFixDecision,
    VerifyFixRequestDto,
    VerifyFixVisionSchema,
    VerifyReopenDecision,
    VerifyReopenRequestDto,
    VerifyReopenVisionSchema,
)

MAX_GPS_DISTANCE_METERS = 30.0
HIGH_CONFIDENCE_GPS_METERS = 20.0
MAX_GPS_ACCURACY_METERS = 25.0
MIN_PHASH_HAMMING_DISTANCE = 4
MIN_CLARITY_STDDEV = 12.0


def haversine_meters(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Great-circle distance in meters between two WGS84 coordinates."""
    r = 6371000.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)
    a = (
        math.sin(d_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2.0) ** 2
    )
    return 2.0 * r * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))


def hamming_distance_hex(hex_a: str, hex_b: str) -> int:
    """Hamming distance between two 16-char perceptual hex hashes."""
    if len(hex_a) != len(hex_b):
        return 64
    xor_val = int(hex_a, 16) ^ int(hex_b, 16)
    return xor_val.bit_count()


def compute_clarity_score(jpeg_bytes: bytes) -> float:
    """Estimates edge sharpness via Pillow FIND_EDGES luminance standard deviation."""
    with Image.open(io.BytesIO(jpeg_bytes)) as img:
        gray = img.convert("L").resize((160, 120))
        edges = gray.filter(ImageFilter.FIND_EDGES)
        stat = ImageStat.Stat(edges)
        return round(float(stat.stddev[0]), 2)


def evaluate_fix_gate1(
    dto: VerifyFixRequestDto,
    before_phash: str,
    after_phash: str,
    after_jpeg: bytes,
) -> Tuple[bool, Optional[str], float, int, float]:
    """
    Deterministic Gate 1 (Telemetry & Anti-Cheat) for After-Proof uploads.
    Returns: (passed, failure_reason, distance_meters, phash_distance, clarity_score)
    """
    dist = round(
        haversine_meters(dto.beforeLat, dto.beforeLng, dto.afterLat, dto.afterLng), 2
    )
    phash_dist = hamming_distance_hex(before_phash, after_phash)
    clarity = compute_clarity_score(after_jpeg)

    if dto.captureMode != "ENVIRONMENT_CAMERA":
        return False, "Only live hardware camera captures are accepted.", dist, phash_dist, clarity
    if dto.capturedAtEpoch <= dto.assignedAtEpoch:
        return False, "After photo timestamp must be newer than assignment time.", dist, phash_dist, clarity
    if dist > MAX_GPS_DISTANCE_METERS:
        return (
            False,
            f"GPS distance {dist:.1f}m exceeds {int(MAX_GPS_DISTANCE_METERS)}m limit. Move closer to the site.",
            dist,
            phash_dist,
            clarity,
        )
    if dto.gpsAccuracyMeters > MAX_GPS_ACCURACY_METERS:
        return (
            False,
            f"GPS accuracy ±{dto.gpsAccuracyMeters:.0f}m exceeds ±{int(MAX_GPS_ACCURACY_METERS)}m limit.",
            dist,
            phash_dist,
            clarity,
        )
    if phash_dist < MIN_PHASH_HAMMING_DISTANCE:
        return (
            False,
            "After photo appears identical to the Before photo. Capture a fresh live photo.",
            dist,
            phash_dist,
            clarity,
        )
    if clarity < MIN_CLARITY_STDDEV:
        return (
            False,
            "Photo is blurry or unclear. Hold steady and retake a clear live photo.",
            dist,
            phash_dist,
            clarity,
        )
    return True, None, dist, phash_dist, clarity


def decide_fix_gate3(
    dto: VerifyFixRequestDto,
    distance_meters: float,
    vision: VerifyFixVisionSchema,
) -> VerifyFixDecision:
    """Deterministic Gate 3 policy router combining telemetry + AI vision scores."""
    if vision.sceneMatchScore < 50 or vision.fixConfidenceScore < 50:
        return "REJECTED_FAKE"

    if (
        distance_meters <= HIGH_CONFIDENCE_GPS_METERS
        and vision.sceneMatchScore >= 80
        and vision.fixConfidenceScore >= 85
        and vision.categoryVisibility == "VISUAL"
        and not dto.isNightCapture
    ):
        return "CLOSED_AI_VERIFIED"

    return "PENDING_CITIZEN_VOTE"


def evaluate_reopen_gate1(
    dto: VerifyReopenRequestDto,
    old_phashes: list[str],
    reopen_phash: str,
    reopen_jpeg: bytes,
) -> Tuple[bool, Optional[str], float, int, float]:
    """
    Deterministic Reopen Gate 1 (Telemetry & Anti-Cheat) for Citizen Reopen uploads.
    """
    dist = round(
        haversine_meters(dto.beforeLat, dto.beforeLng, dto.reopenLat, dto.reopenLng), 2
    )
    min_phash_dist = min(
        (hamming_distance_hex(old_h, reopen_phash) for old_h in old_phashes),
        default=64,
    )
    clarity = compute_clarity_score(reopen_jpeg)

    if dto.captureMode != "ENVIRONMENT_CAMERA":
        return False, "Only live camera captures are allowed to reopen an issue.", dist, min_phash_dist, clarity
    if dto.capturedAtEpoch <= dto.closedAtEpoch:
        return False, "Reopen photo must be captured after the issue was closed.", dist, min_phash_dist, clarity
    if dist > MAX_GPS_DISTANCE_METERS:
        return (
            False,
            f"GPS distance {dist:.1f}m exceeds {int(MAX_GPS_DISTANCE_METERS)}m limit.",
            dist,
            min_phash_dist,
            clarity,
        )
    if min_phash_dist < MIN_PHASH_HAMMING_DISTANCE:
        return (
            False,
            "Reopen photo matches an old photo. Capture a fresh live photo of the spot.",
            dist,
            min_phash_dist,
            clarity,
        )
    if clarity < MIN_CLARITY_STDDEV:
        return (
            False,
            "Reopen photo is too blurry. Capture a clear live photo.",
            dist,
            min_phash_dist,
            clarity,
        )
    return True, None, dist, min_phash_dist, clarity


def decide_reopen_gate2(vision: VerifyReopenVisionSchema) -> VerifyReopenDecision:
    """Deterministic Reopen Gate 2 threshold check: Same Landmarks >= 70% & Defect Still Visible >= 75%."""
    if vision.sceneMatchScore >= 70 and vision.defectStillVisibleScore >= 75:
        return "REOPENED"
    return "REJECTED_KEEP_CLOSED"
