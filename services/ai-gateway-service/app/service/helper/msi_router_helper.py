import json
import os
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
import boto3
from botocore.config import Config
from google import genai
from google.genai import types
from pydantic import BaseModel
from app.dto.ai_perception_dto import (
    CivicCheckVisionSchema,
    CompareDuplicateVisionSchema,
    FallbackOfficeDto,
    FallbackOfficeReqDto,
    FrameHintVisionSchema,
    LlmClassificationSchema,
    VerifyFixVisionSchema,
    VerifyReopenVisionSchema,
)

CLASSIFICATION_PROMPT = """You are JanSetu's Civic Infrastructure Triage AI in India.
Analyze the citizen camera frame(s) and optional context carefully.

CRITICAL FIRST CHECK — NON-CIVIC IMAGE GUARDRAIL:
Before picking any department, verify whether the image actually shows a real outdoor public civic infrastructure issue (road damage, water leak, drain/sewer, streetlight/pole, garbage dump, or footpath encroachment/rubble).
If the photo is a SELFIE, close-up face/portrait, indoor room/wall, food/drink, laptop/phone screen/screenshot, paper document, or unrelated object with NO visible civic defect:
- Set "isCivicIssue": false
- Set "rejectionReason" to a short user-facing reason (e.g. "Selfie or portrait detected — please point the camera at the outdoor civic issue.")
- Do NOT force it into a civic issue category.
If the photo clearly shows a real outdoor civic issue:
- Set "isCivicIssue": true
- Set "rejectionReason": null

Department Codes (pick exactly one):
- RD: Roads, potholes, road cave-ins, highways, culverts, bridges
- WS: Water supply leaks, burst pipelines, handpumps, contaminated water
- DS: Open manholes, blocked stormwater drains, sewer overflow
- EL: Broken streetlights, sparking transformers, fallen electric poles/wires
- SW: Garbage dumps, uncollected waste bins, dead animals
- EN: Illegal footpath/road encroachments, unsafe construction debris

Asset Hints (pick closest):
MUNICIPAL_STREET, NATIONAL_HIGHWAY, STATE_HIGHWAY, RURAL_VILLAGE_ROAD,
DISCOM_HT_GRID, MUNICIPAL_STREETLIGHT, MUNICIPAL_WATER_MAIN, RURAL_WATER_SCHEME,
SEWER_MANHOLE, SOLID_WASTE_DUMP, PUBLIC_ENCROACHMENT

Scale rules:
- SMALL: minor patch, single streetlight bulb, small bin
- MEDIUM: standard pothole, overflowing bin, pipe joint leak
- LARGE_INFRA: major road collapse/cave-in, culvert/bridge damage, high-tension feeder breakdown

Respond strictly matching the JSON schema without markdown fences."""


FALLBACK_OFFICE_PROMPT = """You are JanSetu's Administrative Geography Resolver for India.
Coordinates fell outside bundled pilot GeoJSON wards/blocks. Given the GPS coordinates, optional address, and department details, infer the most accurate real-world local Indian Municipal/Rural Responsible Office.
CRITICAL: officeId MUST NEVER start with 'OFFICE#' (use compact codes like 'NGP_Z1' or 'DEL_NDMC')."""


class _FallbackLlmSchema(BaseModel):
    hierarchyType: str
    stateCode: str
    districtCode: str
    districtName: str
    officeId: str
    officeCode: str
    officeName: str
    departmentName: str


def _default_office_directory_path() -> Path:
    env_path = os.getenv("OFFICE_DIRECTORY_PATH")
    if env_path:
        return Path(env_path)
    return Path(__file__).resolve().parents[5] / "infra" / "seed-data" / "office_directory.json"


def _strip_json_fences(raw: str) -> str:
    txt = raw.strip()
    fence = "\x60\x60\x60"
    if txt.startswith(f"{fence}json"):
        txt = txt[len(f"{fence}json") :]
    elif txt.startswith(fence):
        txt = txt[len(fence) :]
    if txt.endswith(fence):
        txt = txt[: -len(fence)]
    return txt.strip()


class MsiRouterHelper:
    def __init__(
        self,
        bedrock_client=None,
        gemini_client=None,
        office_directory_path: Optional[Path] = None,
    ) -> None:
        timeout_sec = float(os.getenv("FALLBACK_TIMEOUT_SEC", "4.0"))
        region = os.getenv("AWS_REGION", "ap-south-1")
        # Note: anthropic.claude-3-haiku-20240307-v1:0 is EOL in ap-south-1; default to APAC Nova Lite inference profile
        self.bedrock_model_id = os.getenv(
            "BEDROCK_MODEL_ID", "apac.amazon.nova-lite-v1:0"
        )
        self.gemini_model_id = os.getenv("GEMINI_MODEL_ID", "gemini-3.5-flash-lite")
        self.gemini_alt_model_id = os.getenv("GEMINI_ALT_MODEL_ID", "gemini-3.1-flash-lite")

        if bedrock_client is not None:
            self.bedrock = bedrock_client
        else:
            self.bedrock = boto3.client(
                "bedrock-runtime",
                region_name=region,
                config=Config(
                    read_timeout=timeout_sec,
                    connect_timeout=2.0,
                    retries={"max_attempts": 1},
                ),
            )

        if gemini_client is not None:
            self.gemini_client = gemini_client
        else:
            self.gemini_api_key = os.getenv("GEMINI_API_KEY", "")
            self.gemini_client = (
                genai.Client(api_key=self.gemini_api_key) if self.gemini_api_key else None
            )

        self.office_directory = self._load_office_directory(
            office_directory_path or _default_office_directory_path()
        )
        self.s3_ref_bucket = os.getenv("REFERENCE_S3_BUCKET") or os.getenv("PROCESSED_BUCKET", "")
        self.s3_client = boto3.client("s3", region_name=region) if self.s3_ref_bucket else None
        self._partition_cache: Dict[str, List[Dict[str, Any]]] = {}
        self.aaple_sarkar_dir = (
            Path(__file__).resolve().parents[5] / "infra" / "seed-data" / "aaple_sarkar"
        )

    @staticmethod
    def _load_office_directory(path: Path) -> Dict[str, Dict[str, Any]]:
        try:
            if path.exists():
                return json.loads(path.read_text(encoding="utf-8"))
        except Exception:
            pass
        return {}

    def _match_verified_office(self, dto: FallbackOfficeReqDto) -> Optional[FallbackOfficeDto]:
        """Matches against verified office_directory.json only when department and address/asset strongly match."""
        if not self.office_directory:
            return None

        addr = (dto.reverseGeocodedAddress or "").lower()
        asset = (dto.infrastructureAssetHint or "").upper()

        # Check explicit verified entries without fabricating jurisdictions
        candidate_key: Optional[str] = None
        if dto.departmentCode == "RD":
            if asset == "NATIONAL_HIGHWAY" or any(k in addr for k in ("nh48", "nh-48", "western express", "weh")):
                candidate_key = "MUM|NH48|RD"
            elif any(k in addr for k in ("k-west", "k west", "andheri west", "juhu", "versova")):
                candidate_key = "MUM|KW|RD"
            elif any(k in addr for k in ("phaltan", "satara")):
                candidate_key = "SAT|PH|RD"
        elif dto.departmentCode == "WS":
            if any(k in addr for k in ("ward l", "kurla", "sakinaka")):
                candidate_key = "MUM|L|WS"

        if not candidate_key or candidate_key not in self.office_directory:
            return None

        entry = self.office_directory[candidate_key]
        dist_code, office_code, dept_code = candidate_key.split("|")
        is_rural = dist_code == "SAT"
        return FallbackOfficeDto(
            territoryMatched=True,
            resolutionSource="AI_GEO_FALLBACK",
            hierarchyType="RURAL" if is_rural else "URBAN",
            stateCode="MH",
            districtCode=dist_code,
            districtName="Satara" if is_rural else "Mumbai Suburban",
            officeId=str(entry["officeId"]).replace("OFFICE#", ""),
            officeCode=office_code,
            officeName=str(entry["officeName"]),
            departmentCode=dto.departmentCode,
            departmentName=str(entry.get("departmentName", dto.departmentName or dept_code)),
            manualReviewRequired=False,
            uncertaintyReason=None,
        )

    def classify_with_failover(
        self,
        jpeg_frames: List[bytes],
        citizen_description: str = "",
        address: str = "",
    ) -> Tuple[LlmClassificationSchema, str]:
        context_text = (
            f"{CLASSIFICATION_PROMPT}\n"
            f"Citizen description: {citizen_description or 'None provided'}\n"
            f"Address hint: {address or 'Unknown'}\n"
            f"Return pure JSON with keys: isCivicIssue, rejectionReason, departmentCode, departmentName, subcategory, "
            f"infrastructureAssetHint, predictedOfficeType, aiRoutingReasoning, severity, visualScale, confidence."
        )

        # 1. Primary: Amazon Bedrock (with 4.0s circuit breaker)
        try:
            content_blocks: List[Dict[str, Any]] = [{"text": context_text}]
            for frame_bytes in jpeg_frames[:5]:
                content_blocks.append(
                    {"image": {"format": "jpeg", "source": {"bytes": frame_bytes}}}
                )

            resp = self.bedrock.converse(
                modelId=self.bedrock_model_id,
                messages=[{"role": "user", "content": content_blocks}],
                inferenceConfig={"maxTokens": 450, "temperature": 0.1},
            )
            raw_text = _strip_json_fences(resp["output"]["message"]["content"][0]["text"])
            parsed = LlmClassificationSchema.model_validate_json(raw_text)
            return parsed, "BEDROCK_HAIKU"
        except Exception as bedrock_err:
            print(f"[AI Circuit Breaker] Bedrock failed/timed out ({bedrock_err}); failing over to Gemini Flash")

        # 2. Circuit Breaker Failover: Google Gemini (Hydrogen / 3.5 Flash Lite)
        if not self.gemini_client:
            raise RuntimeError("AI_PROVIDER_UNAVAILABLE: Bedrock failed and GEMINI_API_KEY is unset.")

        gemini_models_to_try = [self.gemini_model_id]
        if self.gemini_alt_model_id and self.gemini_alt_model_id != self.gemini_model_id:
            gemini_models_to_try.append(self.gemini_alt_model_id)

        last_gemini_err = None
        for g_model in gemini_models_to_try:
            try:
                gemini_contents: list = [
                    f"{CLASSIFICATION_PROMPT}\nCitizen description: {citizen_description or 'None'}\nAddress: {address or 'Unknown'}"
                ]
                for frame_bytes in jpeg_frames[:5]:
                    gemini_contents.append(types.Part.from_bytes(data=frame_bytes, mime_type="image/jpeg"))

                cfg_kwargs: Dict[str, Any] = {
                    "response_mime_type": "application/json",
                    "response_json_schema": LlmClassificationSchema.model_json_schema(),
                    "temperature": 0.1,
                }
                if "2.5" in g_model:
                    cfg_kwargs["thinking_config"] = types.ThinkingConfig(thinking_level="low")
                cfg = types.GenerateContentConfig(**cfg_kwargs)
                gem_resp = self.gemini_client.models.generate_content(
                    model=g_model,
                    contents=gemini_contents,
                    config=cfg,
                )
                parsed = LlmClassificationSchema.model_validate_json(_strip_json_fences(gem_resp.text))
                return parsed, "GEMINI_FLASH"
            except Exception as gemini_err:
                last_gemini_err = gemini_err
                print(f"[AI Circuit Breaker] Gemini model {g_model} failed ({gemini_err}); trying next if available")

        raise RuntimeError(
            f"AI_PROVIDER_UNAVAILABLE: Bedrock and Gemini failover both failed ({last_gemini_err})."
        ) from last_gemini_err

    def _load_aaple_sarkar_candidates(self, dto: FallbackOfficeReqDto) -> List[Dict[str, Any]]:
        """Loads S3 (or local disk) partitioned office list for (district, dept) and narrows to 3-15 candidates."""
        addr = (dto.reverseGeocodedAddress or "").lower()
        dist_code = None
        for kw, code in (("sangli", "SAN"), ("kolhapur", "KOL"), ("mumbai", "MUM"), ("pune", "PUN")):
            if kw in addr:
                dist_code = code
                break
        if not dist_code:
            return []

        part_key = f"{dist_code}_{dto.departmentCode}"
        entries = self._partition_cache.get(part_key)
        if entries is None:
            entries = []
            if self.s3_client and self.s3_ref_bucket:
                try:
                    obj = self.s3_client.get_object(
                        Bucket=self.s3_ref_bucket,
                        Key=f"reference/aaple_sarkar/{part_key}.json",
                    )
                    entries = json.loads(obj["Body"].read().decode("utf-8"))
                except Exception:
                    entries = []
            if not entries:
                local_file = self.aaple_sarkar_dir / f"{part_key}.json"
                if local_file.exists():
                    entries = json.loads(local_file.read_text(encoding="utf-8"))
            self._partition_cache[part_key] = entries

        if not entries:
            return []

        # Filter by taluka/ward token in address first
        taluka_matches = [
            e for e in entries
            if e.get("taluka") and e["taluka"].lower() in addr
        ]
        pool = taluka_matches if taluka_matches else entries

        # Prefer matching RURAL vs URBAN hint if available
        want_rural = "RURAL" in (dto.predictedOfficeType or "").upper() or "VILLAGE" in (dto.infrastructureAssetHint or "").upper()
        preferred = [
            e for e in pool
            if (want_rural and "RURAL" in str(e.get("hierarchyType", "")).upper())
            or (not want_rural and "URBAN" in str(e.get("hierarchyType", "")).upper())
        ]
        if len(preferred) >= 3:
            pool = preferred

        return pool[:12]

    def infer_fallback_office(self, dto: FallbackOfficeReqDto) -> FallbackOfficeDto:
        # 1. Prefer verified office directory match when available
        verified = self._match_verified_office(dto)
        if verified is not None:
            return verified

        candidates = self._load_aaple_sarkar_candidates(dto)
        candidates_block = ""
        if candidates:
            compact = [
                {
                    "officeCode": c["officeCode"],
                    "officeName": c["officeName"],
                    "taluka": c["taluka"],
                    "hierarchyType": c["hierarchyType"],
                    "districtCode": c["districtCode"],
                    "districtName": c["districtName"],
                }
                for c in candidates
            ]
            candidates_block = (
                f"\nCandidate Offices from Official Directory (pick the single best officeCode & officeName):\n"
                f"{json.dumps(compact, ensure_ascii=False)}\n"
            )

        prompt = (
            f"{FALLBACK_OFFICE_PROMPT}\n"
            f"GPS: ({dto.latitude}, {dto.longitude})\n"
            f"Reverse Address: {dto.reverseGeocodedAddress or 'Unknown'}\n"
            f"Department: {dto.departmentCode} ({dto.departmentName or ''})\n"
            f"Asset Hint: {dto.infrastructureAssetHint}\n"
            f"Predicted Office Type: {dto.predictedOfficeType}\n"
            f"{candidates_block}"
            f"Return JSON with keys: hierarchyType (URBAN|RURAL), stateCode, districtCode, districtName, "
            f"officeId, officeCode, officeName, departmentName."
        )

        # 2. Use Bedrock first, failover to Gemini Flash
        data_dict = None
        try:
            resp = self.bedrock.converse(
                modelId=self.bedrock_model_id,
                messages=[{"role": "user", "content": [{"text": prompt}]}],
                inferenceConfig={"maxTokens": 300, "temperature": 0.1},
            )
            txt = _strip_json_fences(resp["output"]["message"]["content"][0]["text"])
            data_dict = json.loads(txt)
        except Exception:
            if self.gemini_client:
                gemini_models_to_try = [self.gemini_model_id]
                if self.gemini_alt_model_id and self.gemini_alt_model_id != self.gemini_model_id:
                    gemini_models_to_try.append(self.gemini_alt_model_id)

                for g_model in gemini_models_to_try:
                    try:
                        cfg_kwargs: Dict[str, Any] = {
                            "response_mime_type": "application/json",
                            "response_json_schema": _FallbackLlmSchema.model_json_schema(),
                            "temperature": 0.1,
                        }
                        if "2.5" in g_model:
                            cfg_kwargs["thinking_config"] = types.ThinkingConfig(thinking_level="low")
                        cfg = types.GenerateContentConfig(**cfg_kwargs)
                        gem_resp = self.gemini_client.models.generate_content(
                            model=g_model,
                            contents=prompt,
                            config=cfg,
                        )
                        data_dict = json.loads(_strip_json_fences(gem_resp.text))
                        if data_dict:
                            break
                    except Exception:
                        data_dict = None

        # 3. Never invent fake office IDs/names if dataset & AI providers are unavailable: flag for manual review
        if not data_dict:
            return FallbackOfficeDto(
                territoryMatched=False,
                resolutionSource="AI_GEO_FALLBACK",
                hierarchyType="URBAN",
                stateCode="IN",
                districtCode="UNV",
                districtName="Unverified Jurisdiction",
                officeId="UNVERIFIED_MANUAL_REVIEW",
                officeCode="MANUAL",
                officeName="Manual Jurisdiction Review Required",
                departmentCode=dto.departmentCode,
                departmentName=dto.departmentName or f"{dto.departmentCode} Department",
                manualReviewRequired=True,
                uncertaintyReason=(
                    "Coordinates outside verified office directory and AI providers unavailable; "
                    "flagged for manual jurisdiction assignment."
                ),
            )

        hierarchy = "RURAL" if str(data_dict.get("hierarchyType", "")).upper() == "RURAL" else "URBAN"
        clean_office_id = str(data_dict.get("officeId", "UNVERIFIED_MANUAL_REVIEW")).replace("OFFICE#", "")
        return FallbackOfficeDto(
            territoryMatched=False,
            resolutionSource="AI_GEO_FALLBACK",
            hierarchyType=hierarchy,
            stateCode=str(data_dict.get("stateCode", "IN"))[:4].upper(),
            districtCode=str(data_dict.get("districtCode", "UNV"))[:4].upper(),
            districtName=str(data_dict.get("districtName", "Unverified District")),
            officeId=clean_office_id,
            officeCode=str(data_dict.get("officeCode", "MANUAL"))[:6].upper(),
            officeName=str(data_dict.get("officeName", dto.predictedOfficeType)),
            departmentCode=dto.departmentCode,
            departmentName=str(data_dict.get("departmentName", dto.departmentName or dto.departmentCode)),
            manualReviewRequired=True,
            uncertaintyReason="Inferred via AI geo fallback outside verified GeoJSON boundaries; manual review recommended.",
        )

    def _run_structured_vision(
        self,
        prompt: str,
        jpeg_frames: List[bytes],
        schema_cls: type[BaseModel],
    ) -> Tuple[Any, str]:
        """Runs multimodal structured JSON inference with Bedrock -> Gemini Flash failover."""
        try:
            content_blocks: List[Dict[str, Any]] = [{"text": prompt}]
            for frame_bytes in jpeg_frames[:3]:
                content_blocks.append(
                    {"image": {"format": "jpeg", "source": {"bytes": frame_bytes}}}
                )
            resp = self.bedrock.converse(
                modelId=self.bedrock_model_id,
                messages=[{"role": "user", "content": content_blocks}],
                inferenceConfig={"maxTokens": 400, "temperature": 0.1},
            )
            raw_text = _strip_json_fences(resp["output"]["message"]["content"][0]["text"])
            return schema_cls.model_validate_json(raw_text), "BEDROCK_HAIKU"
        except Exception as bedrock_err:
            print(f"[AI Circuit Breaker] Vision comparison Bedrock failed ({bedrock_err}); failing over to Gemini")

        if not self.gemini_client:
            raise RuntimeError("AI_PROVIDER_UNAVAILABLE: Bedrock failed and GEMINI_API_KEY is unset.")

        gemini_models = [self.gemini_model_id]
        if self.gemini_alt_model_id and self.gemini_alt_model_id != self.gemini_model_id:
            gemini_models.append(self.gemini_alt_model_id)

        last_err = None
        for g_model in gemini_models:
            try:
                contents: list = [prompt]
                for frame_bytes in jpeg_frames[:3]:
                    contents.append(types.Part.from_bytes(data=frame_bytes, mime_type="image/jpeg"))
                cfg_kwargs: Dict[str, Any] = {
                    "response_mime_type": "application/json",
                    "response_json_schema": schema_cls.model_json_schema(),
                    "temperature": 0.1,
                }
                if "2.5" in g_model:
                    cfg_kwargs["thinking_config"] = types.ThinkingConfig(thinking_level="low")
                gem_resp = self.gemini_client.models.generate_content(
                    model=g_model,
                    contents=contents,
                    config=types.GenerateContentConfig(**cfg_kwargs),
                )
                return schema_cls.model_validate_json(_strip_json_fences(gem_resp.text)), "GEMINI_FLASH"
            except Exception as gem_err:
                last_err = gem_err

        raise RuntimeError(
            f"AI_PROVIDER_UNAVAILABLE: Vision comparison failed on all providers ({last_err})."
        ) from last_err

    def compare_before_after(
        self,
        before_jpeg: bytes,
        after_jpeg: bytes,
        issue_category: str,
    ) -> Tuple[VerifyFixVisionSchema, str]:
        prompt = (
            "You are JanSetu's Civic Resolution Verification AI.\n"
            "Image 1 is the BEFORE photo of a reported civic issue. Image 2 is the AFTER photo.\n"
            f"Issue Category: {issue_category}\n"
            "Evaluate:\n"
            "1. sceneMatchScore (0-100): Do Image 1 and Image 2 show the exact same physical spot/landmarks (poles, buildings, road edges, walls)?\n"
            "2. fixConfidenceScore (0-100): Is the reported civic problem visibly fixed in Image 2?\n"
            "3. categoryVisibility: 'VISUAL' if the fix can be clearly judged from surface photos, or 'UNDERGROUND' for buried pipes/subsurface/drains.\n"
            "4. reasoning: One concise sentence explaining your scores.\n"
            "Respond strictly in JSON."
        )
        return self._run_structured_vision(prompt, [before_jpeg, after_jpeg], VerifyFixVisionSchema)

    def compare_reopen_evidence(
        self,
        before_jpeg: bytes,
        reopen_jpeg: bytes,
        issue_category: str,
        after_jpeg: Optional[bytes] = None,
    ) -> Tuple[VerifyReopenVisionSchema, str]:
        frames = [before_jpeg, reopen_jpeg] + ([after_jpeg] if after_jpeg else [])
        prompt = (
            "You are JanSetu's Citizen Reopen Verification AI.\n"
            "Image 1 is the original BEFORE photo. Image 2 is the citizen's NEW REOPEN photo"
            f"{' (Image 3 is the officer AFTER photo)' if after_jpeg else ''}.\n"
            f"Issue Category: {issue_category}\n"
            "Evaluate:\n"
            "1. sceneMatchScore (0-100): Do Image 1 and Image 2 show the exact same location/landmarks?\n"
            "2. defectStillVisibleScore (0-100): Is the civic defect still visibly broken/unfixed in Image 2?\n"
            "3. reasoning: One concise sentence explaining your scores.\n"
            "Respond strictly in JSON."
        )
        return self._run_structured_vision(prompt, frames, VerifyReopenVisionSchema)

    def check_live_frame_alignment(
        self,
        before_jpeg: bytes,
        live_jpeg: bytes,
        issue_category: str,
        mode: str,
    ) -> Tuple[FrameHintVisionSchema, str]:
        mode_note = (
            "IMPORTANT (RESOLUTION mode): The reported defect has been REPAIRED, so do NOT expect the pothole/garbage/leak to be visible and NEVER say the defect is not visible. Compare ONLY the surrounding background landmarks (road edges, buildings, poles, walls, trees).\n"
            if mode == "RESOLUTION"
            else ""
        )
        prompt = (
            f"You are JanSetu's Live Camera Framing Assistant ({mode} mode).\n"
            "Image 1 is the original BEFORE photo. Image 2 is the live camera viewfinder frame.\n"
            f"Issue Category: {issue_category}\n"
            f"{mode_note}"
            "Check if Image 2 is aimed at the same physical location/background landmarks as Image 1.\n"
            "Return JSON with:\n"
            "- landmarksAligned: true if same spot/background landmarks are clearly visible, else false\n"
            "- alignmentScore: 0-100\n"
            "- guidanceText: short 5-10 word instruction (e.g. 'Background landmarks aligned — ready to capture' or 'Step back 2m to include the street pole')."
        )
        return self._run_structured_vision(prompt, [before_jpeg, live_jpeg], FrameHintVisionSchema)

    def quick_civic_check(
        self, jpeg_bytes: bytes, mode: str = "REPORT"
    ) -> Tuple[CivicCheckVisionSchema, str]:
        if mode == "RESOLUTION":
            prompt = (
                "Quick resolution-site pre-check for JanSetu India.\n"
                "Does this camera frame show an outdoor public civic infrastructure site "
                "(e.g. a clean/repaired road, street, drain, water pipe, streetlight, park, or public area — even if no defect is visible)?\n"
                "Return isCivicIssue=false ONLY if it is a selfie, portrait/face, indoor room/wall, food, screen/laptop, document, or blank.\n"
                "Return short JSON: isCivicIssue (bool), detectedLabel (2-3 words), reason (under 12 words)."
            )
        else:
            prompt = (
                "Quick pre-check for JanSetu India.\n"
                "Does this camera frame show an outdoor public civic infrastructure issue "
                "(road/pothole, water leak, open drain/sewer, streetlight/wire, garbage/waste, or public footpath obstruction)?\n"
                "Return isCivicIssue=false if it is a selfie, portrait/face, indoor room/wall, food, screen/laptop, document, or blank.\n"
                "Return short JSON: isCivicIssue (bool), detectedLabel (2-3 words), reason (under 12 words)."
            )
        return self._run_structured_vision(prompt, [jpeg_bytes], CivicCheckVisionSchema)

    def compare_duplicate_candidates(
        self,
        new_jpeg: bytes,
        new_subcategory: str,
        candidates: List[Dict[str, Any]],
    ) -> Tuple[CompareDuplicateVisionSchema, str]:
        frames = [new_jpeg]
        desc_lines: List[str] = []
        for idx, cand in enumerate(candidates[:3], start=2):
            frames.append(cand["jpeg"])
            desc_lines.append(
                f"Image {idx} -> Candidate ID: {cand['semanticIssueId']}, "
                f"Subcategory: {cand.get('subcategory') or 'Unknown'}, "
                f"Distance: {cand.get('distanceMeters', 0)}m, "
                f"Address: {cand.get('reportedAddress') or 'Nearby'}"
            )
        prompt = (
            "You are JanSetu's 30m Duplicate Civic Issue Matcher.\n"
            f"Image 1 is the citizen's NEW report photo (detected: {new_subcategory or 'Civic Issue'}).\n"
            "The remaining images are existing OPEN issues within 30 meters in the same department:\n"
            + "\n".join(desc_lines)
            + "\nDecide if Image 1 shows the EXACT SAME physical defect at the same spot as one of the candidates, "
            "or a DIFFERENT defect nearby (e.g., another pothole/pole 15m down the road).\n"
            "Return JSON with:\n"
            "- isSameIssue: true only if same physical defect & spot, else false\n"
            "- matchedIssueId: exact Candidate ID if isSameIssue is true, else null\n"
            "- similarityScore: 0-100\n"
            "- reasoning: one concise sentence explaining why they match or differ."
        )
        return self._run_structured_vision(prompt, frames, CompareDuplicateVisionSchema)
