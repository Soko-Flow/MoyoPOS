import Image from "next/image";
import { cn } from "@/lib/utils";

type LogoProps = {
  size?: number;
  className?: string;
  alt?: string;
  priority?: boolean;
};

export function Logo({ size = 32, className, alt = "", priority }: LogoProps) {
  return (
    <span className={cn("inline-flex shrink-0", className)}>
      <Image
        src="/icons/icon-192.png"
        alt={alt}
        width={size}
        height={size}
        priority={priority}
        className="dark:hidden"
      />
      <Image
        src="/icons/icon-white-192.png"
        alt={alt}
        width={size}
        height={size}
        priority={priority}
        className="hidden dark:block"
      />
    </span>
  );
}
