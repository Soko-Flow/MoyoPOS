const { randomUUID } = require("node:crypto");
const {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
} = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const env = require("../config/env");
const { AppError, ValidationError, NotFoundError } = require("../errors");
const { PURPOSES } = require("../modules/files/file.rules");

const URL_TTL_SECONDS = 5 * 60;

let client = null;

const isConfigured = () =>
  Boolean(
    env.R2_ACCOUNT_ID &&
    env.R2_ACCESS_KEY_ID &&
    env.R2_SECRET_ACCESS_KEY &&
    env.R2_BUCKET,
  );

const statusOf = (err) => err?.$metadata?.httpStatusCode;

function getClient() {
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET } =
    env;
  if (
    !R2_ACCOUNT_ID ||
    !R2_ACCESS_KEY_ID ||
    !R2_SECRET_ACCESS_KEY ||
    !R2_BUCKET
  ) {
    throw new AppError("File storage is unavailable", {
      statusCode: 503,
      code: "STORAGE_UNAVAILABLE",
    });
  }
  if (!client) {
    client = new S3Client({
      region: "auto",
      endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: R2_ACCESS_KEY_ID,
        secretAccessKey: R2_SECRET_ACCESS_KEY,
      },
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    });
  }
  return client;
}

const companyPrefix = (companyId) => `companies/${companyId}/`;

function assertOwnedKey(key, companyId) {
  if (
    typeof key !== "string" ||
    key.includes("..") ||
    !key.startsWith(companyPrefix(companyId))
  ) {
    throw new NotFoundError("File not found");
  }
}

async function createUploadUrl({ companyId, purpose, contentType }) {
  const rule = PURPOSES[purpose];
  const ext = rule?.types[contentType];
  if (!rule || !ext) {
    throw new ValidationError("File type not allowed", [
      {
        path: "contentType",
        message: "File type not allowed for this purpose",
      },
    ]);
  }

  const key = `${companyPrefix(companyId)}${purpose}/${randomUUID()}.${ext}`;
  const url = await getSignedUrl(
    getClient(),
    new PutObjectCommand({
      Bucket: env.R2_BUCKET,
      Key: key,
      ContentType: contentType,
    }),
    { expiresIn: URL_TTL_SECONDS },
  );

  return {
    key,
    url,
    method: "PUT",
    headers: { "Content-Type": contentType },
    expiresIn: URL_TTL_SECONDS,
    maxBytes: rule.maxBytes,
  };
}

async function verifyUpload({ companyId, key }) {
  assertOwnedKey(key, companyId);
  const purpose = key.split("/")[2];
  const rule = PURPOSES[purpose];
  if (!rule) throw new NotFoundError("File not found");

  let head;
  try {
    head = await getClient().send(
      new HeadObjectCommand({ Bucket: env.R2_BUCKET, Key: key }),
    );
  } catch (err) {
    if (err.name === "NotFound" || err.$metadata?.httpStatusCode === 404) {
      throw new ValidationError("Upload not found. Upload the file first.");
    }
    throw err;
  }

  const size = head.ContentLength ?? 0;
  const contentType = head.ContentType;

  if (size > rule.maxBytes || !rule.types[contentType]) {
    await deleteObject(key);
    throw new ValidationError(
      "Uploaded file is too large or has the wrong type",
    );
  }
  return { key, size, contentType };
}

async function createDownloadUrl({ companyId, key, filename }) {
  assertOwnedKey(key, companyId);
  const safeName = filename?.replace(/[^\w. -]/g, "_").slice(0, 100);
  return await getSignedUrl(
    getClient(),
    new GetObjectCommand({
      Bucket: env.R2_BUCKET,
      Key: key,
      ...(safeName && {
        ResponseContentDisposition: `attachment; filename="${safeName}"`,
      }),
    }),
    { expiresIn: URL_TTL_SECONDS },
  );
}

/**
 * Writes an object. With `ifAbsent`, an existing object is kept (conditional
 * write, `If-None-Match: *`) and the result is `{ key, created: false }`.
 */
async function putObject({ key, body, contentType, ifAbsent = false }) {
  try {
    await getClient().send(
      new PutObjectCommand({
        Bucket: env.R2_BUCKET,
        Key: key,
        Body: body,
        ContentType: contentType,
        ...(ifAbsent && { IfNoneMatch: "*" }),
      }),
    );
  } catch (err) {
    if (
      ifAbsent &&
      (statusOf(err) === 412 || err.name === "PreconditionFailed")
    )
      return { key, created: false };
    throw err;
  }
  return { key, created: true };
}

/** An object's bytes, or null when there's none. */
async function getObject(key) {
  try {
    const res = await getClient().send(
      new GetObjectCommand({ Bucket: env.R2_BUCKET, Key: key }),
    );
    return Buffer.from(await res.Body.transformToByteArray());
  } catch (err) {
    if (err.name === "NoSuchKey" || statusOf(err) === 404) return null;
    throw err;
  }
}

async function deleteObject(key) {
  await getClient().send(
    new DeleteObjectCommand({ Bucket: env.R2_BUCKET, Key: key }),
  );
}

module.exports = {
  isConfigured,
  createUploadUrl,
  verifyUpload,
  createDownloadUrl,
  putObject,
  getObject,
  deleteObject,
};
