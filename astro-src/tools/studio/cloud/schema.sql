CREATE TABLE IF NOT EXISTS studio_terms (
  kind TEXT NOT NULL CHECK (kind IN ('category', 'tags')),
  term_key TEXT NOT NULL,
  name TEXT NOT NULL,
  PRIMARY KEY (kind, term_key)
);

CREATE TABLE IF NOT EXISTS studio_snapshot (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  data TEXT NOT NULL,
  head TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS studio_jobs (
  id TEXT PRIMARY KEY,
  action TEXT NOT NULL,
  payload TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  result TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS studio_job_pending ON studio_jobs(status) WHERE status = 'pending';
