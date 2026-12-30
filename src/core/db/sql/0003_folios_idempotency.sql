-- Series de folios e idempotencia. Dueño: erp_migrator.
-- No reescribe las migraciones de login, RLS y shell.

CREATE TABLE IF NOT EXISTS folio_series (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  branch_id uuid NOT NULL REFERENCES branches(id),
  document_type text NOT NULL,
  prefix text NOT NULL,
  pad_length integer NOT NULL,
  next_number bigint NOT NULL,
  status text NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL,
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT folio_series_prefix_normalized_chk CHECK (prefix = upper(btrim(prefix))),
  CONSTRAINT folio_series_prefix_pattern_chk CHECK (prefix ~ '^[A-Z0-9]+$'),
  CONSTRAINT folio_series_pad_length_chk CHECK (pad_length >= 1 AND pad_length <= 12),
  CONSTRAINT folio_series_next_number_chk CHECK (next_number >= 1),
  CONSTRAINT folio_series_document_type_chk CHECK (document_type ~ '^[a-z][a-z0-9_]*$'),
  CONSTRAINT folio_series_status_chk CHECK (status IN ('activa', 'inactiva'))
);

CREATE UNIQUE INDEX IF NOT EXISTS folio_series_active_uidx
  ON folio_series (tenant_id, branch_id, document_type)
  WHERE status = 'activa';

CREATE INDEX IF NOT EXISTS folio_series_tenant_branch_idx
  ON folio_series (tenant_id, branch_id);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  user_id uuid NOT NULL REFERENCES users(id),
  client_operation_id uuid NOT NULL,
  payload_hash text NOT NULL,
  status text NOT NULL,
  attempt_id uuid NOT NULL,
  lease_until timestamptz NOT NULL,
  response jsonb NULL,
  created_at timestamptz NOT NULL,
  completed_at timestamptz NULL,
  PRIMARY KEY (tenant_id, client_operation_id),
  CONSTRAINT idempotency_keys_tenant_op_uidx UNIQUE (tenant_id, client_operation_id),
  CONSTRAINT idempotency_keys_status_chk CHECK (status IN ('in_progress', 'completed')),
  CONSTRAINT idempotency_keys_payload_hash_chk CHECK (payload_hash ~ '^[0-9a-f]{64}$')
);

CREATE INDEX IF NOT EXISTS idempotency_keys_lease_idx
  ON idempotency_keys (status, lease_until);

ALTER TABLE folio_series OWNER TO erp_migrator;
ALTER TABLE idempotency_keys OWNER TO erp_migrator;

ALTER TABLE folio_series ENABLE ROW LEVEL SECURITY;
ALTER TABLE folio_series FORCE ROW LEVEL SECURITY;
ALTER TABLE idempotency_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE idempotency_keys FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS folio_series_isolation ON folio_series;
CREATE POLICY folio_series_isolation ON folio_series
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());

DROP POLICY IF EXISTS idempotency_keys_isolation ON idempotency_keys;
CREATE POLICY idempotency_keys_isolation ON idempotency_keys
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());

REVOKE ALL ON TABLE folio_series, idempotency_keys FROM PUBLIC;
REVOKE ALL ON TABLE folio_series, idempotency_keys FROM erp_app;
REVOKE ALL ON TABLE folio_series, idempotency_keys FROM erp_jobs;

GRANT SELECT, INSERT, UPDATE ON TABLE folio_series TO erp_app;
GRANT SELECT, INSERT, UPDATE ON TABLE idempotency_keys TO erp_app;
REVOKE DELETE, TRUNCATE ON TABLE folio_series FROM erp_app;
REVOKE DELETE, TRUNCATE ON TABLE idempotency_keys FROM erp_app;

GRANT SELECT, DELETE ON TABLE idempotency_keys TO erp_jobs;
