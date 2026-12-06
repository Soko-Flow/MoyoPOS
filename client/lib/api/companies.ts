import { api } from "./client";
import { ENDPOINTS } from "./constants";
import type {
  ApiEnvelope,
  AuditLogItem,
  Company,
  CompanySummary,
  CompanyUpdate,
  Establishment,
  EstablishmentInput,
  EstablishmentUpdate,
  Invitation,
  InvitationInput,
  Member,
  MemberUpdate,
  PageMeta,
} from "./types";
import type { CreateBusinessValues } from "@/lib/business";

const E = ENDPOINTS.companies;

export const companiesApi = {
  /** Only `trialAvailable` is read: the rest is built into lib/business. */
  options: async (): Promise<{ trialAvailable: boolean }> =>
    (await api.get<ApiEnvelope<{ trialAvailable: boolean }>>(E.options)).data
      .data,

  list: async (): Promise<CompanySummary[]> =>
    (await api.get<ApiEnvelope<CompanySummary[]>>(E.list)).data.data,

  get: async (id: string): Promise<Company> =>
    (await api.get<ApiEnvelope<Company>>(E.item(id))).data.data,

  create: async (values: CreateBusinessValues): Promise<Company> =>
    (await api.post<ApiEnvelope<Company>>(E.list, values)).data.data,

  /** Empty strings clear optional fields (address, email, phone). */
  update: async (id: string, changes: CompanyUpdate): Promise<Company> =>
    (await api.patch<ApiEnvelope<Company>>(E.item(id), changes)).data.data,

  establishments: async (
    id: string,
    { active }: { active?: boolean } = {},
  ): Promise<Establishment[]> =>
    (
      await api.get<ApiEnvelope<Establishment[]>>(E.establishments(id), {
        params: active === undefined ? {} : { active: String(active) },
      })
    ).data.data,

  createEstablishment: async (
    id: string,
    values: EstablishmentInput,
  ): Promise<Establishment> =>
    (await api.post<ApiEnvelope<Establishment>>(E.establishments(id), values))
      .data.data,

  updateEstablishment: async (
    id: string,
    establishmentId: string,
    changes: EstablishmentUpdate,
  ): Promise<Establishment> =>
    (
      await api.patch<ApiEnvelope<Establishment>>(
        E.establishment(id, establishmentId),
        changes,
      )
    ).data.data,

  members: async (id: string): Promise<Member[]> =>
    (await api.get<ApiEnvelope<Member[]>>(E.members(id))).data.data,

  updateMember: async (
    id: string,
    memberId: string,
    changes: MemberUpdate,
  ): Promise<Member> =>
    (await api.patch<ApiEnvelope<Member>>(E.member(id, memberId), changes)).data
      .data,

  /** Deletes the member, and their account when this was their only business. */
  removeMember: async (id: string, memberId: string): Promise<void> => {
    await api.delete(E.member(id, memberId));
  },

  invitations: async (id: string): Promise<Invitation[]> =>
    (await api.get<ApiEnvelope<Invitation[]>>(E.invitations(id))).data.data,

  invite: async (
    id: string,
    values: InvitationInput,
  ): Promise<Invitation & { emailQueued: boolean }> =>
    (
      await api.post<ApiEnvelope<Invitation & { emailQueued: boolean }>>(
        E.invitations(id),
        values,
      )
    ).data.data,

  resendInvitation: async (
    id: string,
    invitationId: string,
  ): Promise<Invitation & { emailQueued: boolean }> =>
    (
      await api.post<ApiEnvelope<Invitation & { emailQueued: boolean }>>(
        `${E.invitation(id, invitationId)}/resend`,
      )
    ).data.data,

  cancelInvitation: async (id: string, invitationId: string): Promise<void> => {
    await api.delete(E.invitation(id, invitationId));
  },

  auditLogs: async (
    id: string,
    page = 1,
    limit = 20,
  ): Promise<{ items: AuditLogItem[]; meta?: PageMeta }> => {
    const response = await api.get<ApiEnvelope<AuditLogItem[]>>(
      E.auditLogs(id),
      { params: { page, limit } },
    );
    return { items: response.data.data, meta: response.data.meta };
  },
};
