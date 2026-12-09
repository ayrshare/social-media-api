"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const got = require("got");
const SocialMediaAPICjs = require("../index.cjs");

const OAUTH2_ID_HEADER = "X-Twitter-OAuth2-Client-Id";
const OAUTH2_SECRET_HEADER = "X-Twitter-OAuth2-Client-Secret";
const OAUTH1_KEY_HEADER = "X-Twitter-OAuth1-Api-Key";
const OAUTH1_SECRET_HEADER = "X-Twitter-OAuth1-Api-Secret";
const PROFILE_KEY_HEADER = "Profile-Key";

// The transport tests replace got's methods on the object `require("got")`
// returns. That reaches the ESM build too only because got 11 is a CommonJS
// package. Stop here, before any request could reach the real API, if that
// ever changes.
assert.equal(
  require("got/package.json").version.split(".")[0],
  "11",
  "got is no longer v11: check that withMockedGot still intercepts the ESM build"
);

const loadCjs = async () => SocialMediaAPICjs;
const loadEsm = async () => (await import("../index.js")).default;

// Every X credential header the SDK sends must carry a non-empty value. An
// empty or half-sent pair is refused by the API, so the SDK never sends one.
const assertNoEmptyXHeaders = (headers) => {
  for (const [name, value] of Object.entries(headers)) {
    if (name.startsWith("X-Twitter-")) {
      assert.equal(typeof value, "string", `${name} must be a string`);
      assert.notEqual(value.trim(), "", `${name} must not be empty`);
    }
  }
};

// Replace one got method for the duration of `fn`, recording each call.
const withMockedGot = async (method, response, fn) => {
  const original = got[method];
  const calls = [];
  got[method] = (url, opts) => {
    calls.push({ url, opts });
    return Promise.resolve({ body: response });
  };
  try {
    await fn();
  } finally {
    got[method] = original;
  }
  return calls;
};

const runSuite = (label, loadSDK) => {
  test(`${label}: no OAuth 2.0 headers until setTwitterOAuth2 is called`, async () => {
    const SDK = await loadSDK();
    const headers = new SDK("API_KEY").getHeaders();
    assert.equal(headers[OAUTH2_ID_HEADER], undefined);
    assert.equal(headers[OAUTH2_SECRET_HEADER], undefined);
  });

  test(`${label}: setTwitterOAuth2 sends both OAuth 2.0 headers`, async () => {
    const SDK = await loadSDK();
    const headers = new SDK("API_KEY")
      .setTwitterOAuth2("client_id_123", "client_secret_456")
      .getHeaders();
    assert.equal(headers[OAUTH2_ID_HEADER], "client_id_123");
    assert.equal(headers[OAUTH2_SECRET_HEADER], "client_secret_456");
    // The OAuth 2.0 helper never fills the OAuth 1.0a headers.
    assert.equal(headers[OAUTH1_KEY_HEADER], undefined);
    assert.equal(headers[OAUTH1_SECRET_HEADER], undefined);
  });

  test(`${label}: clearTwitterOAuth2 removes both OAuth 2.0 headers`, async () => {
    const SDK = await loadSDK();
    const s = new SDK("API_KEY").setTwitterOAuth2("cid", "csecret");
    s.clearTwitterOAuth2();
    const headers = s.getHeaders();
    assert.equal(headers[OAUTH2_ID_HEADER], undefined);
    assert.equal(headers[OAUTH2_SECRET_HEADER], undefined);
  });

  test(`${label}: setTwitterOAuth2 and clearTwitterOAuth2 are chainable`, async () => {
    const SDK = await loadSDK();
    const s = new SDK("API_KEY");
    assert.equal(s.setTwitterOAuth2("cid", "csecret"), s);
    assert.equal(s.clearTwitterOAuth2(), s);
    // Clearing when nothing is set is a no-op, not an error.
    assert.equal(s.clearTwitterOAuth2(), s);
  });

  test(`${label}: calling setTwitterOAuth2 again replaces the pair`, async () => {
    const SDK = await loadSDK();
    const headers = new SDK("API_KEY")
      .setTwitterOAuth2("cid_a", "csecret_a")
      .setTwitterOAuth2("cid_b", "csecret_b")
      .getHeaders();
    assert.equal(headers[OAUTH2_ID_HEADER], "cid_b");
    assert.equal(headers[OAUTH2_SECRET_HEADER], "csecret_b");
  });

  test(`${label}: setTwitterOAuth2 throws TypeError on missing, empty or non-string values`, async () => {
    const SDK = await loadSDK();
    const s = new SDK("API_KEY");
    const bad = [
      ["", "csecret"],
      ["cid", ""],
      ["   ", "csecret"],
      ["cid", "\t\n "],
      [undefined, "csecret"],
      ["cid", undefined],
      [null, "csecret"],
      ["cid", null],
      [123, "csecret"],
      ["cid", { secret: true }]
    ];
    for (const [clientId, clientSecret] of bad) {
      assert.throws(() => s.setTwitterOAuth2(clientId, clientSecret), TypeError);
    }
    assert.throws(() => s.setTwitterOAuth2(), TypeError);
    assert.throws(() => s.setTwitterOAuth2("cid"), TypeError);
    // No failed call set a pair on the instance.
    const headers = s.getHeaders();
    assert.equal(headers[OAUTH2_ID_HEADER], undefined);
    assert.equal(headers[OAUTH2_SECRET_HEADER], undefined);
  });

  test(`${label}: the TypeError names the method and the bad argument`, async () => {
    const SDK = await loadSDK();
    const s = new SDK("API_KEY");
    assert.throws(() => s.setTwitterOAuth2(undefined, "csecret"), {
      name: "TypeError",
      message: "setTwitterOAuth2: clientId must be a non-empty string"
    });
    assert.throws(() => s.setTwitterOAuth2("cid", ""), {
      name: "TypeError",
      message: "setTwitterOAuth2: clientSecret must be a non-empty string"
    });
  });

  test(`${label}: a failed setTwitterOAuth2 keeps the pair set before it`, async () => {
    const SDK = await loadSDK();
    const s = new SDK("API_KEY").setTwitterOAuth2("cid", "csecret");
    // A missing env var on a later call must not wipe or half-replace the pair.
    assert.throws(() => s.setTwitterOAuth2("cid_new", undefined), TypeError);
    const headers = s.getHeaders();
    assert.equal(headers[OAUTH2_ID_HEADER], "cid");
    assert.equal(headers[OAUTH2_SECRET_HEADER], "csecret");
  });

  test(`${label}: both pairs set sends all four headers`, async () => {
    const SDK = await loadSDK();
    const headers = new SDK("API_KEY")
      .setTwitterByo("api_key", "api_secret")
      .setTwitterOAuth2("cid", "csecret")
      .getHeaders();
    assert.equal(headers[OAUTH1_KEY_HEADER], "api_key");
    assert.equal(headers[OAUTH1_SECRET_HEADER], "api_secret");
    assert.equal(headers[OAUTH2_ID_HEADER], "cid");
    assert.equal(headers[OAUTH2_SECRET_HEADER], "csecret");
  });

  test(`${label}: clearing one pair leaves the other pair in place`, async () => {
    const SDK = await loadSDK();
    const s = new SDK("API_KEY")
      .setTwitterByo("api_key", "api_secret")
      .setTwitterOAuth2("cid", "csecret");

    s.clearTwitterByo();
    let headers = s.getHeaders();
    assert.equal(headers[OAUTH1_KEY_HEADER], undefined);
    assert.equal(headers[OAUTH1_SECRET_HEADER], undefined);
    assert.equal(headers[OAUTH2_ID_HEADER], "cid");
    assert.equal(headers[OAUTH2_SECRET_HEADER], "csecret");

    s.setTwitterByo("api_key", "api_secret").clearTwitterOAuth2();
    headers = s.getHeaders();
    assert.equal(headers[OAUTH1_KEY_HEADER], "api_key");
    assert.equal(headers[OAUTH1_SECRET_HEADER], "api_secret");
    assert.equal(headers[OAUTH2_ID_HEADER], undefined);
    assert.equal(headers[OAUTH2_SECRET_HEADER], undefined);
  });

  test(`${label}: OAuth 2.0 headers coexist with Profile-Key`, async () => {
    const SDK = await loadSDK();
    const s = new SDK("API_KEY").setProfileKey("PK").setTwitterOAuth2("cid", "csecret");
    let headers = s.getHeaders();
    assert.equal(headers["Authorization"], "Bearer API_KEY");
    assert.equal(headers[PROFILE_KEY_HEADER], "PK");
    assert.equal(headers[OAUTH2_ID_HEADER], "cid");

    s.clearTwitterOAuth2();
    headers = s.getHeaders();
    assert.equal(headers[PROFILE_KEY_HEADER], "PK");
    assert.equal(headers[OAUTH2_ID_HEADER], undefined);
  });

  test(`${label}: two SDK instances keep separate OAuth 2.0 pairs`, async () => {
    const SDK = await loadSDK();
    const a = new SDK("API_KEY_A").setTwitterOAuth2("cid_a", "csecret_a");
    const b = new SDK("API_KEY_B");
    assert.equal(b.getHeaders()[OAUTH2_ID_HEADER], undefined);
    b.setTwitterOAuth2("cid_b", "csecret_b");
    assert.equal(a.getHeaders()[OAUTH2_ID_HEADER], "cid_a");
    assert.equal(b.getHeaders()[OAUTH2_ID_HEADER], "cid_b");
    b.clearTwitterOAuth2();
    assert.equal(a.getHeaders()[OAUTH2_SECRET_HEADER], "csecret_a");
    assert.equal(b.getHeaders()[OAUTH2_SECRET_HEADER], undefined);
  });

  test(`${label}: no X header is ever sent with an empty value`, async () => {
    const SDK = await loadSDK();
    const s = new SDK("API_KEY");
    assertNoEmptyXHeaders(s.getHeaders());
    s.setTwitterOAuth2("cid", "csecret");
    assertNoEmptyXHeaders(s.getHeaders());
    s.setTwitterByo("api_key", "api_secret");
    assertNoEmptyXHeaders(s.getHeaders());
    s.clearTwitterOAuth2();
    assertNoEmptyXHeaders(s.getHeaders());
    s.clearTwitterByo();
    assertNoEmptyXHeaders(s.getHeaders());

    // Even if the instance's pair is changed by hand after it was set, a pair with a
    // missing half is left out whole rather than sent as half a pair.
    s.setTwitterOAuth2("cid", "csecret").setTwitterByo("api_key", "api_secret");
    s.twitterOAuth2.clientSecret = "";
    s.twitterByo.apiKey = undefined;
    const headers = s.getHeaders();
    assertNoEmptyXHeaders(headers);
    assert.equal(headers[OAUTH2_ID_HEADER], undefined);
    assert.equal(headers[OAUTH2_SECRET_HEADER], undefined);
    assert.equal(headers[OAUTH1_KEY_HEADER], undefined);
    assert.equal(headers[OAUTH1_SECRET_HEADER], undefined);
  });

  test(`${label}: setTwitterOAuth2 removes surrounding whitespace`, async () => {
    const SDK = await loadSDK();
    // A value read from a file often ends in a newline, which is not a valid
    // header character. The SDK sends the trimmed value instead.
    const headers = new SDK("API_KEY")
      .setTwitterOAuth2("  cid\n", "\tcsecret\r\n")
      .getHeaders();
    assert.equal(headers[OAUTH2_ID_HEADER], "cid");
    assert.equal(headers[OAUTH2_SECRET_HEADER], "csecret");
  });
};

runSuite("CJS", loadCjs);
runSuite("ESM", loadEsm);

// Transport-level checks: mock the got call the SDK makes and check where the
// X credentials end up. They travel in the headers slot of the HTTP call,
// never in the JSON body or the URL.
const runTransportSuite = (label, loadSDK) => {
  test(`${label} transport: post sends the OAuth 2.0 pair as headers, not in the body`, async () => {
    const SDK = await loadSDK();
    const calls = await withMockedGot("post", { status: "success" }, async () => {
      const s = new SDK("API_KEY")
        .setProfileKey("PK")
        .setTwitterOAuth2("cid_123", "csecret_456");
      await s.post({ post: "hello", platforms: ["twitter"] });
    });

    assert.equal(calls.length, 1);
    const { url, opts } = calls[0];
    assert.equal(url, "https://api.ayrshare.com/api/post");
    assert.equal(opts.headers["Authorization"], "Bearer API_KEY");
    assert.equal(opts.headers[PROFILE_KEY_HEADER], "PK");
    assert.equal(opts.headers[OAUTH2_ID_HEADER], "cid_123");
    assert.equal(opts.headers[OAUTH2_SECRET_HEADER], "csecret_456");
    assert.equal(opts.headers[OAUTH1_KEY_HEADER], undefined);

    const body = JSON.stringify(opts.json);
    assert.ok(!body.includes("cid_123"), "Client ID must not be in the body");
    assert.ok(!body.includes("csecret_456"), "Client Secret must not be in the body");
  });

  test(`${label} transport: post with both pairs set sends all four headers`, async () => {
    const SDK = await loadSDK();
    const calls = await withMockedGot("post", { status: "success" }, async () => {
      const s = new SDK("API_KEY")
        .setTwitterByo("api_key", "api_secret")
        .setTwitterOAuth2("cid", "csecret");
      await s.post({ post: "hello", platforms: ["twitter"] });
    });

    assert.equal(calls.length, 1);
    const { opts } = calls[0];
    assert.equal(opts.headers[OAUTH1_KEY_HEADER], "api_key");
    assert.equal(opts.headers[OAUTH1_SECRET_HEADER], "api_secret");
    assert.equal(opts.headers[OAUTH2_ID_HEADER], "cid");
    assert.equal(opts.headers[OAUTH2_SECRET_HEADER], "csecret");
  });

  test(`${label} transport: history (a GET) keeps the OAuth 2.0 pair out of the URL`, async () => {
    const SDK = await loadSDK();
    const calls = await withMockedGot("get", { status: "success", history: [] }, async () => {
      const s = new SDK("API_KEY").setTwitterOAuth2("cid_999", "csecret_888");
      await s.history({ platform: "twitter", lastDays: 7 });
    });

    assert.equal(calls.length, 1);
    const { url, opts } = calls[0];
    assert.equal(opts.headers[OAUTH2_ID_HEADER], "cid_999");
    assert.equal(opts.headers[OAUTH2_SECRET_HEADER], "csecret_888");
    assert.ok(url.startsWith("https://api.ayrshare.com/api/history/twitter?"), url);
    assert.ok(url.includes("lastDays=7"), url);
    assert.ok(!url.includes("cid_999") && !url.includes("csecret_888"), url);
    assert.ok(!url.includes("X-Twitter-OAuth2"), url);
  });

  test(`${label} transport: generateJWT carries the instance's OAuth 2.0 headers when the body has no pair`, async () => {
    const SDK = await loadSDK();
    const calls = await withMockedGot("post", { status: "success" }, async () => {
      const s = new SDK("API_KEY").setTwitterOAuth2("cid_hdr", "csecret_hdr");
      await s.generateJWT({ domain: "ACME", privateKey: "PRIVATE_KEY", profileKey: "PK" });
    });

    assert.equal(calls.length, 1);
    const { url, opts } = calls[0];
    assert.equal(url, "https://api.ayrshare.com/api/profiles/generateJWT");
    assert.equal(opts.headers[OAUTH2_ID_HEADER], "cid_hdr");
    assert.equal(opts.headers[OAUTH2_SECRET_HEADER], "csecret_hdr");
    // The SDK never copies the instance's pair into the body.
    assert.equal(opts.json.twitterClientId, undefined);
    assert.equal(opts.json.twitterClientSecret, undefined);
  });

  test(`${label} transport: generateJWT with a body OAuth 2.0 pair drops only the OAuth 2.0 headers, on that call only`, async () => {
    const SDK = await loadSDK();
    const s = new SDK("API_KEY")
      .setTwitterByo("api_key", "api_secret")
      .setTwitterOAuth2("cid_instance", "csecret_instance");

    const jwtCalls = await withMockedGot("post", { status: "success" }, async () => {
      await s.generateJWT({
        domain: "ACME",
        privateKey: "PRIVATE_KEY",
        profileKey: "PK",
        twitterClientId: "cid_body",
        twitterClientSecret: "csecret_body"
      });
    });
    assert.equal(jwtCalls.length, 1);
    const { opts } = jwtCalls[0];
    // The body pair is passed through unchanged.
    assert.equal(opts.json.twitterClientId, "cid_body");
    assert.equal(opts.json.twitterClientSecret, "csecret_body");
    // No OAuth 2.0 header goes with it, so the API never sees that pair in
    // both places (error 434). The API checks each kind separately, so the
    // API Key pair still goes. Authorization is unaffected.
    assert.equal(opts.headers[OAUTH2_ID_HEADER], undefined);
    assert.equal(opts.headers[OAUTH2_SECRET_HEADER], undefined);
    assert.equal(opts.headers[OAUTH1_KEY_HEADER], "api_key");
    assert.equal(opts.headers[OAUTH1_SECRET_HEADER], "api_secret");
    assert.equal(opts.headers["Authorization"], "Bearer API_KEY");

    // The instance keeps its own pairs for later calls.
    const postCalls = await withMockedGot("post", { status: "success" }, async () => {
      await s.post({ post: "hello", platforms: ["twitter"] });
    });
    assert.equal(postCalls[0].opts.headers[OAUTH2_ID_HEADER], "cid_instance");
    assert.equal(postCalls[0].opts.headers[OAUTH1_KEY_HEADER], "api_key");
  });

  test(`${label} transport: generateJWT with a body API Key pair keeps the instance's OAuth 2.0 headers`, async () => {
    const SDK = await loadSDK();
    const calls = await withMockedGot("post", { status: "success" }, async () => {
      const s = new SDK("API_KEY").setTwitterOAuth2("cid_instance", "csecret_instance");
      await s.generateJWT({
        domain: "ACME",
        privateKey: "PRIVATE_KEY",
        profileKey: "PK",
        twitterApiKey: "api_key_body",
        twitterApiSecret: "api_secret_body"
      });
    });
    assert.equal(calls.length, 1);
    const { opts } = calls[0];
    assert.equal(opts.json.twitterApiKey, "api_key_body");
    assert.equal(opts.json.twitterApiSecret, "api_secret_body");
    // A different kind of pair is not a 434, and a new account links through
    // the OAuth 2.0 pair when both are sent.
    assert.equal(opts.headers[OAUTH2_ID_HEADER], "cid_instance");
    assert.equal(opts.headers[OAUTH2_SECRET_HEADER], "csecret_instance");
  });

  test(`${label} transport: generateJWT for a setTwitterByo user with a body API Key pair drops only the API Key headers`, async () => {
    const SDK = await loadSDK();
    const calls = await withMockedGot("post", { status: "success" }, async () => {
      // The same kind of pair in the headers and the body is what the API
      // refuses with error 434.
      const s = new SDK("API_KEY")
        .setTwitterByo("api_key", "api_secret")
        .setTwitterOAuth2("cid", "csecret");
      await s.generateJWT({
        domain: "ACME",
        privateKey: "PRIVATE_KEY",
        profileKey: "PK",
        twitterApiKey: "api_key_body",
        twitterApiSecret: "api_secret_body"
      });
    });
    assert.equal(calls.length, 1);
    const { opts } = calls[0];
    assert.equal(opts.json.twitterApiKey, "api_key_body");
    assert.equal(opts.headers[OAUTH1_KEY_HEADER], undefined);
    assert.equal(opts.headers[OAUTH1_SECRET_HEADER], undefined);
    assert.equal(opts.headers[OAUTH2_ID_HEADER], "cid");
    assert.equal(opts.headers[OAUTH2_SECRET_HEADER], "csecret");
  });

  test(`${label} transport: generateJWT for a setTwitterByo user with a body OAuth 2.0 pair keeps the API Key headers`, async () => {
    const SDK = await loadSDK();
    const calls = await withMockedGot("post", { status: "success" }, async () => {
      // Only a pair of the same kind is refused with 434, so the
      // instance's API Key pair still goes.
      const s = new SDK("API_KEY").setTwitterByo("api_key", "api_secret");
      await s.generateJWT({
        domain: "ACME",
        privateKey: "PRIVATE_KEY",
        profileKey: "PK",
        twitterClientId: "cid_body",
        twitterClientSecret: "csecret_body"
      });
    });
    assert.equal(calls.length, 1);
    const { opts } = calls[0];
    assert.equal(opts.json.twitterClientId, "cid_body");
    assert.equal(opts.headers[OAUTH1_KEY_HEADER], "api_key");
    assert.equal(opts.headers[OAUTH1_SECRET_HEADER], "api_secret");
  });

  test(`${label} transport: generateJWT with half a body pair keeps the instance's headers`, async () => {
    const SDK = await loadSDK();
    const calls = await withMockedGot("post", { status: "success" }, async () => {
      const s = new SDK("API_KEY").setTwitterOAuth2("cid_instance", "csecret_instance");
      await s.generateJWT({
        domain: "ACME",
        privateKey: "PRIVATE_KEY",
        profileKey: "PK",
        twitterClientId: "cid_body"
      });
    });
    assert.equal(calls.length, 1);
    const { opts } = calls[0];
    // Half a body pair is not a pair: the SDK sends what it was given and the
    // API reports the problem.
    assert.equal(opts.json.twitterClientId, "cid_body");
    assert.equal(opts.headers[OAUTH2_ID_HEADER], "cid_instance");
    assert.equal(opts.headers[OAUTH2_SECRET_HEADER], "csecret_instance");
  });

  test(`${label} transport: generateJWT with half a body API Key pair keeps the instance's headers`, async () => {
    const SDK = await loadSDK();
    const calls = await withMockedGot("post", { status: "success" }, async () => {
      const s = new SDK("API_KEY").setTwitterByo("api_key", "api_secret");
      await s.generateJWT({
        domain: "ACME",
        privateKey: "PRIVATE_KEY",
        profileKey: "PK",
        twitterApiKey: "api_key_body"
      });
    });
    assert.equal(calls.length, 1);
    const { opts } = calls[0];
    assert.equal(opts.json.twitterApiKey, "api_key_body");
    assert.equal(opts.headers[OAUTH1_KEY_HEADER], "api_key");
    assert.equal(opts.headers[OAUTH1_SECRET_HEADER], "api_secret");
  });

  test(`${label} transport: generateJWT with a whitespace-only body pair sends it as is, with no X headers`, async () => {
    const SDK = await loadSDK();
    const calls = await withMockedGot("post", { status: "success" }, async () => {
      const s = new SDK("API_KEY").setTwitterOAuth2("cid_instance", "csecret_instance");
      await s.generateJWT({
        domain: "ACME",
        privateKey: "PRIVATE_KEY",
        profileKey: "PK",
        twitterClientId: " ",
        twitterClientSecret: "\n"
      });
    });
    assert.equal(calls.length, 1);
    const { opts } = calls[0];
    // The API checks presence the same way and answers with its own
    // "must be a non-empty string" error, not a 434.
    assert.equal(opts.json.twitterClientId, " ");
    assert.equal(opts.json.twitterClientSecret, "\n");
    for (const name of Object.keys(opts.headers)) {
      assert.ok(!name.startsWith("X-Twitter-"), `unexpected ${name} on generateJWT`);
    }
  });

  test(`${label} transport: generateJWT leaves the object getHeaders returned unchanged`, async () => {
    const SDK = await loadSDK();
    // A subclass that builds its headers once and returns the same frozen
    // object on every call.
    class CachedHeaders extends SDK {
      getHeaders() {
        if (!this.cachedHeaders) this.cachedHeaders = Object.freeze(super.getHeaders());
        return this.cachedHeaders;
      }
    }
    const s = new CachedHeaders("API_KEY").setTwitterOAuth2("cid_instance", "csecret_instance");
    const calls = await withMockedGot("post", { status: "success" }, async () => {
      await s.generateJWT({
        domain: "ACME",
        privateKey: "PRIVATE_KEY",
        profileKey: "PK",
        twitterClientId: "cid_body",
        twitterClientSecret: "csecret_body"
      });
      await s.post({ post: "hello", platforms: ["twitter"] });
    });
    assert.equal(calls.length, 2);
    assert.equal(calls[0].opts.headers[OAUTH2_ID_HEADER], undefined);
    assert.equal(calls[1].opts.headers[OAUTH2_ID_HEADER], "cid_instance");
    assert.equal(calls[1].opts.headers[OAUTH2_SECRET_HEADER], "csecret_instance");
  });

  test(`${label} transport: generateJWT with no body throws the same TypeError as before`, async () => {
    const SDK = await loadSDK();
    const calls = await withMockedGot("post", { status: "success" }, async () => {
      const s = new SDK("API_KEY").setTwitterOAuth2("cid", "csecret");
      // Unchanged from 1.3.0: the SDK sets `source` on the body, so a missing
      // body fails there, before any request is made.
      for (const body of [undefined, null]) {
        assert.throws(() => s.generateJWT(body), {
          name: "TypeError",
          message: /'source'/
        });
      }
    });
    assert.equal(calls.length, 0);
  });
};

runTransportSuite("CJS", loadCjs);
runTransportSuite("ESM", loadEsm);
