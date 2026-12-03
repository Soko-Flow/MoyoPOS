import type { AxiosResponse } from "axios";
import { viaBridge } from "./bridge";
import { api } from "./client";
import { ENDPOINTS, HEADERS } from "./constants";
import { clearAccessToken } from "./session";
import type {
  ApiEnvelope,
  AuthSession,
  MfaMethod,
  Me,
  PageMeta,
  Passkey,
  SignInResult,
  TurnstileAction,
} from "./types";

const E = ENDPOINTS.auth;

async function unwrap<T>(
  request: Promise<AxiosResponse<ApiEnvelope<T>>>,
): Promise<T> {
  return (await request).data?.data as T;
}

async function turnstileHeaders(action: TurnstileAction) {
  const token = await viaBridge((b) => b.auth.getTurnstileToken({ action }));
  return token ? { [HEADERS.turnstile]: token } : undefined;
}

export const authApi = {

  login: (email: string, password: string): Promise<SignInResult> =>
    viaBridge((b) => b.auth.login({ email, password })),

  verifyEmail: (email: string, code: string): Promise<SignInResult> =>
    viaBridge((b) => b.auth.verifyEmail({ email, code })),

  verifyMfa: (method: MfaMethod, code: string): Promise<SignInResult> =>
    viaBridge((b) => b.auth.verifyMfa({ method, code })),

  sendMfaEmailCode: (): Promise<{ sent: boolean }> =>
    viaBridge((b) => b.auth.sendMfaEmailCode()),

  logout: async (): Promise<void> => {
    clearAccessToken();
    await viaBridge((b) => b.auth.logout());
  },

  signInWithGoogle: (): Promise<SignInResult> =>
    viaBridge((b) => b.auth.signInWithGoogle()),

  signInWithPasskey: (): Promise<SignInResult> =>
    viaBridge((b) => b.auth.signInWithPasskey()),

  addPasskey: (name?: string): Promise<Passkey> =>
    viaBridge((b) => b.auth.addPasskey(name ? { name } : undefined)),

  cancelBrowserFlow: (): Promise<void> =>
    viaBridge((b) => b.auth.cancelBrowserFlow()),

  register: async (body: {
    name: string;
    email: string;
    password: string;
  }): Promise<{ message: string }> =>
    unwrap(
      api.post<ApiEnvelope<{ message: string }>>(E.register, body, {
        skipAuth: true,
        headers: await turnstileHeaders("register"),
      }),
    ),

  resendCode: async (email: string): Promise<{ message: string }> =>
    unwrap(
      api.post<ApiEnvelope<{ message: string }>>(
        E.resendCode,
        { email },
        { skipAuth: true, headers: await turnstileHeaders("resend-code") },
      ),
    ),

  forgotPassword: async (email: string): Promise<{ message: string }> =>
    unwrap(
      api.post<ApiEnvelope<{ message: string }>>(
        E.forgotPassword,
        { email },
        { skipAuth: true, headers: await turnstileHeaders("forgot-password") },
      ),
    ),

  resetPassword: (body: {
    email: string;
    code: string;
    newPassword: string;
  }): Promise<unknown> =>
    unwrap(
      api.post<ApiEnvelope<unknown>>(E.resetPassword, body, { skipAuth: true }),
    ),

  me: (): Promise<Me> => unwrap(api.get<ApiEnvelope<Me>>(E.me)),

  changePassword: (body: {
    currentPassword: string;
    newPassword: string;
  }): Promise<unknown> =>
    unwrap(api.post<ApiEnvelope<unknown>>(E.changePassword, body)),

  listSessions: (): Promise<AuthSession[]> =>
    unwrap(api.get<ApiEnvelope<AuthSession[]>>(E.sessions)),

  revokeSession: async (id: string): Promise<void> => {
    await api.delete(E.session(id));
  },

  revokeOtherSessions: (): Promise<{ revoked: number }> =>
    unwrap(api.delete<ApiEnvelope<{ revoked: number }>>(E.sessions)),

  listPasskeys: (): Promise<Passkey[]> =>
    unwrap(api.get<ApiEnvelope<Passkey[]>>(E.passkeys)),

  removePasskey: async (id: string): Promise<void> => {
    await api.delete(E.passkey(id));
  },

  activity: async (
    page = 1,
    limit = 20,
  ): Promise<{ items: unknown[]; meta?: PageMeta }> => {
    const response = await api.get<ApiEnvelope<unknown[]>>(E.activity, {
      params: { page, limit },
    });
    return { items: response.data.data, meta: response.data.meta };
  },
};
