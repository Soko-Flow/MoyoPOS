import { randomUUID } from "node:crypto";
import { app, safeStorage } from "electron";
import fs from "node:fs/promises";
import path from "node:path";

const filePath = () => path.join(app.getPath("userData"), "session.bin");
let memory: string | null = null;
let queue: Promise<unknown> = Promise.resolve();

function serialized<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

async function canPersist(): Promise<boolean> {
  if (
    process.platform === "linux" &&
    safeStorage.getSelectedStorageBackend() === "basic_text"
  ) {
    return false;
  }
  return safeStorage.isAsyncEncryptionAvailable();
}

export function saveRefreshToken(token: string): Promise<void> {
  memory = token;
  return serialized(async () => {
    if (!(await canPersist())) return;
    const file = filePath();
    const tmp = `${file}.${randomUUID()}.tmp`;
    try {
      await fs.writeFile(tmp, await safeStorage.encryptStringAsync(token), {
        mode: 0o600,
      });
      await fs.rename(tmp, file);
    } finally {
      await fs.rm(tmp, { force: true });
    }
  });
}

export async function loadRefreshToken(): Promise<string | null> {
  if (memory) return memory;
  try {
    const encrypted = await fs.readFile(filePath());
    const { result, shouldReEncrypt } =
      await safeStorage.decryptStringAsync(encrypted);
    memory = result;
    if (shouldReEncrypt) await saveRefreshToken(result);
    return result;
  } catch {
    return null;
  }
}

export function clearRefreshToken(): Promise<void> {
  memory = null;
  return serialized(() => fs.rm(filePath(), { force: true }));
}
