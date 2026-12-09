CREATE TABLE users (id TEXT PRIMARY KEY, preferences TEXT NOT NULL DEFAULT '{}', created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE scans (
  id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id), options TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','running','complete','partial','failed','cancelled')),
  created_at INTEGER NOT NULL, started_at INTEGER, finished_at INTEGER, cancelled INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE UNIQUE INDEX scans_one_active ON scans(owner) WHERE state IN ('queued','running');
--> statement-breakpoint
CREATE INDEX scans_history ON scans(owner,created_at DESC);
--> statement-breakpoint
CREATE TABLE scan_sources (
  scan_id TEXT NOT NULL REFERENCES scans(id) ON DELETE CASCADE, source TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'queued',
  attempt INTEGER NOT NULL DEFAULT 0, lease_until INTEGER, started_at INTEGER, ended_at INTEGER,
  raw_count INTEGER NOT NULL DEFAULT 0, duplicate_count INTEGER NOT NULL DEFAULT 0, outside_count INTEGER NOT NULL DEFAULT 0,
  rejected_count INTEGER NOT NULL DEFAULT 0, qualified_count INTEGER NOT NULL DEFAULT 0, unverified_count INTEGER NOT NULL DEFAULT 0,
  message TEXT, PRIMARY KEY(scan_id,source)
);
--> statement-breakpoint
CREATE TABLE opportunities (
  id TEXT NOT NULL, owner TEXT NOT NULL REFERENCES users(id), title TEXT NOT NULL, company TEXT,
  posted_at INTEGER, post_day TEXT, precision TEXT NOT NULL, last_updated INTEGER,
  discovered_at INTEGER NOT NULL, checked_at INTEGER NOT NULL, score INTEGER NOT NULL, employment INTEGER NOT NULL,
  data TEXT NOT NULL, analysis TEXT NOT NULL, scoring TEXT NOT NULL,
  saved INTEGER NOT NULL DEFAULT 0, stage TEXT NOT NULL DEFAULT 'New', tags TEXT NOT NULL DEFAULT '[]',
  PRIMARY KEY(owner,id)
);
--> statement-breakpoint
CREATE INDEX opportunities_date ON opportunities(owner,posted_at DESC);
--> statement-breakpoint
CREATE INDEX opportunities_pipeline ON opportunities(owner,stage,saved);
--> statement-breakpoint
CREATE TABLE source_references (
  owner TEXT NOT NULL, source TEXT NOT NULL, external_id TEXT NOT NULL, opportunity_id TEXT NOT NULL,
  url TEXT NOT NULL, raw TEXT NOT NULL, first_seen INTEGER NOT NULL, last_seen INTEGER NOT NULL,
  PRIMARY KEY(owner,source,external_id),
  FOREIGN KEY(owner,opportunity_id) REFERENCES opportunities(owner,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX source_references_opportunity ON source_references(owner,opportunity_id);
--> statement-breakpoint
CREATE TABLE scan_results (
  owner TEXT NOT NULL, scan_id TEXT NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
  opportunity_id TEXT NOT NULL, verified INTEGER NOT NULL, first_discovery INTEGER NOT NULL, score INTEGER NOT NULL,
  PRIMARY KEY(scan_id,opportunity_id),
  FOREIGN KEY(owner,opportunity_id) REFERENCES opportunities(owner,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE notes (
  id TEXT PRIMARY KEY, owner TEXT NOT NULL, opportunity_id TEXT NOT NULL,
  body TEXT NOT NULL, created_at INTEGER NOT NULL,
  FOREIGN KEY(owner,opportunity_id) REFERENCES opportunities(owner,id) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX notes_opportunity ON notes(owner,opportunity_id,created_at DESC);
--> statement-breakpoint
CREATE TABLE events (
  id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id), kind TEXT NOT NULL,
  entity TEXT NOT NULL, data TEXT NOT NULL, created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX events_entity ON events(owner,entity,created_at DESC);
--> statement-breakpoint
CREATE TABLE presets (
  id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id),
  name TEXT NOT NULL, options TEXT NOT NULL, UNIQUE(owner,name)
);
