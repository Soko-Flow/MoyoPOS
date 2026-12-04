"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import QRCode from "qrcode";
import { Skeleton } from "@/components/ui/skeleton";

export function QrCode({
  value,
  size = 192,
  label,
}: {
  value: string;
  size?: number;
  label: string;
}) {
  const [image, setImage] = useState<{ value: string; src: string } | null>(
    null,
  );

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(value, {
      errorCorrectionLevel: "M",
      margin: 2,
      width: size * 2,
      color: { dark: "#000000ff", light: "#ffffffff" },
    })
      .then((src) => {
        if (active) setImage({ value, src });
      })
      .catch(() => {
        if (active) setImage(null);
      });
    return () => {
      active = false;
    };
  }, [value, size]);

  if (image?.value !== value) {
    return <Skeleton style={{ width: size, height: size }} />;
  }

  return (
    <Image
      src={image.src}
      width={size}
      height={size}
      alt={label}
      unoptimized
      className="border bg-white"
    />
  );
}
