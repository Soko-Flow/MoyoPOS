import Image from "next/image";
import { cn } from "@/lib/utils";

/** The client's logo (light and dark variants). */
export function Logo({
  size = 32,
  className,
  alt = "",
}: {
  size?: number;
  className?: string;
  alt?: string;
}) {
  return (
    <span className={cn("inline-flex shrink-0", className)}>
      <Image
        src="/icons/icon-192.png"
        alt={alt}
        width={size}
        height={size}
        className="dark:hidden"
      />
      <Image
        src="/icons/icon-white-192.png"
        alt={alt}
        width={size}
        height={size}
        className="hidden dark:block"
      />
    </span>
  );
}
