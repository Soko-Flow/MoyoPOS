import type { AxiosResponse } from "axios";
import { viaBridge } from "./bridge";
import { api } from "./client";
import { ENDPOINTS, HEADERS } from "./constants";
import { clearAccessToken } from "./session";
import type {
  ApiEnvelope,
  MfaMethod,
  Me,
  PageMeta,
  SignInResult,
} from "./types";

const E = ENDPOINTS.auth;

async function unwrap<T>(
  request: Promise<AxiosResponse<ApiEnvelope<T>>>,
): Promise<T> {
  return (await request).data?.data as T;
}

type ChallengeOptions = { turnstileToken?: string };

const challengeHeaders = (options?: ChallengeOptions) =>
  options?.turnstileToken
    ? { [HEADERS.turnstile]: options.turnstileToken }
    : undefined;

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

  register: (
    body: { name: string; email: string; password: string },
    options?: ChallengeOptions,
  ): Promise<{ message: string }> =>
    unwrap(
      api.post(E.register, body, {
        skipAuth: true,
        headers: challengeHeaders(options),
      }),
    ),

  resendCode: (
    email: string,
    options?: ChallengeOptions,
  ): Promise<{ message: string }> =>
    unwrap(
      api.post(
        E.resendCode,
        { email },
        { skipAuth: true, headers: challengeHeaders(options) },
      ),
    ),

  forgotPassword: (
    email: string,
    options?: ChallengeOptions,
  ): Promise<{ message: string }> =>
    unwrap(
      api.post(
        E.forgotPassword,
        { email },
        { skipAuth: true, headers: challengeHeaders(options) },
      ),
    ),

  resetPassword: (body: {
    email: string;
    code: string;
    newPassword: string;
  }): Promise<unknown> =>
    unwrap(api.post(E.resetPassword, body, { skipAuth: true })),

  me: (): Promise<Me> => unwrap(api.get(E.me)),

  changePassword: (body: {
    currentPassword: string;
    newPassword: string;
  }): Promise<unknown> => unwrap(api.post(E.changePassword, body)),

  listSessions: (): Promise<unknown[]> => unwrap(api.get(E.sessions)),

  revokeSession: async (id: string): Promise<void> => {
    await api.delete(E.session(id));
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
