"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import {
  ArrowLeftRightIcon,
  BanknoteIcon,
  LandmarkIcon,
  LayoutDashboardIcon,
  LogOutIcon,
  MailIcon,
  MegaphoneIcon,
  PackageIcon,
  ShieldCheckIcon,
  UserIcon,
  UsersIcon,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { useAuth } from "@/providers/auth-provider";

type NavItem = { label: string; href: string; icon: LucideIcon; exact?: boolean };

const NAV: { label: string; items: NavItem[] }[] = [
  {
    label: "General",
    items: [
      { label: "Overview", href: "/", icon: LayoutDashboardIcon, exact: true },
      { label: "Users", href: "/users/", icon: UsersIcon },
      { label: "Security log", href: "/security-log/", icon: ShieldCheckIcon },
    ],
  },
  {
    label: "Messaging",
    items: [
      { label: "Campaigns", href: "/campaigns/", icon: MailIcon },
      { label: "Announcements", href: "/announcements/", icon: MegaphoneIcon },
    ],
  },
  {
    label: "Billing",
    items: [
      { label: "Plans", href: "/plans/", icon: PackageIcon },
      {
        label: "Exchange rates",
        href: "/exchange-rates/",
        icon: ArrowLeftRightIcon,
      },
      { label: "Payments", href: "/payments/", icon: BanknoteIcon, exact: false },
      {
        label: "Platform account",
        href: "/platform-account/",
        icon: LandmarkIcon,
      },
    ],
  },
];

const clean = (path: string) => path.replace(/\/+$/, "") || "/";

function isActive(pathname: string, item: NavItem) {
  const href = clean(item.href);
  return item.exact
    ? pathname === href
    : pathname === href || pathname.startsWith(`${href}/`);
}

function AdminSidebar() {
  const pathname = clean(usePathname());

  return (
    <Sidebar>
      <SidebarHeader className="p-3">
        <Link href="/" className="flex h-10 items-center gap-2.5 px-1">
          <Logo size={28} />
          <span className="text-sm font-semibold tracking-tight">Moyo</span>
          <span className="border px-1.5 py-0.5 text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
            Admin
          </span>
        </Link>
      </SidebarHeader>

      <SidebarContent>
        {NAV.map((group) => (
          <SidebarGroup key={group.label}>
            <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton
                      isActive={isActive(pathname, item)}
                      render={<Link href={item.href} />}
                    >
                      <item.icon />
                      <span>{item.label}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter className="border-t p-2">
        <SidebarTrigger />
      </SidebarFooter>
    </Sidebar>
  );
}

function Header() {
  const { state, isMobile } = useSidebar();
  return (
    <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b bg-background/95 px-4 backdrop-blur supports-backdrop-filter:bg-background/80">
      {state === "collapsed" || isMobile ? <SidebarTrigger /> : null}
      <div className="ml-auto flex items-center gap-1">
        <UserMenu />
      </div>
    </header>
  );
}

function UserMenu() {
  const { me, signOut } = useAuth();
  const { theme, setTheme } = useTheme();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="ghost" size="icon-sm" aria-label="Account menu" />
        }
      >
        <UserIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex flex-col gap-0.5">
            <span className="truncate text-sm font-medium text-foreground">
              {me?.name ?? "System admin"}
            </span>
            <span className="truncate text-xs font-normal text-muted-foreground">
              {me?.email ?? ""}
            </span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>Theme</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuRadioGroup
                value={theme}
                onValueChange={(value) => setTheme(String(value))}
              >
                <DropdownMenuRadioItem value="light">Light</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="dark">Dark</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="system">
                  System
                </DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={() => void signOut()}>
          <LogOutIcon />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function AdminShell({ children }: { children: React.ReactNode }) {
  return (
    <SidebarProvider>
      <AdminSidebar />
      <SidebarInset>
        <Header />
        <div className="flex flex-1 flex-col">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
