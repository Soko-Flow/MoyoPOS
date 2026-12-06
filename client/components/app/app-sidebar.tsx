"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChevronRightIcon,
  CreditCardIcon,
  SearchIcon,
  SettingsIcon,
  StoreIcon,
} from "lucide-react";
import { Logo } from "@/components/global/logo";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { businessHref } from "./business/business-parts";
import { useBusinesses } from "./businesses";
import { useQuickSearch } from "./quick-search";

const SETTINGS = [
  { label: "General", href: "/app/settings/" },
  { label: "Security", href: "/app/settings/security/" },
  { label: "Notifications", href: "/app/settings/notifications/" },
] as const;

const clean = (path: string) => path.replace(/\/+$/, "");

export function AppSidebar() {
  const pathname = clean(usePathname());
  const openSearch = useQuickSearch();
  const inSettings = pathname.startsWith("/app/settings");
  const { businesses } = useBusinesses();
  const business = businesses?.[0];

  return (
    <Sidebar>
      <SidebarHeader className="gap-3 p-3">
        <Link href="/app/" className="flex h-10 items-center gap-2.5 px-1">
          <Logo size={28} />
          <span className="text-sm font-semibold tracking-tight">
            Moyo
          </span>
        </Link>

        <button
          type="button"
          onClick={openSearch}
          className="flex h-9 w-full items-center gap-2 border border-input bg-background px-2.5 text-sm text-muted-foreground transition-colors hover:bg-muted dark:bg-input/30"
        >
          <SearchIcon className="size-4" />
          <span className="flex-1 text-left">Quick search…</span>
          <KbdGroup>
            <Kbd>Ctrl</Kbd>
            <Kbd>K</Kbd>
          </KbdGroup>
        </button>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Business</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {/* One business per account for now: link straight to it. */}
              {business ? (
                <SidebarMenuItem>
                  <SidebarMenuButton
                    isActive={pathname.startsWith("/app/business")}
                    render={<Link href={businessHref(business.id)} />}
                  >
                    <StoreIcon />
                    <span className="truncate">{business.name}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ) : null}
              {business?.role === "OWNER" ? (
                <SidebarMenuItem>
                  <SidebarMenuButton
                    isActive={pathname.startsWith("/app/billing")}
                    render={<Link href="/app/billing/" />}
                  >
                    <CreditCardIcon />
                    <span>Billing</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ) : null}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel>Manage account</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <Collapsible
                defaultOpen={inSettings}
                render={<SidebarMenuItem />}
              >
                <CollapsibleTrigger render={<SidebarMenuButton />}>
                  <SettingsIcon />
                  <span>Settings</span>
                  <ChevronRightIcon className="ml-auto transition-transform duration-200 in-data-panel-open:rotate-90" />
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <SidebarMenuSub>
                    {SETTINGS.map((item) => (
                      <SidebarMenuSubItem key={item.href}>
                        <SidebarMenuSubButton
                          isActive={pathname === clean(item.href)}
                          render={<Link href={item.href} />}
                        >
                          <span>{item.label}</span>
                        </SidebarMenuSubButton>
                      </SidebarMenuSubItem>
                    ))}
                  </SidebarMenuSub>
                </CollapsibleContent>
              </Collapsible>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="border-t p-2">
        <SidebarTrigger />
      </SidebarFooter>
    </Sidebar>
  );
}
