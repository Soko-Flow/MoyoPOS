import type { NotificationSound } from "@/lib/api";

type Note = {
  freq: number;
  start: number;
  duration: number;
  type: OscillatorType;
};

const TONES: Record<Exclude<NotificationSound, "default">, Note[]> = {
  alert: [
    { freq: 880, start: 0, duration: 0.12, type: "triangle" },
    { freq: 880, start: 0.18, duration: 0.12, type: "triangle" },
    { freq: 1174.66, start: 0.36, duration: 0.3, type: "triangle" },
  ],
  soft: [{ freq: 523.25, start: 0, duration: 0.6, type: "sine" }],
};

export const SOUND_OPTIONS: { value: NotificationSound; label: string }[] = [
  { value: "default", label: "Windows default" },
  { value: "soft", label: "Soft" },
  { value: "alert", label: "Alert" },
];

let context: AudioContext | null = null;
let systemBuffer: Promise<AudioBuffer | null> | null = null;

function loadSystemSound(ctx: AudioContext): Promise<AudioBuffer | null> {
  const request = (systemBuffer ??= (async () => {
    const result = await window.moyo?.notifications
      ?.systemSound()
      .catch(() => null);
    if (!result?.ok || !result.data) return null;
    return await ctx
      .decodeAudioData(result.data.slice().buffer)
      .catch(() => null);
  })().then((buffer) => {
    if (!buffer && systemBuffer === request) systemBuffer = null;
    return buffer;
  }));
  return request;
}

export async function playNotificationSound(
  name: NotificationSound,
  volume: number,
): Promise<void> {
  if (typeof window === "undefined" || volume <= 0) return;
  context ??= new AudioContext();
  if (context.state === "suspended")
    await context.resume().catch(() => undefined);

  const level = Math.min(1, Math.max(0, volume));
  const start = context.currentTime + 0.02;

  if (name === "default") {
    const buffer = await loadSystemSound(context);
    if (!buffer) return;
    const gain = context.createGain();
    gain.gain.value = level;
    gain.connect(context.destination);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(gain);
    source.start(start);
    return;
  }

  const master = context.createGain();
  master.gain.value = level * 0.4;
  master.connect(context.destination);

  for (const note of TONES[name]) {
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = note.type;
    osc.frequency.value = note.freq;
    const t0 = start + note.start;
    const t1 = t0 + note.duration;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(1, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t1);
    osc.connect(gain).connect(master);
    osc.start(t0);
    osc.stop(t1 + 0.02);
  }
}
