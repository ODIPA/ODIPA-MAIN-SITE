# Posting articles and the newsletter to social media

The Articles admin can post a published article, and the Newsletter admin can post a sent Monthly Digest, to ODIPA's LinkedIn, X, Bluesky and Instagram accounts. Nothing posts by itself. An editor reads the text, presses a post button, and confirms.

Each platform stays switched off until its settings are added in the Azure Static Web App settings. Never put these values in the repo.

| Platform | Settings | What you need first | Renewal |
|---|---|---|---|
| Bluesky | `BLUESKY_HANDLE`, `BLUESKY_APP_PASSWORD` | An app password, made in Bluesky settings | None |
| LinkedIn | `LINKEDIN_ORG_ID`, `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET`, `LINKEDIN_REFRESH_TOKEN` | A LinkedIn developer app with permission to post as the page (`w_organization_social`), authorized by a page admin | Automatic for a year. Then make a new refresh token. |
| X | `X_CLIENT_ID`, `X_CLIENT_SECRET`, `X_REFRESH_TOKEN` | A developer app using OAuth 2.0 with the scopes `tweet.read`, `tweet.write`, `users.read` and `offline.access`. Posting is paid for per use. | Automatic. Sign in again if posting is refused. |
| Instagram | `INSTAGRAM_USER_ID` (the Instagram account ID), `INSTAGRAM_ACCESS_TOKEN` | A professional (Business or Creator) account, and a Meta app owned by a business portfolio, set up with Unified login (`instagram_basic`, `instagram_content_publish`). No Facebook Page is needed. | None, if the system user token was made with expiry set to Never. Otherwise make a new one before it runs out. |

To get `X_REFRESH_TOKEN`, add `http://127.0.0.1:8765/callback` as a callback URL in the X app, then run `node scripts/x-sign-in.js` on your own computer and follow the prompts.

The Client ID and Secret are on the app's Auth tab. The refresh token comes from LinkedIn's token generator. If your app is given no refresh token, set `LINKEDIN_ACCESS_TOKEN` instead and replace it by hand when it expires, usually after 60 days.

`LINKEDIN_API_VERSION` is optional (format `YYYYMM`). LinkedIn retires old versions after about a year, so update it if LinkedIn starts refusing posts.

To find the Instagram account ID, request `https://graph.facebook.com/v27.0/me/assigned_instagram_accounts?fields=id,username` with the token.

Renewed X and LinkedIn tokens are stored encrypted in ODIPA's own Azure table.

X charges more for a post that contains a link. Check the current price in the X developer console and set a spending limit there.

If the admin says a post is unconfirmed, look at the account before trying again, so nothing is posted twice.
