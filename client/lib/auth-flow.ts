import type { MfaMethod } from "./api/types";

export type { MfaMethod };

export type PendingVerification =
  | { kind: "email"; email: string; codeSentAt: number }
  | {
      kind: "mfa";
      methods: MfaMethod[];
      emailCodeSent: boolean;
      expiresAt: string;
    };

let pending: PendingVerification | null = null;

export function setPendingVerification(value: PendingVerification): void {
  pending = value;
}

export function getPendingVerification(): PendingVerification | null {
  return pending;
}

export function clearPendingVerification(): void {
  pending = null;
}

export type SignInNotice = { recoveryCodesRemaining: number };

let notice: SignInNotice | null = null;

export function setSignInNotice(value: SignInNotice): void {
  notice = value;
}

export function getSignInNotice(): SignInNotice | null {
  return notice;
}

export function clearSignInNotice(): void {
  notice = null;
}

let rememberedEmail: string | null = null;

export function rememberEmail(value: string): void {
  rememberedEmail = value;
}

export function getRememberedEmail(): string | null {
  return rememberedEmail;
}
