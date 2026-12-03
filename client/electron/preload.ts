import { contextBridge, ipcRenderer } from "electron";

const invoke = (channel: string, arg?: unknown) =>
  ipcRenderer.invoke(channel, arg);

contextBridge.exposeInMainWorld("marketflow", {
  app: {
    getDevice: () => ipcRenderer.invoke("app:device"),
  },
  auth: {
    status: () => invoke("auth:status"),
    getAccessToken: (input?: { rejected?: string }) =>
      invoke("auth:access-token", input),
    login: (input: { email: string; password: string }) =>
      invoke("auth:login", input),
    verifyEmail: (input: { email: string; code: string }) =>
      invoke("auth:verify-email", input),
    verifyMfa: (input: { method: string; code: string }) =>
      invoke("auth:mfa-verify", input),
    sendMfaEmailCode: () => invoke("auth:mfa-email"),
    logout: () => invoke("auth:logout"),
    signInWithGoogle: () => invoke("auth:google"),
    signInWithPasskey: () => invoke("auth:passkey-login"),
    getTurnstileToken: (input: { action: string }) =>
      invoke("auth:turnstile", input),
    addPasskey: (input?: { name?: string }) =>
      invoke("auth:passkey-add", input),
    reauthWithPasskey: () => invoke("auth:passkey-reauth"),
    linkGoogle: () => invoke("auth:google-link"),
    cancelBrowserFlow: () => invoke("auth:browser-cancel"),
    onChange: (callback: (state: string) => void) => {
      const listener = (_event: unknown, state: string) => callback(state);
      ipcRenderer.on("auth:changed", listener);
      return () => {
        ipcRenderer.removeListener("auth:changed", listener);
      };
    },
  },
  notifications: {
    getSettings: () => invoke("notifications:get-settings"),
    systemSound: () => invoke("notifications:system-sound"),
    setSettings: (input: unknown) =>
      invoke("notifications:set-settings", input),
    setUnreadCount: (count: number) =>
      invoke("notifications:set-unread", count),
    testToast: () => invoke("notifications:test-toast"),
    onEvent: (callback: (event: unknown) => void) => {
      const listener = (_event: unknown, payload: unknown) => callback(payload);
      ipcRenderer.on("notifications:event", listener);
      return () => {
        ipcRenderer.removeListener("notifications:event", listener);
      };
    },
    onOpen: (callback: (target: unknown) => void) => {
      const listener = (_event: unknown, payload: unknown) => callback(payload);
      ipcRenderer.on("notifications:open", listener);
      return () => {
        ipcRenderer.removeListener("notifications:open", listener);
      };
    },
  },
});
