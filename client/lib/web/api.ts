"use client";

import axios from "axios";
import type { AxiosRequestConfig } from "axios";
import {
  API_BASE_URL,
  BASE_HEADERS,
  HEADERS,
  REQUEST_TIMEOUT_MS,
} from "@/lib/api/constants";
import { ApiError, toApiError } from "@/lib/api/errors";
import type {
  ActivityItem,
  ApiEnvelope,
  AuditLogItem,
  CompanySummary,
  InvitationAcceptInput,
  InvitationLookup,
  Me,
  MyMembership,
  PageMeta,
} from "@/lib/api/types";
import { getWebAccessToken } from "./session";

/** API client for the website pages. Uses the website session, not Electron. */
const http = axios.create({
  baseURL: API_BASE_URL,
  timeout: REQUEST_TIMEOUT_MS,
  headers: BASE_HEADERS,
});

type Options = { auth?: boolean; turnstile?: string | null };

async function call<T>(
  config: AxiosRequestConfig,
  { auth = true, turnstile }: Options = {},
): Promise<{ data: T; meta?: PageMeta }> {
  const send = async (force: boolean) => {
    const headers: Record<string, string> = {
      [HEADERS.requestId]: crypto.randomUUID(),
    };
    if (turnstile) headers[HEADERS.turnstile] = turnstile;
    if (auth) {
      const token = await getWebAccessToken({ force });
      if (!token) {
        throw new ApiError({
          status: 401,
          code: "SIGNED_OUT",
          message: "Please sign in again.",
        });
      }
      headers[HEADERS.authorization] = `Bearer ${token}`;
    }
    const res = await http.request<ApiEnvelope<T>>({ ...config, headers });
    return res.data;
  };

  try {
    return await send(false);
  } catch (error) {
    const apiError = toApiError(error);
    if (!auth || apiError.status !== 401 || apiError.code === "SIGNED_OUT") {
      throw apiError;
    }
    try {
      return await send(true);
    } catch (retryError) {
      throw toApiError(retryError);
    }
  }
}

const enc = encodeURIComponent;

export const webApi = {
  lookupInvitation: async (token: string) =>
    (
      await call<InvitationLookup>(
        { method: "post", url: "/invitations/lookup", data: { token } },
        { auth: false },
      )
    ).data,

  acceptInvitation: async (
    token: string,
    input: InvitationAcceptInput,
    turnstile: string | null,
  ) =>
    (
      await call<{ email: string; company: { id: string; name: string } }>(
        {
          method: "post",
          url: "/invitations/accept",
          data: { token, ...input },
        },
        { auth: false, turnstile },
      )
    ).data,

  declineInvitation: async (token: string) => {
    await call<void>(
      { method: "post", url: "/invitations/decline", data: { token } },
      { auth: false },
    );
  },

  joinInvitation: async (
    token: string,
    input: { pin?: string; phone?: string } = {},
  ) =>
    (
      await call<CompanySummary>({
        method: "post",
        url: "/invitations/join",
        data: { token, ...input },
      })
    ).data,

  me: async () => (await call<Me>({ method: "get", url: "/auth/me" })).data,

  companies: async () =>
    (await call<CompanySummary[]>({ method: "get", url: "/companies" })).data,

  membership: async (companyId: string) =>
    (
      await call<MyMembership>({
        method: "get",
        url: `/companies/${enc(companyId)}/me`,
      })
    ).data,

  updateMembership: async (companyId: string, changes: { phone: string }) =>
    (
      await call<MyMembership>({
        method: "patch",
        url: `/companies/${enc(companyId)}/me`,
        data: changes,
      })
    ).data,

  setPin: async (companyId: string, pin: string) =>
    (
      await call<MyMembership>({
        method: "put",
        url: `/companies/${enc(companyId)}/me/pin`,
        data: { pin },
      })
    ).data,

  myActivity: async (companyId: string, page: number, limit = 20) =>
    await call<AuditLogItem[]>({
      method: "get",
      url: `/companies/${enc(companyId)}/me/activity`,
      params: { page, limit },
    }),

  signInActivity: async (page: number, limit = 20) =>
    await call<ActivityItem[]>({
      method: "get",
      url: "/auth/activity",
      params: { page, limit },
    }),

  confirmPassword: async (password: string) => {
    await call({
      method: "post",
      url: "/auth/reauth",
      data: { method: "PASSWORD", password },
    });
  },

  forgotPassword: async (email: string, turnstile: string | null) => {
    await call(
      { method: "post", url: "/auth/forgot-password", data: { email } },
      { auth: false, turnstile },
    );
  },

  resetPassword: async (email: string, code: string, newPassword: string) => {
    await call(
      {
        method: "post",
        url: "/auth/reset-password",
        data: { email, code, newPassword },
      },
      { auth: false },
    );
  },
};
