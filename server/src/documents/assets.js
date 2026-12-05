const fs = require("node:fs");
const path = require("node:path");
const logger = require("../lib/logger").child({ module: "documents" });
const { LOGO_URL } = require("../emails/layout");

const FONT_DIR = path.join(__dirname, "..", "..", "assets", "fonts");
const FONT_FILES = Object.freeze({
  regular: "Geist-Regular.ttf",
  medium: "Geist-Medium.ttf",
  semibold: "Geist-SemiBold.ttf",
});

const LOGO_TIMEOUT_MS = 5000;
const LOGO_MAX_BYTES = 1_000_000;
const LOGO_RETRY_MS = 10 * 60 * 1000;
const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

let fonts;
let logo = null;
let logoFailedAt = 0;
let logoLoading = null;

/** Geist, read once per process. */
function loadFonts() {
  fonts ??= Object.fromEntries(
    Object.entries(FONT_FILES).map(([weight, file]) => [
      weight,
      fs.readFileSync(path.join(FONT_DIR, file)),
    ]),
  );
  return fonts;
}

const isImage = (buf) =>
  buf.subarray(0, 8).equals(PNG_SIGNATURE) ||
  (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff);

async function fetchLogo() {
  try {
    const res = await fetch(LOGO_URL, {
      signal: AbortSignal.timeout(LOGO_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > LOGO_MAX_BYTES || !isImage(buf))
      throw new Error("The logo isn't a PNG or JPEG image under 1 MB");
    logo = buf;
    return logo;
  } catch (err) {
    logoFailedAt = Date.now();
    logger.warn({ err }, "Could not load the logo; documents go without it");
    return null;
  }
}

/**
 * The logo for PDFs (PDFKit needs the bytes, not a URL). Kept in memory once
 * loaded; after a failure documents go without it and it's retried 10 minutes
 * later.
 */
async function loadLogo() {
  if (logo) return logo;
  if (Date.now() - logoFailedAt < LOGO_RETRY_MS) return null;
  logoLoading ??= fetchLogo().finally(() => {
    logoLoading = null;
  });
  return await logoLoading;
}

/** For tests. */
function resetLogo() {
  logo = null;
  logoFailedAt = 0;
  logoLoading = null;
}

module.exports = { loadFonts, loadLogo, resetLogo };
