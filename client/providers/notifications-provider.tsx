"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { notificationsApi } from "@/lib/api";
import type { AppNotification, NotificationOpenTarget } from "@/lib/api";
import { playNotificationSound } from "@/lib/notification-sound";

const LATEST = 10;

const newestFirst = (a: AppNotification, b: AppNotification) => {
  const diff = BigInt(b.seq) - BigInt(a.seq);
  return diff > BigInt(0) ? 1 : diff < BigInt(0) ? -1 : 0;
};

function mergeLatest(
  current: AppNotification[],
  loaded: AppNotification[],
): AppNotification[] {
  const byId = new Map(loaded.map((n) => [n.id, n]));
  for (const n of current) byId.set(n.id, n);
  return [...byId.values()].sort(newestFirst).slice(0, LATEST);
}

type NotificationsContextValue = {
  latest: AppNotification[];
  unreadCount: number;
  loaded: boolean;
  version: number;
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
  remove: (id: string) => Promise<void>;
  open: (target: NotificationOpenTarget) => void;
};

const NotificationsContext = createContext<NotificationsContextValue | null>(
  null,
);

export function NotificationsProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [latest, setLatest] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [version, setVersion] = useState(0);
  const events = useRef(0);

  const syncCount = useCallback(() => {
    notificationsApi
      .unreadCount()
      .then(setUnreadCount)
      .catch(() => undefined);
  }, []);

  const reload = useCallback(async () => {
    const seen = events.current;
    const [{ items }, count] = await Promise.all([
      notificationsApi.list({ limit: LATEST }),
      notificationsApi.unreadCount(),
    ]);
    if (events.current === seen) {
      setLatest(items);
      setUnreadCount(count);
    } else {
      setLatest((current) => mergeLatest(current, items));
      syncCount();
    }
    setLoaded(true);
  }, [syncCount]);

  const recover = useCallback(
    async (error: unknown): Promise<never> => {
      await reload().catch(() => undefined);
      throw error;
    },
    [reload],
  );

  const markLocal = useCallback((ids: string[] | "all") => {
    const now = new Date().toISOString();
    setLatest((items) =>
      items.map((n) =>
        !n.readAt && (ids === "all" || ids.includes(n.id))
          ? { ...n, readAt: now }
          : n,
      ),
    );
  }, []);

  const markRead = useCallback(
    async (id: string) => {
      markLocal([id]);
      await notificationsApi.markRead(id).catch(recover);
      syncCount();
    },
    [markLocal, syncCount, recover],
  );

  const markAllRead = useCallback(async () => {
    markLocal("all");
    setUnreadCount(0);
    await notificationsApi.markAllRead().catch(recover);
  }, [markLocal, recover]);

  const remove = useCallback(
    async (id: string) => {
      setLatest((items) => items.filter((n) => n.id !== id));
      await notificationsApi.remove(id).catch(recover);
      syncCount();
    },
    [syncCount, recover],
  );

  const open = useCallback(
    (target: NotificationOpenTarget) => {
      if (target.link?.startsWith("/app/")) router.push(target.link);
      void markRead(target.id).catch(() => undefined);
    },
    [router, markRead],
  );

  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  }, [open]);

  useEffect(() => {
    let active = true;
    const seen = events.current;
    Promise.all([
      notificationsApi.list({ limit: LATEST }),
      notificationsApi.unreadCount(),
    ]).then(
      ([{ items }, count]) => {
        if (!active) return;
        if (events.current === seen) {
          setLatest(items);
          setUnreadCount(count);
        } else {
          setLatest((current) => mergeLatest(current, items));
          syncCount();
        }
        setLoaded(true);
      },
      () => {
        if (active) setLoaded(true);
      },
    );
    return () => {
      active = false;
    };
  }, [syncCount]);

  useEffect(() => {
    const bridge = window.moyo?.notifications;
    if (!bridge) return;

    const offEvent = bridge.onEvent((event) => {
      events.current += 1;
      switch (event.kind) {
        case "notification": {
          const item: AppNotification = event.item;
          setLatest((items) =>
            items.some((n) => n.id === item.id)
              ? items
              : [item, ...items].slice(0, LATEST),
          );
          if (!item.readAt) setUnreadCount((count) => count + 1);
          if (event.sound)
            void playNotificationSound(event.sound.name, event.sound.volume);
          break;
        }
        case "ready":
          setUnreadCount(event.unreadCount);
          if (event.truncated) reload().catch(() => undefined);
          break;
        case "read":
          markLocal(event.all ? "all" : event.ids);
          syncCount();
          break;
        case "removed":
          setLatest((items) => items.filter((n) => n.id !== event.id));
          syncCount();
          break;
      }
      setVersion((v) => v + 1);
    });
    const offOpen = bridge.onOpen((target) => openRef.current(target));

    return () => {
      offEvent();
      offOpen();
    };
  }, [reload, syncCount, markLocal]);

  useEffect(() => {
    void window.moyo?.notifications?.setUnreadCount(unreadCount);
  }, [unreadCount]);

  const value = useMemo(
    () => ({
      latest,
      unreadCount,
      loaded,
      version,
      markRead,
      markAllRead,
      remove,
      open,
    }),
    [latest, unreadCount, loaded, version, markRead, markAllRead, remove, open],
  );

  return (
    <NotificationsContext.Provider value={value}>
      {children}
    </NotificationsContext.Provider>
  );
}

export function useNotifications(): NotificationsContextValue {
  const value = useContext(NotificationsContext);
  if (!value)
    throw new Error(
      "useNotifications must be used inside NotificationsProvider",
    );
  return value;
}
