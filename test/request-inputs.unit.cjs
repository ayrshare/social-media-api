"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const got = require("got");

// Both builds use the same CommonJS got instance.
assert.equal(require("got/package.json").version.split(".")[0], "11");

// The early Node 18 test runner has no t.mock. Restore got even if a call fails.
const withMockedGot = async (fn) => {
  const methods = ["get", "post", "put", "delete"];
  const originals = methods.map((method) => got[method]);
  const calls = [];
  try {
    for (const method of methods) {
      got[method] = async (url, opts) => {
        calls.push({ method, url, opts });
        return { body: {} };
      };
    }
    await fn();
    return calls;
  } finally {
    methods.forEach((method, i) => {
      got[method] = originals[i];
    });
  }
};

for (const [label, load] of [
  ["CommonJS", () => require("../index.cjs")],
  ["ESM", async () => (await import("../index.js")).default]
]) {
  test(`${label}: history accepts frozen query parameters`, async () => {
    const SDK = await load();
    const params = Object.freeze({ platform: "instagram", lastDays: 7 });

    const [call] = await withMockedGot(() => new SDK("example").history(params));

    const url = new URL(call.url);
    assert.equal(url.pathname, "/api/history/instagram");
    assert.equal(url.searchParams.get("lastDays"), "7");
    assert.equal(url.searchParams.get("source"), "npm");
    assert.equal(Object.hasOwn(params, "source"), false);
  });

  test(`${label}: JSON bodies keep their custom serializer and receiver`, async () => {
    const SDK = await load();
    class Draft {
      #text = "example";
      localNote = "not part of the post";
      toJSON() {
        return { post: this.#text, platforms: ["instagram"] };
      }
    }
    const draft = new Draft();
    const [call] = await withMockedGot(() => new SDK("example").post(draft));
    const sent = call.opts.json;
    assert.deepEqual(JSON.parse(JSON.stringify(sent)), draft.toJSON());
    assert.equal(Object.hasOwn(draft, "source"), false);
  });

  test(`${label}: a frozen top-level array stays an array on the wire`, async () => {
    const SDK = await load();
    const data = Object.freeze([{ post: "example", platforms: ["instagram"] }]);
    const [call] = await withMockedGot(() => new SDK("example").post(data));

    assert.ok(Array.isArray(call.opts.json));
    assert.deepEqual(JSON.parse(JSON.stringify(call.opts.json)), data);
    assert.equal(Object.hasOwn(data, "source"), false);
  });

  test(`${label}: PUT and DELETE leave shared input untouched`, async () => {
    const SDK = await load();
    const api = new SDK("example");
    const data = Object.freeze({ id: "post-id" });

    const calls = await withMockedGot(async () => {
      await api.retryPost(data);
      await api.delete(data);
    });

    assert.deepEqual(calls.map((call) => call.method), ["put", "delete"]);
    for (const { opts } of calls) {
      assert.deepEqual(opts.json, { id: "post-id", source: "npm" });
    }
  });

  test(`${label}: only the outgoing body gets the SDK source`, async () => {
    const SDK = await load();
    const api = new SDK("example");
    const data = { platforms: ["instagram"], source: "dashboard" };

    const calls = await withMockedGot(async () => {
      await api.analyticsSocial(data);
      assert.equal(data.source, "dashboard");
      await api.analyticsSocial(Object.freeze(data));
    });

    assert.equal(calls.length, 2);
    for (const { opts } of calls) {
      assert.deepEqual(opts.json, { platforms: ["instagram"], source: "npm" });
    }
  });
}
