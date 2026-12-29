import { AuthTokenDto, DeptAuthDto, DeptOtpSendDto, OfficerAuthDto, OtpSessionDto } from "../../dto/UserClaimsDto";

export type OtpSendRes = OtpSessionDto;
export type CitizenAuthRes = AuthTokenDto;
export type OfficerLoginRes = OfficerAuthDto;
export type DeptOtpSendRes = DeptOtpSendDto;
export type DeptAuthRes = DeptAuthDto;
export type JeLoginRes = DeptAuthDto;
