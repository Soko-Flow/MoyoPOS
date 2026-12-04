import { randomBytes } from "node:crypto";
import { PASSKEY_PAGE_URL } from "../config";
import { getDevice } from "../device";
import { post } from "./http";
import {
  cancelled,
  flowError,
  resultPage,
  runBrowserFlow,
  sameSecret,
} from "./browser-flow";
import { authedPost, finishSignIn } from "./session";
import type { SignInResult } from "./session";

type Mode = "get" | "create";
type Options = {
  challengeId: string;
  options: { challenge: string } & Record<string, unknown>;
};
type PageResult =
  | { ok: true; response: Record<string, unknown> }
  | { ok: false; error: "cancelled" | "exists" | "failed" };

export type Passkey = {
  id: string;
  name: string;
  deviceType: string;
  synced: boolean;
  createdAt: string;
  lastUsedAt: string | null;
};

const BACK_TO_APP = "You can close this tab and go back to Moyo.";
const VERIFY_MARGIN_MS = 10_000;
const MIN_BROWSER_MS = 15_000;

const browserDeadline = (options: Options["options"]): number | undefined =>
  typeof options.timeout === "number"
    ? Math.max(MIN_BROWSER_MS, options.timeout - VERIFY_MARGIN_MS)
    : undefined;

function parseResult(raw: string | null): PageResult | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as PageResult;
    if (
      value?.ok === true &&
      value.response &&
      typeof value.response === "object"
    )
      return value;
    if (
      value?.ok === false &&
      ["cancelled", "exists", "failed"].includes(value.error)
    )
      return value;
  } catch {
    // fall through
  }
  return null;
}

function ceremony(
  mode: Mode,
  options: Options["options"],
): Promise<Record<string, unknown>> {
  const state = randomBytes(32).toString("base64url");

  return runBrowserFlow<Record<string, unknown>>(
    (port) => {
      const request = Buffer.from(
        JSON.stringify({ mode, options, port, state }),
      ).toString("base64url");
      return `${PASSKEY_PAGE_URL}#${request}`;
    },
    ({ method, url, body }) => {
      if (method !== "POST" || url.pathname !== "/passkey") {
        return { status: 404, html: resultPage("Not found", BACK_TO_APP) };
      }
      const form = new URLSearchParams(body);
      if (!sameSecret(form.get("state"), state)) {
        return {
          status: 400,
          html: resultPage(
            "This passkey link has expired",
            "Go back to Moyo and try again.",
          ),
        };
      }

      const result = parseResult(form.get("result"));
      if (result?.ok) {
        return {
          status: 200,
          html: resultPage(
            "Passkey done",
            "Go back to Moyo to finish. You can close this tab.",
          ),
          outcome: { ok: true, value: result.response },
        };
      }

      const error =
        result?.error === "cancelled"
          ? cancelled()
          : result?.error === "exists"
            ? flowError(
                "PASSKEY_EXISTS",
                "This device already has a passkey for your account.",
                409,
              )
            : flowError(
                "PASSKEY_FAILED",
                "The browser couldn't use a passkey.",
              );
      return {
        status: 200,
        html: resultPage(
          result?.error === "cancelled" ? "Cancelled" : "Passkey didn't work",
          BACK_TO_APP,
        ),
        outcome: { ok: false, error },
      };
    },
    browserDeadline(options),
  );
}

export async function signInWithPasskey(): Promise<SignInResult> {
  const { challengeId, options } = await post<Options>(
    "/auth/passkeys/login/options",
  );
  const response = await ceremony("get", options);
  const device = await getDevice();
  return finishSignIn(
    await post("/auth/passkeys/login/verify", {
      challengeId,
      response,
      device,
    }),
  );
}

export async function addPasskey(name?: string): Promise<Passkey> {
  const { challengeId, options } = await authedPost<Options>(
    "/auth/passkeys/register/options",
  );
  const response = await ceremony("create", options);
  return authedPost<Passkey>("/auth/passkeys/register/verify", {
    challengeId,
    response,
    ...(name ? { name } : {}),
  });
}

export async function reauthWithPasskey(): Promise<{
  authenticatedAt: string;
  expiresAt: string;
}> {
  const { challengeId, options } = await authedPost<Options>(
    "/auth/reauth/passkey/options",
  );
  const response = await ceremony("get", options);
  return authedPost("/auth/reauth", {
    method: "PASSKEY",
    challengeId,
    response,
  });
}
