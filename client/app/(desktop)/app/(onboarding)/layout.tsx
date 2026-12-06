import { BusinessesProvider } from "@/components/app/businesses";
import { MeProvider } from "@/components/app/me";
import { OnboardingShell } from "@/components/app/onboarding";
import { RequireAuth } from "@/components/auth/auth-guard";

/** Full-screen onboarding: no sidebar, no dashboard until a plan is set. */
export default function OnboardingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <RequireAuth>
      <MeProvider>
        <BusinessesProvider>
          <OnboardingShell>{children}</OnboardingShell>
        </BusinessesProvider>
      </MeProvider>
    </RequireAuth>
  );
}
