const { UnrecoverableError } = require("bullmq");
const renderAuthCodeEmail = require("./templates/auth-code");
const renderNewDeviceEmail = require("./templates/new-device");
const renderPasswordChangedEmail = require("./templates/password-changed");
const renderPasskeyChangedEmail = require("./templates/passkey-changed");
const renderMfaChangedEmail = require("./templates/mfa-changed");
const renderAccountDeletedEmail = require("./templates/account-deleted");
const renderCompanyInvitationEmail = require("./templates/company-invitation");
const renderSubscriptionNoticeEmail = require("./templates/subscription-notice");
const renderBillingDocumentEmail = require("./templates/billing-document");

const templates = {
  "account-deleted": renderAccountDeletedEmail,
  "auth-code": renderAuthCodeEmail,
  "billing-document": renderBillingDocumentEmail,
  "company-invitation": renderCompanyInvitationEmail,
  "new-device": renderNewDeviceEmail,
  "password-changed": renderPasswordChangedEmail,
  "passkey-changed": renderPasskeyChangedEmail,
  "mfa-changed": renderMfaChangedEmail,
  "subscription-notice": renderSubscriptionNoticeEmail,
};

function renderEmail(payload) {
  const render = templates[payload.template];

  if (!render) {
    throw new UnrecoverableError(
      `Unknown email template "${payload.template}"`,
    );
  }

  return render(payload);
}

module.exports = { renderEmail };
