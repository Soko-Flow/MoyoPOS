const { randomUUID } = require("node:crypto");
const logger = require("../src/lib/logger");
const storage = require("../src/lib/storage");

async function main() {
  const companyId = randomUUID();
  const bytes = Buffer.from("not a real image, just test bytes");

  const upload = await storage.createUploadUrl({
    companyId,
    purpose: "product-image",
    contentType: "image/png",
  });
  const put = await fetch(upload.url, {
    method: "PUT",
    headers: upload.headers,
    body: bytes,
  });
  logger.info({ status: put.status }, "Upload (expect 200)");

  const info = await storage.verifyUpload({ companyId, key: upload.key });
  logger.info(info, "Verified");

  const url = await storage.createDownloadUrl({ companyId, key: upload.key });
  const get = await fetch(url);
  const size = (await get.arrayBuffer()).byteLength;
  logger.info({ status: get.status, size }, "Download (expect 200)");

  await storage.deleteObject(upload.key);
  logger.info("Cleaned up");
}

main().catch((err) => {
  logger.error({ err }, "R2 smoke test failed");
  process.exitCode = 1;
});
