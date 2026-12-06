import { Suspense } from "react";
import { AdminGate } from "@/components/admin/admin-gate";
import { GuardProvider } from "@/components/admin/guard";
import { AdminShell } from "@/components/admin/shell";
import { Spinner } from "@/components/ui/spinner";

export default function AdminLayout({ children }: LayoutProps<"/">) {
  return (
    <AdminGate>
      <GuardProvider>
        <AdminShell>
          {/* Detail pages read ?id= with useSearchParams. */}
          <Suspense
            fallback={
              <div className="flex flex-1 items-center justify-center">
                <Spinner />
              </div>
            }
          >
            {children}
          </Suspense>
        </AdminShell>
      </GuardProvider>
    </AdminGate>
  );
}
