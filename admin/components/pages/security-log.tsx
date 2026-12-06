"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { LinkIcon, ShieldCheckIcon, ShieldXIcon } from "lucide-react";
import { EventsTable } from "@/components/admin/events-table";
import {
  Details,
  Feedback,
  FilterField,
  Filters,
  LoadError,
  Mono,
  Page,
  Pager,
} from "@/components/admin/parts";
import { useAction } from "@/components/admin/use-action";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { securityApi } from "@/lib/api";
import type { ChainCheck, EventLevel, EventOutcome, EventQuery } from "@/lib/api";
import { dayBound, formatDateTime, formatNumber } from "@/lib/format";
import { useResource } from "@/lib/use-resource";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Draft = {
  event: string;
  userId: string;
  actorUserId: string;
  from: string;
  to: string;
};

export function SecurityLog() {
  const params = useSearchParams();
  const initialUser = params.get("userId") ?? "";
  const [draft, setDraft] = useState<Draft>({
    event: "",
    userId: initialUser,
    actorUserId: "",
    from: "",
    to: "",
  });
  const [draftError, setDraftError] = useState<string | null>(null);
  const [query, setQuery] = useState<EventQuery>({
    page: 1,
    limit: 25,
    userId: initialUser || undefined,
  });
  const events = useResource(JSON.stringify(query), () =>
    securityApi.events(query),
  );

  const action = useAction();
  const [chain, setChain] = useState<ChainCheck | null>(null);

  const update = (patch: Partial<EventQuery>) =>
    setQuery((q) => ({ ...q, page: 1, ...patch }));

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = draft.event.trim();
    if (name && !/^[a-z_]{3,60}$/.test(name)) {
      setDraftError("Event names use lowercase letters and _ (e.g. authn_login_fail).");
      return;
    }
    for (const id of [draft.userId, draft.actorUserId]) {
      if (id.trim() && !UUID.test(id.trim())) {
        setDraftError("User ids are UUIDs. Copy one from a user's page.");
        return;
      }
    }
    if (draft.from && draft.to && draft.from > draft.to) {
      setDraftError("'From' must be before 'to'.");
      return;
    }
    setDraftError(null);
    update({
      event: name || undefined,
      userId: draft.userId.trim() || undefined,
      actorUserId: draft.actorUserId.trim() || undefined,
      from: dayBound(draft.from, false),
      to: dayBound(draft.to, true),
    });
  }

  async function verify() {
    const result = await action.run("verify", () => securityApi.verify());
    if (result) setChain(result);
  }

  const set = (key: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setDraft((d) => ({ ...d, [key]: e.target.value }));

  return (
    <Page
      title="Security log"
      description="The append-only, hash-chained log of every security event. Click a row for its details."
      wide
      actions={
        <Button
          variant="outline"
          onClick={() => void verify()}
          disabled={action.busy !== null}
        >
          {action.busy ? <Spinner /> : <LinkIcon />}
          Verify the chain
        </Button>
      }
    >
      <Feedback error={action.error} />
      {chain ? <ChainResult chain={chain} /> : null}

      <form onSubmit={apply} className="flex flex-col gap-3">
        <Filters>
          <FilterField label="Event" htmlFor="ev-name">
            <Input
              id="ev-name"
              placeholder="authn_login_fail"
              className="w-48 font-mono"
              value={draft.event}
              onChange={set("event")}
            />
          </FilterField>
          <FilterField label="User id" htmlFor="ev-user">
            <Input
              id="ev-user"
              className="w-72 font-mono"
              value={draft.userId}
              onChange={set("userId")}
            />
          </FilterField>
          <FilterField label="Actor id" htmlFor="ev-actor">
            <Input
              id="ev-actor"
              className="w-72 font-mono"
              value={draft.actorUserId}
              onChange={set("actorUserId")}
            />
          </FilterField>
          <FilterField label="From" htmlFor="ev-from">
            <Input id="ev-from" type="date" value={draft.from} onChange={set("from")} />
          </FilterField>
          <FilterField label="To" htmlFor="ev-to">
            <Input id="ev-to" type="date" value={draft.to} onChange={set("to")} />
          </FilterField>
          <Button type="submit" variant="outline">
            Apply
          </Button>
        </Filters>
        <Filters>
          <FilterField label="Level" htmlFor="ev-level">
            <NativeSelect
              id="ev-level"
              value={query.level ?? ""}
              onChange={(e) =>
                update({ level: (e.target.value || undefined) as EventLevel })
              }
            >
              <NativeSelectOption value="">Any level</NativeSelectOption>
              <NativeSelectOption value="INFO">Info</NativeSelectOption>
              <NativeSelectOption value="WARN">Warning</NativeSelectOption>
              <NativeSelectOption value="CRITICAL">Critical</NativeSelectOption>
            </NativeSelect>
          </FilterField>
          <FilterField label="Outcome" htmlFor="ev-outcome">
            <NativeSelect
              id="ev-outcome"
              value={query.outcome ?? ""}
              onChange={(e) =>
                update({
                  outcome: (e.target.value || undefined) as EventOutcome,
                })
              }
            >
              <NativeSelectOption value="">Any outcome</NativeSelectOption>
              <NativeSelectOption value="SUCCESS">Success</NativeSelectOption>
              <NativeSelectOption value="FAILURE">Failure</NativeSelectOption>
            </NativeSelect>
          </FilterField>
        </Filters>
        {draftError ? (
          <p className="text-xs text-destructive">{draftError}</p>
        ) : null}
      </form>

      {events.error ? (
        <LoadError error={events.error} onRetry={events.reload} />
      ) : null}
      <EventsTable events={events.data?.items ?? []} loading={events.loading} />
      <Pager
        meta={events.data?.meta}
        loading={events.loading}
        onPage={(page) => setQuery((q) => ({ ...q, page }))}
      />
    </Page>
  );
}

function ChainResult({ chain }: { chain: ChainCheck }) {
  return (
    <div className="flex flex-col gap-3">
      <Alert variant={chain.valid ? "default" : "destructive"}>
        {chain.valid ? <ShieldCheckIcon /> : <ShieldXIcon />}
        <AlertTitle>
          {chain.valid ? "The chain is intact" : "The chain is broken"}
        </AlertTitle>
        <AlertDescription>
          {chain.valid
            ? `Every one of the ${formatNumber(chain.total)} events matches its hash and the one before it.`
            : `${formatNumber(chain.broken)} event(s) don't match, starting at #${chain.firstBrokenSeq}. Someone may have changed the table: report it now.`}
        </AlertDescription>
      </Alert>
      <Details
        items={[
          { label: "Events checked", value: formatNumber(chain.total) },
          { label: "Checked at", value: formatDateTime(chain.checkedAt) },
          { label: "Head sequence", value: <Mono>{chain.head.seq ?? "—"}</Mono> },
          { label: "Head hash", value: <Mono>{chain.head.hash ?? "—"}</Mono> },
        ]}
      />
    </div>
  );
}
