CREATE TABLE IF NOT EXISTS work_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id TEXT NOT NULL,
  title TEXT NOT NULL,
  source_type TEXT NOT NULL,
  sanitized_source TEXT NOT NULL,
  summary_json JSONB NOT NULL,
  deliverables_json JSONB NOT NULL,
  questions_json JSONB NOT NULL,
  risks_json JSONB NOT NULL,
  reply_draft TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 days')
);

CREATE TABLE IF NOT EXISTS tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  work_item_id UUID NOT NULL REFERENCES work_items(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'medium',
  due_date TEXT,
  owner TEXT,
  status TEXT NOT NULL DEFAULT 'proposed',
  source_evidence TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_work_session_updated ON work_items (session_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_tasks_work_status ON tasks (work_item_id, status);