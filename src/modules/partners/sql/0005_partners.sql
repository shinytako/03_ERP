-- Padrón de terceros. Dueño: erp_migrator.
-- No reescribe migraciones ya aplicadas.

INSERT INTO permissions (code, description) VALUES
  ('partners.parties.read', 'Consultar la lista y la ficha de terceros de esa empresa'),
  ('partners.parties.draft', 'Crear y editar un borrador de tercero'),
  ('partners.parties.edit', 'Corregir el RFC capturado de un tercero confirmado'),
  ('partners.parties.confirm', 'Confirmar un borrador de tercero'),
  ('partners.parties.discard', 'Descartar un borrador de tercero que nunca fue confirmado'),
  ('partners.parties.void', 'Anular un tercero confirmado, con motivo'),
  ('partners.parties.import', 'Importar el padrón de terceros desde xlsx')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (tenant_id, role_id, permission_code, created_by, created_at)
SELECT r.tenant_id, r.id, p.permission_code, r.created_by, now()
FROM roles r
JOIN (
  VALUES
    ('company_admin', 'partners.parties.read'),
    ('company_admin', 'partners.parties.draft'),
    ('company_admin', 'partners.parties.edit'),
    ('company_admin', 'partners.parties.confirm'),
    ('company_admin', 'partners.parties.discard'),
    ('company_admin', 'partners.parties.void'),
    ('company_admin', 'partners.parties.import'),
    ('captura', 'partners.parties.read'),
    ('captura', 'partners.parties.draft'),
    ('almacen', 'partners.parties.read'),
    ('tecnico_campo', 'partners.parties.read'),
    ('solo_lectura', 'partners.parties.read')
) AS p(role_code, permission_code) ON r.code = p.role_code
WHERE r.is_seed = true
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS parties (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  display_name text NOT NULL,
  person_type text NOT NULL,
  rfc text NOT NULL,
  rfc_source text NOT NULL,
  rfc_origin text NULL,
  status text NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL,
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT parties_display_name_chk CHECK (btrim(display_name) <> ''),
  CONSTRAINT parties_person_type_chk CHECK (person_type IN ('fisica', 'moral')),
  CONSTRAINT parties_rfc_normalized_chk CHECK (rfc = upper(btrim(rfc))),
  CONSTRAINT parties_rfc_len_chk CHECK (char_length(rfc) IN (12, 13)),
  CONSTRAINT parties_rfc_pattern_chk CHECK (rfc ~ '^[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{3}$'),
  CONSTRAINT parties_rfc_source_chk CHECK (rfc_source IN ('capturado', 'generico')),
  CONSTRAINT parties_rfc_origin_chk CHECK (
    (rfc_source = 'generico' AND rfc_origin IN ('nacional', 'extranjero'))
    OR (rfc_source = 'capturado' AND rfc_origin IS NULL)
  ),
  CONSTRAINT parties_generic_rfc_chk CHECK (
    (rfc_source = 'generico' AND rfc_origin = 'nacional' AND rfc = 'XAXX010101000')
    OR (rfc_source = 'generico' AND rfc_origin = 'extranjero' AND rfc = 'XEXX010101000')
    OR (rfc_source = 'capturado')
  ),
  CONSTRAINT parties_status_chk CHECK (status IN ('borrador', 'confirmado', 'anulado', 'descartado'))
);

CREATE INDEX IF NOT EXISTS parties_tenant_idx ON parties (tenant_id);
CREATE INDEX IF NOT EXISTS parties_tenant_status_idx ON parties (tenant_id, status);

CREATE UNIQUE INDEX IF NOT EXISTS parties_tenant_captured_rfc_uidx
  ON parties (tenant_id, rfc)
  WHERE rfc_source = 'capturado'
    AND rfc NOT IN ('XAXX010101000', 'XEXX010101000');

ALTER TABLE parties OWNER TO erp_migrator;
ALTER TABLE parties ENABLE ROW LEVEL SECURITY;
ALTER TABLE parties FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS parties_isolation ON parties;
CREATE POLICY parties_isolation ON parties
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());

REVOKE ALL ON TABLE parties FROM PUBLIC;
REVOKE ALL ON TABLE parties FROM erp_app;
REVOKE ALL ON TABLE parties FROM erp_jobs;
GRANT SELECT, INSERT, UPDATE ON TABLE parties TO erp_app;
REVOKE DELETE, TRUNCATE ON TABLE parties FROM erp_app;

CREATE OR REPLACE FUNCTION parties_lifecycle_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.status IN ('anulado', 'descartado') THEN
    RAISE EXCEPTION 'party lifecycle locked';
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
     OR NEW.created_by IS DISTINCT FROM OLD.created_by
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'party identity locked';
  END IF;

  IF OLD.status = 'borrador' THEN
    IF NEW.status NOT IN ('borrador', 'confirmado', 'descartado') THEN
      RAISE EXCEPTION 'invalid draft transition';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status = 'confirmado' AND NEW.status = 'anulado' THEN
    IF NEW.display_name IS DISTINCT FROM OLD.display_name
       OR NEW.person_type IS DISTINCT FROM OLD.person_type
       OR NEW.rfc IS DISTINCT FROM OLD.rfc
       OR NEW.rfc_source IS DISTINCT FROM OLD.rfc_source
       OR NEW.rfc_origin IS DISTINCT FROM OLD.rfc_origin THEN
      RAISE EXCEPTION 'void cannot rewrite party fields';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status = 'confirmado' AND NEW.status = 'confirmado' THEN
    IF NEW.display_name IS DISTINCT FROM OLD.display_name
       OR NEW.person_type IS DISTINCT FROM OLD.person_type THEN
      RAISE EXCEPTION 'confirmed party only rfc can change';
    END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'invalid party transition';
END;
$$;

ALTER FUNCTION parties_lifecycle_guard() OWNER TO erp_migrator;

DROP TRIGGER IF EXISTS parties_lifecycle_guard ON parties;
CREATE TRIGGER parties_lifecycle_guard
  BEFORE UPDATE ON parties
  FOR EACH ROW
  EXECUTE FUNCTION parties_lifecycle_guard();
