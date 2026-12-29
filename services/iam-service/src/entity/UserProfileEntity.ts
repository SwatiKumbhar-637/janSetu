export interface UserProfileEntity {
  PK: string; // USER#<cognito_sub>
  SK: "PROFILE";
  GSI1_PK?: string;
  GSI1_SK?: string;
  role: string;
  phoneHash?: string;
  phone?: string;
  pinHash?: string;
  reputationScore?: number;
  email?: string;
  officerId?: string;
  name?: string;
  designation?: string;
  deptCode?: string;
  officeId?: string; // clean value without OFFICE# prefix
  districtCode?: string;
  locale?: string;
  trackingEnabled?: boolean;
  updatedAt: string;
}

export interface OtpSessionEntity {
  PK: string; // OTP#<sessionToken>
  SK: "META";
  phoneNumber?: string;
  email?: string;
  portal?: "DEPT" | "ADMIN";
  purpose?: "CITIZEN_PHONE" | "DEPT_EMAIL" | "JE_OTP";
  otpHash: string;
  attempts?: number;
  maxAttempts?: number;
  locale?: string;
  expiresAt: number; // DynamoDB TTL epoch seconds
}
