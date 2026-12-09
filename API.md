# Opportunity Scout API

Requests and responses use JSON unless the CSV format is selected. A private Site accepts the signed-in owner's session. A machine needs authorized Site transport access and the application bearer token. Set `AGENT_TOKEN` to a random server-side secret and `AGENT_OWNER_ID` to the intended Site identity. For self-hosting the bearer is bound to the configured workspace. Keep the token in a secret manager. Browser mutations are same-origin.

| Method | Route | Purpose |
| --- | --- | --- |
| POST | `/api/sources/{source}/test` | Verify configured retrieval; no opportunity writes |
| POST | `/api/research/packet` | Prepare a selected Work packet with `ids` |
| POST | `/api/research/import` | Save reviewed research in the owner UI |
| POST | `/api/opportunities/{id}/research` | Run optional approved Firecrawl company-page evidence |
| POST | `/mcp` | Private Site read-only Work tools |
| GET | `/api/bootstrap` | Workspace preferences, sources, filter presets and metrics |
| POST | `/api/scans` | Queue a scan or return the existing active job |
| GET | `/api/scans/{id}` | Get state, source progress and counts |
| POST | `/api/scans/{id}/cancel` | Cancel queued work and prevent further writes |
| POST | `/api/scans/{id}/resume` | Start or recover eligible source work |
| GET | `/api/opportunities?scan={id}` | List verified results for a scan |
| GET | `/api/opportunities/{id}` | Read evidence, analysis, notes and activity |
| PATCH | `/api/opportunities/{id}` | Set stage, saved state or tags |
| POST | `/api/opportunities/{id}/notes` | Append a note |
| GET | `/api/export?scan={id}&format=csv` | Export the selected view, CSV or JSON |
| PATCH | `/api/settings` | Update workspace configuration |
| POST | `/api/presets` | Save a named scan filter preset |
| POST | `/api/opportunities/{id}/handoff` | Request a handoff, or approve from a human session |
| GET | `/api/integration/events?after={epochMs}` | Read recent events. Deduplicate using event IDs. |
| POST | `/api/integration/webhook` | Accept signed research evidence for an approved handoff |
| POST | `/api/integration/tick` | Recover active scans for the configured bearer owner |

Example scan request:

```json
{
  "preset": "today",
  "timezone": "Africa/Lagos",
  "categories": ["automation", "webapp"],
  "sources": ["wwr", "hn", "github"],
  "limit": 20
}
```

Date presets are `today`, `yesterday`, `last3`, `last7`, `last30`, `date` and `range`. A custom date requires `start` and a range requires `start` and `end`, in ISO calendar format. Optional fields include `types`, `location`, `keyword`, `exclude`, `minScore`, `budget`, `currency`, `unit`, `contact`, `urgent` and `includeEmployment`. Use `dateMode=unverified` for the unverified section, `employment=1` for the separate employment view and `sort=score` for highest score first. Posting time is never inferred from the discovery or update time.

A country filter accepts explicit worldwide eligibility. `includeUnknownLocation: false` excludes candidates with unclear eligibility from new scans. Saved results expose `locationReview` independently of original date verification. For browsing without a scan ID, use `unknownLocation=0` with a location filter for strict eligibility.

Scan status includes persisted per-source counters. New source events expose `telemetry.outcomes` (counts by first exclusion reason or match outcome) and up to 16 `telemetry.samples` with the normalized listing title, original URL, date metadata, location and outcome. Earlier scans expose the counters that were originally saved.

A scan returns an ID and `existing`. Poll its URL until `complete`, `partial`, `failed` or `cancelled`, then read results and check every source's coverage. Use the original posting and qualification evidence in any external task. Handoffs are delivered as pull events. For example:

```json
{
  "kind": "handoff.approved",
  "data": {
    "schema": "opportunity-scout.handoff.v1",
    "task": "company_research",
    "state": "approved",
    "opportunityId": "<opportunity id>",
    "url": "<original posting URL>"
  }
}
```

Other task types are `crm_review`, `proposal_draft` and `lead_review`. Agents can propose tasks but cannot create a human approval. Outbound dispatch can consume approved events. An authorized research agent can return sourced claims using the signed webhook below.

## Research callback

Configure a random server-side `WEBHOOK_SECRET` and the agent owner. Use the ID of an approved `company_research` event. POST an exact UTF-8 JSON body with `id`, `type: "research.completed"`, `handoffId`, and `evidence`. Evidence is a list of objects with `field`, `value`, and an HTTP(S) source `url`. Supported fields include company website, industry, location and size, business email and phone, and professional profile. Field labels start with a capital letter as displayed in the app (for example, `Company website`).

Set `X-Scout-Timestamp` to the current Unix time in seconds and `X-Scout-Signature` to `sha256=<hex HMAC>`. Sign the timestamp, one period, then the exact body, using HMAC-SHA256. The callback rejects signatures outside a five-minute window and treats repeated delivery IDs as idempotent. The sender also needs the deployment's private transport authorization. For a Node deployment, use the configured agent bearer as the transport credential. Received claims are attributed to the external agent with their source links.


## V2 scan modes and Work research

Pass `mode` as `quick`, `targeted` (default) or `comprehensive`. Add employer slugs using the `boards` field on Settings as a map of `greenhouse`, `lever` and `ashby` to up to three slug strings each. Scan status includes per-source telemetry when observed. Unconfigured enabled sources are identified separately.

POST `{"ids":["<64-character opportunity ID>"]}` to prepare a packet. Copy the packet into Work or read it through the private Site MCP tool. POST the returned `opportunity-scout.research-results.v1` JSON to import reviewed evidence. Each entry needs an owner-scoped opportunity ID, a `facts` array of supported field/value/HTTPS URL/quote objects and a separate `interpretations` array of supported field/value objects. Both arrays can be individually empty. An import cannot overwrite dates, qualification, notes or saved status. External machine callbacks continue to use the signed, approved-handoff route.
