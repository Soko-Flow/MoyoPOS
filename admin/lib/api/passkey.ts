"use client";

import { ApiError, toApiError } from "./errors";
import type { PasskeyRequestOptions } from "./types";

type JsonCapable = typeof PublicKeyCredential & {
  parseRequestOptionsFromJSON?: (
    options: unknown,
  ) => PublicKeyCredentialRequestOptions;
};

/**
 * The browser can only use a passkey when this page's origin belongs to the
 * passkey's RP ID (PASSKEY_RP_ID) and is listed in PASSKEY_ORIGINS. On
 * localhost, or on another domain, use the authenticator app instead.
 */
export function passkeysSupported(): boolean {
  if (typeof window === "undefined" || !window.PublicKeyCredential)
    return false;
  const pkc = window.PublicKeyCredential as JsonCapable;
  return typeof pkc.parseRequestOptionsFromJSON === "function";
}

/** The passkeys' domain (RP ID) doesn't cover this page's address. */
export function wrongDomain(rpId: string | undefined): ApiError {
  return new ApiError({
    status: 0,
    code: "PASSKEY_WRONG_DOMAIN",
    message: "Passkeys don't work on this address.",
    details: {
      rpId: rpId ?? null,
      host: typeof window === "undefined" ? null : window.location.hostname,
    },
  });
}

const covers = (rpId: string, host: string) =>
  host === rpId || host.endsWith(`.${rpId}`);

/** Runs navigator.credentials.get and returns the response as JSON. */
export async function getPasskeyAssertion(
  options: PasskeyRequestOptions,
): Promise<unknown> {
  if (!passkeysSupported()) {
    throw new ApiError({
      status: 0,
      code: "PASSKEY_UNSUPPORTED",
      message: "This browser can't use passkeys here.",
    });
  }
  // The browser refuses with a vague SecurityError; say why before asking.
  const rpId = typeof options.rpId === "string" ? options.rpId : undefined;
  if (rpId && !covers(rpId, window.location.hostname)) throw wrongDomain(rpId);
  const pkc = window.PublicKeyCredential as JsonCapable;
  try {
    const credential = (await navigator.credentials.get({
      publicKey: pkc.parseRequestOptionsFromJSON!(options),
    })) as PublicKeyCredential | null;
    if (!credential) throw new DOMException("No passkey", "NotAllowedError");
    return credential.toJSON();
  } catch (err) {
    if (err instanceof DOMException && err.name === "SecurityError")
      throw wrongDomain(rpId);
    throw toApiError(err);
  }
}
