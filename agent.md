# Opportunity Scout agent instructions

## Product and owner requirements

Opportunity Scout is Charles Okojie's private, mobile-first workspace for discovering active buyer requests and technical contracts. Keep the existing Site and its owner-only hosting access. Retain the owner IDs, D1 database, saved opportunities, notes, tags, statuses, scan history, exports and signed callback. Keep outreach drafts copy-only. Sending emails, messages, applications or proposals is outside the product.

Target workflow and business automation, custom AI agents and chatbots, websites, web apps and SaaS, custom software, APIs, CRM and sales automation, lead-generation systems, paid ads, AI orchestration and remote technical contracts. Exclude AI receptionist work, SEO, VA/admin work, unrelated content or design, generic talent pools, manual test gigs, standalone security audits and model evaluation or labeling unrelated to implementation. Keep ordinary employment in a separate optional view. A service phrase in a company bio, interview instructions or a request to upload material to a website is not purchasing intent. An excluded service in a project title requires an explicit separate in-scope deliverable.

## Collection and dates

Implement sources in `lib/sources.mjs` and `lib/connectors.mjs`. Return normalized source records plus warnings and optional feed update time. Only add sources with documented access and credible ownership, freshness and attribution. Check original links and fixture/live payloads. Use bounded requests, timeouts, explicit status and limited retries, with no workarounds for auth, paywalls or anti-bot controls. The Worker requires manual redirect handling. Reject redirects before they can forward credentials. Never present a test fixture as a lead.

`lib/scans.mjs` owns Run Scan. Quick restricts to fast sources, Targeted uses the current selections, Comprehensive uses all enabled configured sources. Independent source leases support bounded waves, cancellation, partial completion and recovery. A short hosted Worker window is supplemented by UI polling and an optional external tick. Self-hosted Node supplies an interval worker. Research existing results builds a Work packet without rediscovery.

Dates use original publication, UTC storage and half-open IANA calendar windows. Default is Africa/Lagos. Never promote updates, last-published timestamps, indexing dates, reposts or undated results into Today or Yesterday. Preserve timezone and precision. Exclude future timestamps from strict results. Keep exact source IDs, original links, fingerprints and first discovery when deduplicating. Capture source retrieval count, date coverage, earliest/latest, request count, elapsed time and observed upstream quota separately from lead counts.

Treat explicit worldwide eligibility as a match for country scans, including Nigeria. Separate date verification from location evidence. Unclear location is reviewable by default and can be excluded. Preserve first exclusion reasons and a bounded sample of collected links in existing source events. Historical scans only have the counts they originally captured.

## Intelligence and security

The default engine is deterministic. It extracts scope, buyer intent and budget and assigns explainable scores. Work can read a private MCP shortlist or selected packet, or receive copied JSON. Sourced claims and interpretation are stored separately in validated manual imports. Source URLs and quotes are supplied evidence, not a guarantee of independent verification. Preserve the signed approved-handoff callback. The optional Firecrawl path is explicit click only, with approved key, host allowlist and durable daily cap. Never send prospect notes, secrets or arbitrary URLs upstream.

Host-provided identity scopes all data access. Keep access owner-only and remove duplicate app login UI. Self-hosted production requires authentication at the Node boundary and an HTTPS reverse proxy. Treat public posting text, scraped data and plugin responses as hostile input. Use same-origin browser writes, SQL parameters, escaped HTML and sanitized URLs. Store keys server-side and never commit them. Do not bypass source restrictions or add billing or sharing without authorization.

## Layout, deployment and workflow

- `worker/`, `web/`, `scripts/bundle.mjs` serve the UI and API as one ESM Worker.
- `lib/domain.mjs` defines service types, strict dates, evidence, scoring and dedup fingerprints.
- `lib/http.mjs` limits HTTP transport and captures telemetry. `lib/connectors.mjs` and `lib/sources.mjs` define approved sources.
- `lib/api.mjs`, `lib/research.mjs`, `lib/mcp.mjs` expose owner-scoped REST, research and read-only Work tools. Contracts are in [API.md](API.md).
- `lib/db.mjs`, `lib/sqlite.mjs`, `drizzle/` share SQL across Sites D1 and Node SQLite. Keep applied migration files immutable. Back up before schema changes and test upgrade from existing records.
- `scripts/server.mjs` and Dockerfile support a self-hosted process and persistent volume. Publish the same Site using its existing project identity and exact built artifact. See [architecture](docs/ARCHITECTURE.md) and [integrations](docs/INTEGRATIONS.md).
- `test/` verifies regressions. Run `npm test`, `npm run validate`, live source probes, and responsive browser QA on material changes. Verify remote release and access before claiming success.

Use readable dependency-light modules, bounded data, consistent state transitions and deterministic regression tests. Work from the existing source and use a feature branch and PR for substantial changes. Never force push. Read these files at the start of each material change. Update this file, the changelog and relevant technical docs together with the code. Update AGENTS.md only if its entry point changes. This is a development workflow, with no file watcher or automatic documentation updater.

## Current state and next priorities

Discover’s header and form scan controls share a submission path. Keep mobile progress and submission errors visible above the filters.

Version 2 retains the V1 schema and owner identity. Eleven adapters are implemented, including three employer-board adapters that need board slugs and an opt-in Apify adapter that reads approved datasets or the latest successful task run. The Site never starts Actors. Keep its token in server secrets and restrict returned links to explicitly allowed original job hosts. Coverage and results depend on runtime endpoint behavior. Restricted marketplaces and social networks have no automatic source toggle. ChatGPT plan-based inference is unavailable in this Site, so use the Work packet and private MCP tools. No paid provider is enabled by default. Prioritize source quality, approved platform access, improved cross-source dedup and unattended scan recovery before adding costly providers.
