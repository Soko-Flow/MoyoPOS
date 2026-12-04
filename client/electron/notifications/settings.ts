import { app } from "electron";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { SoundName } from "./types";

export type DeviceSettings = {
  desktop: boolean;
  sound: boolean;
  soundName: SoundName;
  volume: number;
  runInBackground: boolean;
  startWithWindows: boolean;
  muteUntil: number | null;
};

const SOUNDS: SoundName[] = ["default", "alert", "soft"];
const BOOLEAN_KEYS = [
  "desktop",
  "sound",
  "runInBackground",
  "startWithWindows",
] as const;
const MAX_MUTE_MS = 7 * 24 * 60 * 60 * 1000;

const DEFAULTS: DeviceSettings = {
  desktop: true,
  sound: true,
  soundName: "default",
  volume: 0.7,
  runInBackground: true,
  startWithWindows: false,
  muteUntil: null,
};

const filePath = () =>
  path.join(app.getPath("userData"), "notification-settings.json");

let cached: DeviceSettings | null = null;
const listeners = new Set<(settings: DeviceSettings) => void>();

function merge(base: DeviceSettings, input: unknown): DeviceSettings {
  const next = { ...base };
  if (input && typeof input === "object") {
    const v = input as Record<string, unknown>;
    for (const key of BOOLEAN_KEYS) {
      const value = v[key];
      if (typeof value === "boolean") next[key] = value;
    }
    if (SOUNDS.includes(v.soundName as SoundName))
      next.soundName = v.soundName as SoundName;
    if (typeof v.volume === "number" && Number.isFinite(v.volume))
      next.volume = Math.min(1, Math.max(0, v.volume));
    if (v.muteUntil === null) next.muteUntil = null;
    else if (typeof v.muteUntil === "number" && Number.isFinite(v.muteUntil))
      next.muteUntil = Math.min(v.muteUntil, Date.now() + MAX_MUTE_MS);
  }
  if (next.muteUntil !== null && next.muteUntil <= Date.now())
    next.muteUntil = null;
  return next;
}

export async function getSettings(): Promise<DeviceSettings> {
  if (!cached) {
    try {
      cached = merge(
        DEFAULTS,
        JSON.parse(await fs.readFile(filePath(), "utf8")),
      );
    } catch {
      cached = { ...DEFAULTS };
    }
  }
  cached = merge(cached, {});
  return cached;
}

export function settingsNow(): DeviceSettings {
  return cached ?? DEFAULTS;
}

export function isMuted(settings: DeviceSettings): boolean {
  return settings.muteUntil !== null && settings.muteUntil > Date.now();
}

export function applyLoginItem(settings: DeviceSettings): void {
  if (!app.isPackaged || process.platform === "linux") return;
  app.setLoginItemSettings({
    openAtLogin: settings.startWithWindows,
    args: ["--hidden"],
  });
}

let saving: Promise<unknown> = Promise.resolve();

export function updateSettings(patch: unknown): Promise<DeviceSettings> {
  const run = saving.then(
    () => saveSettings(patch),
    () => saveSettings(patch),
  );
  saving = run.catch(() => undefined);
  return run;
}

async function saveSettings(patch: unknown): Promise<DeviceSettings> {
  const previous = await getSettings();
  const next = merge(previous, patch);

  const file = filePath();
  const tmp = `${file}.${randomUUID()}.tmp`;
  await fs.mkdir(path.dirname(file), { recursive: true });
  try {
    await fs.writeFile(tmp, JSON.stringify(next), { mode: 0o600 });
    await fs.rename(tmp, file);
  } finally {
    await fs.rm(tmp, { force: true });
  }
  cached = next;

  if (next.startWithWindows !== previous.startWithWindows) applyLoginItem(next);
  for (const listener of listeners) listener(next);
  return next;
}

export function onSettingsChange(
  listener: (settings: DeviceSettings) => void,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
