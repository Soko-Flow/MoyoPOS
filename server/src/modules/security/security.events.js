const event = (level, outcome, fields = [], visible = false) =>
  Object.freeze({ level, outcome, fields, visible });

const INFO = "INFO";
const WARN = "WARN";
const CRITICAL = "CRITICAL";
const OK = "SUCCESS";
const FAIL = "FAILURE";

const EVENTS = Object.freeze({
  authn_login_success: event(INFO, OK, ["method", "mfa"], true),
  authn_login_successafterfail: event(INFO, OK, ["method", "failures"], true),
  authn_login_fail: event(WARN, FAIL, ["method", "reason"], true),
  authn_login_blocked: event(WARN, FAIL, ["method", "reason"]),
  authn_mfa_challenge: event(INFO, OK, ["method", "methods"]),
  authn_mfa_fail: event(WARN, FAIL, ["method"], true),
  authn_mfa_lock: event(CRITICAL, FAIL, [], true),
  authn_recovery_code_used: event(WARN, OK, ["remaining"], true),
  user_created: event(INFO, OK, ["method"]),
  user_email_verified: event(INFO, OK, [], true),
  authn_password_change: event(INFO, OK, ["revokedSessions"], true),
  authn_password_change_fail: event(CRITICAL, FAIL, [], true),
  authn_password_reset_request: event(INFO, OK, [], true),
  authn_password_reset: event(WARN, OK, ["revokedSessions"], true),
  authn_oauth_linked: event(WARN, OK, ["provider"], true),
  authn_oauth_unlinked: event(WARN, OK, ["provider"], true),
  authn_passkey_added: event(WARN, OK, ["name"], true),
  authn_passkey_removed: event(WARN, OK, ["name"], true),
  authn_mfa_enabled: event(WARN, OK, ["method"], true),
  authn_mfa_disabled: event(WARN, OK, ["method"], true),
  authn_recovery_codes_regenerated: event(WARN, OK, [], true),
  user_deleted: event(WARN, OK, ["by", "reason"]),
  user_suspended: event(WARN, OK, ["reason", "revokedSessions"], true),
  user_reactivated: event(WARN, OK, [], true),
  authn_mfa_reset: event(WARN, OK, ["reason"], true),
  authz_change: event(WARN, OK, ["from", "to"], true),
  authz_fail: event(CRITICAL, FAIL, ["path", "required"]),
  session_new_device: event(WARN, OK, ["deviceName", "platform"], true),
  session_logout: event(INFO, OK),
  session_revoked: event(INFO, OK, ["reason", "count"], true),
  authn_token_reuse: event(CRITICAL, FAIL, [], true),
  session_use_after_expire: event(WARN, FAIL, ["reason"]),
  reauth_success: event(INFO, OK, ["method"], true),
  reauth_fail: event(WARN, FAIL, ["method"], true),
  txn_auth_requested: event(INFO, OK, ["action"]),
  txn_auth_approved: event(INFO, OK, ["action", "method"], true),
  txn_auth_fail: event(WARN, FAIL, ["action", "method", "reason"], true),
  txn_auth_used: event(INFO, OK, ["action"]),
  txn_auth_tamper: event(CRITICAL, FAIL, ["action"]),
  admin_campaign_sent: event(WARN, OK, ["scheduled", "recipients"]),
  company_created: event(INFO, OK, ["businessType", "country"], true),
  company_member_joined: event(INFO, OK, ["role"], true),
  company_member_removed: event(WARN, OK, ["role", "accountDeleted"], true),
  admin_campaign_unscheduled: event(INFO, OK),
  admin_campaign_cancelled: event(WARN, OK, ["skipped"]),
  admin_announcement_sent: event(INFO, OK, ["audience"]),
  admin_plan_created: event(WARN, OK, ["key"]),
  admin_plan_updated: event(WARN, OK, ["key", "priceChanged"]),
  admin_plan_archived: event(WARN, OK, ["key"]),
  admin_plan_restored: event(INFO, OK, ["key"]),
  admin_plan_deleted: event(WARN, OK, ["key"]),
  admin_exchange_rate_updated: event(WARN, OK, ["country", "currency"]),
  excess_rate_limit_exceeded: event(WARN, FAIL, ["limiter", "path"]),
  payment_account_connected: event(WARN, OK, ["environment", "replaced"]),
  payment_account_disconnected: event(WARN, OK, ["environment"]),
  payment_refund_requested: event(WARN, OK, ["amount", "currency"]),
  payment_callback_rejected: event(CRITICAL, FAIL, ["reason"]),
  payment_status_conflict: event(CRITICAL, FAIL, ["from", "to"]),
  payment_amount_mismatch: event(CRITICAL, FAIL, ["kind"]),
  turnstile_fail: event(WARN, FAIL, ["path"]),
});

const VISIBLE_EVENTS = Object.keys(EVENTS).filter(
  (name) => EVENTS[name].visible,
);

module.exports = { EVENTS, VISIBLE_EVENTS };
