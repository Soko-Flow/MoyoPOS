"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { SearchIcon } from "lucide-react";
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
import { Button } from "@/components/ui/button";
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
import { usersApi } from "@/lib/api";
import type { SystemRole, UserQuery, UserStatus } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { useResource } from "@/lib/use-resource";

export const userHref = (id: string) =>
  `/users/view/?id=${encodeURIComponent(id)}`;

const SORTS = [
  { value: "-createdAt", label: "Newest first" },
  { value: "createdAt", label: "Oldest first" },
  { value: "email", label: "Email A–Z" },
  { value: "name", label: "Name A–Z" },
];

export function UsersList() {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState<UserQuery>({
    page: 1,
    limit: 25,
    sort: "-createdAt",
  });
  const users = useResource(JSON.stringify(query), () => usersApi.list(query));

  const update = (patch: Partial<UserQuery>) =>
    setQuery((q) => ({ ...q, page: 1, ...patch }));

  function onSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    update({ search: search.trim() || undefined });
  }

  const items = users.data?.items ?? [];

  return (
    <Page
      title="Users"
      description="Every Moyo account. Open one to see its sign-in methods, sessions and security events."
      wide
    >
      <Filters>
        <form onSubmit={onSearch} className="flex items-end gap-2">
          <FilterField label="Search" htmlFor="user-search">
            <Input
              id="user-search"
              placeholder="Name or email"
              className="w-64"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </FilterField>
          <Button type="submit" variant="outline" size="icon" aria-label="Search">
            <SearchIcon />
          </Button>
        </form>
        <FilterField label="Status" htmlFor="user-status">
          <NativeSelect
            id="user-status"
            value={query.status ?? ""}
            onChange={(e) =>
              update({ status: (e.target.value || undefined) as UserStatus })
            }
          >
            <NativeSelectOption value="">Any status</NativeSelectOption>
            <NativeSelectOption value="ACTIVE">Active</NativeSelectOption>
            <NativeSelectOption value="PENDING_EMAIL">
              Email not verified
            </NativeSelectOption>
            <NativeSelectOption value="SUSPENDED">Suspended</NativeSelectOption>
          </NativeSelect>
        </FilterField>
        <FilterField label="Role" htmlFor="user-role">
          <NativeSelect
            id="user-role"
            value={query.role ?? ""}
            onChange={(e) =>
              update({ role: (e.target.value || undefined) as SystemRole })
            }
          >
            <NativeSelectOption value="">Any role</NativeSelectOption>
            <NativeSelectOption value="SYSTEM_ADMIN">
              System admin
            </NativeSelectOption>
          </NativeSelect>
        </FilterField>
        <FilterField label="Sort" htmlFor="user-sort">
          <NativeSelect
            id="user-sort"
            value={query.sort}
            onChange={(e) => update({ sort: e.target.value })}
          >
            {SORTS.map((s) => (
              <NativeSelectOption key={s.value} value={s.value}>
                {s.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </FilterField>
      </Filters>

      {users.error ? <LoadError error={users.error} onRetry={users.reload} /> : null}

      <TableFrame>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>User</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Email verified</TableHead>
              <TableHead>Created</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.length === 0 ? (
              <TableState
                columns={5}
                loading={users.loading}
                empty="No users match these filters."
              />
            ) : (
              items.map((user) => (
                <TableRow key={user.id}>
                  <TableCell>
                    <Link
                      href={userHref(user.id)}
                      className="flex flex-col hover:underline"
                    >
                      <span className="font-medium">{user.name}</span>
                      <span className="text-muted-foreground">{user.email}</span>
                    </Link>
                  </TableCell>
                  <TableCell>
                    <StatusBadge value={user.status} />
                  </TableCell>
                  <TableCell>
                    {user.role ? (
                      <StatusBadge value={user.role} label="System admin" />
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell>{formatDate(user.emailVerifiedAt)}</TableCell>
                  <TableCell>{formatDate(user.createdAt)}</TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableFrame>

      <Pager
        meta={users.data?.meta}
        loading={users.loading}
        onPage={(page) => setQuery((q) => ({ ...q, page }))}
      />
    </Page>
  );
}
