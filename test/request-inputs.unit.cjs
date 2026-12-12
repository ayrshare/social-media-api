"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const got = require("got");

// Both builds use the same CommonJS got instance.
assert.equal(require("got/package.json").version.split(".")[0], "11");

for (const [label, load] of [
  ["CommonJS", () => require("../index.cjs")],
  ["ESM", async () => (await import("../index.js")).default]
]) {
  test(`${label}: history accepts frozen query parameters`, async (t) => {
    const SDK = await load();
    const get = t.mock.method(got, "get", async () => ({ body: {} }));
    const params = Object.freeze({ platform: "instagram", lastDays: 7 });

    await new SDK("example").history(params);

    const url = new URL(get.mock.calls[0].arguments[0]);
    assert.equal(url.pathname, "/api/history/instagram");
    assert.equal(url.searchParams.get("lastDays"), "7");
    assert.equal(url.searchParams.get("source"), "npm");
    assert.equal(Object.hasOwn(params, "source"), false);
  });

  test(`${label}: JSON bodies keep their custom serializer and receiver`, async (t) => {
    const SDK = await load();
    const post = t.mock.method(got, "post", async () => ({ body: {} }));
    class Draft {
      #text = "example";
      localNote = "not part of the post";
      toJSON() {
        return { post: this.#text, platforms: ["instagram"] };
      }
    }
    const draft = new Draft();
    await new SDK("example").post(draft);
    const sent = post.mock.calls[0].arguments[1].json;
    assert.deepEqual(JSON.parse(JSON.stringify(sent)), draft.toJSON());
    assert.equal(Object.hasOwn(draft, "source"), false);
  });

  test(`${label}: PUT and DELETE leave shared input untouched`, async (t) => {
    const SDK = await load();
    const put = t.mock.method(got, "put", async () => ({ body: {} }));
    const del = t.mock.method(got, "delete", async () => ({ body: {} }));
    const api = new SDK("example");
    const data = Object.freeze({ id: "post-id" });

    await api.retryPost(data);
    await api.delete(data);

    for (const method of [put, del]) {
      assert.deepEqual(method.mock.calls[0].arguments[1].json, { id: "post-id", source: "npm" });
    }
  });

  test(`${label}: only the outgoing body gets the SDK source`, async (t) => {
    const SDK = await load();
    const post = t.mock.method(got, "post", async () => ({ body: {} }));
    const api = new SDK("example");
    const data = { platforms: ["instagram"], source: "dashboard" };

    await api.analyticsSocial(data);

    assert.equal(data.source, "dashboard");
    const sent = post.mock.calls[0].arguments[1].json;
    assert.deepEqual(sent, { platforms: ["instagram"], source: "npm" });
    await api.analyticsSocial(Object.freeze(data));
    assert.deepEqual(post.mock.calls[1].arguments[1].json, sent);
  });
}
