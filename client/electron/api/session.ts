import { BrowserWindow, powerMonitor } from "electron";
import { getDevice } from "../device";
import {
  clearRefreshToken,
  loadRefreshToken,
  saveRefreshToken,
} from "../tokenStore";
import { HttpError, post, toErrorBody } from "./http";

type MfaMethod = "AUTHENTICATOR_APP" | "EMAIL_OTP" | "RECOVERY_CODE";
type AuthUser = { id: string; name: string; email: string };

type Tokens = {
  tokenType: "Bearer";
  accessToken: string;
  accessTokenExpiresIn: number;
  refreshToken: string;
  refreshTokenExpiresAt: string;
};

type SignedInResponse = {
  user: AuthUser;
  session: { id: string; expiresAt: string };
  tokens: Tokens;
  isNewUser?: boolean;
  recoveryCodesRemaining?: number;
};

type MfaRequiredResponse = {
  mfaRequired: true;
  mfaToken: string;
  methods: MfaMethod[];
  emailCodeSent: boolean;
  expiresAt: string;
  isNewUser?: boolean;
};

export type AuthState = "unknown" | "signedIn" | "signedOut";
export type AccessToken = { token: string; expiresAt: number; session: number };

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

const REFRESH_BEFORE_MS = 60_000;
const MIN_VALID_MS = 30_000;
const MIN_REFRESH_DELAY_MS = 5_000;
const RETRY_DELAYS_MS = [5_000, 15_000, 30_000, 60_000];

let state: AuthState = "unknown";
let access: AccessToken | null = null;
let lifetimeMs = 0;
let generation = 0;
let refreshing: Promise<AccessToken | null> | null = null;
let restoring: Promise<void> | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let failures = 0;
let pendingMfa: { token: string; expiresAt: number } | null = null;

const refreshLead = () => Math.min(REFRESH_BEFORE_MS, lifetimeMs / 2);
const minValid = () => Math.min(MIN_VALID_MS, lifetimeMs / 4);
const stateListeners = new Set<(state: AuthState) => void>();

function setState(next: AuthState) {
  if (state === next) return;
  state = next;
  for (const win of BrowserWindow.getAllWindows())
    win.webContents.send("auth:changed", next);
  for (const listener of stateListeners) listener(next);
}

export function onStateChange(
  listener: (state: AuthState) => void,
): () => void {
  stateListeners.add(listener);
  return () => {
    stateListeners.delete(listener);
  };
}

export function currentState(): AuthState {
  return state;
}

function schedule(delayMs: number) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(
    () => {
      timer = null;
      void refresh().catch(() => undefined);
    },
    Math.max(0, delayMs),
  );
}

function superseded(): HttpError {
  return new HttpError({
    status: 409,
    code: "SIGN_IN_SUPERSEDED",
    message: "Another sign-in or sign-out happened. Please try again.",
  });
}

async function adopt(tokens: Tokens, session: number): Promise<boolean> {
  if (session !== generation) return false;
  await saveRefreshToken(tokens.refreshToken);
  if (session !== generation) return false;
  lifetimeMs = tokens.accessTokenExpiresIn * 1000;
  access = {
    token: tokens.accessToken,
    expiresAt: Date.now() + lifetimeMs,
    session,
  };
  failures = 0;
  schedule(
    Math.max(
      MIN_REFRESH_DELAY_MS,
      access.expiresAt - Date.now() - refreshLead(),
    ),
  );
  setState("signedIn");
  return true;
}

async function signOutLocally() {
  generation++;
  if (timer) clearTimeout(timer);
  timer = null;
  access = null;
  pendingMfa = null;
  try {
    await clearRefreshToken();
  } finally {
    setState("signedOut");
  }
}

export function refresh(): Promise<AccessToken | null> {
  refreshing ??= doRefresh().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

async function doRefresh(): Promise<AccessToken | null> {
  const session = generation;
  const refreshToken = await loadRefreshToken();
  if (session !== generation) return access;
  if (!refreshToken) {
    await signOutLocally();
    return null;
  }

  try {
    const { tokens } = await post<{ tokens: Tokens }>("/auth/refresh", {
      refreshToken,
    });
    await adopt(tokens, session);
    return access;
  } catch (error) {
    if (session !== generation) return access;
    const body = toErrorBody(error);
    if (body.status === 401 || body.status === 422) {
      await signOutLocally();
      return null;
    }
    schedule(RETRY_DELAYS_MS[Math.min(failures++, RETRY_DELAYS_MS.length - 1)]);
    if (state === "unknown") setState("signedIn");
    if (access && access.expiresAt > Date.now()) return access;
    throw new HttpError(body);
  }
}

export function initSession() {
  restoring = (async () => {
    if (await loadRefreshToken()) await refresh().catch(() => undefined);
    else setState("signedOut");
  })().finally(() => {
    restoring = null;
  });

  const onWake = () => {
    if (access && access.expiresAt - Date.now() < refreshLead()) {
      void refresh().catch(() => undefined);
    }
  };
  powerMonitor.on("resume", onWake);
  powerMonitor.on("unlock-screen", onWake);
}

export async function getState(): Promise<AuthState> {
  if (restoring) await restoring;
  return state;
}

export async function getAccessToken(
  rejected?: string,
): Promise<AccessToken | null> {
  if (restoring) await restoring;
  if (state === "signedOut") return null;
  if (
    access &&
    access.token !== rejected &&
    access.expiresAt - Date.now() > minValid()
  ) {
    return access;
  }
  return refresh();
}

export async function finishSignIn(
  data: SignedInResponse | MfaRequiredResponse,
  challenge?: typeof pendingMfa,
): Promise<SignInResult> {
  if (challenge !== undefined && challenge !== pendingMfa) throw superseded();
  if ("mfaRequired" in data && data.mfaRequired) {
    pendingMfa = {
      token: data.mfaToken,
      expiresAt: Date.parse(data.expiresAt),
    };
    return {
      status: "mfaRequired",
      methods: data.methods,
      emailCodeSent: data.emailCodeSent,
      expiresAt: data.expiresAt,
      isNewUser: data.isNewUser,
    };
  }
  const signedIn = data as SignedInResponse;
  pendingMfa = null;
  if (timer) clearTimeout(timer);
  timer = null;
  const session = ++generation;
  if (!(await adopt(signedIn.tokens, session))) throw superseded();
  return {
    status: "signedIn",
    user: signedIn.user,
    isNewUser: signedIn.isNewUser,
    recoveryCodesRemaining: signedIn.recoveryCodesRemaining,
  };
}

export async function login(
  email: string,
  password: string,
): Promise<SignInResult> {
  const device = await getDevice();
  return finishSignIn(await post("/auth/login", { email, password, device }));
}

export async function verifyEmail(
  email: string,
  code: string,
): Promise<SignInResult> {
  const device = await getDevice();
  return finishSignIn(
    await post("/auth/verify-email", { email, code, device }),
  );
}

function currentChallenge(): NonNullable<typeof pendingMfa> {
  if (!pendingMfa || pendingMfa.expiresAt <= Date.now()) {
    pendingMfa = null;
    throw new HttpError({
      status: 401,
      code: "MFA_TOKEN_INVALID",
      message: "This sign-in has expired. Please sign in again.",
    });
  }
  return pendingMfa;
}

export async function verifyMfa(
  method: MfaMethod,
  code: string,
): Promise<SignInResult> {
  const challenge = currentChallenge();
  const device = await getDevice();
  try {
    return await finishSignIn(
      await post("/auth/mfa/challenge/verify", {
        mfaToken: challenge.token,
        method,
        code,
        device,
      }),
      challenge,
    );
  } catch (error) {
    if (
      toErrorBody(error).code === "MFA_TOKEN_INVALID" &&
      pendingMfa === challenge
    )
      pendingMfa = null;
    throw error;
  }
}

export async function sendMfaEmailCode(): Promise<{ sent: boolean }> {
  return post("/auth/mfa/challenge/email", {
    mfaToken: currentChallenge().token,
  });
}

export async function logout(): Promise<void> {
  const refreshToken = await loadRefreshToken().catch(() => null);
  let cleanupError: unknown = null;
  try {
    await signOutLocally();
  } catch (error) {
    cleanupError = error;
  }
  if (refreshToken)
    await post("/auth/logout", { refreshToken }).catch(() => undefined);
  if (cleanupError) throw cleanupError;
}

export async function authedPost<T>(url: string, body?: unknown): Promise<T> {
  let token = await getAccessToken();
  for (let attempt = 0; ; attempt++) {
    if (!token) {
      throw new HttpError({
        status: 401,
        code: "SIGNED_OUT",
        message: "Please sign in again.",
      });
    }
    try {
      return await post<T>(url, body, {
        headers: { Authorization: `Bearer ${token.token}` },
      });
    } catch (error) {
      if (attempt === 0 && toErrorBody(error).status === 401) {
        token = await getAccessToken(token.token);
        continue;
      }
      throw error;
    }
  }
}
