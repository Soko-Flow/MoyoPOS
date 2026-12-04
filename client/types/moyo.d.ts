import type {
  AccessToken,
  AuthState,
  DeviceNotificationSettings,
  IpcResult,
  LinkedAccount,
  MfaMethod,
  NotificationOpenTarget,
  NotificationStreamEvent,
  Passkey,
  ReauthResult,
  SignInResult,
  TurnstileAction,
} from "@/lib/api/types";

export {};

declare global {
  interface Window {
    moyo?: {
      app: {
        getDevice(): Promise<{
          id: string;
          name: string;
          platform: "windows" | "macos" | "linux";
          appVersion: string;
        }>;
      };
      auth: {
        status(): Promise<IpcResult<AuthState>>;
        getAccessToken(input?: {
          rejected?: string;
        }): Promise<IpcResult<AccessToken | null>>;
        login(input: {
          email: string;
          password: string;
        }): Promise<IpcResult<SignInResult>>;
        verifyEmail(input: {
          email: string;
          code: string;
        }): Promise<IpcResult<SignInResult>>;
        verifyMfa(input: {
          method: MfaMethod;
          code: string;
        }): Promise<IpcResult<SignInResult>>;
        sendMfaEmailCode(): Promise<IpcResult<{ sent: boolean }>>;
        logout(): Promise<IpcResult<void>>;
        signInWithGoogle(): Promise<IpcResult<SignInResult>>;
        signInWithPasskey(): Promise<IpcResult<SignInResult>>;
        addPasskey(input?: { name?: string }): Promise<IpcResult<Passkey>>;
        reauthWithPasskey(): Promise<IpcResult<ReauthResult>>;
        linkGoogle(): Promise<IpcResult<LinkedAccount>>;
        cancelBrowserFlow(): Promise<IpcResult<void>>;
        onChange(callback: (state: AuthState) => void): () => void;
        getTurnstileToken(input: {
          action: TurnstileAction;
        }): Promise<IpcResult<string | null>>;
      };
      notifications: {
        getSettings(): Promise<IpcResult<DeviceNotificationSettings>>;
        systemSound(): Promise<IpcResult<Uint8Array | null>>;
        setSettings(
          input: Partial<DeviceNotificationSettings>,
        ): Promise<IpcResult<DeviceNotificationSettings>>;
        setUnreadCount(count: number): Promise<IpcResult<null>>;
        testToast(): Promise<IpcResult<boolean>>;
        onEvent(callback: (event: NotificationStreamEvent) => void): () => void;
        onOpen(callback: (target: NotificationOpenTarget) => void): () => void;
      };
    };
  }
}
