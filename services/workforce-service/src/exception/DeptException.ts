import { ErrorCodeEnum } from "../contracts/errorCodes";

export interface FieldError {
  field: string;
  message: string;
}

export class DeptException extends Error {
  public readonly statusCode: number;
  public readonly errorCode: ErrorCodeEnum | string;
  public readonly details: string;
  public readonly fieldErrors: FieldError[];

  constructor(
    statusCode: number,
    errorCode: ErrorCodeEnum | string,
    message: string,
    details = message,
    fieldErrors: FieldError[] = []
  ) {
    super(message);
    this.name = "DeptException";
    this.statusCode = statusCode;
    this.errorCode = errorCode;
    this.details = details;
    this.fieldErrors = fieldErrors;
  }
}
