const ACTIONS = Object.freeze({
  "company.created": "company",
  "company.updated": "company",
  "establishment.created": "establishment",
  "establishment.updated": "establishment",
  "member.invited": "invitation",
  "member.invitation_resent": "invitation",
  "member.invitation_cancelled": "invitation",
  "member.joined": "member",
  "member.updated": "member",
  "member.removed": "member",
  "member.pin_changed": "member",
});

module.exports = { ACTIONS };
