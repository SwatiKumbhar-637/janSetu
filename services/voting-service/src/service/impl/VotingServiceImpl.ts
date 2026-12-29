import * as crypto from "node:crypto";
import { ErrorCodeEnum } from "../../contracts/errorCodes";
import { UserClaimsDto } from "../../contracts/types";
import {
  BallotDetailsDto,
  CastVoteDto,
  VoteOutcomeDto,
  VoteReceiptDto,
} from "../../dto/VoteOutcomeDto";
import { VotingException } from "../../exception/VotingException";
import { IVotingRepository } from "../../repository/interfaces/IVotingRepository";
import { IVotingService } from "../interfaces/IVotingService";

/**
 * Citizen Verification business logic:
 * - Path A (CLOSED_AI_VERIFIED): 48h dispute window; auto-closes if no valid reopen photo submitted.
 * - Path B (PENDING_CITIZEN_VOTE): 48h community vote; >50% Fixed or 0 votes -> CLOSED;
 *   <=50% Fixed -> requires Citizen Live Reopen Photo + AI Gate check (no reopen without photo).
 */
export class VotingServiceImpl implements IVotingService {
  constructor(private readonly votingRepo: IVotingRepository) {}

  async getBallot(semanticIssueId: string, userId?: string): Promise<BallotDetailsDto> {
    const issue = await this.votingRepo.getIssueVotingState(semanticIssueId);
    if (!issue) {
      throw new VotingException(
        ErrorCodeEnum.ISSUE_NOT_FOUND,
        `Issue ${semanticIssueId} not found.`,
        404
      );
    }

    const [beforeUrl, beforeThumb, afterUrl, afterThumb, existingVote] = await Promise.all([
      this.votingRepo.signProcessedMediaKey(issue.processedKey),
      this.votingRepo.signProcessedMediaKey(issue.thumbnailKey || issue.processedKey),
      this.votingRepo.signProcessedMediaKey(issue.afterProcessedKey),
      this.votingRepo.signProcessedMediaKey(issue.afterThumbnailKey || issue.afterProcessedKey),
      userId && userId !== "anon"
        ? this.votingRepo.getExistingUserVote(semanticIssueId, userId)
        : Promise.resolve(null),
    ]);

    const yes = Number(issue.citizenVotesYes || 0);
    const no = Number(issue.citizenVotesNo || 0);
    const total = yes + no;
    const approvalRate = total > 0 ? Math.round((yes / total) * 1000) / 10 : 0;

    const deadlineMs = issue.citizenVotingDeadline ? Date.parse(issue.citizenVotingDeadline) : 0;
    const remainingSeconds =
      deadlineMs > Date.now() ? Math.floor((deadlineMs - Date.now()) / 1000) : 0;

    return {
      semanticIssueId: issue.semanticIssueId,
      status: issue.status,
      location: issue.reportedAddress || issue.officeName || "Verified Civic Site",
      ...(typeof issue.latitude === "number" ? { latitude: issue.latitude } : {}),
      ...(typeof issue.longitude === "number" ? { longitude: issue.longitude } : {}),
      category: issue.deptCode,
      departmentName: issue.departmentName || issue.deptCode,
      responsibleOffice: issue.officeName || "Local Civic Office",
      votingActive: issue.status === "PENDING_CITIZEN_VOTE",
      disputeWindowActive: issue.status === "CLOSED_AI_VERIFIED",
      remainingSeconds,
      beforeVisual: {
        mediaType: issue.mediaType || "IMAGE",
        url: beforeUrl,
        thumbnail: beforeThumb,
      },
      afterVisual: {
        mediaType: issue.afterMediaType || "IMAGE",
        url: afterUrl,
        thumbnail: afterThumb,
        submittedBy: issue.afterSubmittedBy || "Department Engineer",
        geofenceDistanceMeters: issue.afterGeofenceMeters ?? 0,
        resolutionNotes: issue.afterResolutionNotes,
      },
      tally: {
        yesVotes: yes,
        noVotes: no,
        totalVotes: total,
        approvalRate,
      },
      hasCurrentUserVoted: Boolean(existingVote),
      ...(existingVote
        ? { userVoteChoice: existingVote.vote, receiptHash: existingVote.receiptHash }
        : {}),
    };
  }

  async castVote(
    semanticIssueId: string,
    voteDto: CastVoteDto,
    claims: UserClaimsDto
  ): Promise<VoteReceiptDto> {
    if (claims.role !== "CITIZEN") {
      throw new VotingException(
        ErrorCodeEnum.CITIZEN_ROLE_REQUIRED,
        "Only verified citizens may vote on repair completion.",
        403
      );
    }

    if (voteDto.vote !== "YES_FIXED" && voteDto.vote !== "STILL_BROKEN") {
      throw new VotingException(
        ErrorCodeEnum.VALIDATION_ERROR,
        "vote must be YES_FIXED or STILL_BROKEN.",
        400
      );
    }

    const existingVote = await this.votingRepo.getExistingUserVote(semanticIssueId, claims.userId);
    if (existingVote) {
      throw new VotingException(
        ErrorCodeEnum.DUPLICATE_VOTE_BLOCKED,
        "You have already cast your verification vote on this issue.",
        409
      );
    }

    const issue = await this.votingRepo.getIssueVotingState(semanticIssueId);
    if (!issue) {
      throw new VotingException(
        ErrorCodeEnum.ISSUE_NOT_FOUND,
        `Issue ${semanticIssueId} not found.`,
        404
      );
    }

    if (issue.status !== "PENDING_CITIZEN_VOTE") {
      throw new VotingException(
        ErrorCodeEnum.SLA_DEADLINE_BREACHED,
        `Voting is closed because issue status is ${issue.status}.`,
        410
      );
    }

    if (issue.citizenVotingDeadline && Date.now() > Date.parse(issue.citizenVotingDeadline)) {
      throw new VotingException(
        ErrorCodeEnum.SLA_DEADLINE_BREACHED,
        "The citizen verification voting window has expired.",
        410
      );
    }

    const receiptHash = `vrc_${crypto
      .createHash("sha256")
      .update(`${semanticIssueId}:${claims.userId}:${voteDto.vote}:${Date.now()}`)
      .digest("hex")
      .slice(0, 12)}`;

    const tally = await this.votingRepo.recordUniqueVoteTransaction(
      semanticIssueId,
      claims.userId,
      voteDto.vote,
      receiptHash,
      voteDto.optionalFeedback
    );

    const total = tally.yesVotes + tally.noVotes;
    const approvalRate = total > 0 ? Math.round((tally.yesVotes / total) * 1000) / 10 : 0;

    return {
      semanticIssueId,
      receiptHash: tally.receiptHash,
      currentTally: {
        yesVotes: tally.yesVotes,
        noVotes: tally.noVotes,
        approvalRate,
      },
    };
  }

  async evaluateVotingOutcome(semanticIssueId: string): Promise<VoteOutcomeDto> {
    const issue = await this.votingRepo.getIssueVotingState(semanticIssueId);
    if (
      !issue ||
      (issue.status !== "PENDING_CITIZEN_VOTE" && issue.status !== "CLOSED_AI_VERIFIED")
    ) {
      return {
        semanticIssueId,
        outcome: "SKIPPED",
        autoVerified: false,
        yesVotes: Number(issue?.citizenVotesYes || 0),
        noVotes: Number(issue?.citizenVotesNo || 0),
        approvalRate: 0,
      };
    }

    // Path A: 48h dispute window expired with no valid citizen reopen -> finalize CLOSED
    if (issue.status === "CLOSED_AI_VERIFIED") {
      await this.votingRepo.finalizeVoteOutcome({
        semanticId: semanticIssueId,
        deptCode: issue.deptCode,
        newStatus: "CLOSED",
        approvalRate: 100,
        autoVerified: true,
      });
      await this.votingRepo.publishVoteConcludedEvent({
        semanticIssueId,
        outcome: "CLOSED",
        autoVerified: true,
        yesVotes: 0,
        noVotes: 0,
        approvalRate: 100,
        deptHeadUserId: issue.deptHeadUserId,
        officeHeadUserId: issue.officeHeadUserId,
      });
      return {
        semanticIssueId,
        outcome: "CLOSED",
        autoVerified: true,
        yesVotes: 0,
        noVotes: 0,
        approvalRate: 100,
      };
    }

    const yes = Number(issue.citizenVotesYes || 0);
    const no = Number(issue.citizenVotesNo || 0);
    const total = yes + no;

    // 0 votes in 48h window -> Auto-Verify & Close
    if (total === 0) {
      await this.votingRepo.finalizeVoteOutcome({
        semanticId: semanticIssueId,
        deptCode: issue.deptCode,
        newStatus: "CLOSED",
        approvalRate: 100,
        autoVerified: true,
      });
      await this.votingRepo.publishVoteConcludedEvent({
        semanticIssueId,
        outcome: "CLOSED",
        autoVerified: true,
        yesVotes: 0,
        noVotes: 0,
        approvalRate: 100,
        deptHeadUserId: issue.deptHeadUserId,
        officeHeadUserId: issue.officeHeadUserId,
      });
      return {
        semanticIssueId,
        outcome: "CLOSED",
        autoVerified: true,
        yesVotes: 0,
        noVotes: 0,
        approvalRate: 100,
      };
    }

    const approvalRate = (yes / total) * 100;
    const roundedRate = Math.round(approvalRate * 10) / 10;

    // > 50% Say Fixed -> CLOSED
    if (approvalRate > 50.0) {
      await this.votingRepo.finalizeVoteOutcome({
        semanticId: semanticIssueId,
        deptCode: issue.deptCode,
        newStatus: "CLOSED",
        approvalRate,
        autoVerified: false,
      });
      await this.votingRepo.publishVoteConcludedEvent({
        semanticIssueId,
        outcome: "CLOSED",
        autoVerified: false,
        yesVotes: yes,
        noVotes: no,
        approvalRate: roundedRate,
        deptHeadUserId: issue.deptHeadUserId,
        officeHeadUserId: issue.officeHeadUserId,
      });
      return {
        semanticIssueId,
        outcome: "CLOSED",
        autoVerified: false,
        yesVotes: yes,
        noVotes: no,
        approvalRate: roundedRate,
      };
    }

    // <= 50% Say Fixed without a valid Citizen Reopen Photo -> Low-weight feedback only; stays CLOSED
    // (Citizen can still submit a live reopen photo via POST /v1/issues/{id}/reopen to trigger AI Reopen)
    await this.votingRepo.finalizeVoteOutcome({
      semanticId: semanticIssueId,
      deptCode: issue.deptCode,
      newStatus: "CLOSED",
      approvalRate,
      autoVerified: false,
    });
    await this.votingRepo.publishVoteConcludedEvent({
      semanticIssueId,
      outcome: "REOPEN_PHOTO_REQUIRED",
      autoVerified: false,
      yesVotes: yes,
      noVotes: no,
      approvalRate: roundedRate,
      deptHeadUserId: issue.deptHeadUserId,
      officeHeadUserId: issue.officeHeadUserId,
      officeName: issue.officeName,
    });

    return {
      semanticIssueId,
      outcome: "REOPEN_PHOTO_REQUIRED",
      autoVerified: false,
      yesVotes: yes,
      noVotes: no,
      approvalRate: roundedRate,
    };
  }
}
