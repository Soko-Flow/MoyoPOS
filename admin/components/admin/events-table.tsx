"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import { ChevronRightIcon } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { SecurityEvent } from "@/lib/api";
import { formatDateTime, shortId } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Details, Mono, StatusBadge, TableFrame, TableState } from "./parts";

const userLink = (id: string | null) =>
  id ? (
    <Link
      href={`/users/view/?id=${encodeURIComponent(id)}`}
      className="font-mono text-xs hover:underline"
    >
      {shortId(id)}
    </Link>
  ) : (
    <span className="text-muted-foreground">—</span>
  );

/** Security events with a row that opens to every stored field. */
export function EventsTable({
  events,
  loading,
  showUser = true,
}: {
  events: SecurityEvent[];
  loading: boolean;
  showUser?: boolean;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const columns = showUser ? 7 : 5;

  return (
    <TableFrame>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-8" />
            <TableHead>When</TableHead>
            <TableHead>Event</TableHead>
            <TableHead>Level</TableHead>
            <TableHead>Outcome</TableHead>
            {showUser ? (
              <>
                <TableHead>User</TableHead>
                <TableHead>Actor</TableHead>
              </>
            ) : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {events.length === 0 ? (
            <TableState
              columns={columns}
              loading={loading}
              empty="No security events."
            />
          ) : (
            events.map((event) => {
              const expanded = open === event.id;
              return (
                <Fragment key={event.id}>
                  <TableRow
                    className="cursor-pointer"
                    onClick={() => setOpen(expanded ? null : event.id)}
                  >
                    <TableCell>
                      <ChevronRightIcon
                        className={cn(
                          "size-3.5 transition-transform",
                          expanded && "rotate-90",
                        )}
                      />
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {formatDateTime(event.occurredAt)}
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {event.event}
                    </TableCell>
                    <TableCell>
                      <StatusBadge value={event.level} />
                    </TableCell>
                    <TableCell>
                      <StatusBadge value={event.outcome} />
                    </TableCell>
                    {showUser ? (
                      <>
                        <TableCell onClick={(e) => e.stopPropagation()}>
                          {userLink(event.userId)}
                        </TableCell>
                        <TableCell onClick={(e) => e.stopPropagation()}>
                          {userLink(event.actorUserId)}
                        </TableCell>
                      </>
                    ) : null}
                  </TableRow>
                  {expanded ? (
                    <TableRow className="hover:bg-transparent">
                      <TableCell colSpan={columns} className="bg-muted/30 p-4">
                        <EventDetails event={event} />
                      </TableCell>
                    </TableRow>
                  ) : null}
                </Fragment>
              );
            })
          )}
        </TableBody>
      </Table>
    </TableFrame>
  );
}

function EventDetails({ event }: { event: SecurityEvent }) {
  const metadata =
    event.metadata && Object.keys(event.metadata).length > 0
      ? JSON.stringify(event.metadata, null, 2)
      : null;
  return (
    <div className="flex flex-col gap-3 whitespace-normal">
      <Details
        items={[
          { label: "Sequence", value: <Mono>{event.seq}</Mono> },
          { label: "Location", value: event.location ?? "—" },
          { label: "IP address", value: <Mono>{event.ipAddress ?? "—"}</Mono> },
          { label: "Device", value: event.deviceName ?? "—" },
          { label: "Session", value: <Mono>{event.sessionId ?? "—"}</Mono> },
          { label: "Request", value: <Mono>{event.requestId ?? "—"}</Mono> },
          {
            label: "Target",
            value: event.targetType ? (
              <Mono>
                {event.targetType} {event.targetId}
              </Mono>
            ) : (
              "—"
            ),
          },
          {
            label: "Subject (HMAC)",
            value: <Mono>{event.subjectHash ?? "—"}</Mono>,
          },
          { label: "User agent", value: event.userAgent ?? "—" },
          { label: "Hash", value: <Mono>{event.hash}</Mono> },
        ]}
      />
      {metadata ? (
        <pre className="overflow-x-auto border bg-card p-3 font-mono text-xs">
          {metadata}
        </pre>
      ) : null}
    </div>
  );
}
