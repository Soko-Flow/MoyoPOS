import { viaBridge, desktopBridge } from "./bridge";
import { ACCESS_TOKEN_MIN_TTL_MS } from "./constants";
import type { AccessToken, AuthState } from "./types";

let cached: AccessToken | null = null;
let inflight: Promise<AccessToken | null> | null = null;
let epoch = 0;

export async function getAccessToken(
  options: { rejected?: string } = {},
): Promise<AccessToken | null> {
  const { rejected } = options;
  if (
    cached &&
    cached.token !== rejected &&
    cached.expiresAt - Date.now() > ACCESS_TOKEN_MIN_TTL_MS
  ) {
    return cached;
  }
  const started = epoch;
  const request = (inflight ??= viaBridge<AccessToken | null>((b) =>
    b.auth.getAccessToken(rejected ? { rejected } : undefined),
  ).finally(() => {
    if (inflight === request) inflight = null;
  }));
  const token = await request;
  if (started !== epoch) return null;
  cached = token;
  return token;
}

export function clearAccessToken(): void {
  epoch++;
  cached = null;
  inflight = null;
}

export function getAuthState(): Promise<AuthState> {
  return viaBridge((b) => b.auth.status());
}

export function onAuthStateChange(
  callback: (state: AuthState) => void,
): () => void {
  return desktopBridge().auth.onChange((state) => {
    if (state !== "signedIn") clearAccessToken();
    callback(state);
  });
}
