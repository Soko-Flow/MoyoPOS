"use client";

import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { AppFooter } from "./app-footer";
import { AppHeader } from "./app-header";
import { AppSidebar } from "./app-sidebar";
import { MeProvider } from "./me";
import { QuickSearchProvider } from "./quick-search";

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <MeProvider>
      <QuickSearchProvider>
        <SidebarProvider>
          <AppSidebar />
          <SidebarInset>
            <AppHeader />
            <div className="flex flex-1 flex-col">{children}</div>
            <AppFooter />
          </SidebarInset>
        </SidebarProvider>
      </QuickSearchProvider>
    </MeProvider>
  );
}
