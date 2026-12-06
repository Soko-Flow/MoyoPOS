"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import type { CampaignInput } from "@/lib/api";
import { fieldErrors } from "@/lib/messages";

type Values = { name: string; subject: string; preheader: string; bodyMarkdown: string };
type Key = keyof Values;
const KEYS: Key[] = ["name", "subject", "preheader", "bodyMarkdown"];

/** Name, subject, preheader and Markdown body of a draft. */
export function CampaignForm({
  initial,
  submitLabel,
  onSubmit,
}: {
  initial?: Partial<CampaignInput>;
  submitLabel: string;
  /** Throws on failure; the form shows the error next to the field. */
  onSubmit: (values: CampaignInput) => Promise<void>;
}) {
  const [values, setValues] = useState<Values>({
    name: initial?.name ?? "",
    subject: initial?.subject ?? "",
    preheader: initial?.preheader ?? "",
    bodyMarkdown: initial?.bodyMarkdown ?? "",
  });
  const [errors, setErrors] = useState<Partial<Record<Key | "form", string>>>({});
  const [busy, setBusy] = useState(false);

  const set =
    (key: Key) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setValues((v) => ({ ...v, [key]: e.target.value }));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: Partial<Record<Key, string>> = {};
    if (!values.name.trim()) next.name = "Give the campaign a name.";
    if (!values.subject.trim()) next.subject = "Write a subject line.";
    if (!values.bodyMarkdown.trim()) next.bodyMarkdown = "Write the email.";
    setErrors(next);
    if (Object.keys(next).length) return;

    setBusy(true);
    try {
      await onSubmit({
        name: values.name.trim(),
        subject: values.subject.trim(),
        preheader: values.preheader.trim() || null,
        bodyMarkdown: values.bodyMarkdown.trim(),
      });
    } catch (err) {
      setErrors(fieldErrors(err, KEYS));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form noValidate onSubmit={submit} className="border bg-card p-4">
      <FieldGroup>
        <Field data-invalid={!!errors.name}>
          <FieldLabel htmlFor="cf-name">Name</FieldLabel>
          <Input id="cf-name" maxLength={120} value={values.name} onChange={set("name")} />
          <FieldDescription>Only admins see it.</FieldDescription>
          {errors.name ? <FieldError>{errors.name}</FieldError> : null}
        </Field>
        <Field data-invalid={!!errors.subject}>
          <FieldLabel htmlFor="cf-subject">Subject</FieldLabel>
          <Input
            id="cf-subject"
            maxLength={150}
            value={values.subject}
            onChange={set("subject")}
          />
          {errors.subject ? <FieldError>{errors.subject}</FieldError> : null}
        </Field>
        <Field data-invalid={!!errors.preheader}>
          <FieldLabel htmlFor="cf-preheader">Preheader (optional)</FieldLabel>
          <Input
            id="cf-preheader"
            maxLength={200}
            value={values.preheader}
            onChange={set("preheader")}
          />
          <FieldDescription>
            The preview text mail apps show after the subject.
          </FieldDescription>
          {errors.preheader ? <FieldError>{errors.preheader}</FieldError> : null}
        </Field>
        <Field data-invalid={!!errors.bodyMarkdown}>
          <FieldLabel htmlFor="cf-body">Body (Markdown)</FieldLabel>
          <Textarea
            id="cf-body"
            rows={16}
            maxLength={50_000}
            className="font-mono"
            value={values.bodyMarkdown}
            onChange={set("bodyMarkdown")}
          />
          <FieldDescription>
            Markdown without raw HTML. The footer with the unsubscribe link and
            postal address is added for you.
          </FieldDescription>
          {errors.bodyMarkdown ? (
            <FieldError>{errors.bodyMarkdown}</FieldError>
          ) : null}
        </Field>
        {errors.form ? <FieldError>{errors.form}</FieldError> : null}
        <div className="flex justify-end">
          <Button type="submit" disabled={busy}>
            {busy ? <Spinner /> : null}
            {submitLabel}
          </Button>
        </div>
      </FieldGroup>
    </form>
  );
}
