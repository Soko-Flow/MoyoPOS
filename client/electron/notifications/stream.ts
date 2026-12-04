import { API_URL } from "../config";
import { getAccessToken } from "../api/session";

export type StreamHandler = (event: string, data: unknown) => void;

const STREAM_URL = `${API_URL}/api/v1/notifications/stream`;
const RETRY_DELAYS_MS = [1_000, 3_000, 10_000, 30_000, 60_000];

const IDLE_TIMEOUT_MS = 70_000;

let handler: StreamHandler | null = null;
let running = false;
let looping = false;
let current: AbortController | null = null;
let lastEventId: string | null = null;
let failures = 0;
let wake: (() => void) | null = null;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      wake = null;
      resolve();
    }
    wake = done;
  });
}

export function startStream(onEvent: StreamHandler): void {
  handler = onEvent;
  running = true;
  if (!looping) void loop();
}

export function stopStream(): void {
  running = false;
  lastEventId = null;
  failures = 0;
  current?.abort();
  wake?.();
}

export function reconnectNow(): void {
  failures = 0;
  current?.abort();
  wake?.();
}

async function loop(): Promise<void> {
  looping = true;
  try {
    while (running) {
      const healthy = await connectOnce().catch(() => false);
      if (!running) break;
      if (healthy) {
        failures = 0;
        continue;
      }
      await sleep(
        RETRY_DELAYS_MS[Math.min(failures++, RETRY_DELAYS_MS.length - 1)],
      );
    }
  } finally {
    looping = false;
  }
}

function open(token: string, signal: AbortSignal): Promise<Response> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: "text/event-stream",
  };
  if (lastEventId) headers["Last-Event-ID"] = lastEventId;
  return fetch(STREAM_URL, { headers, signal });
}

async function connectOnce(): Promise<boolean> {
  let token = await getAccessToken();
  if (!token || !running) return false;

  const controller = new AbortController();
  current = controller;
  let idle = setTimeout(() => controller.abort(), IDLE_TIMEOUT_MS);
  const touch = () => {
    clearTimeout(idle);
    idle = setTimeout(() => controller.abort(), IDLE_TIMEOUT_MS);
  };

  try {
    let response = await open(token.token, controller.signal);
    if (response.status === 401) {
      await response.body?.cancel();
      token = await getAccessToken(token.token);
      if (!token) return false;
      response = await open(token.token, controller.signal);
    }
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      return false;
    }

    let ready = false;
    await readEvents(response.body, touch, (event, data, id) => {
      if (id) lastEventId = id;
      if (event === "ready") ready = true;
      handler?.(event, data);
    });
    return ready;
  } finally {
    clearTimeout(idle);
    if (current === controller) current = null;
  }
}

async function readEvents(
  body: ReadableStream<Uint8Array>,
  onActivity: () => void,
  onEvent: (event: string, data: unknown, id?: string) => void,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let carriageReturn = false;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    onActivity();
    let text = decoder.decode(value, { stream: true });
    if (carriageReturn) text = `\r${text}`;
    carriageReturn = text.endsWith("\r");
    if (carriageReturn) text = text.slice(0, -1);
    buffer += text.replace(/\r\n?/g, "\n");
    let end = buffer.indexOf("\n\n");
    while (end !== -1) {
      dispatchBlock(buffer.slice(0, end), onEvent);
      buffer = buffer.slice(end + 2);
      end = buffer.indexOf("\n\n");
    }
  }
}

function dispatchBlock(
  block: string,
  onEvent: (event: string, data: unknown, id?: string) => void,
): void {
  let event = "message";
  let id: string | undefined;
  const data: string[] = [];
  for (const line of block.split("\n")) {
    if (!line || line.startsWith(":")) continue;
    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? "" : line.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "event") event = value;
    else if (field === "data") data.push(value);
    else if (field === "id") id = value;
  }
  if (data.length === 0) return;
  try {
    onEvent(event, JSON.parse(data.join("\n")), id);
  } catch {}
}
