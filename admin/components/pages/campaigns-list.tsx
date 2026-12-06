"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { PlusIcon, SearchIcon } from "lucide-react";
import {
  FilterField,
  Filters,
  LoadError,
  Page,
  Pager,
  StatusBadge,
  TableFrame,
  TableState,
} from "@/components/admin/parts";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { campaignsApi } from "@/lib/api";
import type { CampaignQuery, CampaignStatus } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useResource } from "@/lib/use-resource";

export const campaignHref = (id: string) =>
  `/campaigns/view/?id=${encodeURIComponent(id)}`;

const STATUSES: CampaignStatus[] = [
  "DRAFT",
  "SCHEDULED",
  "SENDING",
  "SENT",
  "CANCELLED",
];

export function CampaignsList() {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState<CampaignQuery>({
    page: 1,
    limit: 25,
    sort: "-createdAt",
  });
  const campaigns = useResource(JSON.stringify(query), () =>
    campaignsApi.list(query),
  );
  const update = (patch: Partial<CampaignQuery>) =>
    setQuery((q) => ({ ...q, page: 1, ...patch }));

  function onSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    update({ search: search.trim() || undefined });
  }

  const items = campaigns.data?.items ?? [];

  return (
    <Page
      title="Campaigns"
      description="Marketing emails to users who opted in. Sending or scheduling needs your approval."
      wide
      actions={
        <Link href="/campaigns/new/" className={buttonVariants()}>
          <PlusIcon />
          New campaign
        </Link>
      }
    >
      <Filters>
        <form onSubmit={onSearch} className="flex items-end gap-2">
          <FilterField label="Search" htmlFor="c-search">
            <Input
              id="c-search"
              placeholder="Name or subject"
              className="w-64"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </FilterField>
          <Button type="submit" variant="outline" size="icon" aria-label="Search">
            <SearchIcon />
          </Button>
        </form>
        <FilterField label="Status" htmlFor="c-status">
          <NativeSelect
            id="c-status"
            value={query.status ?? ""}
            onChange={(e) =>
              update({ status: (e.target.value || undefined) as CampaignStatus })
            }
          >
            <NativeSelectOption value="">Any status</NativeSelectOption>
            {STATUSES.map((s) => (
              <NativeSelectOption key={s} value={s}>
                {s.charAt(0) + s.slice(1).toLowerCase()}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </FilterField>
        <FilterField label="Sort" htmlFor="c-sort">
          <NativeSelect
            id="c-sort"
            value={query.sort}
            onChange={(e) => update({ sort: e.target.value })}
          >
            <NativeSelectOption value="-createdAt">Newest first</NativeSelectOption>
            <NativeSelectOption value="createdAt">Oldest first</NativeSelectOption>
            <NativeSelectOption value="name">Name A–Z</NativeSelectOption>
            <NativeSelectOption value="-scheduledAt">
              Scheduled, latest first
            </NativeSelectOption>
          </NativeSelect>
        </FilterField>
      </Filters>

      {campaigns.error ? (
        <LoadError error={campaigns.error} onRetry={campaigns.reload} />
      ) : null}

      <TableFrame>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Campaign</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Scheduled</TableHead>
              <TableHead>Sent</TableHead>
              <TableHead>Created by</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.length === 0 ? (
              <TableState
                columns={5}
                loading={campaigns.loading}
                empty="No campaigns yet."
              />
            ) : (
              items.map((c) => (
                <TableRow key={c.id}>
                  <TableCell>
                    <Link
                      href={campaignHref(c.id)}
                      className="flex flex-col hover:underline"
                    >
                      <span className="font-medium">{c.name}</span>
                      <span className="text-muted-foreground">{c.subject}</span>
                    </Link>
                  </TableCell>
                  <TableCell>
                    <StatusBadge value={c.status} />
                  </TableCell>
                  <TableCell>{formatDateTime(c.scheduledAt)}</TableCell>
                  <TableCell>{formatDateTime(c.sentAt)}</TableCell>
                  <TableCell>{c.createdBy?.name ?? "—"}</TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableFrame>
      <Pager
        meta={campaigns.data?.meta}
        loading={campaigns.loading}
        onPage={(page) => setQuery((q) => ({ ...q, page }))}
      />
    </Page>
  );
}
