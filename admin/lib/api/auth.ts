"use client";

import { get, path, post } from "./client";
import { getPasskeyAssertion } from "./passkey";
import { currentDevice, endSession, startSession } from "./session";
import type {
  Approval,
  ApprovalMethod,
  LoginResult,
  LoginSuccess,
  Me,
  MfaMethod,
  PasskeyRequestOptions,
  ReauthBody,
  ReauthMethod,
} from "./types";

const noAuth = { skipAuth: true };

function finish(result: LoginResult): LoginResult {
  if (!("mfaRequired" in result)) startSession(result.tokens);
  return result;
}

export const authApi = {
  async login(email: string, password: string): Promise<LoginResult> {
    return finish(
      await post<LoginResult>(
        "/auth/login",
        { email, password, device: currentDevice() },
        noAuth,
      ),
    );
  },

  async verifyMfa(
    mfaToken: string,
    method: MfaMethod,
    code: string,
  ): Promise<LoginSuccess> {
    const result = await post<LoginSuccess>(
      "/auth/mfa/challenge/verify",
      { mfaToken, method, code, device: currentDevice() },
      noAuth,
    );
    startSession(result.tokens);
    return result;
  },

  sendMfaEmail: (mfaToken: string) =>
    post<{ sent: boolean }>("/auth/mfa/challenge/email", { mfaToken }, noAuth),

  async loginWithPasskey(): Promise<LoginSuccess> {
    const { challengeId, options } = await post<{
      challengeId: string;
      options: PasskeyRequestOptions;
    }>("/auth/passkeys/login/options", {}, noAuth);
    const response = await getPasskeyAssertion(options);
    const result = await post<LoginSuccess>(
      "/auth/passkeys/login/verify",
      { challengeId, response, device: currentDevice() },
      noAuth,
    );
    startSession(result.tokens);
    return result;
  },

  logout: () => endSession(),

  me: () => get<Me>("/auth/me"),

  reauthMethods: () =>
    get<{ methods: ReauthMethod[]; fresh: boolean }>("/auth/reauth"),

  sendReauthEmail: () => post<{ sent: boolean }>("/auth/reauth/email"),

  reauth: (body: ReauthBody) =>
    post<{ authenticatedAt: string; expiresAt: string }>("/auth/reauth", body),

  async reauthWithPasskey() {
    const { challengeId, options } = await post<{
      challengeId: string;
      options: PasskeyRequestOptions;
    }>("/auth/reauth/passkey/options");
    const response = await getPasskeyAssertion(options);
    return await authApi.reauth({ method: "PASSKEY", challengeId, response });
  },

  getApproval: (id: string) => get<Approval>(path`/auth/approvals/${id}`),

  async approve(
    id: string,
    method: ApprovalMethod,
    code?: string,
  ): Promise<{ id: string; status: string; expiresAt: string }> {
    if (method === "AUTHENTICATOR_APP") {
      return await post(path`/auth/approvals/${id}/approve`, { method, code });
    }
    const { options } = await post<{ options: PasskeyRequestOptions }>(
      path`/auth/approvals/${id}/passkey/options`,
    );
    const response = await getPasskeyAssertion(options);
    return await post(path`/auth/approvals/${id}/approve`, {
      method,
      response,
    });
  },
};
