"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { SendIcon } from "lucide-react";
import { useGuard } from "@/components/admin/guard";
import {
  Feedback,
  LoadError,
  Page,
  Pager,
  Section,
  StatusBadge,
  TableFrame,
  TableState,
} from "@/components/admin/parts";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { announcementsApi } from "@/lib/api";
import { formatDateTime, formatNumber } from "@/lib/format";
import { fieldErrors } from "@/lib/messages";
import { useResource } from "@/lib/use-resource";

const LINK = /^\/app\/[\w\-/]*$/;
const KEYS = ["title", "body", "link"] as const;
type Key = (typeof KEYS)[number];

export function Announcements() {
  const [page, setPage] = useState(1);
  const list = useResource(`announcements:${page}`, () =>
    announcementsApi.list({ page, limit: 20 }),
  );
  const items = list.data?.items ?? [];

  return (
    <Page
      title="Announcements"
      description="In-app notifications sent to every active user, or to yourself to check how they look."
      wide
    >
      <AnnouncementForm onSent={() => (page === 1 ? list.reload() : setPage(1))} />

      <Section title="Sent" bare>
        {list.error ? <LoadError error={list.error} onRetry={list.reload} /> : null}
        <TableFrame>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Announcement</TableHead>
                <TableHead>Audience</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Recipients</TableHead>
                <TableHead>Sent</TableHead>
                <TableHead>By</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.length === 0 ? (
                <TableState
                  columns={6}
                  loading={list.loading}
                  empty="No announcements yet."
                />
              ) : (
                items.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="max-w-md whitespace-normal">
                      <div className="font-medium">{a.title}</div>
                      <div className="text-muted-foreground">{a.body}</div>
                      {a.link ? (
                        <div className="font-mono text-muted-foreground">{a.link}</div>
                      ) : null}
                    </TableCell>
                    <TableCell>{a.audience === "ALL" ? "Everyone" : "Me"}</TableCell>
                    <TableCell>
                      <StatusBadge value={a.status} />
                    </TableCell>
                    <TableCell>{formatNumber(a.recipients)}</TableCell>
                    <TableCell>{formatDateTime(a.completedAt ?? a.createdAt)}</TableCell>
                    <TableCell>{a.createdBy?.name ?? "—"}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableFrame>
        <Pager meta={list.data?.meta} loading={list.loading} onPage={setPage} />
      </Section>
    </Page>
  );
}

function AnnouncementForm({ onSent }: { onSent: () => void }) {
  const guard = useGuard();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [link, setLink] = useState("");
  const [audience, setAudience] = useState<"ALL" | "SELF">("SELF");
  const [errors, setErrors] = useState<Partial<Record<Key | "form", string>>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: Partial<Record<Key, string>> = {};
    if (!title.trim()) next.title = "Write a title.";
    if (!body.trim()) next.body = "Write the message.";
    if (link.trim() && !LINK.test(link.trim()))
      next.link = "Use a path in the app, starting with /app/.";
    setErrors(next);
    setNotice(null);
    if (Object.keys(next).length) return;

    if (
      audience === "ALL" &&
      !window.confirm("Send this announcement to every active user now?")
    )
      return;

    setBusy(true);
    try {
      const created = await guard(() =>
        announcementsApi.create({
          title: title.trim(),
          body: body.trim(),
          link: link.trim() || undefined,
          audience,
        }),
      );
      setTitle("");
      setBody("");
      setLink("");
      setNotice(
        created.audience === "ALL"
          ? "Announcement queued for every active user."
          : "Announcement sent to you.",
      );
      onSent();
    } catch (err) {
      setErrors(fieldErrors(err, KEYS));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title="New announcement" bare>
      <form noValidate onSubmit={submit} className="border bg-card p-4">
        <FieldGroup>
          <Field data-invalid={!!errors.title}>
            <FieldLabel htmlFor="an-title">Title</FieldLabel>
            <Input
              id="an-title"
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            {errors.title ? <FieldError>{errors.title}</FieldError> : null}
          </Field>
          <Field data-invalid={!!errors.body}>
            <FieldLabel htmlFor="an-body">Message</FieldLabel>
            <Textarea
              id="an-body"
              rows={3}
              maxLength={500}
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
            <FieldDescription>Plain text, up to 500 characters.</FieldDescription>
            {errors.body ? <FieldError>{errors.body}</FieldError> : null}
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field data-invalid={!!errors.link}>
              <FieldLabel htmlFor="an-link">Link (optional)</FieldLabel>
              <Input
                id="an-link"
                placeholder="/app/billing/"
                className="font-mono"
                maxLength={200}
                value={link}
                onChange={(e) => setLink(e.target.value)}
              />
              {errors.link ? <FieldError>{errors.link}</FieldError> : null}
            </Field>
            <Field>
              <FieldLabel htmlFor="an-audience">Send to</FieldLabel>
              <NativeSelect
                id="an-audience"
                className="w-full"
                value={audience}
                onChange={(e) => setAudience(e.target.value as "ALL" | "SELF")}
              >
                <NativeSelectOption value="SELF">Only me (a test)</NativeSelectOption>
                <NativeSelectOption value="ALL">Every active user</NativeSelectOption>
              </NativeSelect>
            </Field>
          </div>
          <Feedback error={errors.form} notice={notice} />
          <div className="flex justify-end">
            <Button type="submit" disabled={busy}>
              {busy ? <Spinner /> : <SendIcon />}
              Send announcement
            </Button>
          </div>
        </FieldGroup>
      </form>
    </Section>
  );
}
