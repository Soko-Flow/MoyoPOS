import { AuthProvider } from "@/providers/auth-provider";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { absolute: "SokoFlow" },
  robots: { index: false, follow: false },
};

export default function DesktopLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <main className="flex flex-1 flex-col">
      <AuthProvider>{children}</AuthProvider>
    </main>
  );
}
