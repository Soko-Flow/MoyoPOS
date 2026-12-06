"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  BanIcon,
  CalendarClockIcon,
  CalendarXIcon,
  EyeIcon,
  FlaskConicalIcon,
  SendIcon,
  Trash2Icon,
} from "lucide-react";
import { CampaignForm } from "@/components/admin/campaign-form";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import type { ConfirmRequest } from "@/components/admin/confirm-dialog";
import { useGuard } from "@/components/admin/guard";
import {
  Details,
  Feedback,
  LoadError,
  Page,
  Section,
  StatusBadge,
} from "@/components/admin/parts";
import { useAction } from "@/components/admin/use-action";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { campaignsApi } from "@/lib/api";
import type { CampaignDetail as Campaign, CampaignInput, Preview } from "@/lib/api";
import {
  formatDateTime,
  formatNumber,
  fromLocalInput,
  humanize,
  toLocalInput,
} from "@/lib/format";
import { useResource } from "@/lib/use-resource";

const DELIVERY_ORDER = [
  "QUEUED",
  "SENDING",
  "SENT",
  "DELIVERED",
  "BOUNCED",
  "COMPLAINED",
  "SKIPPED",
  "FAILED",
];

export function CampaignDetail() {
  const id = useSearchParams().get("id") ?? "";
  const campaign = useResource(id ? `campaign:${id}` : null, () =>
    campaignsApi.get(id),
  );
  const data = campaign.data;

  return (
    <Page
      title={data?.name ?? (campaign.loading ? <Skeleton className="h-6 w-48" /> : "Campaign")}
      description={data?.subject}
      back={{ href: "/campaigns/", label: "Campaigns" }}
    >
      {!id ? <p className="text-xs text-muted-foreground">No campaign selected.</p> : null}
      {campaign.error ? (
        <LoadError error={campaign.error} onRetry={campaign.reload} />
      ) : null}
      {data ? (
        <CampaignBody key={data.updatedAt} campaign={data} reload={campaign.reload} />
      ) : null}
    </Page>
  );
}

function CampaignBody({
  campaign,
  reload,
}: {
  campaign: Campaign;
  reload: () => void;
}) {
  const router = useRouter();
  const guard = useGuard();
  const action = useAction();
  const [confirm, setConfirm] = useState<ConfirmRequest | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [scheduling, setScheduling] = useState(false);

  const draft = campaign.status === "DRAFT";
  const open = draft || campaign.status === "SCHEDULED";
  const busy = action.busy !== null;

  const after = (result: unknown) => {
    if (result !== undefined) reload();
  };

  async function save(values: CampaignInput) {
    const changes: Partial<CampaignInput> = {};
    if (values.name !== campaign.name) changes.name = values.name;
    if (values.subject !== campaign.subject) changes.subject = values.subject;
    if ((values.preheader ?? null) !== (campaign.preheader ?? null))
      changes.preheader = values.preheader ?? null;
    if (values.bodyMarkdown !== campaign.bodyMarkdown)
      changes.bodyMarkdown = values.bodyMarkdown;
    if (Object.keys(changes).length === 0) return;
    await guard(() => campaignsApi.update(campaign.id, changes));
    reload();
  }

  async function showPreview() {
    const result = await action.run("preview", () => campaignsApi.preview(campaign.id));
    if (result) setPreview(result);
  }

  const sendTest = async () =>
    action.run("test", () => campaignsApi.test(campaign.id), {
      success: (r) => `Test email sent to ${r.sentTo}.`,
    });

  const audience =
    campaign.audienceSize === null
      ? "every subscribed user"
      : `${formatNumber(campaign.audienceSize)} subscribed user(s)`;

  const sendNow = () =>
    setConfirm({
      title: "Send this campaign now?",
      description: `It goes to ${audience} right away. Needs your approval. Editing the campaign after the approval request cancels it.`,
      confirmLabel: "Send now",
      onConfirm: async () =>
        after(
          await action.run(
            "send",
            (approvalId) => campaignsApi.send(campaign.id, { approvalId }),
            { success: "Sending started." },
          ),
        ),
    });

  async function schedule(at: string) {
    setScheduling(false);
    after(
      await action.run(
        "schedule",
        (approvalId) =>
          campaignsApi.send(campaign.id, { scheduledAt: at, approvalId }),
        { success: `Scheduled for ${formatDateTime(at)}.` },
      ),
    );
  }

  const unschedule = async () =>
    after(
      await action.run("unschedule", () => campaignsApi.unschedule(campaign.id), {
        success: "Back to draft.",
      }),
    );

  const cancel = () =>
    setConfirm({
      title: "Cancel this campaign?",
      description:
        "Emails not sent yet are skipped. A cancelled campaign can't be sent again.",
      confirmLabel: "Cancel campaign",
      destructive: true,
      onConfirm: async () =>
        after(
          await action.run("cancel", () => campaignsApi.cancel(campaign.id), {
            success: "Campaign cancelled.",
          }),
        ),
    });

  const remove = () =>
    setConfirm({
      title: "Delete this draft?",
      description: "The draft is deleted for good.",
      confirmLabel: "Delete",
      destructive: true,
      onConfirm: async () => {
        const result = await action.run("delete", async () => {
          await campaignsApi.remove(campaign.id);
          return true;
        });
        if (result) router.replace("/campaigns/");
      },
    });

  return (
    <>
      <Feedback error={action.error} notice={action.notice} />

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => void showPreview()} disabled={busy}>
          <EyeIcon />
          Preview
        </Button>
        <Button variant="outline" onClick={() => void sendTest()} disabled={busy}>
          <FlaskConicalIcon />
          Send me a test
        </Button>
        {open ? (
          <>
            <Button onClick={sendNow} disabled={busy}>
              <SendIcon />
              Send now
            </Button>
            <Button variant="outline" onClick={() => setScheduling(true)} disabled={busy}>
              <CalendarClockIcon />
              {campaign.status === "SCHEDULED" ? "Reschedule" : "Schedule"}
            </Button>
          </>
        ) : null}
        {campaign.status === "SCHEDULED" ? (
          <Button variant="outline" onClick={() => void unschedule()} disabled={busy}>
            <CalendarXIcon />
            Unschedule
          </Button>
        ) : null}
        {open || campaign.status === "SENDING" ? (
          <Button variant="destructive" onClick={cancel} disabled={busy}>
            <BanIcon />
            Cancel campaign
          </Button>
        ) : null}
        {draft ? (
          <Button variant="destructive" onClick={remove} disabled={busy}>
            <Trash2Icon />
            Delete draft
          </Button>
        ) : null}
      </div>

      <Section title="Status">
        <Details
          items={[
            { label: "Status", value: <StatusBadge value={campaign.status} /> },
            {
              label: "Audience",
              value:
                campaign.audienceSize === null
                  ? "—"
                  : `${formatNumber(campaign.audienceSize)} subscribed user(s)`,
            },
            { label: "Scheduled for", value: formatDateTime(campaign.scheduledAt) },
            { label: "Started", value: formatDateTime(campaign.startedAt) },
            { label: "Sent", value: formatDateTime(campaign.sentAt) },
            { label: "Cancelled", value: formatDateTime(campaign.cancelledAt) },
            { label: "Created", value: formatDateTime(campaign.createdAt) },
            { label: "Created by", value: campaign.createdBy?.name ?? "—" },
          ]}
        />
      </Section>

      {campaign.stats ? (
        <Section title="Deliveries">
          <Details
            items={DELIVERY_ORDER.filter((s) => s in campaign.stats!).map((s) => ({
              label: humanize(s),
              value: formatNumber(campaign.stats![s]),
            }))}
          />
        </Section>
      ) : null}

      {draft ? (
        <Section title="Edit draft" bare>
          <CampaignForm
            initial={campaign}
            submitLabel="Save changes"
            onSubmit={save}
          />
        </Section>
      ) : (
        <Section title="Content" bare>
          <pre className="max-h-[480px] overflow-auto border bg-card p-4 font-mono text-xs whitespace-pre-wrap">
            {campaign.bodyMarkdown}
          </pre>
        </Section>
      )}

      <PreviewDialog preview={preview} onClose={() => setPreview(null)} />
      <ScheduleDialog
        open={scheduling}
        current={campaign.scheduledAt}
        onClose={() => setScheduling(false)}
        onSchedule={(at) => void schedule(at)}
      />
      <ConfirmDialog request={confirm} onClose={() => setConfirm(null)} />
    </>
  );
}

function PreviewDialog({
  preview,
  onClose,
}: {
  preview: Preview | null;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={preview !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{preview?.subject}</DialogTitle>
          <DialogDescription>
            Rendered with your own unsubscribe link.
          </DialogDescription>
        </DialogHeader>
        {preview ? (
          <Tabs defaultValue="html" className="min-h-0 p-4">
            <TabsList>
              <TabsTrigger value="html">HTML</TabsTrigger>
              <TabsTrigger value="text">Plain text</TabsTrigger>
            </TabsList>
            <TabsContent value="html">
              {/* No scripts, no same-origin access: the email is only shown. */}
              <iframe
                title="Email preview"
                sandbox=""
                srcDoc={preview.html}
                className="h-[55vh] w-full border bg-white"
              />
            </TabsContent>
            <TabsContent value="text">
              <pre className="h-[55vh] overflow-auto border bg-card p-3 font-mono text-xs whitespace-pre-wrap">
                {preview.text}
              </pre>
            </TabsContent>
          </Tabs>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ScheduleDialog({
  open,
  current,
  onClose,
  onSchedule,
}: {
  open: boolean;
  current: string | null;
  onClose: () => void;
  onSchedule: (iso: string) => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent>
        {open ? (
          <ScheduleForm current={current} onClose={onClose} onSchedule={onSchedule} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ScheduleForm({
  current,
  onClose,
  onSchedule,
}: {
  current: string | null;
  onClose: () => void;
  onSchedule: (iso: string) => void;
}) {
  const [value, setValue] = useState(() =>
    toLocalInput(
      current ? new Date(current) : new Date(Date.now() + 60 * 60 * 1000),
    ),
  );
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const iso = fromLocalInput(value);
        if (!iso || new Date(iso).getTime() <= Date.now()) {
          setError("Pick a time in the future.");
          return;
        }
        onSchedule(iso);
      }}
    >
      <DialogHeader>
        <DialogTitle>Schedule the campaign</DialogTitle>
        <DialogDescription>
          It starts at this time, in your browser&apos;s time zone. Needs your
          approval.
        </DialogDescription>
      </DialogHeader>
      <div className="p-4">
        <Field data-invalid={!!error}>
          <FieldLabel htmlFor="schedule-at">Send at</FieldLabel>
          <Input
            id="schedule-at"
            type="datetime-local"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
          <FieldDescription className={error ? "text-destructive" : undefined}>
            {error ?? Intl.DateTimeFormat().resolvedOptions().timeZone}
          </FieldDescription>
        </Field>
      </div>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit">Schedule</Button>
      </DialogFooter>
    </form>
  );
}
