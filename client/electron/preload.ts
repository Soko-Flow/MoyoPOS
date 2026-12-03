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
});
