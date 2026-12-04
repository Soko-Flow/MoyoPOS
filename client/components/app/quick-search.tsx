"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Command as CommandPrimitive, defaultFilter } from "cmdk";
import {
  ArrowDownIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  BellIcon,
  CornerDownLeftIcon,
  HistoryIcon,
  HomeIcon,
  LifeBuoyIcon,
  LogOutIcon,
  MapPinIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
  ShieldIcon,
  StoreIcon,
  UsersIcon,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import {
  businessHref,
  typeLabel,
} from "@/components/app/business/business-parts";
import { TYPE_ICONS } from "@/components/app/business/create-business-form";
import { useBusinesses } from "@/components/app/businesses";
import {
  NotificationIcon,
  timeAgo,
} from "@/components/app/notifications/notification-parts";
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
import type { AppNotification, CompanySummary } from "@/lib/api";
import { absoluteUrl } from "@/lib/site";
import { useNotifications } from "@/providers/notifications-provider";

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
    id: "businesses",
    label: "Businesses",
    section: "Business",
    href: "/app/business/",
    icon: StoreIcon,
    keywords: ["companies", "shops", "restaurants", "hotels"],
  },
  {
    id: "new-business",
    label: "New business",
    section: "Business",
    href: "/app/business/new/",
    icon: PlusIcon,
    keywords: ["create", "add", "company", "shop"],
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

// Pages inside each business. Tabs the user can't open fall back to the
// overview on the business page.
const BUSINESS_TABS: {
  tab: string;
  label: string;
  icon: LucideIcon;
  keywords: string[];
}[] = [
  {
    tab: "locations",
    label: "Locations",
    icon: MapPinIcon,
    keywords: ["establishments", "branches", "shops", "add location"],
  },
  {
    tab: "team",
    label: "Team",
    icon: UsersIcon,
    keywords: ["members", "staff", "employees", "invite", "roles", "cashier"],
  },
  {
    tab: "settings",
    label: "Business settings",
    icon: SettingsIcon,
    keywords: ["edit", "name", "address", "phone", "email", "time zone"],
  },
  {
    tab: "activity",
    label: "Business activity",
    icon: HistoryIcon,
    keywords: ["audit", "log", "history", "changes"],
  },
];

const businessPage = (business: CompanySummary): Page => ({
  id: `business:${business.id}`,
  label: business.name,
  section: typeLabel(business.businessType),
  href: businessHref(business.id),
  icon: TYPE_ICONS[business.businessType] ?? StoreIcon,
  keywords: ["business", typeLabel(business.businessType)],
});

const businessTabPage = (
  business: CompanySummary,
  tab: (typeof BUSINESS_TABS)[number],
): Page => ({
  id: `business:${business.id}:${tab.tab}`,
  label: tab.label,
  section: business.name,
  href: businessHref(business.id, tab.tab),
  icon: tab.icon,
  keywords: tab.keywords,
});

/** Every page the search can open, for these businesses. */
function allPages(businesses: CompanySummary[]): Page[] {
  return [
    ...PAGES,
    ...businesses.flatMap((business) => [
      businessPage(business),
      ...BUSINESS_TABS.map((tab) => businessTabPage(business, tab)),
    ]),
  ];
}

const RECENTS_KEY = "moyo:quick-search:recents";
const RECENTS_MAX = 5;

function readRecentIds(): string[] {
  try {
    const ids = JSON.parse(localStorage.getItem(RECENTS_KEY) ?? "[]");
    return Array.isArray(ids)
      ? ids.filter((id): id is string => typeof id === "string")
      : [];
  } catch {
    return [];
  }
}

/** Recent pages that still exist (a business may have been left). */
function readRecents(businesses: CompanySummary[]): Page[] {
  const pages = allPages(businesses);
  return readRecentIds()
    .map((id) => pages.find((page) => page.id === id))
    .filter((page): page is Page => Boolean(page));
}

function remember(page: Page) {
  try {
    const ids = [page.id, ...readRecentIds()].filter(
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

// cmdk needs a unique value per item, so items with a name that can repeat
// (two notifications with the same title) carry their id after "~". The
// filter only matches the text before it: random ids shouldn't match a query.
const ID_SEPARATOR = " ~";
const withId = (text: string, id: string) => `${text}${ID_SEPARATOR}${id}`;

const filter = (value: string, search: string, keywords?: string[]) => {
  const end = value.lastIndexOf(ID_SEPARATOR);
  return defaultFilter(
    end === -1 ? value : value.slice(0, end),
    search,
    keywords,
  );
};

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
      <span className="truncate">{label}</span>
      {section ? (
        <>
          <span className="text-muted-foreground">—</span>
          <span className="truncate text-xs text-muted-foreground">
            {section}
          </span>
        </>
      ) : null}
      <ArrowRightIcon className="ml-auto shrink-0 text-muted-foreground opacity-0 group-data-[selected=true]/command-item:opacity-100" />
    </>
  );
}

function NotificationEntry({ item }: { item: AppNotification }) {
  return (
    <>
      <NotificationIcon item={item} />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-center gap-2">
          <span className="truncate">{item.title}</span>
          {!item.readAt ? (
            <span
              aria-label="Unread"
              className="size-1.5 shrink-0 rounded-full bg-primary"
            />
          ) : null}
        </span>
        <span className="truncate text-xs text-muted-foreground">
          {item.body}
        </span>
      </div>
      <span className="shrink-0 text-xs text-muted-foreground">
        {timeAgo(item.createdAt)}
      </span>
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
  const { businesses } = useBusinesses();
  const { latest, open: openNotification } = useNotifications();
  const list = businesses ?? [];

  const show = () => {
    setQuery("");
    setRecents(readRecents(list));
    setOpen(true);
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (open) setOpen(false);
        else {
          setQuery("");
          setRecents(readRecents(businesses ?? []));
          setOpen(true);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, businesses]);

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
  const unread = latest.filter((n) => !n.readAt);
  // Without a query, only unread notifications are worth showing.
  const notifications = searching ? latest : unread.slice(0, 3);

  return (
    <QuickSearchContext.Provider value={show}>
      {children}
      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title="Quick search"
        description="Search pages, businesses, notifications and actions"
        className="top-24 max-w-[calc(100%-2rem)] sm:max-w-2xl"
      >
        <Command loop filter={filter}>
          <div className="flex items-center gap-3 border-b px-4">
            <SearchIcon className="size-4 shrink-0 text-muted-foreground" />
            <CommandPrimitive.Input
              value={query}
              onValueChange={setQuery}
              placeholder="Search pages, businesses and notifications…"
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

            {list.length > 0 ? (
              <CommandGroup heading="Businesses" className={GROUP}>
                {list.map((business) => {
                  const page = businessPage(business);
                  return (
                    <CommandItem
                      key={page.id}
                      value={withId(page.label, page.id)}
                      keywords={page.keywords}
                      onSelect={() => go(page)}
                      className={ITEM}
                    >
                      <Entry {...page} />
                    </CommandItem>
                  );
                })}
                {/* The pages inside each business only show up when searching. */}
                {searching
                  ? list.flatMap((business) =>
                      BUSINESS_TABS.map((tab) => {
                        const page = businessTabPage(business, tab);
                        return (
                          <CommandItem
                            key={page.id}
                            value={withId(
                              `${page.label} ${business.name}`,
                              page.id,
                            )}
                            keywords={page.keywords}
                            onSelect={() => go(page)}
                            className={ITEM}
                          >
                            <Entry {...page} />
                          </CommandItem>
                        );
                      }),
                    )
                  : null}
              </CommandGroup>
            ) : null}

            {notifications.length > 0 ? (
              <CommandGroup
                heading={searching ? "Notifications" : "Unread notifications"}
                className={GROUP}
              >
                {notifications.map((item) => (
                  <CommandItem
                    key={`notification-${item.id}`}
                    value={withId(item.title, `notification:${item.id}`)}
                    keywords={[item.body, item.category.toLowerCase()]}
                    onSelect={() =>
                      run(() => {
                        openNotification({ id: item.id, link: item.link });
                        if (!item.link?.startsWith("/app/"))
                          router.push("/app/notifications/");
                      })
                    }
                    className={ITEM}
                  >
                    <NotificationEntry item={item} />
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
