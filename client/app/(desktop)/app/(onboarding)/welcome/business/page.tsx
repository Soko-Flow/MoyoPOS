"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CreditCardIcon,
  MapPinIcon,
  PackageIcon,
  type LucideIcon,
} from "lucide-react";
import { CreateBusinessForm } from "@/components/app/business/create-business-form";
import { useBusinesses } from "@/components/app/businesses";
import { useMe } from "@/components/app/me";
import { ONBOARDING, onboardingStep } from "@/components/app/onboarding";
import { ENTER } from "@/components/auth/shared";
import { companiesApi } from "@/lib/api";
import { cn } from "@/lib/utils";

const NEXT: { icon: LucideIcon; title: string; text: string }[] = [
  {
    icon: MapPinIcon,
    title: "Your first location",
    text: "Created with the business, from the address you give. Add more later.",
  },
  {
    icon: CreditCardIcon,
    title: "Then choose a plan",
    text: "Plans with a free trial start right away. You pay when the trial ends.",
  },
  {
    icon: PackageIcon,
    title: "Then start selling",
    text: "Add your products and invite your team from the dashboard.",
  },
];

/**
 * Onboarding step 2, full screen: one business per account for now, so this
 * page is only for a user who has none. The plan comes next.
 */
export default function CreateBusinessPage() {
  const router = useRouter();
  const me = useMe();
  const { businesses, reload } = useBusinesses();
  const [created, setCreated] = useState(false);
  const firstName = me?.name.trim().split(/\s+/)[0];

  // Already done (the shell handles "go to the plan step").
  const done =
    businesses !== null && onboardingStep(businesses) === null && !created;
  useEffect(() => {
    if (done) router.replace("/app/");
  }, [done, router]);

  return (
    <div className="mx-auto grid w-full max-w-6xl flex-1 gap-10 px-6 py-10 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:gap-16 lg:py-16">
      <aside className={cn("flex flex-col gap-8", ENTER)}>
        <div className="flex flex-col gap-3">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Step 2 of 3
          </p>
          <h1 className="text-3xl font-semibold tracking-tight text-balance">
            {firstName
              ? `Welcome, ${firstName}. Let's set up your business.`
              : "Let's set up your business."}
          </h1>
          <p className="text-sm text-muted-foreground">
            A few details about your shop, restaurant, bar or hotel. It takes
            about two minutes, and you can change most of it later.
          </p>
        </div>

        <ul className="hidden flex-col gap-5 lg:flex">
          {NEXT.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center border bg-background">
                <Icon className="size-4" />
              </span>
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">{title}</span>
                <span className="text-xs text-muted-foreground">{text}</span>
              </div>
            </li>
          ))}
        </ul>
      </aside>

      <section
        className={cn(
          "self-start border bg-background p-6 shadow-xs sm:p-8",
          ENTER,
        )}
      >
        <CreateBusinessForm
          onSubmit={async (values) => {
            await companiesApi.create(values);
            setCreated(true);
            // The business exists now; a failed refresh shouldn't show an
            // error.
            await reload().catch(() => undefined);
            router.replace(ONBOARDING.plan);
          }}
        />
      </section>
    </div>
  );
}
