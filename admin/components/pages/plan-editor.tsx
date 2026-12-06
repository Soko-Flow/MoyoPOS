"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArchiveIcon, ArchiveRestoreIcon, Trash2Icon } from "lucide-react";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import type { ConfirmRequest } from "@/components/admin/confirm-dialog";
import { useGuard } from "@/components/admin/guard";
import {
  Details,
  Feedback,
  LoadError,
  Mono,
  Page,
  StatusBadge,
} from "@/components/admin/parts";
import { PlanForm } from "@/components/admin/plan-form";
import type { PlanValues } from "@/components/admin/plan-form";
import { useAction } from "@/components/admin/use-action";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { plansApi } from "@/lib/api";
import type { LimitDefinition, Plan, PlanInput } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useResource } from "@/lib/use-resource";
import { planHref } from "./plans-list";

export function PlanNew() {
  const guard = useGuard();
  const router = useRouter();
  const catalogue = useResource("limits", () => plansApi.limits());

  return (
    <Page
      title="New plan"
      description="Prices in US dollars. A plan with a trial starts companies on a free trial (one per owner)."
      back={{ href: "/plans/", label: "Plans" }}
    >
      {catalogue.error ? (
        <LoadError error={catalogue.error} onRetry={catalogue.reload} />
      ) : null}
      {catalogue.data ? (
        <PlanForm
          catalogue={catalogue.data}
          submitLabel="Create plan"
          onSubmit={async (values) => {
            const plan = await guard(() => plansApi.create(values));
            router.replace(planHref(plan.id));
          }}
        />
      ) : catalogue.loading ? (
        <Spinner />
      ) : null}
    </Page>
  );
}

/** Only the fields that changed; limits only the keys that changed. */
function changesFrom(plan: Plan, values: PlanValues): Partial<PlanInput> {
  const changes: Partial<PlanInput> = {};
  const simple = [
    "name",
    "description",
    "monthlyPrice",
    "yearlyPrice",
    "trialDays",
    "isPublic",
    "highlighted",
    "sortOrder",
  ] as const;
  for (const field of simple) {
    if (values[field] !== plan[field])
      (changes as Record<string, unknown>)[field] = values[field];
  }
  const limits = Object.fromEntries(
    Object.entries(values.limits).filter(
      ([key, value]) => plan.limits[key] !== value,
    ),
  );
  if (Object.keys(limits).length) changes.limits = limits;
  return changes;
}

export function PlanEditor() {
  const id = useSearchParams().get("id") ?? "";
  const plan = useResource(id ? `plan:${id}` : null, () => plansApi.get(id));
  const catalogue = useResource("limits", () => plansApi.limits());

  return (
    <Page
      title={plan.data?.name ?? (plan.loading ? <Skeleton className="h-6 w-40" /> : "Plan")}
      description={plan.data ? <Mono>{plan.data.key}</Mono> : undefined}
      back={{ href: "/plans/", label: "Plans" }}
    >
      {!id ? <p className="text-xs text-muted-foreground">No plan selected.</p> : null}
      {plan.error ? <LoadError error={plan.error} onRetry={plan.reload} /> : null}
      {catalogue.error ? (
        <LoadError error={catalogue.error} onRetry={catalogue.reload} />
      ) : null}
      {plan.data && catalogue.data ? (
        <PlanBody
          key={plan.data.updatedAt}
          plan={plan.data}
          catalogue={catalogue.data}
          reload={plan.reload}
        />
      ) : null}
    </Page>
  );
}

function PlanBody({
  plan,
  catalogue,
  reload,
}: {
  plan: Plan;
  catalogue: LimitDefinition[];
  reload: () => void;
}) {
  const guard = useGuard();
  const router = useRouter();
  const action = useAction();
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const archived = plan.status === "ARCHIVED";

  async function save(values: PlanValues) {
    setSaved(null);
    const changes = changesFrom(plan, values);
    if (Object.keys(changes).length === 0) {
      setSaved("Nothing changed.");
      return;
    }
    await guard((approvalId) =>
      plansApi.update(plan.id, { ...changes, ...(approvalId && { approvalId }) }),
    );
    reload();
  }

  const toggleArchive = async () => {
    const result = await action.run(
      "archive",
      () => (archived ? plansApi.restore(plan.id) : plansApi.archive(plan.id)),
      { success: archived ? "Plan restored." : "Plan archived." },
    );
    if (result) reload();
  };

  const remove = () =>
    setConfirm({
      title: "Delete this plan?",
      description:
        "Only a plan no subscription has ever used can be deleted. Archive it otherwise: companies on it keep it, and nobody new can choose it.",
      confirmLabel: "Delete plan",
      destructive: true,
      onConfirm: async () => {
        const result = await action.run("delete", async () => {
          await plansApi.remove(plan.id);
          return true;
        });
        if (result) router.replace("/plans/");
      },
    });

  return (
    <>
      <Feedback error={action.error} notice={action.notice ?? saved} />
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          onClick={() => void toggleArchive()}
          disabled={action.busy !== null}
        >
          {archived ? <ArchiveRestoreIcon /> : <ArchiveIcon />}
          {archived ? "Restore" : "Archive"}
        </Button>
        <Button variant="destructive" onClick={remove} disabled={action.busy !== null}>
          <Trash2Icon />
          Delete
        </Button>
      </div>

      <Details
        items={[
          { label: "Status", value: <StatusBadge value={plan.status} /> },
          { label: "Created by", value: plan.createdBy?.name ?? "—" },
          { label: "Created", value: formatDateTime(plan.createdAt) },
          { label: "Updated", value: formatDateTime(plan.updatedAt) },
        ]}
      />

      <PlanForm
        plan={plan}
        catalogue={catalogue}
        submitLabel="Save changes"
        onSubmit={save}
      />
      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}
