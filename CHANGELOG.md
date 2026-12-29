# Changelog

## [1.4.1] 2026-12-29

- Fixed: the SDK no longer changes the object you pass in. It used to add `source` to it, which overwrote your own `source` value and threw an error on frozen objects. If your object has its own `toJSON`, the SDK now sends exactly what that returns.

## [1.4.0] 2026-12-09

**What to do:** before March 31, 2027, replace `setTwitterByo(apiKey, apiSecret)` with `clearTwitterByo().setTwitterOAuth2(clientId, clientSecret)`, using the Client ID and Client Secret of the same X app. X turns OAuth 1.0a off for every app on that date, and X apps created on or after December 1, 2026 only have the OAuth 2.0 pair. The first request with only the OAuth 2.0 pair moves that X account to OAuth 2.0, and your other accounts linked with the same app move too, shortly after. Your users don't need to link X again. A request that still carries the API Key pair doesn't start a move. The README has the steps, including what to do if a move fails.

- Added `setTwitterOAuth2(clientId, clientSecret)` and `clearTwitterOAuth2()`. When set, every request sends the `X-Twitter-OAuth2-Client-Id` and `X-Twitter-OAuth2-Client-Secret` headers, except a `generateJWT` or `createLinkSession` call whose body has its own complete OAuth 2.0 pair (see below). `setTwitterOAuth2` throws a `TypeError` if either value is missing, empty or not a string. Both methods are chainable.
- Deprecated `setTwitterByo`, which sends the OAuth 1.0a `X-Twitter-OAuth1-Api-Key` and `X-Twitter-OAuth1-Api-Secret` headers. It keeps working until X turns OAuth 1.0a off on March 31, 2027. Its JSDoc marks it `@deprecated`, so editors that read JSDoc show it as deprecated. It logs nothing at run time. `clearTwitterByo` is not deprecated, since you call it to switch.
- The two pairs are independent. If you set both, the SDK sends all four headers. The README explains which pair Ayrshare uses for each kind of X account.
- `generateJWT` accepts `twitterClientId` and `twitterClientSecret` in the body. When the body has a complete X pair (or the deprecated `twitterApiKey` and `twitterApiSecret`), the SDK leaves the instance's headers of that kind off that one call, so the API doesn't return error `434` for a pair sent in both places. Headers of the other kind are still sent.
- Added `createLinkSession(data)`, `getLinkSession({ sessionId })` and `revokeLinkSession({ sessionId })` for the API's link sessions, its recommended way to create a linking URL that you can check and revoke. Each takes an optional `profileKey`, sent as the `Profile-Key` header for that call only. `createLinkSession` needs a Profile-Key. `getLinkSession` and `revokeLinkSession` need only your API key. They return a rejected promise with a `TypeError`, and send nothing, if `createLinkSession` has no Profile-Key, if `profileKey` is given but empty, or if `sessionId` isn't a 64-character session ID. `createLinkSession` handles an X pair in the body the same way as `generateJWT`, and doesn't send the `generateJWT` fields `privateKey`, `base64` or `verify`.
- `setTwitterOAuth2` and `setTwitterByo` remove surrounding whitespace from both values, so a value read with a trailing newline works. The SDK never sends an X header with an empty value, or half a pair.
- README: documented the OAuth 2.0 setup, moving from the API Key pair, which pair Ayrshare uses when both are sent, linking, and errors `419` and `556`. Corrected two earlier statements: `generateJWT` reads the X headers too, not only the body, and it no longer needs `privateKey`. Added a Link Sessions section.
- Removed the `datauri` dependency, so installing the SDK no longer installs `image-size`, which can loop forever on a crafted ICNS file in versions 0.6.3 to 2.0.2. Only the smoke tests used `datauri`. They now build the `data:` URI with Node's `fs`.
- Under the hood: 106 new unit tests for the ESM and CommonJS builds, with mocked HTTP calls that check where each pair goes. `config.example.js` and the smoke tests take an optional `TWITTER_CLIENT_ID` and `TWITTER_CLIENT_SECRET`. `npm publish` now stops if `index.cjs` doesn't match a fresh build of `index.js`.

## [1.3.0] 2026-05-08

Released alongside the [Python SDK 1.3.0 sibling release](https://github.com/ayrshare/social-post-api-python/pull/14). The two SDKs are intentional siblings — same header contract (`X-Twitter-OAuth1-Api-Key` / `X-Twitter-OAuth1-Api-Secret`), same enforcement date (March 31, 2026), same minimal 2-arg setter shape — just rendered in each language's idioms (`set_twitter_byo` in Python, `setTwitterByo` in Node).

- Added `setTwitterByo(apiKey, apiSecret)` and `clearTwitterByo()` for X/Twitter Bring-Your-Own-Keys support. Both are chainable. When set, every outbound request includes `X-Twitter-OAuth1-Api-Key` and `X-Twitter-OAuth1-Api-Secret` headers — required for X/Twitter operations through Ayrshare as of the March 31, 2026 BYO enforcement. Headers are injected on every X-bound endpoint (post, history, delete, analytics, comments, etc.), not only on `post`.
- Refactored CommonJS build (`index.cjs`) to share the same dynamic `getHeaders()` model as the ESM build. CJS consumers also get `setProfileKey` for the first time (previously ESM-only).
- Fixed `feedGet` argument order in both `index.js` and `index.cjs`. The call was passing the headers object as the URL params slot, which serialized `Authorization` and `Profile-Key` (and any future BYO headers) into the request URL while sending no auth at all. Auth material no longer leaks into URLs or access logs.
- README: documented BYO setup, multi-tenant rotation, the recommendation to verify with `analyticsSocial`, the credential-handling guidance (env vars / secret manager), and that `generateJWT` accepts the same headers. Added a deprecation notice that RSS auto-posting to X/Twitter ended on March 31, 2026 (other platforms unaffected).
- `setTwitterByo` now validates inputs: throws `TypeError` if either argument is missing, an empty string, or not a string. `clearTwitterByo` is unchanged (always succeeds). This catches the most common BYO migration footgun (passing `undefined` from a missing env var) at call time instead of letting it silently send empty header values.
- Tests: 16 unit tests via `node:test` covering CJS + ESM parity for header set/clear/chainability/`Profile-Key` coexistence, the new `TypeError` validation, per-instance independence (two SDK instances never share BYO state), and three transport-level regression tests that mock `got.get` to verify (a) `feedGet` puts auth + BYO + `Profile-Key` in the headers slot and never in the URL, (b) `history` (a non-/post X-bound endpoint) carries the same headers, and (c) the SDK surfaces a 419 `x_credentials_required` response body unchanged so callers can self-diagnose missing BYO.

## [1.2.6] 2024-12-16

- Updated to Profile Key for Business Plan.

## [1.2.5] 2024-11-27

- More updates to new API [docs](https://www.ayrshare.com/docs/apis/)

## [1.2.4] 2024-11-21

- Update to new API [docs](https://www.ayrshare.com/docs/apis/)

## [1.2.3] 2024-05-03

- Added new endpoints with examples including resize, verify, webhooks, and more. Please see ReadMe for details.
- Added new test cases.
- Switch endpoint calls from app.ayrshare.com to api.ayrshare.com.
- Moved code to support ES Module, but also still CommonJS.
- Updated packages.

### Breaking Changes

- Renamed the package from `social-post-api` to `social-media-api`. Be sure to update your package require/import.
- Class export changed from `SocialPost` to `SocialMediaAPI`.

Why the change? Because as Ayrshare has matured we've gone well beyond just posting.

## [1.1.1] 2022-11-17

- Added new functions: `updateProfile`, `unlinkSocial`, `getBrandByUser`.
- Added `history` get all posts.
- Updated code examples and docs.

No breaking changes.
