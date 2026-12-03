import { viaBridge, desktopBridge } from "./bridge";
import { ACCESS_TOKEN_MIN_TTL_MS } from "./constants";
import type { AccessToken, AuthState } from "./types";

let cached: AccessToken | null = null;
let inflight: Promise<AccessToken | null> | null = null;

export async function getAccessToken(
  options: { rejected?: string } = {},
): Promise<string | null> {
  const { rejected } = options;
  if (
    cached &&
    cached.token !== rejected &&
    cached.expiresAt - Date.now() > ACCESS_TOKEN_MIN_TTL_MS
  ) {
    return cached.token;
  }
  inflight ??= viaBridge<AccessToken | null>((b) =>
    b.auth.getAccessToken(rejected ? { rejected } : undefined),
  ).finally(() => {
    inflight = null;
  });
  cached = await inflight;
  return cached?.token ?? null;
}

export function clearAccessToken(): void {
  cached = null;
}

export function getAuthState(): Promise<AuthState> {
  return viaBridge((b) => b.auth.status());
}

export function onAuthStateChange(
  callback: (state: AuthState) => void,
): () => void {
  return desktopBridge().auth.onChange((state) => {
    if (state !== "signedIn") cached = null;
    callback(state);
  });
}
