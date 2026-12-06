"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { businessHref } from "@/components/app/business/business-parts";
import { useBusinesses } from "@/components/app/businesses";
import { AuthSplash } from "@/components/auth/auth-guard";

/**
 * One business per account for now: this opens it. (Onboarding sends a user
 * without one to create it.) The list of businesses comes back with
 * multi-business support in a later version.
 */
export default function BusinessesPage() {
  const router = useRouter();
  const { businesses } = useBusinesses();
  const first = businesses?.[0];

  useEffect(() => {
    if (first) router.replace(businessHref(first.id));
  }, [first, router]);

  return <AuthSplash />;
}
