export interface JeLoginReq {
  identifier: string;
  pinOrOtp: string;
  authType?: "PIN" | "OTP";
  trackingEnabled?: boolean;
}
