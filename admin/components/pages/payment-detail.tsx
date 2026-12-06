"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { RefreshCwIcon } from "lucide-react";
import {
  Details,
  Feedback,
  LoadError,
  Mono,
  Page,
  Section,
  StatusBadge,
  TableFrame,
  TableState,
} from "@/components/admin/parts";
import { useAction } from "@/components/admin/use-action";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { paymentsApi } from "@/lib/api";
import type { PaymentDetail as Payment } from "@/lib/api";
import {
  countryName,
  formatDateTime,
  formatMoney,
  humanize,
  shortId,
} from "@/lib/format";
import { useResource } from "@/lib/use-resource";
import { paymentHref } from "./payments-list";

const FINAL = ["COMPLETED", "FAILED", "REJECTED"];

export function PaymentDetail() {
  const id = useSearchParams().get("id") ?? "";
  const payment = useResource(id ? `payment:${id}` : null, () =>
    paymentsApi.get(id),
  );
  const action = useAction();
  const data = payment.data;

  async function check() {
    const result = await action.run("check", () => paymentsApi.check(id), {
      success: (p) => `pawaPay says: ${humanize(p.status)}.`,
    });
    if (result) payment.reload();
  }

  return (
    <Page
      title={
        data ? (
          `${humanize(data.kind)} ${formatMoney(data.amount, data.currency)}`
        ) : payment.loading ? (
          <Skeleton className="h-6 w-48" />
        ) : (
          "Payment"
        )
      }
      description={data ? <Mono>{data.id}</Mono> : undefined}
      back={{ href: "/payments/", label: "Payments" }}
      actions={
        data && !FINAL.includes(data.status) ? (
          <Button
            variant="outline"
            onClick={() => void check()}
            disabled={action.busy !== null}
          >
            {action.busy ? <Spinner /> : <RefreshCwIcon />}
            Ask pawaPay
          </Button>
        ) : null
      }
      wide
    >
      {!id ? <p className="text-xs text-muted-foreground">No payment selected.</p> : null}
      <Feedback error={action.error} notice={action.notice} />
      {payment.error ? (
        <LoadError error={payment.error} onRetry={payment.reload} />
      ) : null}
      {data ? <PaymentBody payment={data} /> : null}
    </Page>
  );
}

function PaymentBody({ payment }: { payment: Payment }) {
  return (
    <>
      <Section title="Payment">
        <Details
          items={[
            { label: "Status", value: <StatusBadge value={payment.status} /> },
            {
              label: "Amount",
              value: formatMoney(payment.amount, payment.currency),
            },
            { label: "Purpose", value: humanize(payment.purpose) },
            {
              label: "Account",
              value: `${humanize(payment.account)} · ${humanize(payment.environment)}`,
            },
            {
              label: "Company",
              value: payment.companyId ? <Mono>{payment.companyId}</Mono> : "—",
            },
            { label: "Country", value: countryName(payment.country) },
            { label: "Provider", value: payment.provider ?? "—" },
            { label: "Phone number", value: payment.phoneNumber ?? "—" },
            {
              label: "Customer",
              value: payment.customer
                ? [payment.customer.name, payment.customer.email]
                    .filter(Boolean)
                    .join(" · ")
                : "—",
            },
            { label: "Receipt number", value: payment.receiptNumber ?? "—" },
            {
              label: "Reference",
              value: payment.reference ? (
                <Mono>
                  {payment.reference.type} {payment.reference.id}
                </Mono>
              ) : (
                "—"
              ),
            },
            {
              label: "Refund of",
              value: payment.refundOfId ? (
                <Link
                  href={paymentHref(payment.refundOfId)}
                  className="font-mono text-xs hover:underline"
                >
                  {shortId(payment.refundOfId)}
                </Link>
              ) : (
                "—"
              ),
            },
            {
              label: "Failure",
              value: payment.failure
                ? `${payment.failure.code}${payment.failure.message ? `: ${payment.failure.message}` : ""}`
                : "—",
            },
            {
              label: "pawaPay transaction",
              value: <Mono>{payment.providerTransactionId ?? "—"}</Mono>,
            },
            {
              label: "Customer message",
              value: payment.customerMessage ?? "—",
            },
            {
              label: "Initiated by",
              value: payment.initiatedById ? (
                <Link
                  href={`/users/view/?id=${encodeURIComponent(payment.initiatedById)}`}
                  className="font-mono text-xs hover:underline"
                >
                  {shortId(payment.initiatedById)}
                </Link>
              ) : (
                "—"
              ),
            },
            { label: "Created", value: formatDateTime(payment.createdAt) },
            { label: "Submitted", value: formatDateTime(payment.submittedAt) },
            { label: "Completed", value: formatDateTime(payment.completedAt) },
            { label: "Updated", value: formatDateTime(payment.updatedAt) },
          ]}
        />
      </Section>

      <Section title="Status history" bare>
        <TableFrame>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Source</TableHead>
                <TableHead>Failure</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(payment.events ?? []).length === 0 ? (
                <TableState columns={4} loading={false} empty="No status changes yet." />
              ) : (
                payment.events!.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell>{formatDateTime(e.occurredAt)}</TableCell>
                    <TableCell>
                      <StatusBadge value={e.status} />
                    </TableCell>
                    <TableCell>{humanize(e.source)}</TableCell>
                    <TableCell>{e.failureCode ?? "—"}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableFrame>
      </Section>

      {payment.refunds.length > 0 ? (
        <Section title="Refunds" bare>
          <TableFrame>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Refund</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Created</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payment.refunds.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <Link
                        href={paymentHref(r.id)}
                        className="font-mono hover:underline"
                      >
                        {shortId(r.id)}
                      </Link>
                    </TableCell>
                    <TableCell className="font-mono">
                      {formatMoney(r.amount, r.currency)}
                    </TableCell>
                    <TableCell>
                      <StatusBadge value={r.status} />
                    </TableCell>
                    <TableCell>{formatDateTime(r.createdAt)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableFrame>
        </Section>
      ) : null}
    </>
  );
}
