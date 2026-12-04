"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { businessHref } from "@/components/app/business/business-parts";
import { CreateBusinessForm } from "@/components/app/business/create-business-form";
import { useBusinesses } from "@/components/app/businesses";
import { buttonVariants } from "@/components/ui/button";
import { companiesApi } from "@/lib/api";

export default function NewBusinessPage() {
  const router = useRouter();
  const { reload } = useBusinesses();

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-6 py-10">
      <div className="flex flex-col gap-3">
        <Link
          href="/app/"
          className={buttonVariants({
            variant: "ghost",
            size: "sm",
            className: "self-start px-0",
          })}
        >
          <ArrowLeftIcon />
          Back
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">
          Create your business
        </h1>
        <p className="text-sm text-muted-foreground">
          Tell us about your business. You&apos;ll add your first location,
          products and team next.
        </p>
      </div>

      <CreateBusinessForm
        onSubmit={async (values) => {
          const company = await companiesApi.create(values);
          // The business exists now; a failed refresh shouldn't show an error.
          await reload().catch(() => undefined);
          router.replace(businessHref(company.id));
        }}
        onCancel={() => router.push("/app/")}
      />
    </div>
  );
}
