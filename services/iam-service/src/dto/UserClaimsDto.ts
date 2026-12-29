import { UserClaimsDto } from "../contracts/types";

export type { UserClaimsDto };

export interface OtpSessionDto {
  sessionToken: string;
  expiresInSeconds: number;
  resendAvailableInSeconds: number;
  demoMode?: boolean;
  demoOtpHint?: string;
}

export interface AuthTokenDto {
  accessToken: string;
  idToken: string;
  refreshToken: string;
  expiresIn: number;
  user: {
    userId: string;
    role: "CITIZEN";
    reputationScore: number;
  };
}

export interface OfficerAuthDto {
  accessToken: string;
  idToken: string;
  refreshToken: string;
  expiresIn: number;
  officer: {
    officerId: string;
    name: string;
    designation: string;
    role: string;
    departmentCode: string;
    officeId: string;
    jurisdictionType: "URBAN" | "RURAL" | "ALL";
    districtCode: string;
  };
}

export interface DeptOtpSendDto {
  sessionToken: string;
  expiresInSec: number;
  maskedEmail: string;
  demoMode?: boolean;
  demoOtpHint?: string;
}

export interface DeptAuthUserDto {
  userId: string;
  role: string;
  deptCode: string;
  districtCode: string;
  officeId: string;
  name: string;
  designation: string;
  email: string;
  trackingEnabled?: boolean;
}

export interface DeptAuthDto {
  accessToken: string;
  expiresInSec: number;
  user: DeptAuthUserDto;
}
