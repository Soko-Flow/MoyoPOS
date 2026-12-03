export type MfaMethod = "AUTHENTICATOR_APP" | "EMAIL_OTP" | "RECOVERY_CODE";

export type PendingVerification =
  | { kind: "email"; email: string; codeSentAt: number }
  | {
      kind: "mfa";
      mfaToken: string;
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
