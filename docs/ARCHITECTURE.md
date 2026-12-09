# Architecture

```mermaid
flowchart TD
  UI["Private dashboard"] --> API["Owner-scoped REST API"]
  API --> DB["D1 or SQLite"]
  API --> Q["Persisted source leases"]
  Q --> Feed["Public source adapters"]
  Feed --> Rules["Dates, evidence, qualification"]
  Rules --> DB
  DB --> MCP["Read-only Work tools"]
  MCP --> W["ChatGPT Work research"]
  W --> Import["Validated research import"]
  Import --> DB
```

The same Worker handler, source code and SQL run on Sites D1 and Node SQLite. Sites provides the browser identity and owner-only access. Node verifies Basic or agent-bearer authentication, strips caller-supplied identity headers and assigns a single configured owner. Data remains owner-scoped in both modes. The server keeps source keys and optional agent credentials outside browser assets.

## Scanning

The API records scan options and per-source rows in one transaction. A partial unique index prevents two active scans for one owner. Each source acquires a lease and checks it when writing. Up to three sources process at a time per scan. Hosted requests stop starting new waves after a bounded window and status polling or an authorized tick resumes pending work. The self-hosted interval worker can recover independently of browser tabs. Source success, partial, timeout, cancelled and unavailable states are distinct.

Adapters collect a bounded number of active posts. Source-specific metadata is normalized before exact date eligibility, duplicate checking and qualification. Source observations and telemetry are linked to the existing scan and events tables. Strict Today/Yesterday queries use an inclusive start and exclusive end in the selected timezone. Last-updated metadata and uncertain dates are stored separately. Public feeds can be cached or delayed and cannot prove exhaustive coverage.

Per-source events retain a histogram of processing outcomes and a bounded sample of normalized public listing links, without storing full rejected descriptions. Older scans retain their original counters. Explicit worldwide eligibility passes country filters, while unclear eligibility is marked separately from date evidence. The optional Apify adapter reads approved dataset records over its fixed API origin using a server-side secret and validates the original listing host.

## Research

Work reads explicit packets of at most ten opportunities or a saved shortlist. Packets omit pipeline notes and private workspace metadata. They identify exact opportunity IDs, source evidence and import format. Imports require cited public HTTPS URLs and supporting quotes for factual claims. Interpretations stay separate. Imports record provenance, while independent verification remains a human or research-agent task. Signed agent callbacks retain approval, replay protection and owner binding. An optional Firecrawl click retrieves a same-origin public company homepage from an approved allowlist and stores an excerpt.

## Data and operations

The existing schema remains unchanged. Preferences carry board slugs and existing defaults. Source tests, telemetry and research are appended to the existing events table. No destructive or data-rewriting migration is needed. Existing production D1 and Site identities are preserved. Keep durable backups of self-hosted SQLite volumes and use the platform's supported recovery mechanism before future migrations. Run the offline tests and live probes separately. See the [integration inventory](INTEGRATIONS.md) and [API contracts](../API.md).
