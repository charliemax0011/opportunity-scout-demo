# Changelog

## 2.1.0 · 2026-11-09

- Country scans now include explicitly worldwide listings. Matches without clear eligibility are labeled and can be excluded.
- Scan history shows collection and match counts. New scans retain per-source exclusion reasons and up to 16 linked sample listings per source.
- Added an optional read-only Apify dataset and task connector. It uses server-side secrets and does not start Actors.

## 2.0.1 · 2026-11-09

- Fixed the Discover header scan action so it submits the selected filters. Scan progress and submission errors appear above the filters on mobile.

## 2.0.0 · 2026-11-09

- Preserved the existing Site, owner scope, database schema, saved pipeline, exports and signed research callback.
- Added Freelancer Projects, Himalayas, Remotive, Jobicy and configurable Greenhouse, Lever and Ashby boards.
- Added independent source health tests, per-source request and date coverage, and Quick, Targeted and Comprehensive scans.
- Improved intent recognition and conservative date checks for future posts, reposts and employer feeds that expose only update metadata. Live marketplace checks tightened exclusions for SEO-led work, incidental website mentions, sales-partner solicitations, standalone security testing, content-writing gigs and generic talent pools.
- Removed the prior inference provider and redundant app login UI. Added Work research packets, manual evidence imports and private read-only MCP.
- Added optional, disabled-by-default Firecrawl company-page evidence. No Actor runs or billing changes.
- Fixed outgoing request redirect handling for the hosted Worker while rejecting redirect responses.
- Added repository agent instructions, source and plugin inventory, architecture and test coverage.

## 1.0.0 · 2026-11-09

- Released owner-private Sites dashboard with D1, We Work Remotely, Hacker News, GitHub Issues, strict date windows, pipeline and Node/SQLite deployment.
