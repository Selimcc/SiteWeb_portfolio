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
assets/fonts/       Self-hosted Inter font
vercel.json         Vercel config (clean URLs)
workers/status/     Monitoring Worker → status.selim.ovh
workers/ask/        "Ask Selim" AI assistant Worker → ask.selim.ovh
```

## Editing content

Everything lives in `js/data.js`:

- **Add a project**: copy a block in `projects`, give it a unique `id` and a `cat` (`travail`, `apprentissage` or `fun`). Counters and tabs update automatically.
- **Hide a project** without deleting it: `hidden: true`.
- **Links**: `links: { github: "https://…", demo: "https://…" }`.
- **Image**: `image: "assets/projects/name.jpg"`.
- **Featured project** on the home view: `person.now`.
- **Live status**: `live: "<service id>"` makes the project badge follow its real state on status.selim.ovh (`workers/status/src/services.js`).
- `*text*` is rendered in the accent color.
- **Assistant button / status indicator**: `person.assistant` and `person.statusPage`. Remove a line to hide it.

## Shareable links

Each view and each project has its own URL: `/#presentation`, `/#projets`, `/#projets/pricer`, `/#parcours`, `/#competences`, `/#contact`.

## Run locally

Open `index.html`, or serve the folder:

```bash
npx serve .
```

## Deploy

Import the repository in Vercel (Framework preset: Other, no build command). Every push to `main` redeploys the site.

## Cloudflare Workers

Two small Workers live in `workers/`. Both run on the Workers **Free** plan: when a free quota runs out, requests fail instead of being billed.

**`workers/status`** → [status.selim.ovh](https://status.selim.ovh). Every 10 minutes it checks every site and app listed in `src/services.js` (portfolio, Shred and its MCP server, NeonPad, the Miles page, the `contact@` mail records, the domain expiry date). After two failed checks in a row it emails an alert, then a recovery email. It also sends domain renewal reminders (60, 30, 14, 7, 3 and 1 days before expiry) and a weekly summary on Mondays. Alerts go through Cloudflare Email Routing to the verified address set in `wrangler.jsonc`. To monitor a new project, add one line to `src/services.js`.

**`workers/ask`** → [ask.selim.ovh](https://ask.selim.ovh). A RAG assistant that answers recruiters from the portfolio content. Each night it reads `js/data.js` from the live site, splits it into one chunk per project or topic, embeds the chunks with `bge-m3` (Workers AI) and stores them in a SQLite Durable Object. Each question retrieves the closest chunks and streams an answer from Mistral Small 3.1, with the sources used. Guardrails: Llama Guard 3 screens each question, and a routing call sorts it (professional, playful, off-topic, private, refused) so that each kind gets its own instructions. Off-topic questions get a short, friendly redirect instead of an answer; sources are shown only for professional answers, and the Worker cuts replies that run too long (`src/guard.js`, tested with `npm test`). Daily quotas (100 questions in total, 15 per visitor) keep usage within the free Workers AI allowance. The portfolio opens it in a side panel (`?embed=1`).

Deployment uses Workers Builds: in the Cloudflare dashboard, *Workers & Pages → Create → Import a repository*, pick this repository and set the root directory to `workers/status` or `workers/ask`. Every push to `main` then redeploys the Worker, and the custom domain is created from `wrangler.jsonc`.

Run locally:

```bash
cd workers/status && npm install
npx wrangler dev --test-scheduled          # then: curl "http://localhost:8787/__scheduled"

cd workers/ask && npm install
npx wrangler dev --var MOCK_AI:1           # MOCK_AI=1: fake answers, no Workers AI calls
```
