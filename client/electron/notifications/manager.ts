import { app, nativeImage, Notification, powerMonitor } from "electron";
import type { BrowserWindow, NativeImage } from "electron";
import { currentState, onStateChange } from "../api/session";
import type { AuthState } from "../api/session";
import {
  applyLoginItem,
  getSettings,
  isMuted,
  onSettingsChange,
  settingsNow,
  updateSettings,
} from "./settings";
import { reconnectNow, startStream, stopStream } from "./stream";
import { createTray, setTrayIcon, updateTray } from "./tray";
import { isStreamNotification } from "./types";
import type { RendererEvent, StreamNotification } from "./types";

type Options = {
  getWindow: () => BrowserWindow | null;
  showWindow: () => void;
  toastIcon: () => string;
  trayIcon: string;
};

const PAUSE_MS = 60 * 60 * 1000;
const MAX_TOASTS = 50;
const MAX_SEEN = 200;

let options: Options | null = null;
let unread = 0;
let badge: NativeImage | null = null;
const toasts = new Set<Notification>();
const seen: string[] = [];

function send(channel: string, payload: unknown): void {
  const win = options?.getWindow();
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

const toRenderer = (event: RendererEvent) => send("notifications:event", event);

function windowActive(): boolean {
  const win = options?.getWindow();
  return Boolean(
    win &&
    !win.isDestroyed() &&
    win.isVisible() &&
    !win.isMinimized() &&
    win.isFocused(),
  );
}

type ToastItem = Pick<
  StreamNotification,
  "id" | "title" | "body" | "link" | "priority"
>;

function showToast(item: ToastItem): boolean {
  if (!options || !Notification.isSupported()) return false;
  const toast = new Notification({
    title: item.title,
    body: item.body,
    icon: options.toastIcon(),
    silent: true,
    timeoutType: item.priority === "HIGH" ? "never" : "default",
  });

  toasts.add(toast);
  if (toasts.size > MAX_TOASTS) {
    const oldest = toasts.values().next().value;
    if (oldest) toasts.delete(oldest);
  }
  const forget = () => toasts.delete(toast);
  toast.on("close", forget);
  toast.on("click", () => {
    forget();
    options?.showWindow();
    send("notifications:open", { id: item.id, link: item.link });
  });
  toast.show();
  return true;
}

function onNotification(item: StreamNotification): void {
  if (seen.includes(item.id)) return;
  seen.push(item.id);
  if (seen.length > MAX_SEEN) seen.shift();

  const settings = settingsNow();
  const quiet = isMuted(settings) || !item.desktop;
  const active = windowActive();
  const toasted = !active && !quiet && settings.desktop && showToast(item);
  const sound =
    !quiet && settings.sound && (active || toasted)
      ? {
          name:
            item.priority === "HIGH" ? ("alert" as const) : settings.soundName,
          volume: settings.volume,
        }
      : null;

  toRenderer({ kind: "notification", item, sound });
  if (!active && !quiet && item.priority === "HIGH")
    options?.getWindow()?.flashFrame(true);
}

function onStreamEvent(event: string, data: unknown): void {
  const d = (data && typeof data === "object" ? data : {}) as Record<
    string,
    unknown
  >;
  switch (event) {
    case "notification":
      if (isStreamNotification(data)) onNotification(data);
      break;
    case "ready":
      toRenderer({
        kind: "ready",
        unreadCount: typeof d.unreadCount === "number" ? d.unreadCount : 0,
        truncated: d.truncated === true,
      });
      break;
    case "read":
      toRenderer({
        kind: "read",
        all: d.all === true,
        ids: Array.isArray(d.ids)
          ? d.ids.filter((id): id is string => typeof id === "string")
          : [],
      });
      break;
    case "removed":
      if (typeof d.id === "string") toRenderer({ kind: "removed", id: d.id });
      break;
  }
}

function badgeImage(): NativeImage {
  if (badge) return badge;
  const size = 16;
  const bitmap = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - 7.5;
      const dy = y - 7.5;
      if (dx * dx + dy * dy > 49) continue;
      const i = (y * size + x) * 4;
      bitmap[i] = 0x3b;
      bitmap[i + 1] = 0x3b;
      bitmap[i + 2] = 0xdc;
      bitmap[i + 3] = 0xff;
    }
  }
  badge = nativeImage.createFromBitmap(bitmap, { width: size, height: size });
  return badge;
}

export function setUnreadCount(count: number): void {
  unread = count;
  const win = options?.getWindow();
  if (process.platform === "win32" && win && !win.isDestroyed()) {
    win.setOverlayIcon(
      count > 0 ? badgeImage() : null,
      count > 0 ? `${count} unread notifications` : "",
    );
  }
  if (process.platform === "darwin")
    app.dock?.setBadge(count > 0 ? String(Math.min(count, 99)) : "");
  updateTray({ unread, muted: isMuted(settingsNow()) });
}

export function showTestToast(): boolean {
  return showToast({
    id: "test",
    title: "Notifications are on",
    body: "This is how Moyo alerts look on this computer.",
    link: null,
    priority: "NORMAL",
  });
}

export function shouldHideOnClose(): boolean {
  return settingsNow().runInBackground && currentState() === "signedIn";
}

export function refreshTrayIcon(icon: string): void {
  setTrayIcon(icon);
}

async function togglePause(): Promise<void> {
  const settings = await getSettings();
  await updateSettings({
    muteUntil: isMuted(settings) ? null : Date.now() + PAUSE_MS,
  });
}

export async function initNotifications(opts: Options): Promise<void> {
  options = opts;
  const settings = await getSettings();
  applyLoginItem(settings);

  createTray({
    icon: opts.trayIcon,
    onOpen: opts.showWindow,
    onTogglePause: () => void togglePause(),
    onQuit: () => app.quit(),
  });
  updateTray({ unread, muted: isMuted(settings) });
  onSettingsChange((next) => updateTray({ unread, muted: isMuted(next) }));

  setInterval(
    () => updateTray({ unread, muted: isMuted(settingsNow()) }),
    60_000,
  ).unref();

  const sync = (state: AuthState) => {
    if (state === "signedIn") startStream(onStreamEvent);
    if (state === "signedOut") {
      stopStream();
      setUnreadCount(0);
    }
  };
  onStateChange(sync);
  sync(currentState());

  powerMonitor.on("resume", reconnectNow);
}
