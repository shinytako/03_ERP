-- Archivos de importación. Dueño: erp_migrator.
-- No reescribe migraciones ya aplicadas.

CREATE TABLE IF NOT EXISTS import_files (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  module_key text NOT NULL,
  file_name text NOT NULL,
  object_key text NOT NULL,
  sha256 text NOT NULL,
  status text NOT NULL,
  row_count integer NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL,
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT import_files_module_chk CHECK (module_key IN ('partners', 'catalog')),
  CONSTRAINT import_files_status_chk CHECK (status IN ('pending', 'failed', 'completed')),
  CONSTRAINT import_files_sha256_chk CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  CONSTRAINT import_files_row_count_chk CHECK (row_count >= 0),
  CONSTRAINT import_files_object_key_chk CHECK (object_key LIKE tenant_id::text || '/%')
);

CREATE INDEX IF NOT EXISTS import_files_tenant_idx ON import_files (tenant_id);
CREATE INDEX IF NOT EXISTS import_files_tenant_status_idx ON import_files (tenant_id, status, created_at);

ALTER TABLE import_files OWNER TO erp_migrator;
ALTER TABLE import_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE import_files FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS import_files_isolation ON import_files;
CREATE POLICY import_files_isolation ON import_files
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());

REVOKE ALL ON TABLE import_files FROM PUBLIC;
REVOKE ALL ON TABLE import_files FROM erp_app;
REVOKE ALL ON TABLE import_files FROM erp_jobs;
GRANT SELECT, INSERT, UPDATE ON TABLE import_files TO erp_app;
REVOKE DELETE, TRUNCATE ON TABLE import_files FROM erp_app;
GRANT SELECT, UPDATE ON TABLE import_files TO erp_jobs;
