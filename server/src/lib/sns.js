const { createVerify } = require("node:crypto");

const FIELDS = {
  Notification: [
    "Message",
    "MessageId",
    "Subject",
    "Timestamp",
    "TopicArn",
    "Type",
  ],
  SubscriptionConfirmation: [
    "Message",
    "MessageId",
    "SubscribeURL",
    "Timestamp",
    "Token",
    "TopicArn",
    "Type",
  ],
  UnsubscribeConfirmation: [
    "Message",
    "MessageId",
    "SubscribeURL",
    "Timestamp",
    "Token",
    "TopicArn",
    "Type",
  ],
};
const ALGORITHMS = { 1: "RSA-SHA1", 2: "RSA-SHA256" };
const SNS_HOST = /^sns\.[a-z0-9-]+\.amazonaws\.com(\.cn)?$/;
const CERT_PATH = /^\/SimpleNotificationService-[0-9a-f]+\.pem$/;
const MAX_CERT_BYTES = 16 * 1024;
const MAX_CACHED = 20;
const MAX_DOWNLOADS = 4;

const certificates = new Map();
const downloads = new Map();

function awsUrl(raw, { certificate = false } = {}) {
  try {
    const url = new URL(raw);
    if (
      url.protocol !== "https:" ||
      url.port !== "" ||
      url.username ||
      url.password ||
      !SNS_HOST.test(url.hostname)
    )
      return null;
    if (certificate && !CERT_PATH.test(url.pathname)) return null;
    return url;
  } catch {
    return null;
  }
}

function stringToSign(message) {
  const fields = FIELDS[message?.Type];
  if (!fields) return null;
  let out = "";
  for (const field of fields) {
    const value = message[field];
    if (value === undefined || value === null) {
      if (field === "Subject") continue;
      return null;
    }
    if (typeof value !== "string") return null;
    out += `${field}\n${value}\n`;
  }
  return out;
}

async function downloadCertificate(url) {
  const res = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok)
    throw new Error(`SNS certificate download failed (${res.status})`);
  const pem = await res.text();
  if (
    pem.length > MAX_CERT_BYTES ||
    !pem.includes("-----BEGIN CERTIFICATE-----")
  )
    throw new Error("SNS certificate is not a PEM certificate");
  if (certificates.size >= MAX_CACHED)
    certificates.delete(certificates.keys().next().value);
  certificates.set(url.href, pem);
  return pem;
}

const sns = {
  stringToSign,

  async fetchCertificate(url) {
    const cached = certificates.get(url.href);
    if (cached) return cached;
    const running = downloads.get(url.href);
    if (running) return await running;
    if (downloads.size >= MAX_DOWNLOADS)
      throw new Error("Too many SNS certificate downloads");
    const download = downloadCertificate(url).finally(() =>
      downloads.delete(url.href),
    );
    downloads.set(url.href, download);
    return await download;
  },

  async verifyMessage(message) {
    const algorithm = ALGORITHMS[message?.SignatureVersion];
    const text = algorithm ? stringToSign(message) : null;
    const certUrl = text
      ? awsUrl(message.SigningCertURL, { certificate: true })
      : null;
    if (!certUrl || typeof message.Signature !== "string") return false;
    const pem = await sns.fetchCertificate(certUrl);
    return createVerify(algorithm)
      .update(text, "utf8")
      .verify(pem, message.Signature, "base64");
  },

  async confirmSubscription(subscribeUrl) {
    const url = awsUrl(subscribeUrl);
    if (!url) throw new Error("Unexpected SNS SubscribeURL");
    const res = await fetch(url, {
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok)
      throw new Error(`SNS subscription confirmation failed (${res.status})`);
  },
};

module.exports = sns;
