import { createHash, randomBytes } from "node:crypto";
import { GOOGLE_CLIENT_ID } from "../config";
import { getDevice } from "../device";
import { HttpError, post } from "./http";
import {
  cancelled,
  flowError,
  resultPage,
  runBrowserFlow,
  sameSecret,
} from "./browser-flow";
import { authedPost, finishSignIn } from "./session";
import type { SignInResult } from "./session";

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const SCOPES = "openid email profile";

const BACK_TO_APP = "You can close this tab and go back to MarketFlow.";

async function authorize(): Promise<{
  code: string;
  codeVerifier: string;
  redirectUri: string;
}> {
  if (!GOOGLE_CLIENT_ID) {
    throw new HttpError({
      status: 503,
      code: "GOOGLE_NOT_CONFIGURED",
      message: "Google sign-in isn't configured in this app.",
    });
  }

  const codeVerifier = randomBytes(32).toString("base64url");
  const codeChallenge = createHash("sha256")
    .update(codeVerifier)
    .digest("base64url");
  const state = randomBytes(32).toString("base64url");
  let redirectUri = "";

  const code = await runBrowserFlow<string>(
    (port) => {
      redirectUri = `http://127.0.0.1:${port}`;
      const params = new URLSearchParams({
        client_id: GOOGLE_CLIENT_ID,
        redirect_uri: redirectUri,
        response_type: "code",
        scope: SCOPES,
        code_challenge: codeChallenge,
        code_challenge_method: "S256",
        state,
        prompt: "select_account",
      });
      return `${AUTH_URL}?${params}`;
    },
    ({ method, url }) => {
      if (method !== "GET" || url.pathname !== "/") {
        return { status: 404, html: resultPage("Not found", BACK_TO_APP) };
      }
      if (!sameSecret(url.searchParams.get("state"), state)) {
        return {
          status: 400,
          html: resultPage(
            "This sign-in link has expired",
            "Go back to MarketFlow and try again.",
          ),
        };
      }

      const error = url.searchParams.get("error");
      if (error) {
        return {
          status: 200,
          html: resultPage("Google sign-in cancelled", BACK_TO_APP),
          outcome: {
            ok: false,
            error:
              error === "access_denied"
                ? cancelled()
                : flowError(
                    "GOOGLE_AUTH_FAILED",
                    "Google sign-in failed.",
                    401,
                  ),
          },
        };
      }

      const code = url.searchParams.get("code");
      if (!code) {
        return {
          status: 400,
          html: resultPage(
            "Google sign-in failed",
            "Go back to MarketFlow and try again.",
          ),
          outcome: {
            ok: false,
            error: flowError(
              "GOOGLE_AUTH_FAILED",
              "Google sign-in failed.",
              401,
            ),
          },
        };
      }
      return {
        status: 200,
        html: resultPage(
          "Almost done",
          "Go back to MarketFlow to finish signing in. You can close this tab.",
        ),
        outcome: { ok: true, value: code },
      };
    },
  );

  return { code, codeVerifier, redirectUri };
}

export async function signInWithGoogle(): Promise<SignInResult> {
  const grant = await authorize();
  const device = await getDevice();
  return finishSignIn(await post("/auth/google", { ...grant, device }));
}

export type LinkedAccount = { provider: "GOOGLE"; connectedAt: string };

/** Links a Google account to the signed-in user (needs a recent sign-in). */
export async function linkGoogle(): Promise<LinkedAccount> {
  const grant = await authorize();
  return authedPost<LinkedAccount>("/auth/linked-accounts/google", grant);
}
