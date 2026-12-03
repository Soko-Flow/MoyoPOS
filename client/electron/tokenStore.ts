import { app, safeStorage } from "electron";
import fs from "node:fs/promises";
import path from "node:path";

const filePath = () => path.join(app.getPath("userData"), "session.bin");
let memory: string | null = null;

async function canPersist(): Promise<boolean> {
  if (
    process.platform === "linux" &&
    safeStorage.getSelectedStorageBackend() === "basic_text"
  ) {
    return false;
  }
  return safeStorage.isAsyncEncryptionAvailable();
}

export async function saveRefreshToken(token: string): Promise<void> {
  memory = token;
  if (!(await canPersist())) return;
  const file = filePath();
  const tmp = `${file}.tmp`;
  await fs.writeFile(tmp, await safeStorage.encryptStringAsync(token), {
    mode: 0o600,
  });
  await fs.rename(tmp, file);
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

export async function clearRefreshToken(): Promise<void> {
  memory = null;
  await fs.rm(filePath(), { force: true });
}
