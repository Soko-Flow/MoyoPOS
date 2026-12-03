export type PageMeta = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  hasPrev: boolean;
};

export type ApiEnvelope<T> = { data: T; meta?: PageMeta };

export type ApiErrorBody = {
  status: number;
  code: string;
  message: string;
  requestId?: string;
  details?: unknown;
};

export type IpcResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: ApiErrorBody };

export type MfaMethod = "AUTHENTICATOR_APP" | "EMAIL_OTP" | "RECOVERY_CODE";
export type AuthState = "unknown" | "signedIn" | "signedOut";
export type AccessToken = { token: string; expiresAt: number };

export type AuthUser = { id: string; name: string; email: string };

export type SignInResult =
  | {
      status: "signedIn";
      user: AuthUser;
      isNewUser?: boolean;
      recoveryCodesRemaining?: number;
    }
  | {
      status: "mfaRequired";
      methods: MfaMethod[];
      emailCodeSent: boolean;
      expiresAt: string;
      isNewUser?: boolean;
    };

export type Me = {
  id: string;
  name: string;
  email: string;
  emailVerifiedAt: string | null;
  createdAt: string;
};

export type AuthSession = {
  id: string;
  deviceName: string | null;
  ipAddress: string | null;
  country: string | null;
  city: string | null;
  createdAt: string;
  lastSeenAt: string | null;
  platform: string | null;
  appVersion: string | null;
  current: boolean;
};

export type Passkey = {
  id: string;
  name: string;
  deviceType: string;
  synced: boolean;
  createdAt: string;
  lastUsedAt: string | null;
};

export type TurnstileAction = "register" | "resend-code" | "forgot-password";

export type ReauthMethod = "PASSWORD" | "PASSKEY" | MfaMethod;

export type ReauthBody =
  | { method: "PASSWORD"; password: string }
  | { method: MfaMethod; code: string };

export type ReauthResult = { authenticatedAt: string; expiresAt: string };

export type MfaMethodStatus = { enabled: boolean; enabledAt: string | null };

export type MfaStatus = {
  enabled: boolean;
  authenticatorApp: MfaMethodStatus;
  email: MfaMethodStatus;
  recoveryCodesRemaining: number;
};

export type AuthenticatorSetup = { secret: string; otpauthUrl: string };

export type MfaEnableResult = {
  enabled: true;
  recoveryCodes: string[] | null;
};

export type ChangePasswordResult = { message: string; revokedSessions: number };

export type SocialProvider = "GOOGLE";

export type LinkedAccount = { provider: SocialProvider; connectedAt: string };

export type ReauthInfo = { methods: ReauthMethod[]; fresh: boolean };

export type MfaProof = { method: MfaMethod; code: string };

export type ActivityItem = {
  id: string;
  event: string;
  level: "INFO" | "WARN" | "CRITICAL";
  outcome: "SUCCESS" | "FAILURE";
  occurredAt: string;
  deviceName: string | null;
  ipAddress: string | null;
  location: string | null;
  current: boolean;
  details: Record<string, unknown>;
};
