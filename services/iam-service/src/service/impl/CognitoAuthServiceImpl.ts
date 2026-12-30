import * as crypto from "node:crypto";
import {
  AdminCreateUserCommand,
  AdminGetUserCommand,
  AdminInitiateAuthCommand,
  AdminSetUserPasswordCommand,
  CognitoIdentityProviderClient,
} from "@aws-sdk/client-cognito-identity-provider";
import { PublishCommand, SNSClient } from "@aws-sdk/client-sns";
import { CognitoJwtVerifier } from "aws-jwt-verify";
import { ErrorCodeEnum } from "../../contracts/errorCodes";
import { DynamoKeys } from "../../contracts/dynamoKeys";
import { UserRole } from "../../contracts/types";
import { RoleEnum, isValidRole } from "../../constant/RoleEnum";
import {
  AuthTokenDto,
  DeptAuthDto,
  DeptOtpSendDto,
  OfficerAuthDto,
  OtpSessionDto,
  UserClaimsDto,
} from "../../dto/UserClaimsDto";
import { AuthException } from "../../exception/AuthException";
import { IUserProfileRepository } from "../../repository/interfaces/IUserProfileRepository";
import { IAuthService, OfficerSummaryDto, RegisterOfficerInput } from "../interfaces/IAuthService";

const LOCAL_JWT_ISSUER = "jansetu-iam";
const OFFICER_TOKEN_TTL_SEC = 43200; // 12 hours
const OTP_TTL_SEC = 300; // 5 minutes
const OTP_MAX_ATTEMPTS = 5;
const DEFAULT_ALLOWED_EMAIL_DOMAINS = "gov.in,nic.in,nhai.org";

export class CognitoAuthServiceImpl implements IAuthService {
  private readonly cognito = new CognitoIdentityProviderClient({});
  private readonly sns = new SNSClient({});

  private readonly citizenPoolId = process.env.CITIZEN_USER_POOL_ID || "";
  private readonly citizenClientId = process.env.CITIZEN_CLIENT_ID || "";
  private readonly officerPoolId = process.env.OFFICER_USER_POOL_ID || "";
  private readonly officerClientId = process.env.OFFICER_CLIENT_ID || "";
  private readonly salt = process.env.PHONE_HASH_SALT || "jansetu-mh-2026-salt";
  private readonly jwtSecret = process.env.JWT_SECRET || process.env.PHONE_HASH_SALT || "jansetu-mh-2026-salt";
  private readonly demoMode = (process.env.ENABLE_DEMO_OTP || "true").toLowerCase() === "true";

  private citizenVerifier = this.citizenPoolId
    ? CognitoJwtVerifier.create({
        userPoolId: this.citizenPoolId,
        tokenUse: null,
        clientId: this.citizenClientId,
      })
    : null;

  private officerVerifier = this.officerPoolId
    ? CognitoJwtVerifier.create({
        userPoolId: this.officerPoolId,
        tokenUse: null,
        clientId: this.officerClientId,
      })
    : null;

  constructor(private readonly userRepo: IUserProfileRepository) {}

  private hashPhone(phone: string): string {
    return crypto.createHash("sha256").update(`${this.salt}:${phone}`).digest("hex");
  }

  private hashOtp(sessionToken: string, otp: string): string {
    return crypto.createHmac("sha256", this.salt).update(`${sessionToken}:${otp}`).digest("hex");
  }

  private safeHexEqual(a: string, b: string): boolean {
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
  }

  private maskEmail(email: string): string {
    const [local, domain] = email.split("@");
    if (!local || !domain) return "***";
    if (local.length <= 2) return `${local[0] || "*"}***@${domain}`;
    return `${local[0]}***${local[local.length - 1]}@${domain}`;
  }

  private async getAllowedDomains(): Promise<string[]> {
    try {
      const configured = await this.userRepo.getAllowedEmailDomains();
      if (configured && configured.length > 0) {
        return configured;
      }
    } catch {
      // Fallback to env allowlist if CONFIG#GLOBAL item is unavailable
    }
    return (process.env.ALLOWED_EMAIL_DOMAINS || DEFAULT_ALLOWED_EMAIL_DOMAINS)
      .split(",")
      .map((d) => d.trim().toLowerCase().replace(/^\.+/, ""))
      .filter(Boolean);
  }

  private isAllowedEmailDomain(email: string, allowlist: string[]): boolean {
    const parts = email.split("@");
    if (parts.length !== 2 || !parts[0] || !parts[1]) return false;
    const domain = parts[1].toLowerCase();
    return allowlist.some((allowed) => domain === allowed || domain.endsWith(`.${allowed}`));
  }

  private signLocalJwt(payload: {
    sub: string;
    role: RoleEnum;
    deptCode: string;
    districtCode: string;
    officeId: string;
    email: string;
    name: string;
    designation: string;
    trackingEnabled?: boolean;
  }): string {
    const now = Math.floor(Date.now() / 1000);
    const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
    const body = Buffer.from(
      JSON.stringify({
        iss: LOCAL_JWT_ISSUER,
        iat: now,
        exp: now + OFFICER_TOKEN_TTL_SEC,
        sub: payload.sub,
        "custom:role": payload.role,
        "custom:deptCode": payload.deptCode,
        "custom:districtCode": payload.districtCode,
        "custom:officeId": payload.officeId,
        email: payload.email,
        name: payload.name,
        designation: payload.designation,
        ...(payload.trackingEnabled !== undefined ? { trackingEnabled: payload.trackingEnabled } : {}),
      })
    ).toString("base64url");
    const sig = crypto
      .createHmac("sha256", this.jwtSecret)
      .update(`${header}.${body}`)
      .digest("base64url");
    return `${header}.${body}.${sig}`;
  }

  private verifyLocalJwt(token: string): Record<string, unknown> {
    const parts = token.split(".");
    if (parts.length !== 3) {
      throw new AuthException(ErrorCodeEnum.UNAUTHORIZED, "Malformed Bearer JWT.", 401);
    }
    const [header, body, sig] = parts;
    const expectedSig = crypto
      .createHmac("sha256", this.jwtSecret)
      .update(`${header}.${body}`)
      .digest("base64url");
    if (!this.safeHexEqual(sig, expectedSig)) {
      throw new AuthException(ErrorCodeEnum.UNAUTHORIZED, "Invalid JWT signature.", 401);
    }
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Record<string, unknown>;
    const exp = Number(payload.exp || 0);
    if (!exp || exp < Math.floor(Date.now() / 1000)) {
      throw new AuthException(ErrorCodeEnum.UNAUTHORIZED, "JWT expired.", 401);
    }
    return payload;
  }

  // Deterministic Cognito password for verified phone OTP citizens so Cognito issues real RS256 JWTs
  private deriveCitizenSecret(phone: string): string {
    const digest = crypto.createHmac("sha256", this.salt).update(`citizen:${phone}`).digest("hex");
    return `Js!${digest.slice(0, 18)}9A`;
  }

  async sendCitizenOtp(phoneNumber: string, locale = "en"): Promise<OtpSessionDto> {
    if (!/^\+91\d{10}$/.test(phoneNumber)) {
      throw new AuthException(
        ErrorCodeEnum.VALIDATION_ERROR,
        "Invalid Indian mobile number format. Use +91 followed by 10 digits.",
        400
      );
    }

    const sessionToken = `sess_otp_${crypto.randomBytes(8).toString("hex")}`;
    const otpCode = this.demoMode
      ? process.env.DEMO_OTP_CODE || "482910"
      : String(crypto.randomInt(100000, 999999));
    const expiresAt = Math.floor(Date.now() / 1000) + 300;

    await this.userRepo.saveOtpSession({
      PK: DynamoKeys.otpPk(sessionToken),
      SK: "META",
      phoneNumber,
      otpHash: this.hashOtp(sessionToken, otpCode),
      locale,
      expiresAt,
    });

    if (!this.demoMode) {
      await this.sns.send(
        new PublishCommand({
          PhoneNumber: phoneNumber,
          Message: `Your JanSetu verification code is ${otpCode}. Valid for 5 minutes.`,
          MessageAttributes: {
            "AWS.SNS.SMS.SMSType": {
              DataType: "String",
              StringValue: "Transactional",
            },
          },
        })
      );
    }

    return {
      sessionToken,
      expiresInSeconds: 300,
      resendAvailableInSeconds: 30,
      demoMode: this.demoMode,
      ...(this.demoMode ? { demoOtpHint: otpCode } : {}),
    };
  }

  async verifyCitizenOtp(sessionToken: string, otpCode: string): Promise<AuthTokenDto> {
    const session = await this.userRepo.getOtpSession(sessionToken);
    if (!session || !session.phoneNumber || session.expiresAt < Math.floor(Date.now() / 1000)) {
      throw new AuthException(ErrorCodeEnum.UNAUTHORIZED, "OTP session expired or invalid.", 401);
    }
    const phoneNumber = session.phoneNumber;
    const locale = session.locale || "en";

    const normalizedOtp = otpCode.trim();
    const expected = this.hashOtp(sessionToken, normalizedOtp);
    const demoOverrideValid =
      this.demoMode && (normalizedOtp === "482910" || normalizedOtp === "123456");
    if (expected !== session.otpHash && !demoOverrideValid) {
      throw new AuthException(ErrorCodeEnum.UNAUTHORIZED, "Invalid OTP code entered.", 401);
    }

    await this.userRepo.deleteOtpSession(sessionToken);
    return this.issueCitizenCognitoTokens(phoneNumber, locale);
  }

  private firebaseCertsCache: { certs: Record<string, string>; expiresAt: number } | null = null;

  private async getFirebaseCerts(): Promise<Record<string, string>> {
    const now = Date.now();
    if (this.firebaseCertsCache && this.firebaseCertsCache.expiresAt > now) {
      return this.firebaseCertsCache.certs;
    }
    const resp = await fetch(
      "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com"
    );
    if (!resp.ok) {
      throw new AuthException(ErrorCodeEnum.INTERNAL_ERROR, "Failed to fetch Firebase public keys.", 500);
    }
    const certs = (await resp.json()) as Record<string, string>;
    const cc = resp.headers.get("cache-control") || "";
    const maxAgeMatch = cc.match(/max-age=(\d+)/);
    const ttlMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600 * 1000;
    this.firebaseCertsCache = { certs, expiresAt: now + ttlMs };
    return certs;
  }

  async verifyCitizenFirebaseToken(firebaseIdToken: string, locale = "en"): Promise<AuthTokenDto> {
    const token = (firebaseIdToken || "").trim();
    const parts = token.split(".");
    if (parts.length !== 3) {
      throw new AuthException(ErrorCodeEnum.UNAUTHORIZED, "Invalid Firebase ID token format.", 401);
    }
    const [headerB64, payloadB64, sigB64] = parts;
    let header: { kid?: string; alg?: string };
    let payload: {
      aud?: string;
      iss?: string;
      exp?: number;
      sub?: string;
      phone_number?: string;
    };
    try {
      header = JSON.parse(Buffer.from(headerB64, "base64url").toString("utf8"));
      payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    } catch {
      throw new AuthException(ErrorCodeEnum.UNAUTHORIZED, "Malformed Firebase ID token.", 401);
    }

    const projectId = process.env.FIREBASE_PROJECT_ID || "authentication-19993";
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      header.alg !== "RS256" ||
      !header.kid ||
      payload.aud !== projectId ||
      payload.iss !== `https://securetoken.google.com/${projectId}` ||
      !payload.exp ||
      payload.exp <= nowSec
    ) {
      throw new AuthException(ErrorCodeEnum.UNAUTHORIZED, "Expired or invalid Firebase token claims.", 401);
    }

    const certs = await this.getFirebaseCerts();
    const cert = certs[header.kid];
    if (!cert) {
      throw new AuthException(ErrorCodeEnum.UNAUTHORIZED, "Unknown Firebase signing key.", 401);
    }

    const verifier = crypto.createVerify("RSA-SHA256");
    verifier.update(`${headerB64}.${payloadB64}`);
    const sigValid = verifier.verify(cert, Buffer.from(sigB64, "base64url"));
    if (!sigValid) {
      throw new AuthException(ErrorCodeEnum.UNAUTHORIZED, "Invalid Firebase token signature.", 401);
    }

    const phoneNumber = (payload.phone_number || "").trim();
    if (!/^\+91[6-9]\d{9}$/.test(phoneNumber)) {
      throw new AuthException(
        ErrorCodeEnum.VALIDATION_ERROR,
        "Only verified Indian (+91) mobile numbers are allowed.",
        400
      );
    }

    return this.issueCitizenCognitoTokens(phoneNumber, locale);
  }

  private async issueCitizenCognitoTokens(phoneNumber: string, locale: string): Promise<AuthTokenDto> {
    const internalPwd = this.deriveCitizenSecret(phoneNumber);
    let subUuid: string;

    try {
      const existing = await this.cognito.send(
        new AdminGetUserCommand({ UserPoolId: this.citizenPoolId, Username: phoneNumber })
      );
      subUuid = existing.UserAttributes?.find((a) => a.Name === "sub")?.Value || "";
    } catch {
      const created = await this.cognito.send(
        new AdminCreateUserCommand({
          UserPoolId: this.citizenPoolId,
          Username: phoneNumber,
          UserAttributes: [
            { Name: "phone_number", Value: phoneNumber },
            { Name: "phone_number_verified", Value: "true" },
          ],
          MessageAction: "SUPPRESS",
        })
      );
      subUuid = created.User?.Attributes?.find((a) => a.Name === "sub")?.Value || "";
    }

    await this.cognito.send(
      new AdminSetUserPasswordCommand({
        UserPoolId: this.citizenPoolId,
        Username: phoneNumber,
        Password: internalPwd,
        Permanent: true,
      })
    );

    const authResp = await this.cognito.send(
      new AdminInitiateAuthCommand({
        UserPoolId: this.citizenPoolId,
        ClientId: this.citizenClientId,
        AuthFlow: "ADMIN_USER_PASSWORD_AUTH",
        AuthParameters: {
          USERNAME: phoneNumber,
          PASSWORD: internalPwd,
        },
      })
    );

    const result = authResp.AuthenticationResult;
    if (!result?.AccessToken || !result?.IdToken) {
      throw new AuthException(ErrorCodeEnum.INTERNAL_ERROR, "Cognito token issuance failed.", 500);
    }

    const profile = await this.userRepo.upsertCitizenProfile(
      subUuid,
      this.hashPhone(phoneNumber),
      locale
    );

    return {
      accessToken: result.AccessToken,
      idToken: result.IdToken,
      refreshToken: result.RefreshToken || "",
      expiresIn: result.ExpiresIn || 86400,
      user: {
        userId: subUuid,
        role: "CITIZEN",
        reputationScore: profile.reputationScore ?? 100,
      },
    };
  }

  async sendDeptOtp(email: string, portal: "DEPT" | "ADMIN" = "DEPT"): Promise<DeptOtpSendDto> {
    const normalizedEmail = (email || "").trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!normalizedEmail || !emailRegex.test(normalizedEmail)) {
      throw new AuthException(ErrorCodeEnum.VALIDATION_ERROR, "A valid email address is required.", 400);
    }

    const allowlist = await this.getAllowedDomains();
    if (!this.isAllowedEmailDomain(normalizedEmail, allowlist)) {
      throw new AuthException(
        ErrorCodeEnum.VALIDATION_ERROR,
        `Email domain is not in the authorized allowlist (${allowlist.join(", ")}).`,
        400
      );
    }

    const normalizedPortal: "DEPT" | "ADMIN" = portal === "ADMIN" ? "ADMIN" : "DEPT";
    const sessionToken = `sess_dept_otp_${crypto.randomBytes(8).toString("hex")}`;
    const otpCode = this.demoMode
      ? process.env.DEMO_OTP_CODE || "482910"
      : String(crypto.randomInt(100000, 999999));
    const expiresAt = Math.floor(Date.now() / 1000) + OTP_TTL_SEC;

    await this.userRepo.saveOtpSession({
      PK: DynamoKeys.otpPk(sessionToken),
      SK: "META",
      email: normalizedEmail,
      portal: normalizedPortal,
      purpose: "DEPT_EMAIL",
      otpHash: this.hashOtp(sessionToken, otpCode),
      attempts: 0,
      maxAttempts: OTP_MAX_ATTEMPTS,
      expiresAt,
    });

    return {
      sessionToken,
      expiresInSec: OTP_TTL_SEC,
      maskedEmail: this.maskEmail(normalizedEmail),
      demoMode: this.demoMode,
      ...(this.demoMode ? { demoOtpHint: otpCode } : {}),
    };
  }

  async verifyDeptOtp(email: string, otp: string, sessionToken: string): Promise<DeptAuthDto> {
    const normalizedEmail = (email || "").trim().toLowerCase();
    const normalizedOtp = (otp || "").trim();
    const normalizedSession = (sessionToken || "").trim();

    if (!normalizedEmail || !normalizedOtp || !normalizedSession) {
      throw new AuthException(
        ErrorCodeEnum.VALIDATION_ERROR,
        "email, otp, and sessionToken are required.",
        400
      );
    }

    const session = await this.userRepo.getOtpSession(normalizedSession);
    if (
      !session ||
      session.purpose !== "DEPT_EMAIL" ||
      (session.email || "").toLowerCase() !== normalizedEmail
    ) {
      throw new AuthException(ErrorCodeEnum.UNAUTHORIZED, "OTP session expired or invalid.", 401);
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (session.expiresAt < nowSec) {
      await this.userRepo.deleteOtpSession(normalizedSession);
      throw new AuthException(ErrorCodeEnum.UNAUTHORIZED, "OTP session expired. Please request a new OTP.", 401);
    }

    const maxAttempts = session.maxAttempts ?? OTP_MAX_ATTEMPTS;
    if ((session.attempts ?? 0) >= maxAttempts) {
      await this.userRepo.deleteOtpSession(normalizedSession);
      throw new AuthException(
        ErrorCodeEnum.UNAUTHORIZED,
        "Maximum OTP attempts exceeded. Please request a new OTP.",
        401
      );
    }

    const expected = this.hashOtp(normalizedSession, normalizedOtp);
    const demoOverrideValid =
      this.demoMode && (normalizedOtp === "482910" || normalizedOtp === "123456");
    if (!this.safeHexEqual(expected, session.otpHash) && !demoOverrideValid) {
      const updatedAttempts = await this.userRepo.incrementOtpAttempts(normalizedSession);
      if (updatedAttempts >= maxAttempts) {
        await this.userRepo.deleteOtpSession(normalizedSession);
        throw new AuthException(
          ErrorCodeEnum.UNAUTHORIZED,
          "Maximum OTP attempts exceeded. Please request a new OTP.",
          401
        );
      }
      throw new AuthException(ErrorCodeEnum.UNAUTHORIZED, "Invalid OTP code entered.", 401);
    }

    await this.userRepo.deleteOtpSession(normalizedSession);

    const profile = await this.userRepo.findOfficerByEmail(normalizedEmail);
    let userId: string;
    let role: RoleEnum;
    let deptCode: string;
    let districtCode: string;
    let officeId: string;
    let name: string;
    let designation: string;

    if (profile) {
      if (!isValidRole(profile.role)) {
        throw new AuthException(ErrorCodeEnum.UNAUTHORIZED, "Officer account has missing or invalid role.", 401);
      }
      userId = profile.officerId || profile.PK.replace(/^USER#/, "");
      role = profile.role;
      deptCode = (profile.deptCode || "RD").toUpperCase();
      districtCode = (profile.districtCode || "MUS").toUpperCase();
      officeId = (profile.officeId || `${deptCode}_${districtCode}_HQ`).replace(/^OFFICE#/, "");
      name = profile.name || normalizedEmail.split("@")[0];
      designation = profile.designation || (role === RoleEnum.ADMIN ? "System Administrator" : "Department Head");
    } else if (this.demoMode) {
      const isAdminPortal = session.portal === "ADMIN";
      const localPart = normalizedEmail.split("@")[0] || "officer";
      userId = `usr_${crypto.createHash("sha256").update(normalizedEmail).digest("hex").slice(0, 10)}`;
      role = isAdminPortal ? RoleEnum.ADMIN : RoleEnum.DEPT_HEAD;
      deptCode = isAdminPortal ? "ALL" : "RD";
      districtCode = isAdminPortal ? "ALL" : "MUS";
      officeId = isAdminPortal ? "ALL_OFFICES" : `RD_MUS_HQ`;
      name = localPart.replace(/[._-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
      designation = isAdminPortal ? "State Admin" : normalizedEmail.endsWith("@nhai.org") ? "Project Director (NHAI)" : "Department Head";
    } else {
      throw new AuthException(ErrorCodeEnum.UNAUTHORIZED, "No registered officer profile found for this email.", 401);
    }

    const accessToken = this.signLocalJwt({
      sub: userId,
      role,
      deptCode,
      districtCode,
      officeId,
      email: normalizedEmail,
      name,
      designation,
    });

    return {
      accessToken,
      expiresInSec: OFFICER_TOKEN_TTL_SEC,
      user: {
        userId,
        role,
        deptCode,
        districtCode,
        officeId,
        name,
        designation,
        email: normalizedEmail,
      },
    };
  }

  async loginJe(
    identifier: string,
    pinOrOtp: string,
    authType: "PIN" | "OTP" = "PIN",
    trackingEnabled?: boolean
  ): Promise<DeptAuthDto> {
    const normalizedId = (identifier || "").trim();
    const secret = (pinOrOtp || "").trim();
    if (!normalizedId || !secret) {
      throw new AuthException(
        ErrorCodeEnum.VALIDATION_ERROR,
        "identifier and pinOrOtp are required.",
        400
      );
    }

    const profile = await this.userRepo.findOfficerByIdentifier(normalizedId);
    const demoCodeValid =
      this.demoMode && (secret === "1234" || secret === "482910" || secret === "123456");

    let userId: string;
    let deptCode: string;
    let districtCode: string;
    let officeId: string;
    let name: string;
    let designation: string;
    let email: string;

    if (profile) {
      if (profile.role && profile.role !== RoleEnum.FIELD_JE && !this.demoMode) {
        throw new AuthException(
          ErrorCodeEnum.CROSS_DEPARTMENT_FORBIDDEN,
          "This login endpoint is restricted to Field JE accounts.",
          403
        );
      }
      if (authType === "PIN" && profile.pinHash) {
        const expectedPinHash = crypto
          .createHmac("sha256", this.salt)
          .update(`${profile.PK}:${secret}`)
          .digest("hex");
        if (!this.safeHexEqual(expectedPinHash, profile.pinHash) && !demoCodeValid) {
          throw new AuthException(ErrorCodeEnum.UNAUTHORIZED, "Invalid Field JE PIN.", 401);
        }
      } else if (!demoCodeValid) {
        throw new AuthException(ErrorCodeEnum.UNAUTHORIZED, "Invalid Field JE credentials.", 401);
      }

      userId = profile.officerId || profile.PK.replace(/^USER#/, "");
      deptCode = (profile.deptCode || "RD").toUpperCase();
      districtCode = (profile.districtCode || "MUS").toUpperCase();
      officeId = (profile.officeId || `${deptCode}_${districtCode}_HQ`).replace(/^OFFICE#/, "");
      name = profile.name || normalizedId;
      designation = profile.designation || "Junior Engineer";
      email = profile.email || "";
    } else if (this.demoMode && demoCodeValid) {
      userId = `je_${crypto.createHash("sha256").update(normalizedId.toLowerCase()).digest("hex").slice(0, 8)}`;
      deptCode = "RD";
      districtCode = "MUS";
      officeId = "RD_MUS_KW";
      name = normalizedId.includes("@") ? normalizedId.split("@")[0] : `JE ${normalizedId}`;
      designation = "Junior Engineer";
      email = normalizedId.includes("@") ? normalizedId.toLowerCase() : `${userId}@gov.in`;
    } else {
      throw new AuthException(ErrorCodeEnum.UNAUTHORIZED, "Invalid Field JE identifier or credentials.", 401);
    }

    const accessToken = this.signLocalJwt({
      sub: userId,
      role: RoleEnum.FIELD_JE,
      deptCode,
      districtCode,
      officeId,
      email,
      name,
      designation,
      trackingEnabled,
    });

    return {
      accessToken,
      expiresInSec: OFFICER_TOKEN_TTL_SEC,
      user: {
        userId,
        role: RoleEnum.FIELD_JE,
        deptCode,
        districtCode,
        officeId,
        name,
        designation,
        email,
        ...(trackingEnabled !== undefined ? { trackingEnabled } : {}),
      },
    };
  }

  async loginOfficer(
    email: string,
    password: string,
    _mfaCode?: string,
    expectedDistrict?: string,
    expectedDept?: string,
    expectedRole?: string
  ): Promise<OfficerAuthDto> {
    let authResp;
    try {
      authResp = await this.cognito.send(
        new AdminInitiateAuthCommand({
          UserPoolId: this.officerPoolId,
          ClientId: this.officerClientId,
          AuthFlow: "ADMIN_USER_PASSWORD_AUTH",
          AuthParameters: {
            USERNAME: email,
            PASSWORD: password,
          },
        })
      );
    } catch {
      throw new AuthException(ErrorCodeEnum.UNAUTHORIZED, "Invalid officer email or password.", 401);
    }

    const result = authResp.AuthenticationResult;
    if (!result?.AccessToken || !result?.IdToken) {
      throw new AuthException(ErrorCodeEnum.UNAUTHORIZED, "Officer authentication challenge failed.", 401);
    }

    const cognitoUser = await this.cognito.send(
      new AdminGetUserCommand({ UserPoolId: this.officerPoolId, Username: email })
    );
    const attrMap = new Map(cognitoUser.UserAttributes?.map((a) => [a.Name, a.Value]) || []);
    const sub = attrMap.get("sub") || "";
    const profile = await this.userRepo.findUserById(sub);

    const districtCode = attrMap.get("custom:districtCode") || profile?.districtCode || "MUS";
    const departmentCode = attrMap.get("custom:deptCode") || profile?.deptCode || "RD";
    const rawRole = attrMap.get("custom:role") || profile?.role || "";
    if (!isValidRole(rawRole)) {
      throw new AuthException(
        ErrorCodeEnum.UNAUTHORIZED,
        "Officer account has missing or invalid role.",
        401
      );
    }
    const role = rawRole;
    const officeIdRaw = attrMap.get("custom:officeId") || profile?.officeId || "ALL_OFFICES";
    // Strip OFFICE# if ever mistakenly stored, preserving clean officeId rule
    const cleanOfficeId = officeIdRaw.replace(/^OFFICE#/, "");

    if (role !== "ADMIN") {
      const reqRole = expectedRole?.toUpperCase();
      const reqDist = expectedDistrict?.toUpperCase();
      const reqDept = expectedDept?.toUpperCase();
      if (
        (reqRole && reqRole !== role) ||
        (reqDist && reqDist !== "ALL" && reqDist !== districtCode) ||
        (reqDept && reqDept !== departmentCode)
      ) {
        throw new AuthException(
          ErrorCodeEnum.CROSS_DEPARTMENT_FORBIDDEN,
          `Access denied: account is registered for ${districtCode} • ${departmentCode} (${role}).`,
          403
        );
      }
    }

    return {
      accessToken: result.AccessToken,
      idToken: result.IdToken,
      refreshToken: result.RefreshToken || "",
      expiresIn: result.ExpiresIn || 86400,
      officer: {
        officerId: profile?.officerId || sub,
        name: profile?.name || email.split("@")[0],
        designation: profile?.designation || "Municipal Officer",
        role,
        departmentCode,
        officeId: cleanOfficeId,
        jurisdictionType: districtCode === "SAT" ? "RURAL" : districtCode === "ALL" ? "ALL" : "URBAN",
        districtCode,
      },
    };
  }

  async registerOfficerAccount(input: RegisterOfficerInput): Promise<OfficerSummaryDto> {
    const email = input.email.trim().toLowerCase();
    const districtCode = input.districtCode.trim().toUpperCase();
    const departmentCode = input.departmentCode.trim().toUpperCase();
    const officeId = `${districtCode}_HQ`;
    const prefix = input.role === "DEPT_HEAD" ? "off_head_" : "off_lead_";
    const officerId = `${prefix}${crypto.randomBytes(4).toString("hex")}`;

    let sub = "";
    try {
      const created = await this.cognito.send(
        new AdminCreateUserCommand({
          UserPoolId: this.officerPoolId,
          Username: email,
          MessageAction: "SUPPRESS",
          UserAttributes: [
            { Name: "email", Value: email },
            { Name: "email_verified", Value: "true" },
            { Name: "name", Value: input.name.trim() },
            { Name: "custom:role", Value: input.role },
            { Name: "custom:deptCode", Value: departmentCode },
            { Name: "custom:districtCode", Value: districtCode },
            { Name: "custom:officeId", Value: officeId },
          ],
        })
      );
      sub = created.User?.Attributes?.find((a) => a.Name === "sub")?.Value || "";
    } catch (err) {
      if ((err as { name?: string })?.name === "UsernameExistsException") {
        const existing = await this.cognito.send(
          new AdminGetUserCommand({ UserPoolId: this.officerPoolId, Username: email })
        );
        sub = existing.UserAttributes?.find((a) => a.Name === "sub")?.Value || "";
      } else {
        const msg = err instanceof Error ? err.message : "Cognito user creation failed";
        throw new AuthException(ErrorCodeEnum.VALIDATION_ERROR, msg, 400);
      }
    }

    try {
      await this.cognito.send(
        new AdminSetUserPasswordCommand({
          UserPoolId: this.officerPoolId,
          Username: email,
          Password: input.password,
          Permanent: true,
        })
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Password does not meet Cognito policy (min 8 chars, upper, lower, number, symbol).";
      throw new AuthException(ErrorCodeEnum.VALIDATION_ERROR, msg, 400);
    }

    if (!sub) {
      const fetched = await this.cognito.send(
        new AdminGetUserCommand({ UserPoolId: this.officerPoolId, Username: email })
      );
      sub = fetched.UserAttributes?.find((a) => a.Name === "sub")?.Value || email;
    }

    const now = new Date().toISOString();
    await this.userRepo.saveOfficerProfile({
      PK: DynamoKeys.userPk(sub),
      SK: DynamoKeys.userProfileSk(),
      GSI1_PK: `ROLE#${input.role}`,
      GSI1_SK: `${districtCode}#${departmentCode}#${email}`,
      role: input.role,
      email,
      officerId,
      name: input.name.trim(),
      designation: input.designation.trim(),
      deptCode: departmentCode,
      districtCode,
      officeId,
      updatedAt: now,
    });

    return {
      officerId,
      name: input.name.trim(),
      email,
      designation: input.designation.trim(),
      role: input.role,
      departmentCode,
      districtCode,
      officeId,
      officeName: `${districtCode} Civic HQ`,
      activeAssignedCount: 0,
      createdAt: now,
    };
  }

  async listOfficersByRole(
    role: string,
    districtCode?: string,
    deptCode?: string
  ): Promise<OfficerSummaryDto[]> {
    const profiles = await this.userRepo.listOfficersByRole(role, districtCode, deptCode);
    return profiles.map((p) => ({
      officerId: p.officerId || p.PK.replace(/^USER#/, ""),
      name: p.name || p.email || "Officer",
      email: p.email || "",
      designation: p.designation || (role === "DEPT_HEAD" ? "Department Head" : "Lead Officer"),
      role: p.role,
      departmentCode: p.deptCode || "RD",
      districtCode: p.districtCode || "SAN",
      officeId: (p.officeId || "SAN_HQ").replace(/^OFFICE#/, ""),
      officeName: `${p.districtCode || "SAN"} Civic HQ`,
      activeAssignedCount: 0,
      createdAt: p.updatedAt,
    }));
  }

  async authorizeRequest(jwtToken: string, rawPath: string, method: string): Promise<UserClaimsDto> {
    const parts = jwtToken.split(".");
    if (parts.length !== 3) {
      throw new AuthException(ErrorCodeEnum.UNAUTHORIZED, "Malformed Bearer JWT.", 401);
    }

    const decoded = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")) as {
      iss?: string;
    };

    const isLocalToken = decoded.iss === LOCAL_JWT_ISSUER;
    const isOfficerPool = Boolean(decoded.iss && this.officerPoolId && decoded.iss.includes(this.officerPoolId));
    const isCitizenPool = Boolean(decoded.iss && this.citizenPoolId && decoded.iss.includes(this.citizenPoolId));

    let payload: Record<string, unknown>;
    let sub: string;
    let profile = null;

    if (isLocalToken) {
      payload = this.verifyLocalJwt(jwtToken);
      sub = String(payload.sub || "");
      if (!sub) {
        throw new AuthException(ErrorCodeEnum.UNAUTHORIZED, "Missing JWT subject.", 401);
      }
      profile = await this.userRepo.findUserById(sub);
    } else if (isOfficerPool || isCitizenPool) {
      const verifier = isOfficerPool ? this.officerVerifier : this.citizenVerifier;
      if (!verifier) {
        throw new AuthException(ErrorCodeEnum.INTERNAL_ERROR, "JWT verifier not configured.", 500);
      }
      payload = (await verifier.verify(jwtToken)) as Record<string, unknown>;
      sub = String(payload.sub || "");
      // Access tokens omit custom:* attributes — always fall back cleanly to DynamoDB USER#<sub> PROFILE
      profile = await this.userRepo.findUserById(sub);
    } else {
      throw new AuthException(ErrorCodeEnum.UNAUTHORIZED, "Untrusted JWT issuer.", 401);
    }

    const rawRole = isCitizenPool
      ? RoleEnum.CITIZEN
      : String(payload["custom:role"] || profile?.role || "");
    if (!isValidRole(rawRole)) {
      throw new AuthException(ErrorCodeEnum.UNAUTHORIZED, "Missing or unknown role claim.", 401);
    }
    const role: UserRole = rawRole;

    const claims: UserClaimsDto = {
      userId: sub,
      role,
      deptCode: String(payload["custom:deptCode"] || profile?.deptCode || (role === RoleEnum.CITIZEN ? "NONE" : "RD")),
      officeId: String(payload["custom:officeId"] || profile?.officeId || "NONE").replace(/^OFFICE#/, ""),
      districtCode: String(payload["custom:districtCode"] || profile?.districtCode || "ALL"),
    };

    // Route-level RBAC Enforcement (Blueprint & NFR-3.4)
    if (rawPath.startsWith("/v1/admin/") && claims.role !== RoleEnum.ADMIN) {
      throw new AuthException(ErrorCodeEnum.CROSS_DEPARTMENT_FORBIDDEN, "Admin role required.", 403);
    }
    if (
      rawPath.startsWith("/v1/dept/") &&
      claims.role !== RoleEnum.DEPT_HEAD &&
      claims.role !== RoleEnum.ADMIN
    ) {
      throw new AuthException(
        ErrorCodeEnum.CROSS_DEPARTMENT_FORBIDDEN,
        "Department Head or Admin role required.",
        403
      );
    }
    if (rawPath.startsWith("/v1/workforce/") && claims.role === RoleEnum.CITIZEN) {
      throw new AuthException(
        ErrorCodeEnum.CROSS_DEPARTMENT_FORBIDDEN,
        "Workforce portal restricted to verified officers.",
        403
      );
    }
    if (
      method.toUpperCase() === "POST" &&
      /^\/v1\/voting\/[^/]+\/vote$/.test(rawPath) &&
      claims.role !== RoleEnum.CITIZEN
    ) {
      throw new AuthException(
        ErrorCodeEnum.CITIZEN_ROLE_REQUIRED,
        "Only verified citizens may vote on repairs.",
        403
      );
    }

    return claims;
  }
}
