-- Clasificaciones de productos y servicios. Dueño: erp_migrator.
-- Se puede volver a ejecutar sin error y sin borrar datos.

INSERT INTO permissions (code, description) VALUES
  ('catalog.items.read', 'Consultar la lista y la ficha de productos y servicios, y los catálogos de unidades y clasificaciones de esa empresa'),
  ('catalog.classifications.manage', 'Alta, edición y activación o inactivación de clasificaciones de productos y servicios')
ON CONFLICT (code) DO UPDATE SET description = EXCLUDED.description;

INSERT INTO role_permissions (tenant_id, role_id, permission_code, created_by, created_at)
SELECT r.tenant_id, r.id, 'catalog.classifications.manage', r.created_by, now()
FROM roles r
WHERE r.is_seed = true AND r.code = 'company_admin'
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS catalog_classifications (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  code text NOT NULL,
  name text NOT NULL,
  manufacturable boolean NOT NULL,
  status text NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL,
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT catalog_classifications_code_normalized_chk CHECK (code = upper(btrim(code))),
  CONSTRAINT catalog_classifications_code_chk CHECK (code <> ''),
  CONSTRAINT catalog_classifications_name_chk CHECK (btrim(name) <> ''),
  CONSTRAINT catalog_classifications_status_chk CHECK (status IN ('activa', 'inactiva'))
);

CREATE UNIQUE INDEX IF NOT EXISTS catalog_classifications_code_uidx
  ON catalog_classifications (tenant_id, code);
CREATE INDEX IF NOT EXISTS catalog_classifications_tenant_idx ON catalog_classifications (tenant_id);
CREATE INDEX IF NOT EXISTS catalog_classifications_tenant_status_idx
  ON catalog_classifications (tenant_id, status);

ALTER TABLE catalog_classifications OWNER TO erp_migrator;
ALTER TABLE catalog_classifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE catalog_classifications FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS catalog_classifications_isolation ON catalog_classifications;
CREATE POLICY catalog_classifications_isolation ON catalog_classifications
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());

REVOKE ALL ON TABLE catalog_classifications FROM PUBLIC;
REVOKE ALL ON TABLE catalog_classifications FROM erp_app;
REVOKE ALL ON TABLE catalog_classifications FROM erp_jobs;
GRANT SELECT, INSERT, UPDATE ON TABLE catalog_classifications TO erp_app;
REVOKE DELETE, TRUNCATE ON TABLE catalog_classifications FROM erp_app;

CREATE OR REPLACE FUNCTION catalog_classifications_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
     OR NEW.code IS DISTINCT FROM OLD.code
     OR NEW.created_by IS DISTINCT FROM OLD.created_by
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'catalog classification identity locked';
  END IF;
  IF NEW.status NOT IN ('activa', 'inactiva') THEN
    RAISE EXCEPTION 'invalid catalog classification status';
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION catalog_classifications_guard() OWNER TO erp_migrator;

DROP TRIGGER IF EXISTS catalog_classifications_guard ON catalog_classifications;
CREATE TRIGGER catalog_classifications_guard
  BEFORE UPDATE ON catalog_classifications
  FOR EACH ROW
  EXECUTE FUNCTION catalog_classifications_guard();

ALTER TABLE catalog_items ADD COLUMN IF NOT EXISTS classification_id uuid NULL;

INSERT INTO catalog_classifications (
  id, tenant_id, code, name, manufacturable, status,
  created_by, created_at, updated_by, updated_at
)
SELECT uuidv7(), seeded.tenant_id, 'GEN', 'General', true, 'activa',
       seeded.user_id, now(), seeded.user_id, now()
FROM (
  SELECT DISTINCT ON (u.tenant_id) u.tenant_id, usr.id AS user_id
  FROM catalog_units u
  JOIN users usr ON usr.tenant_id = u.tenant_id
  ORDER BY u.tenant_id, usr.created_at, usr.id
) AS seeded
WHERE NOT EXISTS (
  SELECT 1
  FROM catalog_classifications c
  WHERE c.tenant_id = seeded.tenant_id AND c.code = 'GEN'
);

ALTER TABLE catalog_items DISABLE TRIGGER catalog_items_lifecycle_guard;

UPDATE catalog_items i
SET classification_id = c.id
FROM catalog_classifications c
WHERE i.classification_id IS NULL
  AND c.tenant_id = i.tenant_id
  AND c.code = 'GEN';

ALTER TABLE catalog_items ENABLE TRIGGER catalog_items_lifecycle_guard;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM catalog_items WHERE classification_id IS NULL
  ) THEN
    RAISE EXCEPTION 'catalog_items.classification_id backfill incomplete';
  END IF;
END
$$;

ALTER TABLE catalog_items ALTER COLUMN classification_id SET NOT NULL;

ALTER TABLE catalog_items DROP CONSTRAINT IF EXISTS catalog_items_classification_fk;
ALTER TABLE catalog_items
  ADD CONSTRAINT catalog_items_classification_fk
  FOREIGN KEY (classification_id) REFERENCES catalog_classifications(id);

CREATE INDEX IF NOT EXISTS catalog_items_tenant_classification_idx
  ON catalog_items (tenant_id, classification_id);

CREATE OR REPLACE FUNCTION catalog_items_lifecycle_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.status IN ('anulado', 'descartado') THEN
    RAISE EXCEPTION 'catalog item lifecycle locked';
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
     OR NEW.created_by IS DISTINCT FROM OLD.created_by
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'catalog item identity locked';
  END IF;

  IF OLD.status = 'borrador' THEN
    IF NEW.status NOT IN ('borrador', 'confirmado', 'descartado') THEN
      RAISE EXCEPTION 'invalid draft transition';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status = 'confirmado' AND NEW.status = 'anulado' THEN
    IF NEW.sku IS DISTINCT FROM OLD.sku
       OR NEW.name IS DISTINCT FROM OLD.name
       OR NEW.item_type IS DISTINCT FROM OLD.item_type
       OR NEW.unit_id IS DISTINCT FROM OLD.unit_id
       OR NEW.lot_tracked IS DISTINCT FROM OLD.lot_tracked
       OR NEW.classification_id IS DISTINCT FROM OLD.classification_id THEN
      RAISE EXCEPTION 'void cannot rewrite catalog item fields';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status = 'confirmado' AND NEW.status = 'confirmado' THEN
    IF NEW.sku IS DISTINCT FROM OLD.sku
       OR NEW.item_type IS DISTINCT FROM OLD.item_type
       OR NEW.lot_tracked IS DISTINCT FROM OLD.lot_tracked
       OR NEW.classification_id IS DISTINCT FROM OLD.classification_id THEN
      RAISE EXCEPTION 'confirmed catalog item only name and unit can change';
    END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'invalid catalog item transition';
END;
$$;

ALTER FUNCTION catalog_items_lifecycle_guard() OWNER TO erp_migrator;

DROP TRIGGER IF EXISTS catalog_items_lifecycle_guard ON catalog_items;
CREATE TRIGGER catalog_items_lifecycle_guard
  BEFORE UPDATE ON catalog_items
  FOR EACH ROW
  EXECUTE FUNCTION catalog_items_lifecycle_guard();
