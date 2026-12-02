require("./helpers/setup");
process.env.R2_ACCOUNT_ID = "testaccount";
process.env.R2_ACCESS_KEY_ID = "testkey";
process.env.R2_SECRET_ACCESS_KEY = "testsecret";
process.env.R2_BUCKET = "test-bucket";

const { randomUUID } = require("node:crypto");
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const storage = require("../src/lib/storage");

describe("storage", () => {
  const companyId = randomUUID();

  it("creates a presigned upload URL under the company prefix", async () => {
    const up = await storage.createUploadUrl({
      companyId,
      purpose: "product-image",
      contentType: "image/jpeg",
    });

    assert.match(
      up.key,
      new RegExp(`^companies/${companyId}/product-image/[0-9a-f-]{36}\\.jpg$`),
    );
    const url = new URL(up.url);
    assert.ok(url.hostname.endsWith("r2.cloudflarestorage.com"));
    assert.ok(url.searchParams.get("X-Amz-Signature"));
    assert.equal(url.searchParams.get("X-Amz-Expires"), "300");
    assert.deepEqual(up.headers, { "Content-Type": "image/jpeg" });
  });

  it("rejects a file type that is not allowed for the purpose", async () => {
    await assert.rejects(
      storage.createUploadUrl({
        companyId,
        purpose: "product-image",
        contentType: "application/pdf",
      }),
      { code: "VALIDATION_ERROR" },
    );
  });

  it("signs a download URL for the company's own file", async () => {
    const key = `companies/${companyId}/product-image/${randomUUID()}.png`;
    const url = await storage.createDownloadUrl({
      companyId,
      key,
      filename: "a.png",
    });
    assert.ok(new URL(url).searchParams.get("X-Amz-Signature"));
  });

  it("treats another company's file as not found", async () => {
    const key = `companies/${randomUUID()}/product-image/${randomUUID()}.png`;
    await assert.rejects(storage.createDownloadUrl({ companyId, key }), {
      code: "NOT_FOUND",
    });
    await assert.rejects(storage.verifyUpload({ companyId, key }), {
      code: "NOT_FOUND",
    });
  });
});
