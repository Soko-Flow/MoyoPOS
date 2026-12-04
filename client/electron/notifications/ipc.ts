import { ipcMain } from "electron";
import type { IpcMainInvokeEvent } from "electron";
import { getSettings, updateSettings } from "./settings";
import { setUnreadCount, showTestToast } from "./manager";
import { loadSystemSound } from "./system-sound";

type Guard = (event: IpcMainInvokeEvent) => void;

export function registerNotificationsIpc(assertSender: Guard) {
  const handle = (channel: string, fn: (arg: unknown) => unknown) => {
    ipcMain.handle(channel, async (event, arg: unknown) => {
      assertSender(event);
      try {
        return { ok: true, data: await fn(arg) };
      } catch {
        return {
          ok: false,
          error: {
            status: 0,
            code: "DEVICE_SETTINGS_FAILED",
            message: "Couldn't save this setting on this computer.",
          },
        };
      }
    });
  };

  handle("notifications:system-sound", async () => {
    const bytes = await loadSystemSound();
    return bytes ? new Uint8Array(bytes) : null;
  });
  handle("notifications:get-settings", () => getSettings());
  handle("notifications:set-settings", (arg) => updateSettings(arg));
  handle("notifications:set-unread", (arg) => {
    const count =
      typeof arg === "number" && Number.isInteger(arg) && arg >= 0
        ? Math.min(arg, 99_999)
        : 0;
    setUnreadCount(count);
    return null;
  });
  handle("notifications:test-toast", () => showTestToast());
}
