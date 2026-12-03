import { formatDistanceToNowStrict } from "date-fns";
import { BellIcon, ShieldAlertIcon, ShieldIcon } from "lucide-react";
import type { AppNotification } from "@/lib/api";
import { cn } from "@/lib/utils";

export function NotificationIcon({
  item,
  className,
}: {
  item: Pick<AppNotification, "category" | "priority">;
  className?: string;
}) {
  const Icon =
    item.category === "SECURITY"
      ? item.priority === "HIGH"
        ? ShieldAlertIcon
        : ShieldIcon
      : BellIcon;
  return (
    <Icon
      aria-hidden
      className={cn(
        "size-4 shrink-0",
        item.priority === "HIGH" ? "text-destructive" : "text-muted-foreground",
        className,
      )}
    />
  );
}

export const timeAgo = (iso: string) =>
  formatDistanceToNowStrict(new Date(iso), { addSuffix: true });
