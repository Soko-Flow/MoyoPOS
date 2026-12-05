"use client";

import { useState } from "react";
import Link from "next/link";
import { BellIcon, CheckCheckIcon, SettingsIcon } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { NotificationIcon, timeAgo } from "./notification-parts";
import { useNotifications } from "@/providers/notifications-provider";

export function NotificationBell() {
  const { latest, unreadCount, loaded, markAllRead, open } = useNotifications();
  const [isOpen, setOpen] = useState(false);
  const label =
    unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications";

  return (
    <Popover open={isOpen} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={label}
            className="relative"
          />
        }
      >
        <BellIcon />
        {unreadCount > 0 ? (
          <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-none font-medium text-white tabular-nums">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        ) : null}
      </PopoverTrigger>

      <PopoverContent align="end" className="w-96 gap-0 p-0">
        <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
          <span className="text-sm font-medium">Notifications</span>
          <Button
            variant="ghost"
            size="sm"
            disabled={unreadCount === 0}
            onClick={() => void markAllRead().catch(() => undefined)}
          >
            <CheckCheckIcon />
            Mark all as read
          </Button>
        </div>

        <div className="max-h-96 overflow-y-auto">
          {!loaded ? (
            <div className="flex flex-col gap-2 p-3">
              <Skeleton className="h-12" />
              <Skeleton className="h-12" />
            </div>
          ) : latest.length === 0 ? (
            <p className="px-3 py-8 text-center text-xs text-muted-foreground">
              You&apos;re all caught up.
            </p>
          ) : (
            <ul className="divide-y">
              {latest.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      open(item);
                    }}
                    className="flex w-full gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted"
                  >
                    <NotificationIcon item={item} className="mt-0.5" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span
                          className={cn(
                            "truncate text-xs",
                            !item.readAt && "font-medium",
                          )}
                        >
                          {item.title}
                        </span>
                        {!item.readAt ? (
                          <span
                            className="size-1.5 shrink-0 rounded-full bg-primary"
                            aria-label="Unread"
                          />
                        ) : null}
                      </span>
                      <span className="mt-0.5 line-clamp-2 block text-xs text-muted-foreground">
                        {item.body}
                      </span>
                      <span className="mt-1 block text-[11px] text-muted-foreground">
                        {timeAgo(item.createdAt)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between border-t px-3 py-2">
          <Link
            href="/app/notifications/"
            onClick={() => setOpen(false)}
            className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}
          >
            See all notifications
          </Link>
          <Link
            href="/app/settings/notifications/"
            onClick={() => setOpen(false)}
            aria-label="Notification settings"
            className={cn(
              buttonVariants({ variant: "ghost", size: "icon-sm" }),
            )}
          >
            <SettingsIcon />
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
