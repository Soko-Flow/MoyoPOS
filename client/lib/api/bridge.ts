import { ApiError } from "./errors";
import type { IpcResult } from "./types";

type Bridge = NonNullable<Window["marketflow"]>;

export function desktopBridge(): Bridge {
  const bridge = typeof window === "undefined" ? undefined : window.marketflow;
  if (!bridge?.auth) {
    throw new ApiError({
      status: 0,
      code: "DESKTOP_ONLY",
      message: "Sign-in only works in the MarketFlow desktop app.",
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
