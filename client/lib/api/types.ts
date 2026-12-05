import type { BusinessType, CountryCode, CurrencyCode } from "@/lib/business";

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
export type AccessToken = { token: string; expiresAt: number; session: number };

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

export type NotificationCategory =
  | "SECURITY"
  | "ACCOUNT"
  | "SYSTEM"
  | "BUSINESS";
export type NotificationChannel = "IN_APP" | "DESKTOP" | "EMAIL";
export type NotificationPriority = "LOW" | "NORMAL" | "HIGH";

export type AppNotification = {
  id: string;
  seq: string;
  type: string;
  category: NotificationCategory;
  priority: NotificationPriority;
  title: string;
  body: string;
  link: string | null;
  data: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
};

export type NotificationPreference = {
  category: NotificationCategory;
  channels: {
    channel: NotificationChannel;
    enabled: boolean;
    locked: boolean;
  }[];
};

export type NotificationPreferenceChange = {
  category: NotificationCategory;
  channel: NotificationChannel;
  enabled: boolean;
};

export type NotificationSound = "default" | "alert" | "soft";

export type DeviceNotificationSettings = {
  desktop: boolean;
  sound: boolean;
  soundName: NotificationSound;
  volume: number;
  runInBackground: boolean;
  startWithWindows: boolean;
  muteUntil: number | null;
};

export type NotificationStreamEvent =
  | {
      kind: "notification";
      item: AppNotification & { desktop: boolean };
      sound: { name: NotificationSound; volume: number } | null;
    }
  | { kind: "ready"; unreadCount: number; truncated: boolean }
  | { kind: "read"; ids: string[]; all: boolean }
  | { kind: "removed"; id: string };

export type NotificationOpenTarget = { id: string; link: string | null };

export type MarketingConsent = {
  subscribed: boolean;
  updatedAt: string | null;
  deliverable: boolean;
};

export type CompanyStatus = "ACTIVE" | "SUSPENDED";

export type CompanySummary = {
  id: string;
  name: string;
  businessType: BusinessType;
  status: CompanyStatus;
  role: string;
};

export type Company = {
  id: string;
  name: string;
  businessType: BusinessType;
  country: CountryCode;
  city: string;
  address: string | null;
  currency: CurrencyCode;
  secondaryCurrencies: CurrencyCode[];
  timezone: string;
  contactEmail: string | null;
  contactPhone: string | null;
  status: CompanyStatus;
  createdAt: string;
  updatedAt: string;
  role: string;
  permissions: CompanyPermission[];
};

export type CompanyRole =
  | "OWNER"
  | "MANAGER"
  | "SUPERVISOR"
  | "CASHIER"
  | "ATTENDANT"
  | "STOCKIST"
  | "ACCOUNTANT"
  | "RECEPTIONIST"
  | "KITCHEN_STAFF"
  | "AUDITOR";

export type CompanyPermission =
  | "company.view"
  | "company.settings"
  | "establishments.manage"
  | "members.manage"
  | "audit.view"
  | "products.view"
  | "products.manage"
  | "stock.view"
  | "stock.manage"
  | "stock.transfer"
  | "sales.create"
  | "sales.view"
  | "sales.void"
  | "sales.refund"
  | "tills.open"
  | "tills.manage"
  | "orders.create"
  | "orders.prepare"
  | "stays.manage"
  | "stays.charge"
  | "reports.view"
  | "payments.view"
  | "exports.create";

export type CompanyUpdate = Partial<{
  name: string;
  businessType: BusinessType;
  city: string;
  address: string;
  timezone: string;
  contactEmail: string;
  contactPhone: string;
}>;

export type Establishment = {
  id: string;
  name: string;
  type: BusinessType;
  city: string | null;
  address: string | null;
  phone: string | null;
  latitude: number | null;
  longitude: number | null;
  geoPrecision: "ADDRESS" | "CITY" | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

export type EstablishmentInput = {
  name: string;
  type: BusinessType;
  city?: string;
  address?: string;
  phone?: string;
};

/** Empty strings clear city, address and phone. */
export type EstablishmentUpdate = Partial<{
  name: string;
  type: BusinessType;
  city: string;
  address: string;
  phone: string;
  isActive: boolean;
}>;

export type MemberLocation = { id: string; name: string };

export type Member = {
  id: string;
  userId: string;
  name: string;
  email: string;
  phone: string | null;
  role: CompanyRole;
  status: "ACTIVE" | "INVITED" | "DISABLED";
  /** true: every location, including ones added later. */
  allEstablishments: boolean;
  establishments: MemberLocation[];
  hasPin: boolean;
  joinedAt: string | null;
  createdAt: string;
};

export type MyMembership = Member & { pinUpdatedAt: string | null };

export type MemberUpdate = Partial<{
  role: CompanyRole;
  allEstablishments: boolean;
  establishmentIds: string[];
}>;

export type InvitationInput = {
  email: string;
  role: CompanyRole;
  /** Leave `establishmentIds` empty when true. */
  allEstablishments: boolean;
  establishmentIds: string[];
};

export type Invitation = {
  id: string;
  email: string;
  role: CompanyRole;
  allEstablishments: boolean;
  establishments: MemberLocation[];
  invitedBy: { id: string; name: string } | null;
  sendCount: number;
  sentAt: string;
  expiresAt: string;
  expired: boolean;
  createdAt: string;
};

/** What the invitation page on the website shows. */
export type InvitationLookup = {
  email: string;
  company: { name: string; businessType: BusinessType; city: string };
  role: CompanyRole;
  allEstablishments: boolean;
  establishments: string[];
  invitedBy: string | null;
  expiresAt: string;
  /** NEW: sign up on the page. EXISTING: sign in, then join. */
  account: "NEW" | "EXISTING";
};

export type InvitationAcceptInput = {
  name: string;
  phone?: string;
  password: string;
  pin?: string;
};

export type AuditChange = { from: unknown; to: unknown };

export type AuditLogItem = {
  id: string;
  action: string;
  targetType: string;
  targetId: string | null;
  changes: Record<string, AuditChange> | null;
  actor: { id: string; name: string } | null;
  ipAddress: string | null;
  occurredAt: string;
};
