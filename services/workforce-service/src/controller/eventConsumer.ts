import { EventBridgeEvent } from "aws-lambda";
import {
  EVENT_DETAIL_ISSUE_REPORTED,
  EVENT_SOURCE_ISSUE_CORE,
} from "../config/deptConstants";
import { logStructured } from "../contracts/logger";
import { IssueReportedEventDetail, IssueRoutingResult } from "../dto/DeptModels";
import { DynamoDeptAdminRepo } from "../repository/impl/DynamoDeptAdminRepo";
import { S3SeedDataReaderRepo } from "../repository/impl/S3SeedDataReaderRepo";
import { DeptServiceImpl } from "../service/impl/DeptServiceImpl";
import { IDeptService } from "../service/interfaces/IDeptService";

const defaultDeptService: IDeptService = new DeptServiceImpl(
  new DynamoDeptAdminRepo(),
  new S3SeedDataReaderRepo()
);

export function createEventConsumerHandler(service: IDeptService = defaultDeptService) {
  return async (
    event: EventBridgeEvent<string, IssueReportedEventDetail>
  ): Promise<IssueRoutingResult | { ignored: true; reason: string }> => {
    const startMs = Date.now();
    const correlationId = event.id ?? `evt-${Date.now()}`;

    if (
      event.source !== EVENT_SOURCE_ISSUE_CORE ||
      event["detail-type"] !== EVENT_DETAIL_ISSUE_REPORTED
    ) {
      return {
        ignored: true,
        reason: `Ignored event source=${event.source} detail-type=${event["detail-type"]}`,
      };
    }

    const result = await service.handleIssueReportedEvent(event.detail);

    logStructured({
      correlationId,
      service: "workforce-service-consumer",
      route: `${event.source}:${event["detail-type"]}`,
      status: 200,
      latencyMs: Date.now() - startMs,
      semanticIssueId: result.semanticIssueId,
      extra: { outcome: result.outcome, officeId: result.officeId },
    });

    return result;
  };
}

export const handler = createEventConsumerHandler();
