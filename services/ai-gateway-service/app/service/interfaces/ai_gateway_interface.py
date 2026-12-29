from abc import ABC, abstractmethod
from app.dto.ai_perception_dto import (
    AiAnalyzeRequestDto,
    AiPerceptionResultDto,
    CivicCheckRequestDto,
    CivicCheckResultDto,
    CompareDuplicateRequestDto,
    CompareDuplicateResultDto,
    FallbackOfficeDto,
    FallbackOfficeReqDto,
    FrameHintRequestDto,
    FrameHintResultDto,
    VerifyFixRequestDto,
    VerifyFixResultDto,
    VerifyReopenRequestDto,
    VerifyReopenResultDto,
)


class IAiGatewayService(ABC):
    @abstractmethod
    def analyze_civic_media(self, dto: AiAnalyzeRequestDto) -> AiPerceptionResultDto: ...

    @abstractmethod
    def predict_fallback_office(self, dto: FallbackOfficeReqDto) -> FallbackOfficeDto: ...

    @abstractmethod
    def verify_fix_proof(self, dto: VerifyFixRequestDto) -> VerifyFixResultDto: ...

    @abstractmethod
    def verify_reopen_proof(self, dto: VerifyReopenRequestDto) -> VerifyReopenResultDto: ...

    @abstractmethod
    def analyze_live_frame_hint(self, dto: FrameHintRequestDto) -> FrameHintResultDto: ...

    @abstractmethod
    def compare_duplicate_issues(
        self, dto: CompareDuplicateRequestDto
    ) -> CompareDuplicateResultDto: ...

    @abstractmethod
    def quick_civic_check(self, dto: CivicCheckRequestDto) -> CivicCheckResultDto: ...
