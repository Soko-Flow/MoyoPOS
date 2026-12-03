const { UnrecoverableError } = require("bullmq");
const renderAuthCodeEmail = require("./templates/auth-code");
const renderNewDeviceEmail = require("./templates/new-device");
const renderPasswordChangedEmail = require("./templates/password-changed");

const templates = {
  "auth-code": renderAuthCodeEmail,
  "new-device": renderNewDeviceEmail,
  "password-changed": renderPasswordChangedEmail,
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
