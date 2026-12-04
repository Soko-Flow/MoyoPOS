"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Command as CommandPrimitive } from "cmdk";
import {
  ArrowDownIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  BellIcon,
  CornerDownLeftIcon,
  HomeIcon,
  LifeBuoyIcon,
  LogOutIcon,
  SearchIcon,
  SettingsIcon,
  ShieldIcon,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Kbd } from "@/components/ui/kbd";
import { authApi } from "@/lib/api";
import { absoluteUrl } from "@/lib/site";

type Page = {
  id: string;
  label: string;
  section?: string;
  href: string;
  icon: LucideIcon;
  keywords?: string[];
};

const PAGES: Page[] = [
  {
    id: "home",
    label: "Home",
    section: "Account",
    href: "/app/",
    icon: HomeIcon,
  },
  {
    id: "general",
    label: "General",
    section: "Settings",
    href: "/app/settings/",
    icon: SettingsIcon,
    keywords: ["profile", "name", "appearance", "theme", "delete"],
  },
  {
    id: "security",
    label: "Security",
    section: "Settings",
    href: "/app/settings/security/",
    icon: ShieldIcon,
    keywords: [
      "password",
      "two-factor",
      "2fa",
      "passkey",
      "sessions",
      "activity",
      "google",
    ],
  },
  {
    id: "notifications",
    label: "Notifications",
    section: "Account",
    href: "/app/notifications/",
    icon: BellIcon,
    keywords: ["alerts", "inbox", "unread"],
  },
  {
    id: "notification-settings",
    label: "Notification settings",
    section: "Settings",
    href: "/app/settings/notifications/",
    icon: BellIcon,
    keywords: ["sound", "toast", "desktop", "tray", "pause", "mute"],
  },
];

const RECENTS_KEY = "moyo:quick-search:recents";
const RECENTS_MAX = 5;

function readRecents(): Page[] {
  try {
    const ids = JSON.parse(localStorage.getItem(RECENTS_KEY) ?? "[]");
    if (!Array.isArray(ids)) return [];
    return ids
      .map((id) => PAGES.find((page) => page.id === id))
      .filter((page): page is Page => Boolean(page));
  } catch {
    return [];
  }
}

function remember(page: Page) {
  try {
    const ids = [page.id, ...readRecents().map((p) => p.id)].filter(
      (id, i, all) => all.indexOf(id) === i,
    );
    localStorage.setItem(
      RECENTS_KEY,
      JSON.stringify(ids.slice(0, RECENTS_MAX)),
    );
  } catch {
    // Storage can be unavailable; recents are only a convenience.
  }
}

const ITEM =
  "group/command-item gap-3 px-3 py-2.5 text-sm [&_svg:not([class*='size-'])]:size-4";
const GROUP =
  "px-2 **:[[cmdk-group-heading]]:px-2 **:[[cmdk-group-heading]]:pt-3 **:[[cmdk-group-heading]]:pb-1.5 **:[[cmdk-group-heading]]:font-medium";

function Entry({
  icon: Icon,
  label,
  section,
}: {
  icon: LucideIcon;
  label: string;
  section?: string;
}) {
  return (
    <>
      <Icon className="text-muted-foreground" />
      <span>{label}</span>
      {section ? (
        <>
          <span className="text-muted-foreground">—</span>
          <span className="text-xs text-muted-foreground">{section}</span>
        </>
      ) : null}
      <ArrowRightIcon className="ml-auto text-muted-foreground opacity-0 group-data-[selected=true]/command-item:opacity-100" />
    </>
  );
}

const QuickSearchContext = createContext<() => void>(() => undefined);

export function QuickSearchProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [recents, setRecents] = useState<Page[]>([]);
  const router = useRouter();

  const show = () => {
    setQuery("");
    setRecents(readRecents());
    setOpen(true);
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (open) setOpen(false);
        else {
          setQuery("");
          setRecents(readRecents());
          setOpen(true);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const run = (action: () => void) => {
    setOpen(false);
    action();
  };

  const go = (page: Page) =>
    run(() => {
      remember(page);
      router.push(page.href);
    });

  const searching = query.trim().length > 0;

  return (
    <QuickSearchContext.Provider value={show}>
      {children}
      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title="Quick search"
        description="Search pages, settings and actions"
        className="top-24 max-w-[calc(100%-2rem)] sm:max-w-2xl"
      >
        <Command loop>
          <div className="flex items-center gap-3 border-b px-4">
            <SearchIcon className="size-4 shrink-0 text-muted-foreground" />
            <CommandPrimitive.Input
              value={query}
              onValueChange={setQuery}
              placeholder="Search pages, settings and actions…"
              className="h-12 w-full bg-transparent text-sm outline-hidden placeholder:text-muted-foreground"
            />
            <Kbd>Esc</Kbd>
          </div>

          <CommandList className="max-h-[min(60vh,28rem)] pb-2">
            <CommandEmpty className="py-10 text-sm text-muted-foreground">
              No results for &ldquo;{query.trim()}&rdquo;.
            </CommandEmpty>

            {!searching && recents.length > 0 ? (
              <CommandGroup heading="Recents" className={GROUP}>
                {recents.map((page) => (
                  <CommandItem
                    key={`recent-${page.id}`}
                    value={`recent ${page.id}`}
                    onSelect={() => go(page)}
                    className={ITEM}
                  >
                    <Entry {...page} />
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}

            <CommandGroup heading="Pages" className={GROUP}>
              {PAGES.map((page) => (
                <CommandItem
                  key={page.id}
                  value={`${page.label} ${page.section ?? ""}`}
                  keywords={page.keywords}
                  onSelect={() => go(page)}
                  className={ITEM}
                >
                  <Entry {...page} />
                </CommandItem>
              ))}
            </CommandGroup>

            <CommandGroup heading="Help and account" className={GROUP}>
              <CommandItem
                value="Support help"
                onSelect={() =>
                  run(() =>
                    window.open(
                      absoluteUrl("/legal/support/"),
                      "_blank",
                      "noopener",
                    ),
                  )
                }
                className={ITEM}
              >
                <Entry icon={LifeBuoyIcon} label="Support" section="Help" />
              </CommandItem>
              <CommandItem
                value="Sign out log out"
                onSelect={() =>
                  run(() => void authApi.logout().catch(() => undefined))
                }
                className={ITEM}
              >
                <Entry icon={LogOutIcon} label="Sign out" section="Account" />
              </CommandItem>
            </CommandGroup>
          </CommandList>

          <div className="flex items-center gap-4 border-t bg-muted/40 px-4 py-2.5 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <Kbd>
                <ArrowUpIcon />
              </Kbd>
              <Kbd>
                <ArrowDownIcon />
              </Kbd>
              to navigate
            </span>
            <span className="flex items-center gap-1.5">
              <Kbd>
                <CornerDownLeftIcon />
              </Kbd>
              to select
            </span>
          </div>
        </Command>
      </CommandDialog>
    </QuickSearchContext.Provider>
  );
}

/** Opens the quick search dialog. */
export function useQuickSearch(): () => void {
  return useContext(QuickSearchContext);
}
