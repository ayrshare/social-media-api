import got from "got";

const BASE_URL = "https://api.ayrshare.com/api";
// const BASE_URL = "http://localhost:5001/ayrshare/us-central1/api";
const ERROR_MSG = {
  status: "error",
  message:
    "Wrong parameters. Please check at https://docs.ayrshare.com/rest-api/endpoints"
};

const withSource = (data) => {
  if (data === null || typeof data !== "object") {
    throw new TypeError("Cannot set 'source' without a request object");
  }
  return { ...data, source: "npm" };
};

// JSON.stringify ignores named array properties and calls toJSON on the
// original object. Copying either as a plain record changes the wire format.
const jsonBody = (data) =>
  Array.isArray(data) || typeof data?.toJSON === "function" ? data : withSource(data);

const doPost = (endpoint, data, headers) => {
  return got
    .post(`${BASE_URL}/${endpoint}`, {
      headers,
      json: jsonBody(data),
      responseType: "json"
    })
    .then((res) => res.body)
    .catch((err) => {
      if (err && err.response && err.response.body) {
        return err.response.body;
      } else {
        return err;
      }
    });
};

const doDelete = (endpoint, data, headers) => {
  return got
    .delete(`${BASE_URL}/${endpoint}`, {
      headers,
      json: jsonBody(data),
      responseType: "json"
    })
    .then((res) => res.body)
    .catch((err) => {
      if (err && err.response && err.response.body) {
        return err.response.body;
      } else {
        return err;
      }
    });
};

const doPut = (endpoint, data, headers) => {
  return got
    .put(`${BASE_URL}/${endpoint}`, {
      headers,
      json: jsonBody(data),
      responseType: "json"
    })
    .then((res) => res.body)
    .catch((err) => {
      if (err && err.response && err.response.body) {
        return err.response.body;
      } else {
        return err;
      }
    });
};

const buildParams = (data) => {
  const params = new URLSearchParams();
  Object.entries(data).forEach(([key, value]) => {
    if (Array.isArray(value)) {
      value.forEach((value, i) => params.append(`${key}[${i}]`, value));
    } else {
      params.append(key, value);
    }
  });

  return params.toString();
};

const doGet = (endpoint, headers, params) => {
  const url = `${BASE_URL}/${endpoint}?${
    params ? buildParams(withSource(params)) : "source=npm"
  }`;

  return got
    .get(url, {
      headers,
      responseType: "json"
    })
    .then((res) => res.body)
    .catch((err) => {
      if (err && err.response && err.response.body) {
        return err.response.body;
      } else {
        return err;
      }
    });
};

const X_OAUTH1_KEY_HEADER = "X-Twitter-OAuth1-Api-Key";
const X_OAUTH1_SECRET_HEADER = "X-Twitter-OAuth1-Api-Secret";
const X_OAUTH2_ID_HEADER = "X-Twitter-OAuth2-Client-Id";
const X_OAUTH2_SECRET_HEADER = "X-Twitter-OAuth2-Client-Secret";

// X credentials are only ever sent as a complete pair of non-empty strings:
// the API refuses half a pair, and an empty header value is never useful.
const isNonEmptyString = (value) =>
  typeof value === "string" && value.trim() !== "";

// Validate one X credential value and return it without surrounding
// whitespace, so a value read with a trailing newline still works as a header.
const requireCredential = (method, name, value) => {
  if (!isNonEmptyString(value)) {
    throw new TypeError(`${method}: ${name} must be a non-empty string`);
  }
  return value.trim();
};

// The X credential headers to leave off a call whose body carries its own
// pair, for the endpoints that read a pair from the body (generateJWT and
// createLinkSession). The API refuses a pair of the same kind sent in both the
// headers and the body (error 434), and it checks the OAuth 1.0a pair and the
// OAuth 2.0 pair separately. So a complete body pair drops only the headers of
// its own kind, and the instance's other pair is still sent. Presence is
// checked the way the API checks it, so a whitespace-only body value reaches
// the API without its headers and gets its "must be a non-empty string" error,
// not a 434.
const X_HEADER_KINDS = [
  {
    bodyFields: ["twitterClientId", "twitterClientSecret"],
    headers: [X_OAUTH2_ID_HEADER, X_OAUTH2_SECRET_HEADER]
  },
  {
    bodyFields: ["twitterApiKey", "twitterApiSecret"],
    headers: [X_OAUTH1_KEY_HEADER, X_OAUTH1_SECRET_HEADER]
  }
];

// A copy of `headers` without the X headers of each kind whose pair the body
// carries in full. A copy, so a subclass whose getHeaders returns a shared or
// frozen object keeps its X headers for later calls. Header names are matched
// without regard to case, as HTTP does, so a subclass that renames them to
// lower case is handled too.
const xHeadersUnlessBodyPair = (headers, data) => {
  const copy = { ...headers };
  if (!data) return copy;
  const drop = X_HEADER_KINDS.filter(({ bodyFields }) =>
    bodyFields.every((field) => data[field])
  ).flatMap(({ headers: names }) => names.map((name) => name.toLowerCase()));
  for (const name of Object.keys(copy)) {
    if (drop.includes(name.toLowerCase())) delete copy[name];
  }
  return copy;
};

// The Profile-Key header of a link-session call. createLinkSession needs one;
// get and revoke send one if set, but the API only needs the API key for
// them. A `profileKey` given to the method is used for that call only. Once the field is given it must
// be a usable key, so a missing value never falls back to the instance's key
// and creates a link for the wrong profile. `in` also finds a profileKey that
// comes from a class getter, not only an own property.
const linkSessionHeaders = (method, headers, options, { required }) => {
  const copy = { ...headers };
  const isProfileKeyHeader = (name) => name.toLowerCase() === "profile-key";
  if ("profileKey" in options) {
    if (!isNonEmptyString(options.profileKey)) {
      throw new TypeError(`${method}: profileKey must be a non-empty string`);
    }
    for (const name of Object.keys(copy)) {
      if (isProfileKeyHeader(name)) delete copy[name];
    }
    copy["Profile-Key"] = options.profileKey.trim();
  }
  const hasProfileKey = Object.keys(copy).some(
    (name) => isProfileKeyHeader(name) && isNonEmptyString(copy[name])
  );
  if (required && !hasProfileKey) {
    throw new TypeError(
      `${method}: a Profile-Key is required: pass profileKey or call setProfileKey first`
    );
  }
  return copy;
};

// The options argument of a link-session method: an object, or nothing.
const linkSessionOptions = (method, options) => {
  if (options === undefined || options === null) return {};
  if (typeof options !== "object" || Array.isArray(options)) {
    throw new TypeError(`${method}: the argument must be an object`);
  }
  return options;
};

// generateJWT fields that link sessions don't use. They are left out of the
// body, so a private key passed by code moved from generateJWT isn't sent.
const LEGACY_JWT_FIELDS = ["privateKey", "base64", "verify"];

// A link session ID is the 64-character hexadecimal ID the API returns.
// Checking it keeps any other value out of the request path.
const LINK_SESSION_ID = /^[0-9a-f]{64}$/;
const requireLinkSessionId = (method, sessionId) => {
  if (typeof sessionId !== "string" || !LINK_SESSION_ID.test(sessionId)) {
    throw new TypeError(
      `${method}: sessionId must be the 64-character ID returned by createLinkSession`
    );
  }
  return sessionId;
};

class SocialMediaAPI {
  constructor(apiKey) {
    this.apiKey = apiKey;
    this.profileKey = null;
    this.twitterByo = null;
    this.twitterOAuth2 = null;
  }

  getHeaders() {
    const headers = {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${this.apiKey}`
    };

    if (this.profileKey) {
      headers["Profile-Key"] = this.profileKey;
    }

    const byo = this.twitterByo;
    if (byo && isNonEmptyString(byo.apiKey) && isNonEmptyString(byo.apiSecret)) {
      headers[X_OAUTH1_KEY_HEADER] = byo.apiKey;
      headers[X_OAUTH1_SECRET_HEADER] = byo.apiSecret;
    }

    const oauth2 = this.twitterOAuth2;
    if (
      oauth2 &&
      isNonEmptyString(oauth2.clientId) &&
      isNonEmptyString(oauth2.clientSecret)
    ) {
      headers[X_OAUTH2_ID_HEADER] = oauth2.clientId;
      headers[X_OAUTH2_SECRET_HEADER] = oauth2.clientSecret;
    }

    return headers;
  }

  setProfileKey(profileKey) {
    this.profileKey = profileKey;
    return this;
  }

  /**
   * Send your X app's OAuth 2.0 Client ID and Client Secret on every later
   * request from this SDK instance, as the `X-Twitter-OAuth2-Client-Id` and
   * `X-Twitter-OAuth2-Client-Secret` headers.
   *
   * This is the X credential pair to use. X apps created on or after
   * December 1, 2026 have only this pair. The Client ID is on your X app's
   * Keys & Tokens page. X shows the Client Secret only once, when you set up
   * user authentication.
   *
   * It is independent of `setTwitterByo`. If both pairs are set, all four
   * headers are sent, and Ayrshare decides which pair to use (see the README).
   *
   * @param {string} clientId     X app OAuth 2.0 Client ID.
   * @param {string} clientSecret X app OAuth 2.0 Client Secret.
   * @returns {SocialMediaAPI} this, for chaining.
   * @throws {TypeError} if either value is missing, empty, only whitespace,
   *   or not a string (for example `undefined` from a missing environment
   *   variable). A pair set earlier is kept when this throws. Surrounding
   *   whitespace is removed from both values.
   */
  setTwitterOAuth2(clientId, clientSecret) {
    this.twitterOAuth2 = {
      clientId: requireCredential("setTwitterOAuth2", "clientId", clientId),
      clientSecret: requireCredential(
        "setTwitterOAuth2",
        "clientSecret",
        clientSecret
      )
    };
    return this;
  }

  /**
   * Stop sending the X OAuth 2.0 headers. No-op if none were set.
   *
   * @returns {SocialMediaAPI} this, for chaining.
   */
  clearTwitterOAuth2() {
    this.twitterOAuth2 = null;
    return this;
  }

  /**
   * Send your X app's OAuth 1.0a API Key and API Secret on every later
   * request from this SDK instance, as the `X-Twitter-OAuth1-Api-Key` and
   * `X-Twitter-OAuth1-Api-Secret` headers.
   *
   * Mirrors `set_twitter_byo` in the Python SDK.
   *
   * @deprecated X turns OAuth 1.0a off for every app on March 31, 2027, and
   *   X apps created on or after December 1, 2026 have no API Key and Secret.
   *   Use `setTwitterOAuth2(clientId, clientSecret)` instead. This method keeps
   *   working until then for X accounts linked with the API Key pair.
   * @param {string} apiKey    X app API Key (consumer key).
   * @param {string} apiSecret X app API Secret (consumer secret).
   * @returns {SocialMediaAPI} this, for chaining.
   * @throws {TypeError} if either value is missing, empty, only whitespace,
   *   or not a string (for example `undefined` from a missing environment
   *   variable). A pair set earlier is kept when this throws. Surrounding
   *   whitespace is removed from both values.
   */
  setTwitterByo(apiKey, apiSecret) {
    this.twitterByo = {
      apiKey: requireCredential("setTwitterByo", "apiKey", apiKey),
      apiSecret: requireCredential("setTwitterByo", "apiSecret", apiSecret)
    };
    return this;
  }

  /**
   * Stop sending the X OAuth 1.0a headers. No-op if none were set. Call it
   * when you switch to `setTwitterOAuth2`: an X account still on OAuth 1.0a
   * moves to OAuth 2.0 only on a request without the API Key pair.
   * Mirrors `clear_twitter_byo` in the Python SDK.
   *
   * @returns {SocialMediaAPI} this, for chaining.
   */
  clearTwitterByo() {
    this.twitterByo = null;
    return this;
  }

  post(data) {
    return doPost("post", data, this.getHeaders());
  }

  delete(data) {
    return doDelete("post", data, this.getHeaders());
  }

  updatePost(data) {
    return doPut("post", data, this.getHeaders());
  }

  retryPost(data) {
    return doPut("post/retry", data, this.getHeaders());
  }

  getPost(data) {
    const { id } = data;
    return doGet(`post/${id}`, this.getHeaders());
  }

  /**
   * Handle history, history by id, and get all history
   */
  history(params) {
    const id =
      params && params.id
        ? params.id
        : params && params.platform
        ? params.platform
        : null;

    return doGet(`history${id ? `/${id}` : ""}`, this.getHeaders(), params);
  }

  media(params) {
    return doGet("media", this.getHeaders(), params);
  }

  verifyMediaExists(params) {
    return doPost("media/urlExists", params, this.getHeaders());
  }

  mediaUploadUrl(params) {
    return doGet("media/uploadUrl", this.getHeaders(), params);
  }

  mediaMeta(params) {
    return doGet("media/meta", this.getHeaders(), params);
  }

  resizeImage(params) {
    return doPost("media/resize", params, this.getHeaders());
  }

  analyticsLinks(params) {
    return doGet("analytics/links", this.getHeaders(), params);
  }

  analyticsPost(data) {
    return doPost("analytics/post", data, this.getHeaders());
  }

  // new - DONE 1
  analyticsSocial(data) {
    return doPost("analytics/social", data, this.getHeaders());
  }

  user(params) {
    return doGet("user", this.getHeaders(), params);
  }

  upload(data) {
    return doPost("upload", data, this.getHeaders());
  }

  shorten(data) {
    return doPost("shorten", data, this.getHeaders());
  }

  feedAdd(data) {
    return doPost("feed", data, this.getHeaders());
  }

  feedDelete(data) {
    return doDelete("feed", data, this.getHeaders());
  }

  feedGet(params) {
    return doGet("feed", this.getHeaders(), params);
  }

  feedUpdate(data) {
    return doPut("feed", data, this.getHeaders());
  }

  postComment(data) {
    return doPost("comments", data, this.getHeaders());
  }

  getComments(params) {
    const { id } = params;
    return doGet(`comments/${id}`, this.getHeaders(), params);
  }

  deleteComments(params) {
    const { id } = params;
    return doDelete(`comments/${id}`, params, this.getHeaders());
  }

  replyComment(params) {
    return doPost(`comments/reply`, params, this.getHeaders());
  }

  createProfile(data) {
    return doPost("profiles/profile", data, this.getHeaders());
  }

  deleteProfile(data) {
    return doDelete("profiles/profile", data, this.getHeaders());
  }

  updateProfile(data) {
    return doPut("profiles/profile", data, this.getHeaders());
  }

  getProfiles(params) {
    return doGet("profiles", this.getHeaders(), params);
  }

  /**
   * Generate a JWT linking URL. The X credentials set on this instance are
   * sent as headers, unless `data` carries a complete pair
   * (`twitterClientId` and `twitterClientSecret`, or `twitterApiKey` and
   * `twitterApiSecret`). Then the X headers of that kind are not sent on this
   * call, so the body pair is used. Headers of the other kind are still sent,
   * and the instance keeps its own pairs for later calls.
   *
   * The API recommends createLinkSession instead. This method keeps working.
   */
  generateJWT(data) {
    return doPost(
      "profiles/generateJWT",
      data,
      xHeadersUnlessBodyPair(this.getHeaders(), data)
    );
  }

  /**
   * Create a link session: a linking URL for one User Profile, which you can
   * check with getLinkSession and revoke with revokeLinkSession. The API
   * recommends this over generateJWT.
   *
   * @param {object} [data] - The request body, passed to the API as is, for
   *   example `expiresIn`, `allowedSocial` or `redirect`. Two fields are
   *   handled by the SDK:
   *   - `profileKey`: optional. Sent as the `Profile-Key` header for this
   *     call only, instead of the key set with setProfileKey. It is not sent
   *     in the body.
   *   - `twitterClientId` and `twitterClientSecret` (or the deprecated
   *     `twitterApiKey` and `twitterApiSecret`): as with generateJWT, a
   *     complete pair in the body means the X headers of that kind are not
   *     sent on this call. Headers of the other kind are still sent.
   *   - `privateKey`, `base64` and `verify`: generateJWT fields that link
   *     sessions don't use. They are not sent.
   * @returns {Promise<object>} The API response, with the `sessionId` and the
   *   linking `url` (in connect mode without a `network`, a `token` instead
   *   of a `url`). The promise rejects with a TypeError if there is no
   *   Profile-Key, or `profileKey` is given but is not a non-empty string.
   */
  async createLinkSession(data) {
    const options = linkSessionOptions("createLinkSession", data);
    const { profileKey, ...body } = options;
    for (const field of LEGACY_JWT_FIELDS) delete body[field];
    const headers = linkSessionHeaders("createLinkSession", this.getHeaders(), options, {
      required: true
    });
    return doPost("profiles/link-sessions", body, xHeadersUnlessBodyPair(headers, body));
  }

  /**
   * Get the state of a link session: pending, active, expired or revoked.
   *
   * @param {{ sessionId: string, profileKey?: string }} options - The
   *   `sessionId` from createLinkSession, and optionally a `profileKey`,
   *   used for this call only. The API needs only your API key here, so a
   *   Profile-Key is sent only if one is given or set.
   * @returns {Promise<object>} The API response. The promise rejects with a
   *   TypeError if `sessionId` is not a 64-character ID, or `profileKey` is
   *   given but is not a non-empty string.
   */
  async getLinkSession(options) {
    const opts = linkSessionOptions("getLinkSession", options);
    const id = requireLinkSessionId("getLinkSession", opts.sessionId);
    const headers = linkSessionHeaders("getLinkSession", this.getHeaders(), opts, {
      required: false
    });
    return doGet(`profiles/link-sessions/${id}`, headers);
  }

  /**
   * Revoke a link session, so its linking URL stops working.
   *
   * @param {{ sessionId: string, profileKey?: string }} options - The
   *   `sessionId` from createLinkSession, and optionally a `profileKey`,
   *   used for this call only. The API needs only your API key here, so a
   *   Profile-Key is sent only if one is given or set.
   * @returns {Promise<object>} The API response. The promise rejects with a
   *   TypeError if `sessionId` is not a 64-character ID, or `profileKey` is
   *   given but is not a non-empty string.
   */
  async revokeLinkSession(options) {
    const opts = linkSessionOptions("revokeLinkSession", options);
    const id = requireLinkSessionId("revokeLinkSession", opts.sessionId);
    const headers = linkSessionHeaders("revokeLinkSession", this.getHeaders(), opts, {
      required: false
    });
    return doDelete(`profiles/link-sessions/${id}`, {}, headers);
  }

  unlinkSocial(data) {
    return doDelete("profiles/social", data, this.getHeaders());
  }

  setAutoSchedule(data) {
    return doPost("auto-schedule/set", data, this.getHeaders());
  }

  deleteAutoSchedule(data) {
    return doDelete("auto-schedule/delete", data, this.getHeaders());
  }

  listAutoSchedule(params) {
    return doGet("auto-schedule/list", this.getHeaders(), params);
  }

  registerWebhook(data) {
    return doPost("hook/webhook", data, this.getHeaders());
  }

  unregisterWebhook(data) {
    return doDelete("hook/webhook", data, this.getHeaders());
  }

  listWebhooks(params) {
    return doGet("hook/webhook", this.getHeaders(), params);
  }

  getBrandByUser(params) {
    return doGet("brand/byUser", this.getHeaders(), params);
  }

  generatePost(params) {
    return doPost("generate/post", params, this.getHeaders());
  }

  generateRewrite(params) {
    return doPost("generate/rewrite", params, this.getHeaders());
  }

  generateTranscription(params) {
    return doPost("generate/transcription", params, this.getHeaders());
  }

  generateTranslation(params) {
    return doPost("generate/translate", params, this.getHeaders());
  }

  generateAltText(params) {
    return doPost("generate/altText", params, this.getHeaders());
  }

  autoHashtags(params) {
    return doPost("hashtags/auto", params, this.getHeaders());
  }

  recommendHashtags(params) {
    return doGet(`hashtags/recommend`, this.getHeaders(), params);
  }

  checkBannedHashtags(params) {
    return doGet("hashtags/banned", this.getHeaders(), params);
  }

  shortLink(params) {
    return doPost("links", params, this.getHeaders());
  }

  shortLinkAnalytics(params) {
    const { id } = params;
    return doGet(`links/${id}`, this.getHeaders(), params);
  }

  reviews(params) {
    return doGet("reviews", this.getHeaders(), params);
  }

  review(params) {
    const { id } = params;
    return doGet(`reviews/${id}`, this.getHeaders(), params);
  }

  replyReview(params) {
    return doPost("reviews", params, this.getHeaders());
  }

  deleteReplyReview(params) {
    return doDelete("reviews", params, this.getHeaders());
  }
}

export default SocialMediaAPI;