import type { AxiosResponse } from "axios";
import { viaBridge } from "./bridge";
import { api } from "./client";
import { ENDPOINTS, HEADERS } from "./constants";
import { clearAccessToken } from "./session";
import type {
  ActivityItem,
  ApiEnvelope,
  AuthenticatorSetup,
  AuthSession,
  ChangePasswordResult,
  LinkedAccount,
  MfaEnableResult,
  MfaMethod,
  MfaProof,
  MfaStatus,
  Me,
  PageMeta,
  Passkey,
  ReauthBody,
  ReauthInfo,
  ReauthMethod,
  ReauthResult,
  SignInResult,
  SocialProvider,
  TurnstileAction,
} from "./types";

const E = ENDPOINTS.auth;

async function unwrap<T>(
  request: Promise<AxiosResponse<ApiEnvelope<T>>>,
): Promise<T> {
  return (await request).data?.data as T;
}

export async function turnstileHeaders(action: TurnstileAction) {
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
    marketingOptIn?: boolean;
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

  updateMe: (body: { name: string }): Promise<Me> =>
    unwrap(api.patch<ApiEnvelope<Me>>(E.me, body)),

  /** Deletes the account for good, then clears this device's sign-in. */
  deleteAccount: async (): Promise<void> => {
    await api.delete(E.account, { data: { confirm: "DELETE" } });
    clearAccessToken();
    await viaBridge((b) => b.auth.logout()).catch(() => undefined);
  },

  changePassword: (body: {
    currentPassword: string;
    newPassword: string;
  }): Promise<ChangePasswordResult> =>
    unwrap(api.post<ApiEnvelope<ChangePasswordResult>>(E.changePassword, body)),

  mfaStatus: (): Promise<MfaStatus> =>
    unwrap(api.get<ApiEnvelope<MfaStatus>>(E.mfa)),

  setupAuthenticator: (): Promise<AuthenticatorSetup> =>
    unwrap(api.post<ApiEnvelope<AuthenticatorSetup>>(E.mfaAuthenticatorSetup)),

  enableAuthenticator: (code: string): Promise<MfaEnableResult> =>
    unwrap(
      api.post<ApiEnvelope<MfaEnableResult>>(E.mfaAuthenticatorEnable, {
        code,
      }),
    ),

  sendMfaSetupEmailCode: (): Promise<{ sent: boolean }> =>
    unwrap(api.post<ApiEnvelope<{ sent: boolean }>>(E.mfaEmailCode)),

  enableEmailMfa: (code: string): Promise<MfaEnableResult> =>
    unwrap(api.post<ApiEnvelope<MfaEnableResult>>(E.mfaEmailEnable, { code })),

  disableAuthenticator: (proof: MfaProof): Promise<{ enabled: boolean }> =>
    unwrap(
      api.post<ApiEnvelope<{ enabled: boolean }>>(
        E.mfaAuthenticatorDisable,
        proof,
      ),
    ),

  disableEmailMfa: (proof: MfaProof): Promise<{ enabled: boolean }> =>
    unwrap(
      api.post<ApiEnvelope<{ enabled: boolean }>>(E.mfaEmailDisable, proof),
    ),

  regenerateRecoveryCodes: (
    proof: MfaProof,
  ): Promise<{ recoveryCodes: string[] }> =>
    unwrap(
      api.post<ApiEnvelope<{ recoveryCodes: string[] }>>(
        E.mfaRecoveryCodes,
        proof,
      ),
    ),

  listLinkedAccounts: (): Promise<LinkedAccount[]> =>
    unwrap(api.get<ApiEnvelope<LinkedAccount[]>>(E.linkedAccounts)),

  linkGoogle: (): Promise<LinkedAccount> =>
    viaBridge((b) => b.auth.linkGoogle()),

  unlinkAccount: async (provider: SocialProvider): Promise<void> => {
    await api.delete(E.linkedAccount(provider));
  },

  reauthInfo: (): Promise<ReauthInfo> =>
    unwrap(api.get<ApiEnvelope<ReauthInfo>>(E.reauth)),

  reauthMethods: async (): Promise<ReauthMethod[]> =>
    (await unwrap(api.get<ApiEnvelope<{ methods: ReauthMethod[] }>>(E.reauth)))
      .methods,

  sendReauthEmailCode: (): Promise<{ sent: boolean }> =>
    unwrap(api.post<ApiEnvelope<{ sent: boolean }>>(E.reauthEmail)),

  reauth: (body: ReauthBody): Promise<ReauthResult> =>
    unwrap(api.post<ApiEnvelope<ReauthResult>>(E.reauth, body)),

  reauthWithPasskey: (): Promise<ReauthResult> =>
    viaBridge((b) => b.auth.reauthWithPasskey()),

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
  ): Promise<{ items: ActivityItem[]; meta?: PageMeta }> => {
    const response = await api.get<ApiEnvelope<ActivityItem[]>>(E.activity, {
      params: { page, limit },
    });
    return { items: response.data.data, meta: response.data.meta };
  },
};
