import {
  AuthTokenDto,
  DeptAuthDto,
  DeptOtpSendDto,
  OfficerAuthDto,
  OtpSessionDto,
  UserClaimsDto,
} from "../../dto/UserClaimsDto";

export interface RegisterOfficerInput {
  name: string;
  email: string;
  password: string;
  designation: string;
  role: "DEPT_HEAD" | "FIELD_JE";
  districtCode: string;
  departmentCode: string;
}

export interface OfficerSummaryDto {
  officerId: string;
  name: string;
  email: string;
  designation: string;
  role: string;
  departmentCode: string;
  districtCode: string;
  officeId: string;
  officeName: string;
  activeAssignedCount: number;
  createdAt: string;
}

export interface IAuthService {
  sendCitizenOtp(phoneNumber: string, locale: string): Promise<OtpSessionDto>;
  verifyCitizenOtp(sessionToken: string, otpCode: string): Promise<AuthTokenDto>;
  verifyCitizenFirebaseToken(firebaseIdToken: string, locale: string): Promise<AuthTokenDto>;
  sendDeptOtp(email: string, portal?: "DEPT" | "ADMIN"): Promise<DeptOtpSendDto>;
  verifyDeptOtp(email: string, otp: string, sessionToken: string): Promise<DeptAuthDto>;
  loginJe(
    identifier: string,
    pinOrOtp: string,
    authType?: "PIN" | "OTP",
    trackingEnabled?: boolean
  ): Promise<DeptAuthDto>;
  loginOfficer(
    email: string,
    password: string,
    mfaCode?: string,
    expectedDistrict?: string,
    expectedDept?: string,
    expectedRole?: string
  ): Promise<OfficerAuthDto>;
  registerOfficerAccount(input: RegisterOfficerInput): Promise<OfficerSummaryDto>;
  listOfficersByRole(role: string, districtCode?: string, deptCode?: string): Promise<OfficerSummaryDto[]>;
  authorizeRequest(jwtToken: string, rawPath: string, method: string): Promise<UserClaimsDto>;
}
