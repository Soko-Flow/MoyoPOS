import { AuthShowcase } from "@/components/auth/auth-showcase";
import { AuthSwitchLink } from "@/components/auth/auth-switch-link";
import { GuestOnly } from "@/components/auth/auth-guard";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <GuestOnly>
      <div className="relative flex flex-1 items-center justify-center p-6 lg:p-10">
        <AuthSwitchLink className="absolute top-6 right-6 text-sm text-muted-foreground lg:top-10 lg:right-10" />
        <div className="grid w-full max-w-6xl items-stretch gap-10 md:grid-cols-[1.1fr_1fr] lg:gap-16">
          <AuthShowcase className="hidden min-h-136 md:flex" />
          <div className="flex items-center justify-center">
            <div className="w-full max-w-sm">{children}</div>
          </div>
        </div>
      </div>
    </GuestOnly>
  );
}
