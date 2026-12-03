import { ipcMain } from "electron";
import type { IpcMainInvokeEvent } from "electron";
import { HttpError, toErrorBody } from "./http";
import { cancelBrowserFlow } from "./browser-flow";
import { linkGoogle, signInWithGoogle } from "./google";
import { addPasskey, reauthWithPasskey, signInWithPasskey } from "./passkey";
import {
  getAccessToken,
  getState,
  login,
  logout,
  sendMfaEmailCode,
  verifyEmail,
  verifyMfa,
} from "./session";
import { getTurnstileToken, TURNSTILE_ACTIONS } from "./turnstile";
import type { TurnstileAction } from "./turnstile";

type Guard = (event: IpcMainInvokeEvent) => void;

const MFA_METHODS = [
  "AUTHENTICATOR_APP",
  "EMAIL_OTP",
  "RECOVERY_CODE",
] as const;

function badInput(): never {
  throw new HttpError({
    status: 400,
    code: "BAD_REQUEST",
    message: "Invalid input.",
  });
}

function str(value: unknown, max: number): string {
  if (typeof value !== "string" || value.length === 0 || value.length > max)
    badInput();
  return value;
}

function field(arg: unknown, key: string): unknown {
  return arg && typeof arg === "object"
    ? (arg as Record<string, unknown>)[key]
    : undefined;
}

export function registerAuthIpc(assertSender: Guard) {
  const handle = (channel: string, fn: (arg: unknown) => Promise<unknown>) => {
    ipcMain.handle(channel, async (event, arg: unknown) => {
      assertSender(event);
      try {
        return { ok: true, data: await fn(arg) };
      } catch (error) {
        return { ok: false, error: toErrorBody(error) };
      }
    });
  };

  handle("auth:status", () => getState());

  handle("auth:access-token", (arg) => {
    const rejected = field(arg, "rejected");
    return getAccessToken(
      rejected === undefined ? undefined : str(rejected, 4096),
    );
  });

  handle("auth:login", (arg) =>
    login(str(field(arg, "email"), 254), str(field(arg, "password"), 128)),
  );

  handle("auth:verify-email", (arg) =>
    verifyEmail(str(field(arg, "email"), 254), str(field(arg, "code"), 6)),
  );

  handle("auth:mfa-verify", (arg) => {
    const method = field(arg, "method");
    if (!MFA_METHODS.includes(method as (typeof MFA_METHODS)[number]))
      badInput();
    return verifyMfa(
      method as (typeof MFA_METHODS)[number],
      str(field(arg, "code"), 20),
    );
  });

  handle("auth:mfa-email", () => sendMfaEmailCode());

  handle("auth:logout", () => logout());

  handle("auth:google", () => signInWithGoogle());

  handle("auth:passkey-login", () => signInWithPasskey());

  handle("auth:passkey-add", (arg) => {
    const name = field(arg, "name");
    return addPasskey(name === undefined ? undefined : str(name, 60));
  });

  handle("auth:passkey-reauth", () => reauthWithPasskey());

  handle("auth:google-link", () => linkGoogle());

  handle("auth:browser-cancel", async () => cancelBrowserFlow());

  handle("auth:turnstile", (arg) => {
    const action = field(arg, "action");
    if (!TURNSTILE_ACTIONS.includes(action as TurnstileAction)) badInput();
    return getTurnstileToken(action as TurnstileAction);
  });
}
