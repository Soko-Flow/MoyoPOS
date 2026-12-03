import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="text-3xl font-semibold">Page not found</h1>
      <p className="text-muted-foreground">
        The page you are looking for doesn&apos;t exist.
      </p>
      <Link href="/" className={buttonVariants({ variant: "outline" })}>
        Back to MarketFlow
      </Link>
    </main>
  );
}
