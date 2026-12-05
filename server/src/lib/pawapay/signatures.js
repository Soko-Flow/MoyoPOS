const crypto = require("node:crypto");

const LABEL = "sig-pp";
const ALGORITHM = "ecdsa-p256-sha256";
const TTL_SECONDS = 60;
const DIGESTS = Object.freeze({ "sha-512": "sha512", "sha-256": "sha256" });
const REQUIRED = Object.freeze(["@method", "@path", "content-digest"]);

const INPUT =
  /^([A-Za-z][\w-]*)=(\(((?:"[^"\s]+"(?: "[^"\s]+")*)?)\)((?:;[a-z]+=(?:"[^"]*"|\d+))*))$/;
const SIGNATURE = /^([A-Za-z][\w-]*)=:([A-Za-z0-9+/]+={0,2}):$/;
const DIGEST = /^([a-z0-9-]+)=:([A-Za-z0-9+/]+={0,2}):$/;

function contentDigest(body) {
  const hash = crypto.createHash("sha512").update(body).digest("base64");
  return `sha-512=:${hash}:`;
}

function digestMatches(header, body) {
  if (typeof header !== "string") return false;
  let matched = false;
  for (const item of header.split(",")) {
    const parts = DIGEST.exec(item.trim());
    if (!parts) return false;
    const algorithm = DIGESTS[parts[1]];
    if (!algorithm) continue;
    const expected = crypto.createHash(algorithm).update(body).digest();
    const given = Buffer.from(parts[2], "base64");
    if (
      given.length !== expected.length ||
      !crypto.timingSafeEqual(given, expected)
    )
      return false;
    matched = true;
  }
  return matched;
}

function componentValue(name, request) {
  if (name === "@method") return request.method.toUpperCase();
  if (name === "@authority") return request.authority?.toLowerCase();
  if (name === "@path") return request.path;
  if (name === "@query") return request.query || "?";
  if (name.startsWith("@")) return undefined;
  const value = request.headers[name];
  return typeof value === "string" ? value.trim() : undefined;
}

function signatureBase(components, request, params) {
  const lines = components.map((name) => {
    const value = componentValue(name, request);
    if (value === undefined)
      throw new Error(`Missing signature component ${name}`);
    return `"${name}": ${value}`;
  });
  lines.push(`"@signature-params": ${params}`);
  return lines.join("\n");
}

function signRequest({
  method,
  url,
  body,
  contentType,
  keyId,
  privateKey,
  now = Date.now(),
}) {
  const target = new URL(url);
  const created = Math.floor(now / 1000);
  const headers = {
    "signature-date": new Date(created * 1000).toISOString(),
  };
  const components = ["@method", "@authority", "@path"];
  if (target.search) components.push("@query");
  components.push("signature-date");
  if (body !== undefined) {
    headers["content-digest"] = contentDigest(body);
    headers["content-type"] = contentType;
    components.push("content-digest", "content-type");
  }

  const list = components.map((name) => `"${name}"`).join(" ");
  const params = `(${list});alg="${ALGORITHM}";keyid="${keyId}";created=${created};expires=${created + TTL_SECONDS}`;

  const base = signatureBase(
    components,
    {
      method,
      authority: target.host,
      path: target.pathname,
      query: target.search,
      headers,
    },
    params,
  );

  const signature = crypto.sign("sha256", Buffer.from(base, "utf8"), {
    key: privateKey,
    dsaEncoding: "der",
  });

  return {
    "Signature-Date": headers["signature-date"],
    ...(body !== undefined && { "Content-Digest": headers["content-digest"] }),
    "Signature-Input": `${LABEL}=${params}`,
    Signature: `${LABEL}=:${signature.toString("base64")}:`,
  };
}

function parseSignatureInput(header) {
  const parts = typeof header === "string" ? INPUT.exec(header.trim()) : null;
  if (!parts) return null;
  const [, label, params, list = "", rawParams] = parts;
  const fields = {};
  for (const [, key, quoted, number] of rawParams.matchAll(
    /;([a-z]+)=(?:"([^"]*)"|(\d+))/g,
  )) {
    if (Object.hasOwn(fields, key)) return null;
    fields[key] = quoted ?? Number(number);
  }
  const components = [...list.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  return { label, params, components, fields };
}

const fail = (reason, keyId) => ({ valid: false, reason, keyId });

async function verifySignature({
  method,
  authority,
  path,
  query = "",
  headers,
  body,
  publicKey,
  now = Date.now(),
  maxAgeSeconds = 300,
  clockSkewSeconds = 30,
}) {
  const input = parseSignatureInput(headers["signature-input"]);
  const signature =
    typeof headers.signature === "string"
      ? SIGNATURE.exec(headers.signature.trim())
      : null;
  if (!input || !signature || signature[1] !== input.label)
    return fail("malformed");

  const { alg, keyid, created, expires } = input.fields;
  if (
    alg !== ALGORITHM ||
    typeof keyid !== "string" ||
    !Number.isInteger(created)
  )
    return fail("malformed");
  if (
    REQUIRED.some((name) => !input.components.includes(name)) ||
    (query && !input.components.includes("@query"))
  )
    return fail("components");

  const seconds = Math.floor(now / 1000);
  if (
    created > seconds + clockSkewSeconds ||
    seconds - created > maxAgeSeconds ||
    (Number.isInteger(expires) && seconds > expires + clockSkewSeconds)
  )
    return fail("expired");

  if (!digestMatches(headers["content-digest"], body)) return fail("digest");

  let base;
  try {
    base = signatureBase(
      input.components,
      { method, authority, path, query, headers },
      input.params,
    );
  } catch {
    return fail("component");
  }

  const key = await publicKey(keyid);
  if (!key) return fail("unknown_key", keyid);

  let valid = false;
  try {
    valid = crypto.verify(
      "sha256",
      Buffer.from(base, "utf8"),
      { key, dsaEncoding: "der" },
      Buffer.from(signature[2], "base64"),
    );
  } catch {
    // A malformed key or signature is just an invalid signature (valid stays false).
  }

  return valid ? { valid: true, keyId: keyid } : fail("signature", keyid);
}

module.exports = {
  ALGORITHM,
  contentDigest,
  signatureBase,
  signRequest,
  parseSignatureInput,
  verifySignature,
};
