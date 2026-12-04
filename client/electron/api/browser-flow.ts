import http from "node:http";
import type { AddressInfo } from "node:net";
import { timingSafeEqual } from "node:crypto";
import { BrowserWindow, shell } from "electron";
import { HttpError } from "./http";

const FLOW_TIMEOUT_MS = 5 * 60_000;
const MAX_BODY_BYTES = 256 * 1024;

export type LoopbackRequest = { method: string; url: URL; body: string };
type Outcome<T> = { ok: true; value: T } | { ok: false; error: HttpError };
export type LoopbackReply<T> = {
  status: number;
  html: string;
  outcome?: Outcome<T>;
};

let active: { cancel: () => void } | null = null;

export const flowError = (code: string, message: string, status = 0) =>
  new HttpError({ status, code, message });

export const cancelled = () => flowError("BROWSER_CANCELLED", "Cancelled.");

export function cancelBrowserFlow(): void {
  active?.cancel();
}

export function sameSecret(received: string | null, expected: string): boolean {
  if (!received) return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function resultPage(title: string, text: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · Moyo</title>
<style>
  :root { color-scheme: light dark; font-family: system-ui, sans-serif; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; }
  main { max-width: 26rem; padding: 2rem; text-align: center; }
  h1 { font-size: 1.25rem; margin: 0 0 .5rem; }
  p { margin: 0; opacity: .7; line-height: 1.5; }
</style></head>
<body><main><h1>${title}</h1><p>${text}</p></main></body></html>`;
}

function focusApp(): void {
  const win = BrowserWindow.getAllWindows()[0];
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

export async function runBrowserFlow<T>(
  buildUrl: (port: number) => string,
  handle: (request: LoopbackRequest) => LoopbackReply<T>,
  timeoutMs = FLOW_TIMEOUT_MS,
): Promise<T> {
  active?.cancel();

  let settle!: (outcome: Outcome<T>) => void;
  const done = new Promise<Outcome<T>>((resolve) => {
    settle = resolve;
  });
  const flow = { cancel: () => settle({ ok: false, error: cancelled() }) };
  active = flow;

  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) req.destroy();
      else chunks.push(chunk);
    });
    req.on("end", () => {
      let reply: LoopbackReply<T>;
      try {
        reply = handle({
          method: req.method ?? "GET",
          url: new URL(req.url ?? "/", "http://127.0.0.1"),
          body: Buffer.concat(chunks).toString("utf8"),
        });
      } catch {
        reply = {
          status: 400,
          html: resultPage(
            "Something went wrong",
            "Go back to Moyo and try again.",
          ),
        };
      }
      res.writeHead(reply.status, {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy":
          "default-src 'none'; style-src 'unsafe-inline'",
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
        "X-Content-Type-Options": "nosniff",
        Connection: "close",
      });
      res.end(reply.html, () => {
        if (reply.outcome) settle(reply.outcome);
      });
    });
  });

  try {
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", () => resolve());
    });
  } catch (error) {
    if (active === flow) active = null;
    throw error;
  }
  const { port } = server.address() as AddressInfo;

  const timer = setTimeout(
    () =>
      settle({
        ok: false,
        error: flowError("BROWSER_TIMEOUT", "The browser step took too long."),
      }),
    Math.min(timeoutMs, FLOW_TIMEOUT_MS),
  );

  try {
    try {
      await shell.openExternal(buildUrl(port));
    } catch {
      throw flowError("BROWSER_OPEN_FAILED", "Couldn't open your browser.");
    }
    const outcome = await done;
    if (!outcome.ok) throw outcome.error;
    focusApp();
    return outcome.value;
  } finally {
    clearTimeout(timer);
    if (active === flow) active = null;
    server.close();
    server.closeAllConnections();
  }
}
