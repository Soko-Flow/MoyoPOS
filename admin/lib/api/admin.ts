"use client";

import { del, get, getPage, patch, path, post, put } from "./client";
import type {
  AdminUser,
  AdminUserDetail,
  Announcement,
  AnnouncementInput,
  ApprovalPending,
  Campaign,
  CampaignDetail,
  CampaignInput,
  CampaignQuery,
  ChainCheck,
  CompanyOptions,
  EventQuery,
  ExchangeRate,
  LedgerRow,
  LimitDefinition,
  Payment,
  PaymentDetail,
  PaymentQuery,
  Plan,
  PlanInput,
  Preview,
  SecurityEvent,
  SystemRole,
  UserQuery,
} from "./types";

/** A critical action answers 202 with an approval the first time. */
export type MaybeApproval<T> = T | ApprovalPending;

export function isApprovalPending(value: unknown): value is ApprovalPending {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { approvalRequired?: unknown }).approvalRequired === true
  );
}

type WithReason = { reason?: string; approvalId?: string };

export const usersApi = {
  list: (query: UserQuery) => getPage<AdminUser>("/admin/users", query),
  get: (id: string) => get<AdminUserDetail>(path`/admin/users/${id}`),
  events: (id: string, query: { page?: number; limit?: number }) =>
    getPage<SecurityEvent>(path`/admin/users/${id}/events`, query),
  suspend: (id: string, reason?: string) =>
    post<{ user: AdminUser; revokedSessions: number }>(
      path`/admin/users/${id}/suspend`,
      reason ? { reason } : {},
    ),
  reactivate: (id: string) =>
    post<AdminUser>(path`/admin/users/${id}/reactivate`),
  revokeSessions: (id: string) =>
    del<{ revoked: number }>(path`/admin/users/${id}/sessions`),
  resetMfa: (id: string, body: WithReason) =>
    post<MaybeApproval<{ mfaEnabled: false }>>(
      path`/admin/users/${id}/mfa/reset`,
      body,
    ),
  setRole: (id: string, role: SystemRole | null, approvalId?: string) =>
    put<MaybeApproval<AdminUser>>(path`/admin/users/${id}/role`, {
      role,
      ...(approvalId && { approvalId }),
    }),
  remove: (id: string, body: WithReason) =>
    del<MaybeApproval<{ deleted: true }>>(path`/admin/users/${id}`, body),
};

export const securityApi = {
  events: (query: EventQuery) =>
    getPage<SecurityEvent>("/admin/security-events", query),
  verify: () => get<ChainCheck>("/admin/security-events/verify"),
};

export const campaignsApi = {
  list: (query: CampaignQuery) =>
    getPage<Campaign>("/admin/campaigns", query),
  get: (id: string) => get<CampaignDetail>(path`/admin/campaigns/${id}`),
  create: (body: CampaignInput) =>
    post<CampaignDetail>("/admin/campaigns", body),
  update: (id: string, body: Partial<CampaignInput>) =>
    patch<CampaignDetail>(path`/admin/campaigns/${id}`, body),
  remove: (id: string) => del<void>(path`/admin/campaigns/${id}`),
  preview: (id: string) => get<Preview>(path`/admin/campaigns/${id}/preview`),
  test: (id: string) =>
    post<{ sentTo: string }>(path`/admin/campaigns/${id}/test`),
  send: (id: string, body: { scheduledAt?: string; approvalId?: string }) =>
    post<MaybeApproval<CampaignDetail>>(
      path`/admin/campaigns/${id}/send`,
      body,
    ),
  unschedule: (id: string) =>
    post<CampaignDetail>(path`/admin/campaigns/${id}/unschedule`),
  cancel: (id: string) =>
    post<CampaignDetail>(path`/admin/campaigns/${id}/cancel`),
};

export const announcementsApi = {
  list: (query: { page?: number; limit?: number }) =>
    getPage<Announcement>("/admin/announcements", query),
  create: (body: AnnouncementInput) =>
    post<Announcement>("/admin/announcements", body),
};

export const plansApi = {
  list: (status?: "ACTIVE" | "ARCHIVED") =>
    get<Plan[]>("/admin/plans", { status }),
  limits: () => get<LimitDefinition[]>("/admin/plans/limits"),
  get: (id: string) => get<Plan>(path`/admin/plans/${id}`),
  create: (body: PlanInput & { key: string }) =>
    post<Plan>("/admin/plans", body),
  update: (id: string, body: Partial<PlanInput> & { approvalId?: string }) =>
    patch<MaybeApproval<Plan>>(path`/admin/plans/${id}`, body),
  archive: (id: string) => post<Plan>(path`/admin/plans/${id}/archive`),
  restore: (id: string) => post<Plan>(path`/admin/plans/${id}/restore`),
  remove: (id: string) => del<void>(path`/admin/plans/${id}`),
};

export const ratesApi = {
  list: () => get<ExchangeRate[]>("/admin/exchange-rates"),
  set: (
    country: string,
    body: { currency: string; rate: string; approvalId?: string },
  ) =>
    put<MaybeApproval<ExchangeRate>>(
      path`/admin/exchange-rates/${country}`,
      body,
    ),
  /** Countries and currencies Moyo supports (any signed-in user). */
  options: () => get<CompanyOptions>("/companies/options"),
};

export const paymentsApi = {
  list: (query: PaymentQuery) => getPage<Payment>("/admin/payments", query),
  get: (id: string) => get<PaymentDetail>(path`/admin/payments/${id}`),
  check: (id: string) => post<Payment>(path`/admin/payments/${id}/check`),
  ledger: (query: { from?: string; to?: string }) =>
    get<LedgerRow[]>("/admin/payments/ledger", query),
  walletBalances: () => get<unknown>("/admin/payments/wallet-balances"),
  callbackUrls: () =>
    get<Record<string, string> | null>("/admin/payments/callback-urls"),
};
