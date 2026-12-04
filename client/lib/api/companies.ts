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
  PageMeta,
} from "./types";
import type { CreateBusinessValues } from "@/lib/business";

const E = ENDPOINTS.companies;

export const companiesApi = {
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
