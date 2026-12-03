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
