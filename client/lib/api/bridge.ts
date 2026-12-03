import { ApiError } from "./errors";
import type { IpcResult } from "./types";

type Bridge = NonNullable<Window["sokoflow"]>;

export function desktopBridge(): Bridge {
  const bridge = typeof window === "undefined" ? undefined : window.sokoflow;
  if (!bridge?.auth) {
    throw new ApiError({
      status: 0,
      code: "DESKTOP_ONLY",
      message: "Sign-in only works in the SokoFlow desktop app.",
    });
  }
  return bridge;
}

export async function viaBridge<T>(
  call: (bridge: Bridge) => Promise<IpcResult<T>>,
): Promise<T> {
  const result = await call(desktopBridge());
  if (result.ok) return result.data;
  throw new ApiError(result.error);
}
