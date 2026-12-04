import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";

const KEY =
  "HKCU\\AppEvents\\Schemes\\Apps\\.Default\\Notification.Default\\.Current";
const FALLBACK = path.join(
  process.env.SystemRoot ?? "C:\\Windows",
  "Media",
  "Windows Notify System Generic.wav",
);
const MAX_BYTES = 5 * 1024 * 1024;

let cached: Promise<Buffer | null> | null = null;

const expand = (value: string) =>
  value.replace(
    /%([^%]+)%/g,
    (_, name: string) => process.env[name] ?? `%${name}%`,
  );

function soundPath(): Promise<string | null> {
  if (process.platform !== "win32") return Promise.resolve(null);
  return new Promise((resolve) => {
    execFile(
      "reg",
      ["query", KEY, "/ve"],
      { windowsHide: true, timeout: 3000 },
      (error, stdout) => {
        if (error) return resolve(FALLBACK);
        const value = /REG_(?:EXPAND_)?SZ[ \t]+(.+)$/m
          .exec(stdout)?.[1]
          ?.trim();
        resolve(value ? expand(value) : null);
      },
    );
  });
}

export function loadSystemSound(): Promise<Buffer | null> {
  cached ??= (async () => {
    const file = await soundPath();
    if (!file || path.extname(file).toLowerCase() !== ".wav") return null;
    try {
      const stat = await fs.stat(file);
      if (!stat.isFile() || stat.size > MAX_BYTES) return null;
      return await fs.readFile(file);
    } catch {
      return null;
    }
  })();
  return cached;
}
