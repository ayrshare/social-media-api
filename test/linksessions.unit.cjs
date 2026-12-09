"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const got = require("got");
const SocialMediaAPICjs = require("../index.cjs");

const BASE = "https://api.ayrshare.com/api/profiles/link-sessions";
const SESSION_ID = "c7a2434e72e91bde27579efde0fd6dd0b74ceee29a471fd368407f273708c2e8";
const OAUTH2_ID_HEADER = "X-Twitter-OAuth2-Client-Id";
const OAUTH2_SECRET_HEADER = "X-Twitter-OAuth2-Client-Secret";
const OAUTH1_KEY_HEADER = "X-Twitter-OAuth1-Api-Key";
const OAUTH1_SECRET_HEADER = "X-Twitter-OAuth1-Api-Secret";

// The mocks replace got's methods on the object `require("got")` returns. That
// reaches the ESM build too only because got 11 is a CommonJS package. Stop
// here, before any request could reach the real API, if that ever changes.
assert.equal(
  require("got/package.json").version.split(".")[0],
  "11",
  "got is no longer v11: check that withMockedGot still intercepts the ESM build"
);

const loadCjs = async () => SocialMediaAPICjs;
const loadEsm = async () => (await import("../index.js")).default;

// Replace got's post, get and delete for the duration of `fn`, recording each
// call with its method.
const withMockedGot = async (fn) => {
  const methods = ["post", "get", "delete"];
  const originals = methods.map((m) => got[m]);
  const calls = [];
  for (const method of methods) {
    got[method] = (url, opts) => {
      calls.push({ method, url, opts });
      return Promise.resolve({ body: { status: "success" } });
    };
  }
  try {
    await fn();
  } finally {
    methods.forEach((m, i) => {
      got[m] = originals[i];
    });
  }
  return calls;
};

const noXHeaders = (headers) => {
  for (const name of Object.keys(headers)) {
    assert.ok(!name.startsWith("X-Twitter-"), `unexpected ${name}`);
  }
};

const BAD_SESSION_IDS = [
  undefined,
  null,
  42,
  "",
  SESSION_ID.slice(1),
  `${SESSION_ID}0`,
  SESSION_ID.toUpperCase(),
  `../${SESSION_ID.slice(3)}`,
  `${SESSION_ID.slice(1)}/`,
  `${SESSION_ID.slice(1)}?`
];

const runSuite = (label, loadSDK) => {
  test(`${label}: createLinkSession posts the body with the instance's Profile-Key`, async () => {
    const SDK = await loadSDK();
    const s = new SDK("API_KEY").setProfileKey("PK_INSTANCE");
    const calls = await withMockedGot(async () => {
      await s.createLinkSession({ expiresIn: 60, allowedSocial: ["twitter"] });
    });
    assert.equal(calls.length, 1);
    const { method, url, opts } = calls[0];
    assert.equal(method, "post");
    assert.equal(url, BASE);
    assert.equal(opts.headers["Profile-Key"], "PK_INSTANCE");
    assert.equal(opts.headers["Authorization"], "Bearer API_KEY");
    assert.deepEqual(opts.json, { expiresIn: 60, allowedSocial: ["twitter"], source: "npm" });
  });

  test(`${label}: createLinkSession with no argument sends an empty body`, async () => {
    const SDK = await loadSDK();
    const s = new SDK("API_KEY").setProfileKey("PK_INSTANCE");
    const calls = await withMockedGot(async () => {
      await s.createLinkSession();
      await s.createLinkSession(null);
    });
    assert.equal(calls.length, 2);
    for (const { opts } of calls) assert.deepEqual(opts.json, { source: "npm" });
  });

  test(`${label}: a profileKey argument is the header for that call only, never the body`, async () => {
    const SDK = await loadSDK();
    const s = new SDK("API_KEY").setProfileKey("PK_INSTANCE");
    const data = { profileKey: " PK_CALL\n", expiresIn: 30 };
    const calls = await withMockedGot(async () => {
      await s.createLinkSession(data);
      await s.createLinkSession({ expiresIn: 30 });
    });
    assert.equal(calls[0].opts.headers["Profile-Key"], "PK_CALL");
    assert.equal("profileKey" in calls[0].opts.json, false);
    // The instance's key is unchanged for the next call.
    assert.equal(calls[1].opts.headers["Profile-Key"], "PK_INSTANCE");
    // The caller's object is not changed.
    assert.deepEqual(data, { profileKey: " PK_CALL\n", expiresIn: 30 });
  });

  test(`${label}: createLinkSession rejects before any request when there is no Profile-Key`, async () => {
    const SDK = await loadSDK();
    const s = new SDK("API_KEY");
    const calls = await withMockedGot(async () => {
      await assert.rejects(() => s.createLinkSession({ expiresIn: 30 }), {
        name: "TypeError",
        message: "createLinkSession: a Profile-Key is required: pass profileKey or call setProfileKey first"
      });
    });
    assert.equal(calls.length, 0);
  });

  test(`${label}: createLinkSession rejects a blank instance Profile-Key`, async () => {
    const SDK = await loadSDK();
    const s = new SDK("API_KEY").setProfileKey("   ");
    const calls = await withMockedGot(async () => {
      await assert.rejects(() => s.createLinkSession({ expiresIn: 30 }), {
        name: "TypeError",
        message: /^createLinkSession: a Profile-Key is required/
      });
    });
    assert.equal(calls.length, 0);
  });

  test(`${label}: getLinkSession and revokeLinkSession need only the API key`, async () => {
    const SDK = await loadSDK();
    const s = new SDK("API_KEY");
    const calls = await withMockedGot(async () => {
      await s.getLinkSession({ sessionId: SESSION_ID });
      await s.revokeLinkSession({ sessionId: SESSION_ID });
    });
    assert.deepEqual(
      calls.map((c) => c.method),
      ["get", "delete"]
    );
    for (const { url, opts } of calls) {
      assert.equal(url.split("?")[0], `${BASE}/${SESSION_ID}`);
      assert.equal(opts.headers["Authorization"], "Bearer API_KEY");
      assert.equal("Profile-Key" in opts.headers, false);
    }
  });

  test(`${label}: a profileKey field without a usable value never falls back to the instance's key`, async () => {
    const SDK = await loadSDK();
    const s = new SDK("API_KEY").setProfileKey("PK_INSTANCE");
    const calls = await withMockedGot(async () => {
      for (const bad of [undefined, null, "", "   ", 42, {}]) {
        await assert.rejects(() => s.createLinkSession({ profileKey: bad }), {
          name: "TypeError",
          message: "createLinkSession: profileKey must be a non-empty string"
        });
        await assert.rejects(() => s.getLinkSession({ sessionId: SESSION_ID, profileKey: bad }), {
          name: "TypeError",
          message: "getLinkSession: profileKey must be a non-empty string"
        });
        await assert.rejects(() => s.revokeLinkSession({ sessionId: SESSION_ID, profileKey: bad }), {
          name: "TypeError",
          message: "revokeLinkSession: profileKey must be a non-empty string"
        });
      }
    });
    assert.equal(calls.length, 0);
  });

  test(`${label}: link-session methods reject an argument that is not an object`, async () => {
    const SDK = await loadSDK();
    const s = new SDK("API_KEY").setProfileKey("PK_INSTANCE");
    const calls = await withMockedGot(async () => {
      for (const bad of ["text", 42, true, ["twitter"]]) {
        await assert.rejects(() => s.createLinkSession(bad), {
          name: "TypeError",
          message: "createLinkSession: the argument must be an object"
        });
      }
      // A bare session ID string is not the options object.
      await assert.rejects(() => s.getLinkSession(SESSION_ID), {
        name: "TypeError",
        message: "getLinkSession: the argument must be an object"
      });
      await assert.rejects(() => s.revokeLinkSession(SESSION_ID), {
        name: "TypeError",
        message: "revokeLinkSession: the argument must be an object"
      });
    });
    assert.equal(calls.length, 0);
  });

  test(`${label}: a validation error is a rejected promise, so .catch() handles it`, async () => {
    const SDK = await loadSDK();
    const s = new SDK("API_KEY");
    const calls = await withMockedGot(async () => {
      for (const call of [
        () => s.createLinkSession({ expiresIn: 30 }),
        () => s.getLinkSession({ sessionId: "bad" }),
        () => s.revokeLinkSession("bad")
      ]) {
        let result;
        assert.doesNotThrow(() => {
          result = call();
        });
        assert.ok(result instanceof Promise);
        const caught = await result.catch((err) => err);
        assert.ok(caught instanceof TypeError);
      }
    });
    assert.equal(calls.length, 0);
  });

  test(`${label}: a profileKey from a class getter is used, not the instance's key`, async () => {
    const SDK = await loadSDK();
    const s = new SDK("API_KEY").setProfileKey("PK_INSTANCE");
    class Options {
      get profileKey() {
        return "PK_CALL";
      }
    }
    class SessionOptions extends Options {
      constructor() {
        super();
        this.sessionId = SESSION_ID;
      }
    }
    const calls = await withMockedGot(async () => {
      await s.createLinkSession(new Options());
      await s.getLinkSession(new SessionOptions());
      await s.revokeLinkSession(new SessionOptions());
    });
    assert.equal(calls.length, 3);
    for (const { opts } of calls) assert.equal(opts.headers["Profile-Key"], "PK_CALL");
    assert.deepEqual(calls[0].opts.json, { source: "npm" });
  });

  test(`${label}: createLinkSession leaves out the generateJWT fields privateKey, base64 and verify`, async () => {
    const SDK = await loadSDK();
    const s = new SDK("API_KEY").setProfileKey("PK");
    const data = { domain: "acme", privateKey: "PRIVATE_KEY", base64: false, verify: true };
    const calls = await withMockedGot(async () => {
      await s.createLinkSession(data);
    });
    assert.deepEqual(calls[0].opts.json, { domain: "acme", source: "npm" });
    // The caller's object is not changed.
    assert.deepEqual(data, { domain: "acme", privateKey: "PRIVATE_KEY", base64: false, verify: true });
  });

  test(`${label}: createLinkSession sends the instance's X headers`, async () => {
    const SDK = await loadSDK();
    const s = new SDK("API_KEY")
      .setProfileKey("PK")
      .setTwitterByo("api_key", "api_secret")
      .setTwitterOAuth2("cid", "csecret");
    const calls = await withMockedGot(async () => {
      await s.createLinkSession({ expiresIn: 30 });
    });
    const { headers } = calls[0].opts;
    assert.equal(headers[OAUTH2_ID_HEADER], "cid");
    assert.equal(headers[OAUTH2_SECRET_HEADER], "csecret");
    assert.equal(headers[OAUTH1_KEY_HEADER], "api_key");
    assert.equal(headers[OAUTH1_SECRET_HEADER], "api_secret");
  });

  test(`${label}: createLinkSession with a body OAuth 2.0 pair drops only the OAuth 2.0 headers, on that call only`, async () => {
    const SDK = await loadSDK();
    const s = new SDK("API_KEY")
      .setProfileKey("PK")
      .setTwitterByo("api_key", "api_secret")
      .setTwitterOAuth2("cid_instance", "csecret_instance");
    const calls = await withMockedGot(async () => {
      await s.createLinkSession({ twitterClientId: "cid_body", twitterClientSecret: "csecret_body" });
      await s.createLinkSession({ expiresIn: 30 });
    });
    assert.equal(calls[0].opts.json.twitterClientId, "cid_body");
    assert.equal(calls[0].opts.json.twitterClientSecret, "csecret_body");
    assert.equal(calls[0].opts.headers[OAUTH2_ID_HEADER], undefined);
    assert.equal(calls[0].opts.headers[OAUTH2_SECRET_HEADER], undefined);
    // The API checks each kind separately, so the API Key pair still goes.
    assert.equal(calls[0].opts.headers[OAUTH1_KEY_HEADER], "api_key");
    assert.equal(calls[0].opts.headers[OAUTH1_SECRET_HEADER], "api_secret");
    assert.equal(calls[0].opts.headers["Profile-Key"], "PK");
    assert.equal(calls[1].opts.headers[OAUTH2_ID_HEADER], "cid_instance");
    assert.equal(calls[1].opts.headers[OAUTH1_KEY_HEADER], "api_key");
  });

  test(`${label}: createLinkSession with a body API Key pair keeps the instance's OAuth 2.0 headers`, async () => {
    const SDK = await loadSDK();
    const s = new SDK("API_KEY").setProfileKey("PK").setTwitterOAuth2("cid", "csecret");
    const calls = await withMockedGot(async () => {
      await s.createLinkSession({ twitterApiKey: "k_body", twitterApiSecret: "s_body" });
    });
    assert.equal(calls[0].opts.json.twitterApiKey, "k_body");
    // Code moved from generateJWT with an old API Key body pair still links
    // the new account through the instance's OAuth 2.0 app.
    assert.equal(calls[0].opts.headers[OAUTH2_ID_HEADER], "cid");
    assert.equal(calls[0].opts.headers[OAUTH2_SECRET_HEADER], "csecret");
  });

  test(`${label}: createLinkSession with both body pairs sends no X headers`, async () => {
    const SDK = await loadSDK();
    const s = new SDK("API_KEY")
      .setProfileKey("PK")
      .setTwitterByo("api_key", "api_secret")
      .setTwitterOAuth2("cid", "csecret");
    const calls = await withMockedGot(async () => {
      await s.createLinkSession({
        twitterApiKey: "k_body",
        twitterApiSecret: "s_body",
        twitterClientId: "cid_body",
        twitterClientSecret: "csecret_body"
      });
    });
    noXHeaders(calls[0].opts.headers);
    assert.equal(calls[0].opts.json.twitterApiKey, "k_body");
    assert.equal(calls[0].opts.json.twitterClientId, "cid_body");
  });

  test(`${label}: createLinkSession with a body API Key pair drops only the API Key headers`, async () => {
    const SDK = await loadSDK();
    const s = new SDK("API_KEY")
      .setProfileKey("PK")
      .setTwitterByo("api_key", "api_secret")
      .setTwitterOAuth2("cid", "csecret");
    const calls = await withMockedGot(async () => {
      await s.createLinkSession({ twitterApiKey: "k_body", twitterApiSecret: "s_body" });
    });
    const { headers } = calls[0].opts;
    assert.equal(headers[OAUTH1_KEY_HEADER], undefined);
    assert.equal(headers[OAUTH1_SECRET_HEADER], undefined);
    assert.equal(headers[OAUTH2_ID_HEADER], "cid");
    assert.equal(headers[OAUTH2_SECRET_HEADER], "csecret");
  });

  test(`${label}: createLinkSession with half a body pair keeps the instance's headers`, async () => {
    const SDK = await loadSDK();
    const s = new SDK("API_KEY")
      .setProfileKey("PK")
      .setTwitterByo("api_key", "api_secret")
      .setTwitterOAuth2("cid", "csecret");
    const calls = await withMockedGot(async () => {
      // The API answers half a body pair itself, with an error naming the
      // missing half.
      await s.createLinkSession({ twitterClientId: "cid_body" });
      await s.createLinkSession({ twitterApiKey: "k_body" });
    });
    for (const { opts } of calls) {
      assert.equal(opts.headers[OAUTH2_ID_HEADER], "cid");
      assert.equal(opts.headers[OAUTH1_KEY_HEADER], "api_key");
    }
  });

  test(`${label}: a body pair removes its own kind of X headers whatever their case`, async () => {
    const SDK = await loadSDK();
    class LowerCase extends SDK {
      getHeaders() {
        const out = {};
        for (const [k, v] of Object.entries(super.getHeaders())) out[k.toLowerCase()] = v;
        return out;
      }
    }
    const s = new LowerCase("API_KEY")
      .setProfileKey("PK")
      .setTwitterByo("API_KEY_X", "API_SECRET_X")
      .setTwitterOAuth2("CLIENT_ID", "CLIENT_SECRET");
    const body = { twitterClientId: "BODY_ID", twitterClientSecret: "BODY_SECRET" };
    const calls = await withMockedGot(async () => {
      await s.createLinkSession({ ...body });
      await s.generateJWT({ profileKey: "PK", ...body });
    });
    assert.equal(calls.length, 2);
    for (const { opts } of calls) {
      const names = Object.keys(opts.headers).map((k) => k.toLowerCase());
      assert.equal(names.some((k) => k.startsWith("x-twitter-oauth2-")), false);
      assert.equal(opts.headers["x-twitter-oauth1-api-key"], "API_KEY_X");
      assert.equal(opts.headers["x-twitter-oauth1-api-secret"], "API_SECRET_X");
      assert.equal(opts.headers["authorization"], "Bearer API_KEY");
    }
    assert.equal(calls[0].opts.headers["profile-key"], "PK");
  });

  test(`${label}: a per-call profileKey replaces a Profile-Key header of any case`, async () => {
    const SDK = await loadSDK();
    class LowerCase extends SDK {
      getHeaders() {
        const out = {};
        for (const [k, v] of Object.entries(super.getHeaders())) out[k.toLowerCase()] = v;
        return out;
      }
    }
    const s = new LowerCase("API_KEY").setProfileKey("PK_INSTANCE");
    const calls = await withMockedGot(async () => {
      await s.createLinkSession({ profileKey: "PK_CALL" });
    });
    const keys = Object.entries(calls[0].opts.headers).filter(([k]) => k.toLowerCase() === "profile-key");
    assert.deepEqual(keys, [["Profile-Key", "PK_CALL"]]);
  });

  test(`${label}: createLinkSession leaves a frozen getHeaders object unchanged`, async () => {
    const SDK = await loadSDK();
    class CachedHeaders extends SDK {
      getHeaders() {
        if (!this.cachedHeaders) this.cachedHeaders = Object.freeze(super.getHeaders());
        return this.cachedHeaders;
      }
    }
    const s = new CachedHeaders("API_KEY").setProfileKey("PK").setTwitterOAuth2("cid", "csecret");
    const calls = await withMockedGot(async () => {
      await s.createLinkSession({
        profileKey: "PK_CALL",
        twitterClientId: "cid_body",
        twitterClientSecret: "csecret_body"
      });
      await s.post({ post: "hello", platforms: ["twitter"] });
    });
    assert.equal(calls.length, 2);
    noXHeaders(calls[0].opts.headers);
    assert.equal(calls[0].opts.headers["Profile-Key"], "PK_CALL");
    assert.equal(calls[1].opts.headers[OAUTH2_ID_HEADER], "cid");
    assert.equal(calls[1].opts.headers["Profile-Key"], "PK");
  });

  test(`${label}: getLinkSession gets the session by ID, with the ID only in the path`, async () => {
    const SDK = await loadSDK();
    const s = new SDK("API_KEY").setProfileKey("PK_INSTANCE");
    const calls = await withMockedGot(async () => {
      await s.getLinkSession({ sessionId: SESSION_ID });
      await s.getLinkSession({ sessionId: SESSION_ID, profileKey: "PK_CALL" });
    });
    assert.equal(calls.length, 2);
    assert.equal(calls[0].method, "get");
    assert.equal(calls[0].url, `${BASE}/${SESSION_ID}?source=npm`);
    assert.equal(calls[0].opts.headers["Profile-Key"], "PK_INSTANCE");
    assert.equal(calls[1].url, `${BASE}/${SESSION_ID}?source=npm`);
    assert.equal(calls[1].opts.headers["Profile-Key"], "PK_CALL");
  });

  test(`${label}: revokeLinkSession deletes the session by ID`, async () => {
    const SDK = await loadSDK();
    const s = new SDK("API_KEY").setProfileKey("PK_INSTANCE");
    const calls = await withMockedGot(async () => {
      await s.revokeLinkSession({ sessionId: SESSION_ID, profileKey: "PK_CALL" });
    });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].method, "delete");
    assert.equal(calls[0].url, `${BASE}/${SESSION_ID}`);
    assert.equal(calls[0].opts.headers["Profile-Key"], "PK_CALL");
    assert.deepEqual(calls[0].opts.json, { source: "npm" });
  });

  test(`${label}: getLinkSession and revokeLinkSession reject a malformed sessionId before any request`, async () => {
    const SDK = await loadSDK();
    const s = new SDK("API_KEY").setProfileKey("PK");
    const calls = await withMockedGot(async () => {
      for (const sessionId of BAD_SESSION_IDS) {
        await assert.rejects(() => s.getLinkSession({ sessionId }), {
          name: "TypeError",
          message: "getLinkSession: sessionId must be the 64-character ID returned by createLinkSession"
        });
        await assert.rejects(() => s.revokeLinkSession({ sessionId }), {
          name: "TypeError",
          message: "revokeLinkSession: sessionId must be the 64-character ID returned by createLinkSession"
        });
      }
      await assert.rejects(() => s.getLinkSession(), { name: "TypeError", message: /sessionId must be/ });
      await assert.rejects(() => s.revokeLinkSession(), { name: "TypeError", message: /sessionId must be/ });
    });
    assert.equal(calls.length, 0);
  });
};

runSuite("CJS", loadCjs);
runSuite("ESM", loadEsm);
