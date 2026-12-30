-- Padrón de catálogo y unidades de medida. Dueño: erp_migrator.
-- No reescribe migraciones ya aplicadas.

INSERT INTO permissions (code, description) VALUES
  ('catalog.items.read', 'Consultar la lista y la ficha de artículos, y el catálogo de unidades de esa empresa'),
  ('catalog.items.draft', 'Crear y editar un borrador de artículo'),
  ('catalog.items.edit', 'Corregir el nombre o la unidad de un artículo confirmado'),
  ('catalog.items.confirm', 'Confirmar un borrador de artículo'),
  ('catalog.items.discard', 'Descartar un borrador de artículo que nunca fue confirmado'),
  ('catalog.items.void', 'Anular un artículo confirmado, con motivo'),
  ('catalog.items.import', 'Importar el catálogo desde xlsx'),
  ('catalog.units.manage', 'Alta, edición de nombre y activación o inactivación de unidades de medida')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (tenant_id, role_id, permission_code, created_by, created_at)
SELECT r.tenant_id, r.id, p.permission_code, r.created_by, now()
FROM roles r
JOIN (
  VALUES
    ('company_admin', 'catalog.items.read'),
    ('company_admin', 'catalog.items.draft'),
    ('company_admin', 'catalog.items.edit'),
    ('company_admin', 'catalog.items.confirm'),
    ('company_admin', 'catalog.items.discard'),
    ('company_admin', 'catalog.items.void'),
    ('company_admin', 'catalog.items.import'),
    ('company_admin', 'catalog.units.manage'),
    ('captura', 'catalog.items.read'),
    ('captura', 'catalog.items.draft'),
    ('almacen', 'catalog.items.read'),
    ('tecnico_campo', 'catalog.items.read'),
    ('solo_lectura', 'catalog.items.read')
) AS p(role_code, permission_code) ON r.code = p.role_code
WHERE r.is_seed = true
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS catalog_units (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  code text NOT NULL,
  name text NOT NULL,
  status text NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL,
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT catalog_units_code_normalized_chk CHECK (code = upper(btrim(code))),
  CONSTRAINT catalog_units_code_chk CHECK (code <> ''),
  CONSTRAINT catalog_units_name_chk CHECK (btrim(name) <> ''),
  CONSTRAINT catalog_units_status_chk CHECK (status IN ('activa', 'inactiva'))
);

CREATE UNIQUE INDEX IF NOT EXISTS catalog_units_code_uidx
  ON catalog_units (tenant_id, code);
CREATE INDEX IF NOT EXISTS catalog_units_tenant_idx ON catalog_units (tenant_id);
CREATE INDEX IF NOT EXISTS catalog_units_tenant_status_idx ON catalog_units (tenant_id, status);

ALTER TABLE catalog_units OWNER TO erp_migrator;
ALTER TABLE catalog_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE catalog_units FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS catalog_units_isolation ON catalog_units;
CREATE POLICY catalog_units_isolation ON catalog_units
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());

REVOKE ALL ON TABLE catalog_units FROM PUBLIC;
REVOKE ALL ON TABLE catalog_units FROM erp_app;
REVOKE ALL ON TABLE catalog_units FROM erp_jobs;
GRANT SELECT, INSERT, UPDATE ON TABLE catalog_units TO erp_app;
REVOKE DELETE, TRUNCATE ON TABLE catalog_units FROM erp_app;

CREATE TABLE IF NOT EXISTS catalog_items (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  sku text NOT NULL,
  name text NOT NULL,
  item_type text NOT NULL,
  unit_id uuid NOT NULL REFERENCES catalog_units(id),
  lot_tracked boolean NOT NULL,
  status text NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL,
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT catalog_items_sku_normalized_chk CHECK (sku = upper(btrim(sku))),
  CONSTRAINT catalog_items_sku_chk CHECK (sku <> ''),
  CONSTRAINT catalog_items_name_chk CHECK (btrim(name) <> ''),
  CONSTRAINT catalog_items_type_chk CHECK (item_type IN ('producto', 'servicio')),
  CONSTRAINT catalog_items_service_lot_chk CHECK (
    item_type <> 'servicio' OR lot_tracked = false
  ),
  CONSTRAINT catalog_items_status_chk CHECK (status IN ('borrador', 'confirmado', 'anulado', 'descartado'))
);

CREATE UNIQUE INDEX IF NOT EXISTS catalog_items_sku_uidx
  ON catalog_items (tenant_id, sku);
CREATE INDEX IF NOT EXISTS catalog_items_tenant_idx ON catalog_items (tenant_id);
CREATE INDEX IF NOT EXISTS catalog_items_tenant_status_idx ON catalog_items (tenant_id, status);
CREATE INDEX IF NOT EXISTS catalog_items_tenant_unit_idx ON catalog_items (tenant_id, unit_id);

ALTER TABLE catalog_items OWNER TO erp_migrator;
ALTER TABLE catalog_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE catalog_items FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS catalog_items_isolation ON catalog_items;
CREATE POLICY catalog_items_isolation ON catalog_items
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());

REVOKE ALL ON TABLE catalog_items FROM PUBLIC;
REVOKE ALL ON TABLE catalog_items FROM erp_app;
REVOKE ALL ON TABLE catalog_items FROM erp_jobs;
GRANT SELECT, INSERT, UPDATE ON TABLE catalog_items TO erp_app;
REVOKE DELETE, TRUNCATE ON TABLE catalog_items FROM erp_app;

CREATE OR REPLACE FUNCTION catalog_units_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
     OR NEW.code IS DISTINCT FROM OLD.code
     OR NEW.created_by IS DISTINCT FROM OLD.created_by
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'catalog unit identity locked';
  END IF;
  IF NEW.status NOT IN ('activa', 'inactiva') THEN
    RAISE EXCEPTION 'invalid catalog unit status';
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION catalog_units_guard() OWNER TO erp_migrator;

DROP TRIGGER IF EXISTS catalog_units_guard ON catalog_units;
CREATE TRIGGER catalog_units_guard
  BEFORE UPDATE ON catalog_units
  FOR EACH ROW
  EXECUTE FUNCTION catalog_units_guard();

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
       OR NEW.lot_tracked IS DISTINCT FROM OLD.lot_tracked THEN
      RAISE EXCEPTION 'void cannot rewrite catalog item fields';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status = 'confirmado' AND NEW.status = 'confirmado' THEN
    IF NEW.sku IS DISTINCT FROM OLD.sku
       OR NEW.item_type IS DISTINCT FROM OLD.item_type
       OR NEW.lot_tracked IS DISTINCT FROM OLD.lot_tracked THEN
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
