# Jiran Puncak Alam

A year-round neighbourhood board for Puncak Alam. Residents can share local events, lost and found items, requests or offers of help, free items, road and utility updates, and safety information. Flood and weather reports remain available as seasonal categories.

Posts appear in a shared feed and can optionally include a map pin. Neighbours can confirm useful or urgent posts, share them, and report inappropriate content. Posts are removed automatically after 7 days.

> Posts are shared by residents and may not be verified. Avoid posting private information. For immediate danger in Malaysia, call **999**.

## Features

- **Map**: [MapLibre GL JS](https://maplibre.org/) with free [OpenFreeMap](https://openfreemap.org/) tiles. No API key and no usage limits.
- **Community board**: local events, lost and found, neighbour help, free items, community updates, road and utility issues, safety concerns, and seasonal flood or weather reports. Posts can include an optional map pin and photo. Data is stored in PostgreSQL via Drizzle ORM. Any Postgres works; the free tier of [Neon](https://neon.tech) is recommended.
- **Resolve updates**: neighbours can confirm that an active road or safety issue has been resolved. Three confirmations close the original post.
- **Freshness**: urgent incident posts fade after 2 hours and move behind the older-posts button after 24 hours. Community posts stay visible for 7 days so upcoming events and offers have time to reach neighbours.
- **Google Sign-In (optional)**: signed-in reports show a ✓ and always use the poster's Google name. Signed-in users can remove their own reports.
- **Admin**: one admin account, fixed in `server.js` (`ADMIN_EMAIL_SHA256`), can remove any report. It is matched by a SHA-256 fingerprint of a verified Google email, so it can't be changed through settings and the email isn't stored in the repo.
- **Seasonal flood detail**: flood posts can include a water level, from ankle deep to cars under water.
- **Use my location**: fills a post's map point from the phone's GPS.
- **Useful / seen confirmations**: one vote per person per post, so neighbours can confirm useful updates or verify an incident.
- **Share on WhatsApp**: each post has a share button with a link that opens that post (`/?r=<id>`).
- **Rain radar**: optional overlay from [RainViewer](https://www.rainviewer.com/) (free for small community use; credited on the map).
- **Install as an app**: web app manifest, icons and a service worker (`sw.js`). Android/desktop show an install button; iPhone shows how to "Add to Home Screen".
- **Flood alerts near me**: optional seasonal push notifications when a flood is reported within 2, 5 or 10 km of a chosen spot. On iPhone this works from the installed app (iOS 16.4+).
- **Report a problem (🚩)**: anyone can flag a wrong, fake or unsuitable report. After 3 different people flag it, the report and its photo are hidden until the admin checks it (Admin → Reports → 🚩 Flagged → Keep or Delete).
- **Link previews**: shared links show a proper preview in WhatsApp; a report link (`/?r=<id>`) shows that report's title, water level and photo.
- **Seasonal flood layer**: historical flood-prone spots can be toggled on the map and are edited in Admin → Hotspots (paste a Google Maps link to fill in the location).
- **Shared cache**: the report list is cached for 30 seconds on the server, so many viewers cost the database the same as one and Neon's free compute can sleep.
- **Official MET Malaysia warnings**: a banner shows MetMalaysia's current land warnings (thunderstorms, heavy or continuous rain) when they cover Selangor as a whole or the Kuala Selangor district. Data comes free from [data.gov.my](https://developer.data.gov.my/realtime-api/weather) and is cached for 10 minutes.
- **Official river levels**: a strip shows JPS Selangor's live readings for the Sg. Buloh gauges at Bukit Hijau (Puncak Alam) and Saujana Aman and the Ijok floodgate, coloured Normal / Alert / Warning / Danger from each gauge's own levels. Readings come free from JPS Selangor's public API, are cached for 10 minutes, and show as out of date after 3 hours.
- **Main roads in and out**: during a flood (any road or flood post on a main route, a MET warning or a high river), a card sums up the last 24 hours of neighbours' posts for LATAR, Jalan Bukit Cerakah, Persiaran Mokhtar Dahari, Alam Budiman, Zombie Seafood and Ijok. A post counts for a route by its wording or by a map pin within 700 m of the route's known flood spots. "No reports" never claims a road is clear.
- **Emergency panel (🆘)**: one-tap calls to 999/112, nearby police, Bomba, APM, MPKS, hospitals and flood lines (checked against official sites on 2 Dec 2026), a link to JKM InfoBencana for relief centres open now, and the centres used in the Nov 2026 floods.
- **Works offline**: the service worker keeps the last loaded page, posts, warnings, river levels and hotspots. With no signal the page still opens and says when its data was saved; it refreshes itself when the connection returns. Signed-in and private data is never saved.
- **Telegram channel (optional)**: every new post is sent to a public Telegram channel as plain text with its link, and the admin gets a private Telegram message when a post is hidden by 3 flags.
- **Visitor stats (optional)**: [Cloudflare Web Analytics](https://www.cloudflare.com/web-analytics/), free and cookie-free, added only when `CF_BEACON_TOKEN` is set.
- **Spam limits**: the server checks every post (known types and statuses only, length limits, map point must be near Puncak Alam). Each connection can post at most 5 posts per 10 minutes.

## Admin page

Open `/admin` (an **Admin** link appears in the header when the admin is signed in). It shows:

- **Overview**: database status, post counts, open posts in the last 24 hours, and user count.
- **Reports**: search and filter every report, edit type/status/text, delete one or many at once.
- **Users**: everyone who has signed in, with their report count; delete all reports from one user.
- **Maintenance**: database connection details and bulk-delete posts older than a chosen number of days.

Every `/api/admin/*` endpoint checks the admin's Google sign-in on the server; the page itself holds no special access.

## Database setup (free, with Neon)

1. Create a free account at [neon.tech](https://neon.tech) and a project in the **Singapore** region (`aws-ap-southeast-1`, closest to Malaysia; queries are ~15 ms instead of ~240 ms from the US).
2. Copy the **pooled** connection string from the dashboard (*Connect* → enable *Connection pooling*).
3. Set it as the `DATABASE_URL` secret/environment variable and restart the app.

On start-up the server creates the tables if they don't exist and adds a few sample reports, so a brand-new database needs no extra steps. Neon's free tier sleeps when idle; the first request after a quiet period takes a second or two longer.

## Running

Requires Node.js 22.18 or newer, because the server imports TypeScript files directly.

```sh
npm install
npm start
```

### Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | For flood alerts | Web-push keys (`npx web-push generate-vapid-keys`). Without them the alerts button is hidden |
| `DATABASE_URL` | Yes (or the `SQL_*` set below) | Postgres connection string, e.g. Neon's *pooled* connection string ending in `?sslmode=require` |
| `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME` | Only without `DATABASE_URL` | Separate connection settings (the original Cloud SQL setup) |
| `PORT` | No (default `3000`) | Port to listen on; set automatically by Render and most hosts |
| `NODE_VERSION` | On Render | `24` (the server needs Node 22.18 or newer) |
| `PUBLIC_URL` | No (default `https://jiran-puncak-alam.onrender.com`) | Public address used in link previews when the request arrives with an internal host |
| `TELEGRAM_BOT_TOKEN` | For Telegram | Bot token from [@BotFather](https://t.me/BotFather) |
| `TELEGRAM_CHANNEL_ID` | For channel posts | The channel's `@username` (the bot must be an admin of the channel) |
| `TELEGRAM_ADMIN_CHAT_ID` | For flag alerts | Your own numeric Telegram chat id (send the bot a message first) |
| `CF_BEACON_TOKEN` | For visitor stats | The 32-character token from Cloudflare Web Analytics |

Firebase project settings come from `firebase-applet-config.json`. These are public web-app values, not secrets.

## Hosting (free)

The live site runs on [Render](https://render.com)'s free web service, deployed from `main` on every push:

- Build command `npm install --no-audit --no-fund`, start command `npm start`, region Singapore, plan Free.
- `.github/workflows/keep-awake.yml` pings the site every 10 minutes so the free plan doesn't sleep. GitHub pauses scheduled workflows after 60 days without commits; re-enable it under the Actions tab.
- `.github/workflows/backup.yml` makes an encrypted database backup every Sunday, kept as a workflow artifact for 90 days. It needs the `BACKUP_DATABASE_URL` and `BACKUP_PASSPHRASE` repository secrets; the file explains how to restore.
- The site's address must be listed under Firebase → Authentication → Settings → Authorized domains for Google sign-in.

## Tests

```sh
npm test
```

Runs unit tests and API tests against the real server with an in-memory Postgres ([PGlite](https://pglite.dev/)), so no database account is needed. GitHub Actions runs the same on every push and pull request (`.github/workflows/ci.yml`).

## API

| Method | Path | Notes |
|---|---|---|
| `GET` | `/api/reports` | Latest 500 reports, newest first |
| `POST` | `/api/reports` | Create a report. Rate-limited; a sign-in token is optional |
| `POST` | `/api/reports/:id/clear` | Mark an incident resolved after community confirmation. Rate-limited |
| `DELETE` | `/api/reports/:id` | Author or the admin only; requires a sign-in token |
| `POST` | `/api/reports/:id/confirm` | Confirm a post as useful or seen (one per person) |
| `POST` | `/api/reports/:id/flag` | Report a problem (one per person; 3 hide the report) |
| `GET` | `/api/hotspots` | Flood-prone spots shown on the map |
| `GET` | `/api/met-warnings` | Current MET Malaysia warnings that cover Puncak Alam |
| `GET` | `/api/me` | The signed-in user's id and admin flag |

The server only serves `index.html` and `firebase-applet-config.json` to browsers. Server code, `src/` and `node_modules/` are never exposed.

## Map data

Map tiles © [OpenFreeMap](https://openfreemap.org/), © [OpenMapTiles](https://openmaptiles.org/), data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Only posts with an exact location pin appear on the map.
