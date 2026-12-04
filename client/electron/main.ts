import {
  app,
  BrowserWindow,
  ipcMain,
  nativeTheme,
  net,
  protocol,
  session,
  shell,
} from "electron";
import type { IpcMainInvokeEvent } from "electron";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { getDevice } from "./device";
import { API_URL } from "./config";
import { registerAuthIpc } from "./api/auth-ipc";
import { initSession } from "./api/session";
import {
  initNotifications,
  refreshTrayIcon,
  shouldHideOnClose,
} from "./notifications/manager";
import { registerNotificationsIpc } from "./notifications/ipc";

const isDev = process.argv.includes("--dev");
const DEV_URL = "http://localhost:3000";
const APP_HOST = "moyo";
const APP_URL = `app://${APP_HOST}/`;

const OUT_DIR = path.join(__dirname, "..", "out");

const APP_ID = "com.moyopos.app";
const ICON_DIR = isDev
  ? path.join(__dirname, "..", "public", "icons")
  : path
      .join(OUT_DIR, "icons")
      .replace(`app.asar${path.sep}`, `app.asar.unpacked${path.sep}`);

function toastIcon(): string {
  return path.join(
    ICON_DIR,
    nativeTheme.shouldUseDarkColors ? "icon-white-192.png" : "icon-192.png",
  );
}

function windowIcon(): string {
  return path.join(
    ICON_DIR,
    nativeTheme.shouldUseDarkColors ? "window-white.ico" : "window-black.ico",
  );
}

const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self' ${new URL(API_URL).origin}`,
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

protocol.registerSchemesAsPrivileged([
  {
    scheme: "app",
    privileges: { standard: true, secure: true, supportFetchAPI: true },
  },
]);

app.setAppUserModelId(APP_ID);

if (!app.requestSingleInstanceLock()) {
  app.quit();
}

let win: BrowserWindow | null = null;

let startHidden = process.argv.includes("--hidden");
let quitting = false;

function showWindow(): void {
  if (!win) {
    createWindow();
    return;
  }
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function isAppUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    if (isDev) return url.origin === DEV_URL;
    return url.protocol === "app:" && url.host === APP_HOST;
  } catch {
    return false;
  }
}

function openExternalSafe(raw: string): void {
  try {
    if (new URL(raw).protocol === "https:") void shell.openExternal(raw);
  } catch {}
}

async function fileExists(file: string): Promise<boolean> {
  try {
    return (await fs.stat(file)).isFile();
  } catch {
    return false;
  }
}

async function serveApp(request: Request): Promise<Response> {
  let pathname: string;
  try {
    pathname = decodeURIComponent(new URL(request.url).pathname);
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  if (pathname.endsWith("/")) pathname += "index.html";

  const filePath = path.join(OUT_DIR, pathname);
  const relative = path.relative(OUT_DIR, filePath);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    return new Response("Bad request", { status: 400 });
  }

  let status = 200;
  let target = filePath;
  if (!(await fileExists(target))) {
    status = 404;
    target = path.join(OUT_DIR, "404.html");
  }

  const file = await net.fetch(pathToFileURL(target).toString());
  const headers = new Headers(file.headers);
  headers.set("Content-Security-Policy", CSP);
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(file.body, { status, headers });
}

function relaunchCommand(): string {
  const args = app.isPackaged
    ? []
    : [app.getAppPath(), ...(isDev ? ["--dev"] : [])];
  return [process.execPath, ...args].map((part) => `"${part}"`).join(" ");
}

function applyWindowIcon(target: BrowserWindow): void {
  const icon = windowIcon();
  target.setIcon(icon);
  if (process.platform === "win32") {
    target.setAppDetails({
      appId: APP_ID,
      appIconPath: icon,
      appIconIndex: 0,
      relaunchCommand: relaunchCommand(),
      relaunchDisplayName: "Moyo",
    });
  }
}

function assertSender(event: IpcMainInvokeEvent): void {
  const url = event.senderFrame?.url;
  if (!url || !isAppUrl(url))
    throw new Error("Blocked IPC from an untrusted frame");
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    title: "Moyo",
    icon: windowIcon(),
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false,
    },
  });

  applyWindowIcon(win);

  win.once("ready-to-show", () => {
    if (startHidden) startHidden = false;
    else win?.show();
  });

  win.on("close", (event) => {
    if (quitting || !shouldHideOnClose()) return;
    event.preventDefault();
    win?.hide();
  });

  win.on("focus", () => win?.flashFrame(false));

  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternalSafe(url);
    return { action: "deny" };
  });

  win.webContents.on("will-navigate", (event) => {
    if (!isAppUrl(event.url)) {
      event.preventDefault();
      openExternalSafe(event.url);
    }
  });

  win.on("closed", () => {
    win = null;
  });

  void win.loadURL(isDev ? `${DEV_URL}/app/` : `${APP_URL}app/`);
  if (isDev) win.webContents.openDevTools({ mode: "detach" });
}

app.on("second-instance", () => showWindow());

app.on("before-quit", () => {
  quitting = true;
});

app.on("web-contents-created", (_event, contents) => {
  contents.on("will-attach-webview", (event) => event.preventDefault());
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => showWindow());

void app.whenReady().then(() => {
  protocol.handle("app", serveApp);

  session.defaultSession.setPermissionRequestHandler(
    (_wc, permission, callback, details) =>
      callback(
        permission === "clipboard-sanitized-write" &&
          isAppUrl(details.requestingUrl),
      ),
  );
  session.defaultSession.setPermissionCheckHandler(
    (_wc, permission, _origin, details) =>
      permission === "clipboard-sanitized-write" &&
      isAppUrl(details.requestingUrl ?? ""),
  );

  ipcMain.handle("app:device", async (event) => {
    assertSender(event);
    return getDevice();
  });

  registerAuthIpc(assertSender);
  initSession();

  registerNotificationsIpc(assertSender);
  void initNotifications({
    getWindow: () => win,
    showWindow,
    toastIcon,
    trayIcon: windowIcon(),
  });

  nativeTheme.on("updated", () => {
    if (win) applyWindowIcon(win);
    refreshTrayIcon(windowIcon());
  });

  createWindow();
});
