import { BrowserWindow, nativeTheme, session, shell } from "electron";
import { TURNSTILE_PAGE_URL, TURNSTILE_SITE_KEY } from "../config";
import { cancelled, flowError } from "./browser-flow";
import { HttpError } from "./http";

export const TURNSTILE_ACTIONS = [
  "register",
  "resend-code",
  "forgot-password",
  "payment",
] as const;
export type TurnstileAction = (typeof TURNSTILE_ACTIONS)[number];

const TIMEOUT_MS = 2 * 60_000;
const MAX_TOKEN_LENGTH = 2048;
const PARTITION = "turnstile";

let sessionReady = false;

function turnstileSession() {
  const ses = session.fromPartition(PARTITION);
  if (!sessionReady) {
    ses.setPermissionRequestHandler((_wc, _permission, callback) =>
      callback(false),
    );
    ses.setPermissionCheckHandler(() => false);
    sessionReady = true;
  }
  return ses;
}

export function getTurnstileToken(
  action: TurnstileAction,
): Promise<string | null> {
  if (!TURNSTILE_SITE_KEY) return Promise.resolve(null);

  const page = new URL(TURNSTILE_PAGE_URL);
  page.searchParams.set("sitekey", TURNSTILE_SITE_KEY);
  page.searchParams.set("action", action);
  page.searchParams.set(
    "theme",
    nativeTheme.shouldUseDarkColors ? "dark" : "light",
  );
  const origin = page.origin;

  const parent =
    BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
  const win = new BrowserWindow({
    parent,
    modal: Boolean(parent),
    width: 400,
    height: 340,
    show: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    autoHideMenuBar: true,
    title: "Confirm you're human",
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#0a0a0a" : "#ffffff",
    webPreferences: {
      session: turnstileSession(),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });

  return new Promise<string | null>((resolve, reject) => {
    let settled = false;
    const finish = (settle: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      settle();
      if (!win.isDestroyed()) win.destroy();
    };

    const timer = setTimeout(
      () =>
        finish(() =>
          reject(
            flowError("TURNSTILE_TIMEOUT", "The human check took too long."),
          ),
        ),
      TIMEOUT_MS,
    );

    win.webContents.on("did-navigate-in-page", (_event, url, isMainFrame) => {
      if (!isMainFrame) return;
      let parsed: URL;
      try {
        parsed = new URL(url);
      } catch {
        return;
      }
      if (parsed.origin !== origin) return;

      const params = new URLSearchParams(parsed.hash.slice(1));
      const token = params.get("token");
      if (token && token.length <= MAX_TOKEN_LENGTH) {
        finish(() => resolve(token));
      } else if (params.has("error")) {
        const widgetError = params.get("error") ?? "unknown";
        console.warn(`[turnstile] widget error ${widgetError}`);
        finish(() =>
          reject(
            new HttpError({
              status: 403,
              code: "TURNSTILE_FAILED",
              message: "Challenge failed, please try again",
              details: { widgetError },
            }),
          ),
        );
      } else if (params.get("state") === "interactive" && !win.isDestroyed()) {
        win.show();
      }
    });

    win.webContents.on(
      "did-fail-load",
      (_event, _code, _description, _url, isMainFrame) => {
        if (isMainFrame) {
          finish(() =>
            reject(flowError("NETWORK_ERROR", "Can't reach the human check.")),
          );
        }
      },
    );

    const leavesPage = (url: string) => {
      try {
        return new URL(url).origin !== origin;
      } catch {
        return true;
      }
    };
    win.webContents.on("will-navigate", (event, url) => {
      if (leavesPage(url)) event.preventDefault();
    });
    win.webContents.on("will-redirect", (details) => {
      if (!leavesPage(details.url)) return;
      details.preventDefault();
      if (details.isMainFrame)
        finish(() =>
          reject(
            flowError(
              "TURNSTILE_FAILED",
              "The human check was redirected away. Please try again.",
              403,
            ),
          ),
        );
    });
    win.webContents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith("https://")) void shell.openExternal(url);
      return { action: "deny" };
    });

    win.on("closed", () => finish(() => reject(cancelled())));

    void win.loadURL(page.toString());
  });
}
