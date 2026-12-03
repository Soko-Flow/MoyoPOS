import { AuthProvider } from "@/providers/auth-provider";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { absolute: "MarketFlow" },
  robots: { index: false, follow: false },
};

export default function DesktopLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-1 flex-col">
      <AuthProvider>{children}</AuthProvider>
    </div>
  );
}
