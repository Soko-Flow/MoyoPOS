const { z } = require("zod");
const {
  uuid,
  idParams,
  optionalText,
  pagination,
  search,
  sortQuery,
  dateRange,
  refineDateRange,
} = require("../../utils/validators");
const { SYSTEM_ROLES } = require("./admin.roles");

const reason = optionalText(200);
const approvalId = uuid.optional();
const body = (shape) => z.object(shape).strict().default({});

exports.listUsers = z.object({
  query: z.object({
    ...pagination,
    search,
    status: z.enum(["PENDING_EMAIL", "ACTIVE", "SUSPENDED"]).optional(),
    role: z.enum(SYSTEM_ROLES).optional(),
    sort: sortQuery(["createdAt", "email", "name"]),
  }),
});

exports.userParams = idParams;

exports.userEvents = idParams.extend({ query: z.object(pagination) });

exports.events = z.object({
  query: refineDateRange(
    z.object({
      ...pagination,
      ...dateRange,
      userId: uuid.optional(),
      actorUserId: uuid.optional(),
      event: z
        .string()
        .regex(/^[a-z_]{3,60}$/, "Invalid event name")
        .optional(),
      level: z.enum(["INFO", "WARN", "CRITICAL"]).optional(),
      outcome: z.enum(["SUCCESS", "FAILURE"]).optional(),
    }),
  ),
});

exports.suspend = idParams.extend({ body: body({ reason }) });

exports.withApproval = idParams.extend({ body: body({ reason, approvalId }) });

exports.setRole = idParams.extend({
  body: z
    .object({ role: z.enum(SYSTEM_ROLES).nullable(), approvalId })
    .strict(),
});
