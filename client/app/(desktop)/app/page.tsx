import Image from "next/image";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function DesktopHome() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 p-8">
      <Image src="/icons/icon-192.png" alt="" width={64} height={64} priority />
      <h1 className="text-2xl font-semibold">SokoFlow</h1>
      <div className="flex w-full max-w-xs flex-col gap-2">
        <Link href="/app/login/" className={buttonVariants({ size: "lg" })}>
          Sign in
        </Link>
        <Link
          href="/app/register/"
          className={buttonVariants({ variant: "outline", size: "lg" })}
        >
          Create an account
        </Link>
      </div>
    </div>
  );
}
