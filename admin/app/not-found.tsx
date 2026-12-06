import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-sm font-medium">Page not found</h1>
      <p className="text-xs text-muted-foreground">
        This page doesn&apos;t exist in the admin dashboard.
      </p>
      <Link href="/" className={buttonVariants({ variant: "outline" })}>
        Back to the overview
      </Link>
    </div>
  );
}
