import { turnstileHeaders } from "./auth";
import { api } from "./client";
import { ENDPOINTS } from "./constants";
import { ApiError } from "./errors";
import type {
  ApiEnvelope,
  BillingCycle,
  CheckoutInput,
  PageMeta,
  PaymentOptions,
  Plan,
  ProviderPrediction,
  Subscription,
  SubscriptionInvoice,
  SubscriptionPayment,
  SubscriptionQuote,
  UpgradeInput,
} from "./types";

const S = ENDPOINTS.subscription;

// Paying needs a Turnstile token (action "payment"), fetched per attempt:
// tokens are single use.
const paymentHeaders = async (key: string) => ({
  headers: {
    "Idempotency-Key": key,
    ...(await turnstileHeaders("payment")),
  },
});

export const plansApi = {
  list: async (): Promise<Plan[]> =>
    (await api.get<ApiEnvelope<Plan[]>>(ENDPOINTS.plans.list)).data.data,
};

export const subscriptionsApi = {
  get: async (id: string): Promise<Subscription | null> =>
    (await api.get<ApiEnvelope<Subscription | null>>(S.item(id))).data.data,

  /** Onboarding: the first plan of a business created without one. */
  start: async (id: string, planKey: string): Promise<Subscription> =>
    (await api.post<ApiEnvelope<Subscription>>(S.item(id), { planKey })).data
      .data,

  quote: async (
    id: string,
    params: {
      kind: "PERIOD" | "UPGRADE";
      planKey?: string;
      billingCycle?: BillingCycle;
    },
  ): Promise<SubscriptionQuote> =>
    (await api.get<ApiEnvelope<SubscriptionQuote>>(S.quote(id), { params }))
      .data.data,

  paymentOptions: async (id: string): Promise<PaymentOptions> =>
    (await api.get<ApiEnvelope<PaymentOptions>>(S.paymentOptions(id))).data
      .data,

  predictProvider: async (
    id: string,
    phoneNumber: string,
  ): Promise<ProviderPrediction> =>
    (
      await api.post<ApiEnvelope<ProviderPrediction>>(S.predictProvider(id), {
        phoneNumber,
      })
    ).data.data,

  checkout: async (
    id: string,
    input: CheckoutInput,
    key: string,
  ): Promise<SubscriptionPayment> =>
    (
      await api.post<ApiEnvelope<SubscriptionPayment>>(
        S.checkout(id),
        input,
        await paymentHeaders(key),
      )
    ).data.data,

  upgrade: async (
    id: string,
    input: UpgradeInput,
    key: string,
  ): Promise<SubscriptionPayment> =>
    (
      await api.post<ApiEnvelope<SubscriptionPayment>>(
        S.upgrade(id),
        input,
        await paymentHeaders(key),
      )
    ).data.data,

  changePlan: async (id: string, planKey: string): Promise<Subscription> =>
    (await api.put<ApiEnvelope<Subscription>>(S.plan(id), { planKey })).data
      .data,

  cancelScheduledChange: async (id: string): Promise<Subscription> =>
    (await api.delete<ApiEnvelope<Subscription>>(S.scheduledChange(id))).data
      .data,

  cancel: async (id: string): Promise<Subscription> =>
    (await api.post<ApiEnvelope<Subscription>>(S.cancel(id))).data.data,

  resume: async (id: string): Promise<Subscription> =>
    (await api.post<ApiEnvelope<Subscription>>(S.resume(id))).data.data,

  invoices: async (
    id: string,
    page = 1,
    limit = 10,
  ): Promise<{ items: SubscriptionInvoice[]; meta?: PageMeta }> => {
    const response = await api.get<ApiEnvelope<SubscriptionInvoice[]>>(
      S.invoices(id),
      { params: { page, limit } },
    );
    return { items: response.data.data, meta: response.data.meta };
  },

  invoice: async (
    id: string,
    invoiceId: string,
  ): Promise<SubscriptionInvoice> =>
    (await api.get<ApiEnvelope<SubscriptionInvoice>>(S.invoice(id, invoiceId)))
      .data.data,

  checkInvoice: async (
    id: string,
    invoiceId: string,
  ): Promise<SubscriptionInvoice> =>
    (
      await api.post<ApiEnvelope<SubscriptionInvoice>>(
        S.invoiceCheck(id, invoiceId),
      )
    ).data.data,

  downloadDocument: (
    id: string,
    invoiceId: string,
    which: "invoice" | "receipt",
  ): Promise<void> =>
    downloadPdf(
      S.invoiceDocument(id, invoiceId, which),
      `${which === "invoice" ? "Invoice" : "Receipt"}-${invoiceId.slice(0, 8)}.pdf`,
    ),
};

function filenameFrom(header: unknown): string | null {
  if (typeof header !== "string") return null;
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (encoded) {
    try {
      return decodeURIComponent(encoded[1]);
    } catch {}
  }
  return /filename="?([^";]+)"?/i.exec(header)?.[1] ?? null;
}

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

async function errorFromBlob(status: number, data: unknown): Promise<ApiError> {
  try {
    const text = data instanceof Blob ? await data.text() : "";
    const body = JSON.parse(text) as {
      error?: {
        code?: string;
        message?: string;
        requestId?: string;
        details?: unknown;
      };
    };
    if (body.error?.code)
      return new ApiError({
        status,
        code: body.error.code,
        message: body.error.message ?? "Request failed.",
        requestId: body.error.requestId,
        details: body.error.details,
      });
  } catch {}
  return new ApiError({
    status,
    code: "DOWNLOAD_FAILED",
    message: "The download failed.",
  });
}

async function downloadPdf(url: string, fallbackName: string): Promise<void> {
  const response = await api.get<Blob>(url, {
    responseType: "blob",
    validateStatus: () => true,
  });
  if (response.status < 200 || response.status >= 300)
    throw await errorFromBlob(response.status, response.data);
  saveBlob(
    response.data,
    filenameFrom(response.headers["content-disposition"]) ?? fallbackName,
  );
}
