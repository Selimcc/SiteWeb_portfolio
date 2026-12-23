# Portfolio · Selim Jabnoun

Personal site: projects, experience, skills and contact. Static site, no framework and no build step: Vercel (or any static host) serves it as is.

## Structure

```
index.html          Page shell (SEO meta, layout, project panel)
css/styles.css      All styles. Colors, font and sizes are variables in :root
js/data.js          ALL THE CONTENT: profile, projects, experience, skills, links
js/app.js           Rendering and navigation (no need to touch it to edit content)
assets/photo.jpg    Profile photo
assets/cv.pdf       CV
assets/projects/    Optional project images (16:9)
assets/fonts/       Self-hosted fonts: Inter (text) and Bricolage Grotesque (titles and figures)
projets/<id>/       Standalone pages opened full screen from a project panel (3D architecture view)
vercel.json         Vercel config (clean URLs, rewrites for the private preview below)
api/joskoo-preview.js   Private client preview (see "Private previews")
lab/                Private, unlisted pages for client work (noindex)
workers/status/     Monitoring Worker → status.selim.ovh
workers/ask/        "Ask Selim" AI assistant Worker → ask.selim.ovh
```

## Editing content

Everything lives in `js/data.js`:

- **Add a project**: copy a block in `projects`, give it a unique `id` and a `cat` (`travail`, `apprentissage` or `fun`). Counters and tabs update automatically.
- **Hide a project** without deleting it: `hidden: true`.
- **Status**: `status` takes one of three values, each with its own badge color: `En ligne` (deployed and usable today), `En cours` (still being built) or `Terminé`. Put any nuance (concept, private beta…) in `where`.
- **Links**: `links: { github: "https://…", demo: "https://…" }`.
- **Full-screen view**: `links: { architecture: "projets/<id>/architecture.html" }` adds a *Voir l'architecture* button. The page is loaded in a full-screen iframe only when the button is clicked, with `?overlay` added to its address; it closes on Escape or when the page sends `postMessage({ type: "architecture:close" })`.
- **Cover image**: `image: "assets/projects/name.webp"` (16:9, 1600 × 900). Projects with a cover open their category in a showcase row; the others follow as compact cards. The cover is also shown at the top of the project panel.
- **Figure**: `figure: "assets/projects/name.webp"` with an optional `figureNote` caption shows a chart or diagram inside the project panel only (the card stays compact).
- **Featured project** on the home view: `person.now`.
- **Live status**: `live: "<service id>"` makes the project badge follow its real state on status.selim.ovh (`workers/status/src/services.js`).
- `*text*` is rendered in the accent color.
- **Assistant button / status indicator**: `person.assistant` and `person.statusPage`. Remove a line to hide it.

## Shareable links

Each view and each project has its own URL: `/#presentation`, `/#projets`, `/#projets/pricer`, `/#parcours`, `/#competences`, `/#contact`.

## Private previews

`lab/` holds unlisted pages shown to clients. They are not linked from the portfolio and are served with `X-Robots-Tag: noindex` (see `vercel.json`). The repository is public, so the addresses are hidden from search engines, not secret.

- `lab/joskoo-9f4c2/` : redesign proposal for joskoo.com. `index.html` is the pitch page. `/lab/joskoo-9f4c2/v/<version>/` is a live preview served by `api/joskoo-preview.js`: it fetches joskoo.com on each visit and adds the layer in `assets/` (`joskoo-pro.css`, one optional `joskoo-v-*.css` per version, and the `joskoo-icons.js`, `joskoo-blocks.js`, `joskoo-motion.js` scripts). Versions: `net`, `lumiere`, `atelier`, and `actuelle` for the untouched site; `?embed=1` hides the version bar, `?lite=1` keeps a single 3D scene. `comparer.html` shows several versions side by side with synchronized scrolling. The new versions load the 3D scene through `/lab/joskoo-9f4c2/fix/hero3d.js`, which applies two small fixes listed in `HERO_FIXES` in the function. To remove the preview: delete the folder, the function and the `lab` lines in `vercel.json`.

## Run locally

Open `index.html`, or serve the folder:

```bash
npx serve .
```

## Deploy

Import the repository in Vercel (Framework preset: Other, no build command). Every push to `main` redeploys the site.

## Cloudflare Workers

Two small Workers live in `workers/`. Both run on the Workers **Free** plan: when a free quota runs out, requests fail instead of being billed.

**`workers/status`** → [status.selim.ovh](https://status.selim.ovh). Every 10 minutes it checks every site and app listed in `src/services.js` (portfolio, Shred and its MCP server, Pricer and its API, NeonPad, the Miles page, the `contact@` mail records, the domain expiry date). After two failed checks in a row it emails an alert, then a recovery email. It also sends domain renewal reminders (60, 30, 14, 7, 3 and 1 days before expiry) and a weekly summary on Mondays. Alerts go through Cloudflare Email Routing to the verified address set in `wrangler.jsonc`. Checks go out through the public Internet like a visitor's request (`global_fetch_strictly_public` flag): without it, Cloudflare refuses a Worker's requests to another Worker of the same account, such as Shred on `workers.dev` (HTTP 404, error 1042). To monitor a new project, add one line to `src/services.js`.

**Audience.** The portfolio, Ask Selim and the status page measure their own audience, without cookies or third-party scripts. Each page sends a beacon to `status.selim.ovh/app/api/hit`: one on load (country and city from Cloudflare, referrer, device type, system, hour), then the sections and projects viewed and a few actions (CV opened, contact, LinkedIn, GitHub, project demos, questions to the assistant). The Worker only keeps daily totals in the Durable Object, for 13 months. Unique visitors are counted with a daily fingerprint (random salt renewed every day and deleted afterwards), and nothing is sent when the browser asks not to be tracked (Global Privacy Control, Do Not Track). Abuse is capped before anything is written: 500 beacons per IP per day, and 60,000 rows written per day for the audience as a whole, which leaves the monitoring its share of the free 100,000 (`src/monitor.js`; beacon parsing in `src/audience.js`, tested with `npm test`).

The music site [miles.selim.ovh](https://miles.selim.ovh) sends its beacons to the same place, but it is counted apart from the portfolio and has its own view in the dashboard (*Musique*): listeners, tracks started, seconds actually listened (sent every 15 seconds, skips do not count), tracks played to the end, where listeners come from, the hours they listen at, and shares and Instagram clicks. Track titles and covers are read from the site's `site.json`.

The figures are private and live at [status.selim.ovh/app/frequentation](https://status.selim.ovh/app/frequentation) (also a shortcut of the installed app). The page asks for a 6-digit code emailed to the alert address (valid 10 minutes, 5 attempts, one code per minute); the session then lasts 180 days in an `HttpOnly` cookie, the Durable Object only stores token hashes, and Selim's own visits are not counted while he is signed in. The status page footer links to it (*Espace privé*), so any device, a phone included, can sign in; each device signs in once, and from then on the status page also shows a *Fréquentation* link in its menu.

The dashboard (`src/dashboard.js`, `src/stats-client.js`) covers today, 7, 30 or 90 days, compared with the previous period once it was fully measured, for the portfolio sites or for the music site. It is live: while it is open, it keeps a WebSocket to the Durable Object (`/app/api/live`, signed-in session only, Hibernation API so an idle connection does not keep the object running), which pushes every counted beacon. The music view updates its figures in place and shows how many people are listening right now; the portfolio view reloads at most once a minute while people are browsing, and a full reload every 5 minutes keeps everything in line. Each portfolio project gets its views, unique visitors, average time, demo and code clicks and a trend line; opening a project shows where its visitors came from, their countries and devices. Below come the share of visitors who opened each section, where visitors arrive from, and the actions taken, including the kinds of questions asked to the assistant.

The status page is also an installable app (PWA, files under `/app/`, `src/app.js`): in Chrome or Edge, *Install* in the address bar opens it in its own window, pinned like any desktop app. The app icon shows the number of services down, it keeps checking while minimized, and offline it shows the last known state (network-first service worker, registered only by the installed app).

**`workers/ask`** → [ask.selim.ovh](https://ask.selim.ovh). A RAG assistant that answers recruiters from the portfolio content. Each night it reads `js/data.js` from the live site, splits it into one chunk per project or topic, embeds the chunks with `bge-m3` (Workers AI) and stores them in a SQLite Durable Object. Each question retrieves the closest chunks and streams an answer from Mistral Small 3.1, with the sources used. Guardrails: Llama Guard 3 screens each question, and a routing call sorts it (professional, playful, off-topic, private, refused) so that each kind gets its own instructions. Off-topic questions get a short, friendly redirect instead of an answer; sources are shown only for professional answers, and the Worker cuts replies that run too long (`src/guard.js`, tested with `npm test`). Daily quotas (90 questions in total, 15 per visitor) keep usage within the free Workers AI allowance. The portfolio opens it in a side panel (`?embed=1`).

**Traffic protection.** All Workers share the free plan's 100,000 requests per day, so abusive traffic is stopped as early as possible:

- *At the edge*: security rules on the `selim.ovh` zone (*Security → Security rules*). Only the proxied hostnames (`ask`, `status`) are concerned: the portfolio is served by Vercel through DNS-only records. Blocked requests never reach the Workers and do not count toward their quota. Both Workers have `workers_dev: false`, so no `*.workers.dev` address bypasses these rules.
  - Rate limiting (the free plan allows one rule): any IP sending more than 15 requests in 10 seconds is blocked for 10 seconds.
  - Custom rule "known pages and methods only": `ask` serves `/`, `/api/ask`, `/api/health` and `/robots.txt`; `status` serves `/`, `/api/status`, `/api/health`, `/favicon.svg`, `/inter.woff2`, `/robots.txt` and everything under `/app/`; methods are limited to GET, HEAD, POST and OPTIONS. Scanners probing `/wp-login.php` or `/.env` are stopped at the edge. **A new route must also be added to this rule.**
  - Custom rule "questions from the site only": `/api/ask` only accepts POST requests whose `Origin` is the portfolio or the assistant (plus CORS preflights).
- *Bot check*: Ask Selim uses Cloudflare Turnstile, invisible for almost every visitor. It turns on as soon as the `TURNSTILE_SITEKEY` and `TURNSTILE_SECRET` secrets exist on the Worker (no key in this repository). The first question carries a Turnstile token, checked with Siteverify; the Worker then returns a signed pass (HMAC, 30 minutes, bound to the visitor's IP), so later questions skip the check and nothing is stored. If Turnstile is unreachable or misconfigured, questions go through and the quotas still apply (`src/turnstile.js`).
- *Queue*: every question goes through the same Durable Object, which generates at most 4 answers at once (`CONCURRENCY`). Up to 8 more (`QUEUE_SIZE`) wait in arrival order for up to 25 seconds and see their position; beyond that, the visitor is asked to try again a minute later. A visitor who leaves is dropped from the queue, and an answer nobody reads stops being generated (`src/queue.js`).

The daily quotas (plus one question every 3 seconds at most per visitor) remain the last safeguard.

Deployment uses Workers Builds: in the Cloudflare dashboard, *Workers & Pages → Create → Import a repository*, pick this repository and set the root directory to `workers/status` or `workers/ask`. Every push to `main` then redeploys the Worker, and the custom domain is created from `wrangler.jsonc`.

Run locally:

```bash
cd workers/status && npm install
npx wrangler dev --test-scheduled          # then: curl "http://localhost:8787/__scheduled"

cd workers/ask && npm install
npx wrangler dev --var MOCK_AI:1           # MOCK_AI=1: fake answers, no Workers AI calls
```

## Animations

No library and no build step: everything uses the web platform, and each effect has a fallback.

- **View Transitions API** (`vt()` in `js/app.js`, rules at the end of `css/styles.css`): section changes, project cards moving when a filter changes, and a card growing into its project panel. Browsers without it get the simpler class-based animations. Each animated layer has an explicit `z-index` on its `::view-transition-group`: without it, an element that only exists in the new state (the veil behind a panel) is painted above everything else.
- **Scroll-driven animations** (CSS only, inside `@supports`): project cards reveal as they enter the screen, and a progress line under the filter bar.
- **Dot field** behind the page (`dotField()`): a canvas drawn only while visible.
- `prefers-reduced-motion` turns all of it off.
