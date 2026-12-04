require("./helpers/setup");
process.env.GEOCODER_URL = "https://geocoder.test";
process.env.GEOCODER_USER_AGENT = "Moyo-test/1.0";

const { describe, it, mock, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

const geocoder = require("../src/lib/geocoder");

const answer = (body, status = 200) =>
  Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  );

describe("geocoder", () => {
  let fetchMock;
  beforeEach(() => {
    fetchMock?.mock.restore();
  });

  it("finds the street address first", async () => {
    fetchMock = mock.method(globalThis, "fetch", () =>
      answer([{ lat: "-1.6792", lon: "29.2228" }]),
    );

    const found = await geocoder.geocode({
      address: "Avenue du Lac 12",
      city: "Goma",
      country: "CD",
    });

    assert.deepEqual(found, {
      latitude: -1.6792,
      longitude: 29.2228,
      precision: "ADDRESS",
    });
    const [url, init] = fetchMock.mock.calls[0].arguments;
    assert.equal(url.origin, "https://geocoder.test");
    assert.equal(url.pathname, "/search");
    assert.equal(url.searchParams.get("street"), "Avenue du Lac 12");
    assert.equal(url.searchParams.get("city"), "Goma");
    assert.equal(url.searchParams.get("countrycodes"), "cd");
    assert.equal(url.searchParams.get("limit"), "1");
    assert.equal(init.headers["User-Agent"], "Moyo-test/1.0");
  });

  it("falls back to the city centre", async () => {
    fetchMock = mock.method(globalThis, "fetch", (url) =>
      url.searchParams.has("street")
        ? answer([])
        : answer([{ lat: "-1.5", lon: "29.1" }]),
    );

    const found = await geocoder.geocode({
      address: "Quartier Himbi, près du marché",
      city: "Goma",
      country: "CD",
    });

    assert.deepEqual(found, {
      latitude: -1.5,
      longitude: 29.1,
      precision: "CITY",
    });
    assert.equal(fetchMock.mock.callCount(), 2);
  });

  it("returns null when nothing is found or the service fails", async () => {
    fetchMock = mock.method(globalThis, "fetch", () => answer([]));
    assert.equal(
      await geocoder.geocode({ city: "Nowhere", country: "CD" }),
      null,
    );

    fetchMock.mock.restore();
    fetchMock = mock.method(globalThis, "fetch", () => answer({}, 503));
    assert.equal(
      await geocoder.geocode({ city: "Bukavu", country: "CD" }),
      null,
    );
  });

  it("needs a city and a country", async () => {
    fetchMock = mock.method(globalThis, "fetch", () => answer([]));
    assert.equal(
      await geocoder.geocode({ address: "Rue 1", country: "CD" }),
      null,
    );
    assert.equal(await geocoder.geocode({ city: "Goma" }), null);
    assert.equal(fetchMock.mock.callCount(), 0);
  });
});
