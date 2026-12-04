export type NotificationPriority = "LOW" | "NORMAL" | "HIGH";
export type SoundName = "default" | "alert" | "soft";

export type StreamNotification = {
  id: string;
  seq: string;
  type: string;
  category: string;
  priority: NotificationPriority;
  title: string;
  body: string;
  link: string | null;
  data: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
  desktop: boolean;
};

export type RendererEvent =
  | {
      kind: "notification";
      item: StreamNotification;
      sound: { name: SoundName; volume: number } | null;
    }
  | { kind: "ready"; unreadCount: number; truncated: boolean }
  | { kind: "read"; ids: string[]; all: boolean }
  | { kind: "removed"; id: string };

const PRIORITIES = ["LOW", "NORMAL", "HIGH"];

export function isStreamNotification(
  value: unknown,
): value is StreamNotification {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === "string" &&
    typeof v.seq === "string" &&
    typeof v.title === "string" &&
    typeof v.body === "string" &&
    typeof v.createdAt === "string" &&
    typeof v.desktop === "boolean" &&
    (v.link === null || typeof v.link === "string") &&
    PRIORITIES.includes(v.priority as string)
  );
}
