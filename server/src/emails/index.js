const { UnrecoverableError } = require("bullmq");
const renderAuthCodeEmail = require("./templates/auth-code");

const templates = {
  "auth-code": renderAuthCodeEmail,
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
