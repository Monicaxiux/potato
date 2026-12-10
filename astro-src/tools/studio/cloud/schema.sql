-- 分类已并入标签，kind 只剩 'tags'。已有库按下面的迁移脚本重建这张表。
CREATE TABLE IF NOT EXISTS studio_terms (
  kind TEXT NOT NULL CHECK (kind IN ('tags')),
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

-- 已有库的迁移：去掉分类行并把 kind 约束收紧到只有 'tags'。
-- SQLite 不能直接改 CHECK，只能重建表。可重复执行。
DROP TABLE IF EXISTS studio_terms_migrated;
CREATE TABLE studio_terms_migrated (
  kind TEXT NOT NULL CHECK (kind IN ('tags')),
  term_key TEXT NOT NULL,
  name TEXT NOT NULL,
  PRIMARY KEY (kind, term_key)
);
INSERT OR IGNORE INTO studio_terms_migrated (kind, term_key, name)
  SELECT kind, term_key, name FROM studio_terms WHERE kind = 'tags';
DROP TABLE studio_terms;
ALTER TABLE studio_terms_migrated RENAME TO studio_terms;
