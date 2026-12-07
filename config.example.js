// Sibling of the Python SDK's API-KEY.json — same fields, JS module form.
//
// USAGE:
//   cp config.example.js config.js
//   # then fill in the values below
//
// `config.js` is gitignored; `config.example.js` is the tracked template.
// Never commit real credentials.
//
// X/Twitter calls need your own X app credentials on the request
// (`setTwitterOAuth2`). See:
// https://www.ayrshare.com/docs/dashboard/connect-social-accounts/x-twitter-byo-keys
export default {
  API_KEY: "API_KEY",
  PROFILE_KEY: "PROFILE_KEY",
  // Optional — only needed if you exercise X/Twitter in the smoke tests.
  // Each pair must be set together; the smoke tests throw if only one half
  // of a pair is provided.
  // OAuth 2.0 Client ID and Client Secret (setTwitterOAuth2).
  TWITTER_CLIENT_ID: "",
  TWITTER_CLIENT_SECRET: "",
  // Deprecated: OAuth 1.0a API Key and API Secret (setTwitterByo). X turns
  // OAuth 1.0a off on January 31, 2027.
  TWITTER_CONSUMER_KEY: "",
  TWITTER_CONSUMER_SECRET: "",
  // Optional — Business Plan, only used by testGenerateJWT.
  DOMAIN: ""
};
