"use client";

import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { AppFooter } from "./app-footer";
import { AppHeader } from "./app-header";
import { AppSidebar } from "./app-sidebar";
import { BusinessesProvider } from "./businesses";
import { MeProvider } from "./me";
import { OnboardingGate } from "./onboarding";
import { QuickSearchProvider } from "./quick-search";
import { NotificationsProvider } from "@/providers/notifications-provider";

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <MeProvider>
      <BusinessesProvider>
        {/* Until the business and its plan exist, none of the app shows. */}
        <OnboardingGate>
          <NotificationsProvider>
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
          </NotificationsProvider>
        </OnboardingGate>
      </BusinessesProvider>
    </MeProvider>
  );
}
