const { z } = require("zod");
const {
  emptyToUndefined,
  text,
  email,
  phone,
  password,
  pin,
  uuid,
  pagination,
} = require("../../../utils/validators");
const { COMPANY_ROLES } = require("./company.roles");

const role = z.enum(Object.values(COMPANY_ROLES));
const establishmentIds = z.array(uuid).max(100);

const token = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_-]{43}$/, "Invalid invitation");

const companyParams = z.object({ companyId: uuid });

exports.listMembers = z.object({ params: companyParams });

exports.member = z.object({
  params: companyParams.extend({ memberId: uuid }),
});

exports.updateMember = exports.member.extend({
  body: z
    .object({
      role: role.optional(),
      allEstablishments: z.boolean().optional(),
      establishmentIds: establishmentIds.optional(),
    })
    .strict()
    .refine((b) => Object.values(b).some((v) => v !== undefined), {
      message: "Send at least one field to change",
    })
    .refine((b) => !(b.allEstablishments && b.establishmentIds?.length), {
      path: ["establishmentIds"],
      message: "Leave the locations empty when the member works at all of them",
    }),
});

exports.listInvitations = z.object({ params: companyParams });

exports.invitation = z.object({
  params: companyParams.extend({ invitationId: uuid }),
});

exports.createInvitation = z.object({
  params: companyParams,
  body: z
    .object({
      email,
      role,
      allEstablishments: z.boolean().default(false),
      establishmentIds: establishmentIds.default([]),
    })
    .strict()
    .superRefine((b, ctx) => {
      if (b.allEstablishments && b.establishmentIds.length) {
        ctx.addIssue({
          code: "custom",
          path: ["establishmentIds"],
          message:
            "Leave the locations empty when the member works at all of them",
        });
      }
      if (!b.allEstablishments && !b.establishmentIds.length) {
        ctx.addIssue({
          code: "custom",
          path: ["establishmentIds"],
          message: "Choose at least one location, or all of them",
        });
      }
    }),
});

// The signed-in member's own membership.
exports.myMembership = z.object({ params: companyParams });

exports.updateMyMembership = z.object({
  params: companyParams,
  body: z
    .object({
      phone: z.preprocess((v) => (v === "" ? null : v), phone.nullable()),
    })
    .strict(),
});

exports.setMyPin = z.object({
  params: companyParams,
  body: z.object({ pin }).strict(),
});

exports.myActivity = z.object({
  params: companyParams,
  query: z.object(pagination),
});

exports.lookupInvitation = z.object({
  body: z.object({ token }).strict(),
});

exports.declineInvitation = z.object({
  body: z.object({ token }).strict(),
});

exports.acceptInvitation = z.object({
  body: z
    .object({
      token,
      name: text(100),
      phone: emptyToUndefined(phone.optional()),
      password,
      pin: pin.optional(),
    })
    .strict(),
});

exports.joinInvitation = z.object({
  body: z
    .object({
      token,
      phone: emptyToUndefined(phone.optional()),
      pin: pin.optional(),
    })
    .strict(),
});
exports.joinInvitation = z.object({
  body: z
    .object({
      token,
      phone: emptyToUndefined(phone.optional()),
      pin,
    })
    .strict(),
});
