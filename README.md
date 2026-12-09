# Opportunity Scout Demo

Opportunity Scout helps users find and organize business, freelance and employment opportunities. The dashboard lets users filter postings by service, source and date, review scored opportunities, save promising results and track their progress.

## Try the demo

**Live website:** [opportunity-scout-demo.vercel.app](https://opportunity-scout-demo.vercel.app)

The hosted demo uses clearly labeled sample listings and stores changes in your browser. It does not connect to a private workspace or send outreach. Live source scans and optional research integrations are available in the local application when configured.

## Run locally

Requires Node.js 24 or later.

```bash
npm test
npm run dev
```

Open http://localhost:3000.

## Build the public demo

```bash
npm run build:demo
```

Serve the generated `dist-demo` folder with a static web server. Vercel builds this folder directly from this repository.

## Project structure

- `web/` – HTML, CSS and JavaScript dashboard
- `lib/` – scanning, scoring, API and database logic
- `drizzle/` – database migrations
- `test/` – automated tests
- `scripts/` – local server and build commands

See [API.md](API.md) for the local API and [architecture notes](docs/ARCHITECTURE.md) for the application design.
