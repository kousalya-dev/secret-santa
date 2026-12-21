# Secret Santa 🎅

Card-draw Secret Santa. Host adds names, everyone joins with phone + address + map link, the server shuffles (one random cycle, nobody gets themselves), each person picks a card and reveals only their own giftee.

## Deploy (Vercel)
1. Import the repo in Vercel.
2. Project > Storage > add **Upstash Redis** (Marketplace). It injects `KV_REST_API_URL` / `KV_REST_API_TOKEN`.
3. Redeploy.

## SEO and analytics
- `vercel.json` rewrites `/robots.txt`, `/sitemap.xml`, `/og.png` to `api/robots|sitemap|og`.
- Env vars (Vercel > Settings > Environment Variables, then redeploy):
  - `GA_MEASUREMENT_ID` = `G-XXXXXXXXXX` (GA4). Unset = no banner, no analytics.
  - `SITE_URL` (optional) = canonical origin, only needed with a custom domain. Also update the URLs in `public/index.html` and `public/privacy.html`.
- GA loads only after consent. Page views use generic paths (`/`, `/room/player`, `/room/host`); events: `group_created`, `shuffle_completed`.

## Local
`npm i && npm run dev` (in-memory store), `npm test`.
