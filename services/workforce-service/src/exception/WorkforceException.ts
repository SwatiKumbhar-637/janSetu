import { ErrorCodeEnum } from "../contracts/errorCodes";

export class WorkforceException extends Error {
  constructor(
    public readonly errorCode: ErrorCodeEnum | string,
    message: string,
    public readonly statusCode = 400
  ) {
    super(message);
    this.name = "WorkforceException";
  }
}
