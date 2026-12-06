export type PageMeta = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  hasPrev: boolean;
};

export type ApiEnvelope<T> = { data: T; meta?: PageMeta };
export type Paged<T> = { items: T[]; meta: PageMeta };

export type ApiErrorBody = {
  status: number;
  code: string;
  message: string;
  requestId?: string;
  details?: unknown;
};

/* ---------------------------------- Auth ---------------------------------- */

export type MfaMethod = "AUTHENTICATOR_APP" | "EMAIL_OTP" | "RECOVERY_CODE";
export type ReauthMethod = "PASSWORD" | "PASSKEY" | MfaMethod;
export type ApprovalMethod = "PASSKEY" | "AUTHENTICATOR_APP";

export type Device = {
  id: string;
  name: string;
  platform: "web";
};

export type Tokens = {
  tokenType: "Bearer";
  accessToken: string;
  accessTokenExpiresIn: number;
  refreshToken: string;
  refreshTokenExpiresAt: string;
};

export type AuthUser = { id: string; name: string; email: string };

export type LoginSuccess = {
  user: AuthUser;
  session: { id: string; expiresAt: string };
  tokens: Tokens;
  recoveryCodesRemaining?: number;
};

export type MfaPending = {
  mfaRequired: true;
  mfaToken: string;
  methods: MfaMethod[];
  emailCodeSent: boolean;
  expiresAt: string;
};

export type LoginResult = LoginSuccess | MfaPending;

export type Me = {
  id: string;
  name: string;
  email: string;
  emailVerifiedAt: string | null;
  createdAt: string;
};

export type ReauthBody =
  | { method: "PASSWORD"; password: string }
  | { method: MfaMethod; code: string }
  | { method: "PASSKEY"; challengeId: string; response: unknown };

/** WebAuthn options as JSON (what @simplewebauthn/server returns). */
export type PasskeyRequestOptions = Record<string, unknown> & {
  challenge: string;
};

export type Approval = {
  id: string;
  action: string;
  summary: Record<string, unknown>;
  methods: ApprovalMethod[];
  status: "PENDING" | "APPROVED" | "USED" | "EXPIRED" | string;
  expiresAt: string;
};

export type ApprovalPending = { approvalRequired: true; approval: Approval };

/* ---------------------------------- Users --------------------------------- */

export type UserStatus = "PENDING_EMAIL" | "ACTIVE" | "SUSPENDED";
export type SystemRole = "SYSTEM_ADMIN";

export type AdminUser = {
  id: string;
  name: string;
  email: string;
  status: UserStatus;
  emailVerifiedAt: string | null;
  createdAt: string;
  role: SystemRole | null;
};

export type AdminUserDetail = AdminUser & {
  updatedAt: string;
  hasPassword: boolean;
  linkedAccounts: { provider: string; createdAt: string }[];
  mfa: {
    enabled: boolean;
    methods: { type: string; verifiedAt: string }[];
    recoveryCodesRemaining: number;
  };
  passkeys: {
    id: string;
    deviceName: string | null;
    createdAt: string;
    lastUsedAt: string | null;
  }[];
  sessions: {
    id: string;
    authMethod: string;
    deviceName: string | null;
    ipAddress: string | null;
    country: string | null;
    city: string | null;
    createdAt: string;
    lastSeenAt: string | null;
  }[];
};

export type UserQuery = {
  page?: number;
  limit?: number;
  search?: string;
  status?: UserStatus;
  role?: SystemRole;
  sort?: string;
};

/* ----------------------------- Security events ---------------------------- */

export type EventLevel = "INFO" | "WARN" | "CRITICAL";
export type EventOutcome = "SUCCESS" | "FAILURE";

export type SecurityEvent = {
  id: string;
  seq: string;
  event: string;
  level: EventLevel;
  outcome: EventOutcome;
  userId: string | null;
  actorUserId: string | null;
  sessionId: string | null;
  deviceId: string | null;
  deviceName: string | null;
  subjectHash: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  country: string | null;
  city: string | null;
  location: string | null;
  requestId: string | null;
  targetType: string | null;
  targetId: string | null;
  metadata: Record<string, unknown> | null;
  occurredAt: string;
  hash: string;
};

export type EventQuery = {
  page?: number;
  limit?: number;
  from?: string;
  to?: string;
  userId?: string;
  actorUserId?: string;
  event?: string;
  level?: EventLevel;
  outcome?: EventOutcome;
};

export type ChainCheck = {
  valid: boolean;
  total: number;
  broken: number;
  firstBrokenSeq: string | null;
  head: { seq: string | null; hash: string | null };
  checkedAt: string;
};

/* -------------------------------- Messaging ------------------------------- */

export type CampaignStatus =
  "DRAFT" | "SCHEDULED" | "SENDING" | "SENT" | "CANCELLED";

export type PersonRef = { id: string; name: string; email?: string };

export type Campaign = {
  id: string;
  name: string;
  subject: string;
  status: CampaignStatus;
  scheduledAt: string | null;
  startedAt: string | null;
  sentAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: PersonRef | null;
};

export type CampaignDetail = Campaign & {
  preheader: string | null;
  bodyMarkdown: string;
  audienceSize: number | null;
  stats: Record<string, number> | null;
};

export type CampaignInput = {
  name: string;
  subject: string;
  preheader?: string | null;
  bodyMarkdown: string;
};

export type CampaignQuery = {
  page?: number;
  limit?: number;
  search?: string;
  status?: CampaignStatus;
  sort?: string;
};

export type Preview = { subject: string; html: string; text: string };

export type Announcement = {
  id: string;
  title: string;
  body: string;
  link: string | null;
  audience: "ALL" | "SELF";
  status: "SENDING" | "SENT";
  recipients: number;
  createdAt: string;
  completedAt: string | null;
  createdBy: PersonRef | null;
};

export type AnnouncementInput = {
  title: string;
  body: string;
  link?: string;
  audience: "ALL" | "SELF";
};

/* ---------------------------------- Plans --------------------------------- */

export type LimitValue = number | boolean | null;

export type LimitDefinition = {
  key: string;
  type: "count" | "feature";
  description: string;
  default: LimitValue;
};

export type Plan = {
  id: string;
  key: string;
  name: string;
  description: string | null;
  /** Dollars. */
  monthlyPrice: number;
  yearlyPrice: number | null;
  trialDays: number;
  limits: Record<string, LimitValue>;
  status: "ACTIVE" | "ARCHIVED";
  isPublic: boolean;
  highlighted: boolean;
  sortOrder: number;
  createdBy: PersonRef | null;
  createdAt: string;
  updatedAt: string;
};

export type PlanInput = {
  key?: string;
  name: string;
  description: string | null;
  monthlyPrice: number;
  yearlyPrice: number | null;
  trialDays: number;
  limits: Record<string, LimitValue>;
  isPublic: boolean;
  highlighted: boolean;
  sortOrder: number;
};

/* ------------------------------ Exchange rates ---------------------------- */

export type ExchangeRate = {
  country: string;
  currency: string;
  rate: string;
  updatedBy: PersonRef | null;
  updatedAt: string;
};

export type CountryOption = { code: string; currencies: string[] };
export type CurrencyOption = { code: string; decimals: number };
export type CompanyOptions = {
  countries: CountryOption[];
  currencies: CurrencyOption[];
};

/* --------------------------------- Payments ------------------------------- */

export type PaymentStatus =
  | "CREATED"
  | "ACCEPTED"
  | "ENQUEUED"
  | "PROCESSING"
  | "IN_RECONCILIATION"
  | "COMPLETED"
  | "FAILED"
  | "REJECTED";
export type PaymentKind = "DEPOSIT" | "PAYOUT" | "REFUND";

export type Payment = {
  id: string;
  kind: PaymentKind;
  purpose: string;
  status: PaymentStatus;
  account: "PLATFORM" | "COMPANY";
  environment: string;
  companyId: string | null;
  /** Minor units. */
  amount: number;
  currency: string;
  country: string | null;
  provider: string | null;
  phoneNumber: string | null;
  customerMessage: string | null;
  customer: { name: string | null; email: string | null } | null;
  receiptNumber: string | null;
  refundOfId: string | null;
  reference: { type: string; id: string } | null;
  failure: { code: string; message: string | null } | null;
  providerTransactionId: string | null;
  initiatedById: string | null;
  submittedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type PaymentDetail = Payment & {
  events?: {
    id: string;
    source: string;
    status: string;
    failureCode: string | null;
    occurredAt: string;
  }[];
  refunds: Payment[];
};

export type PaymentQuery = {
  page?: number;
  limit?: number;
  from?: string;
  to?: string;
  status?: PaymentStatus;
  kind?: PaymentKind;
  account?: "PLATFORM" | "COMPANY";
  companyId?: string;
};

export type LedgerRow = {
  environment: string;
  currency: string;
  kind: PaymentKind;
  amount: number;
  count: number;
};
