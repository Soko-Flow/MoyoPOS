const ACTIONS = Object.freeze({
  "company.created": "company",
  "company.updated": "company",
  "establishment.created": "establishment",
  "establishment.updated": "establishment",
  "member.invited": "invitation",
  "member.invitation_resent": "invitation",
  "member.invitation_cancelled": "invitation",
  "member.invitation_declined": "invitation",
  "member.joined": "member",
  "member.updated": "member",
  "member.removed": "member",
  "member.pin_changed": "member",
  "plan.created": "plan",
  "plan.updated": "plan",
  "plan.archived": "plan",
  "plan.restored": "plan",
  "plan.deleted": "plan",
});

module.exports = { ACTIONS };
