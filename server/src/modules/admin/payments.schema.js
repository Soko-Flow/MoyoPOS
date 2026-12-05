const { z } = require("zod");
const {
  uuid,
  pagination,
  dateRange,
  refineDateRange,
} = require("../../utils/validators");
const states = require("../payments/config/payments.status");

module.exports = {
  list: z.object({
    query: refineDateRange(
      z.object({
        ...pagination,
        ...dateRange,
        status: z.enum(states.ALL).optional(),
        kind: z.enum(states.KINDS).optional(),
        account: z.enum(["PLATFORM", "COMPANY"]).optional(),
        companyId: uuid.optional(),
      }),
    ),
  }),
  params: z.object({ params: z.object({ id: uuid }) }),
  ledger: z.object({ query: refineDateRange(z.object(dateRange)) }),
};
