"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import {
  CheckCheckIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  SettingsIcon,
  Trash2Icon,
} from "lucide-react";
import {
  NotificationIcon,
  timeAgo,
} from "@/components/app/notifications/notification-parts";
import { messageFor } from "@/components/auth/shared";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { notificationsApi } from "@/lib/api";
import type { AppNotification, PageMeta } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useNotifications } from "@/providers/notifications-provider";

const PAGE_SIZE = 20;
type Filter = "all" | "unread";

export default function NotificationsPage() {
  const { version, unreadCount, markRead, markAllRead, remove, open } =
    useNotifications();
  const [filter, setFilter] = useState<Filter>("all");
  const [page, setPage] = useState(1);
  const [nonce, setNonce] = useState(0);
  const [data, setData] = useState<{
    key: string;
    items: AppNotification[];
    meta?: PageMeta;
  } | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(
    null,
  );
  const [actionError, setActionError] = useState<string | null>(null);

  const key = `${filter}:${page}:${version}:${nonce}`;

  useEffect(() => {
    let active = true;
    notificationsApi
      .list({
        page,
        limit: PAGE_SIZE,
        unread: filter === "unread" ? true : undefined,
      })
      .then(
        (result) => {
          if (!active) return;
          const lastPage = Math.max(1, result.meta?.totalPages ?? 1);
          if (result.items.length === 0 && page > lastPage) {
            setPage(lastPage);
            return;
          }
          setData({ key, ...result });
        },
        (err) => {
          if (active) setError({ key, message: messageFor(err) });
        },
      );
    return () => {
      active = false;
    };
  }, [key, page, filter]);

  const loading = data?.key !== key && error?.key !== key;
  const failed = error?.key === key ? error.message : null;
  const items = data?.items ?? [];
  const meta = data?.meta;

  async function act(action: () => Promise<void>) {
    try {
      await action();
      setActionError(null);
    } catch (err) {
      setActionError(messageFor(err));
    }
    setNonce((n) => n + 1);
  }

  function changeFilter(next: Filter) {
    setFilter(next);
    setPage(1);
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-6 py-10">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Notifications
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {unreadCount > 0
              ? `${unreadCount} unread`
              : "You're all caught up."}
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={unreadCount === 0}
            onClick={() => void act(markAllRead)}
          >
            <CheckCheckIcon />
            Mark all as read
          </Button>
          <Link
            href="/app/settings/notifications/"
            aria-label="Notification settings"
            className={cn(
              buttonVariants({ variant: "outline", size: "icon-sm" }),
            )}
          >
            <SettingsIcon />
          </Link>
        </div>
      </div>

      <div className="flex gap-2">
        {(["all", "unread"] as const).map((value) => (
          <Button
            key={value}
            size="sm"
            variant={filter === value ? "secondary" : "ghost"}
            onClick={() => changeFilter(value)}
          >
            {value === "all" ? "All" : "Unread"}
          </Button>
        ))}
      </div>

      {actionError ? (
        <p className="text-xs text-destructive">{actionError}</p>
      ) : null}

      {failed && data ? (
        <div className="flex items-center justify-between gap-4 border border-destructive/30 px-4 py-2">
          <p className="text-xs text-destructive">
            {failed} The list below may be out of date.
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setNonce((n) => n + 1)}
          >
            Retry
          </Button>
        </div>
      ) : null}

      <div className="border bg-card">
        {!data && loading ? (
          <div className="flex flex-col gap-2 p-4">
            <Skeleton className="h-14" />
            <Skeleton className="h-14" />
            <Skeleton className="h-14" />
          </div>
        ) : failed && !data ? (
          <p className="p-6 text-center text-xs text-destructive">{failed}</p>
        ) : items.length === 0 ? (
          <p className="p-10 text-center text-xs text-muted-foreground">
            {filter === "unread"
              ? "No unread notifications."
              : "No notifications yet."}
          </p>
        ) : (
          <ul className="divide-y">
            {items.map((item) => (
              <li
                key={item.id}
                className={cn(
                  "flex items-start gap-3 px-4 py-3",
                  !item.readAt && "bg-muted/40",
                )}
              >
                <NotificationIcon item={item} className="mt-0.5" />
                <button
                  type="button"
                  onClick={() => open(item)}
                  className="min-w-0 flex-1 text-left"
                >
                  <span
                    className={cn(
                      "block text-sm",
                      !item.readAt && "font-medium",
                    )}
                  >
                    {item.title}
                  </span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    {item.body}
                  </span>
                  <span
                    className="mt-1 block text-[11px] text-muted-foreground"
                    title={format(new Date(item.createdAt), "PPpp")}
                  >
                    {timeAgo(item.createdAt)}
                  </span>
                </button>
                <div className="flex shrink-0 gap-1">
                  {!item.readAt ? (
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Mark as read"
                      onClick={() => void act(() => markRead(item.id))}
                    >
                      <CheckIcon />
                    </Button>
                  ) : null}
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Delete notification"
                    onClick={() => void act(() => remove(item.id))}
                  >
                    <Trash2Icon />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {meta && meta.totalPages > 1 ? (
        <div className="flex items-center justify-between gap-4">
          <span className="text-xs text-muted-foreground">
            Page {meta.page} of {meta.totalPages}
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={loading || !meta.hasPrev}
              onClick={() => setPage(Math.max(1, meta.page - 1))}
            >
              <ChevronLeftIcon />
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={loading || !meta.hasNext}
              onClick={() => setPage(meta.page + 1)}
            >
              Next
              <ChevronRightIcon />
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
