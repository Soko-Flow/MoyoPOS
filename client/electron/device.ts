import { app } from "electron";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export type Device = {
  id: string;
  name: string;
  platform: "windows" | "macos" | "linux";
  appVersion: string;
};

const PLATFORMS = {
  win32: "windows",
  darwin: "macos",
  linux: "linux",
} as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let loading: Promise<Device> | null = null;

export function getDevice(): Promise<Device> {
  loading ??= loadDevice().catch((error: unknown) => {
    loading = null;
    throw error;
  });
  return loading;
}

async function loadDevice(): Promise<Device> {
  const dir = app.getPath("userData");
  const file = path.join(dir, "device.json");

  let id: string | undefined;
  try {
    id = JSON.parse(await fs.readFile(file, "utf8")).id;
  } catch {}
  if (!id || !UUID.test(id)) {
    id = randomUUID();
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(file, JSON.stringify({ id }), { mode: 0o600 });
  }

  const platform = PLATFORMS[process.platform as keyof typeof PLATFORMS];
  if (!platform) throw new Error(`Unsupported platform: ${process.platform}`);

  return {
    id,
    name: (os.hostname() || "Moyo desktop").slice(0, 100),
    platform,
    appVersion: app.getVersion(),
  };
}
