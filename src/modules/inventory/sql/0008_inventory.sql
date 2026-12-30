-- Almacén: almacenes, razones, lotes, movimientos, existencias y kardex. Dueño: erp_migrator.
-- No reescribe migraciones ya aplicadas.
-- product_id y party_id no llevan llave foránea: Almacén no toca tablas de Catálogo ni de Terceros.

INSERT INTO permissions (code, description) VALUES
  ('inventory.warehouses.read', 'Consultar almacenes; sin permiso de configuración, solo los asignados'),
  ('inventory.warehouses.manage', 'Alta, edición, inactivación y reactivación de almacenes, y asignación a cuentas'),
  ('inventory.reasons.read', 'Consultar el catálogo de razones de movimiento'),
  ('inventory.reasons.manage', 'Alta, edición de nombre e inactivación de razones que no sean semilla'),
  ('inventory.movements.read', 'Consultar movimientos de los almacenes asignados'),
  ('inventory.movements.draft', 'Crear y editar un borrador de movimiento en un almacén asignado'),
  ('inventory.movements.confirm', 'Confirmar un movimiento manual en un almacén asignado'),
  ('inventory.movements.discard', 'Descartar un borrador de movimiento que nunca fue confirmado'),
  ('inventory.movements.void', 'Anular un movimiento confirmado, con motivo y contra-movimiento'),
  ('inventory.kardex.read', 'Consultar existencias y kardex de los almacenes asignados')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (tenant_id, role_id, permission_code, created_by, created_at)
SELECT r.tenant_id, r.id, p.permission_code, r.created_by, now()
FROM roles r
JOIN (
  VALUES
    ('company_admin', 'inventory.warehouses.read'),
    ('company_admin', 'inventory.warehouses.manage'),
    ('company_admin', 'inventory.reasons.read'),
    ('company_admin', 'inventory.reasons.manage'),
    ('company_admin', 'inventory.movements.read'),
    ('company_admin', 'inventory.movements.draft'),
    ('company_admin', 'inventory.movements.confirm'),
    ('company_admin', 'inventory.movements.discard'),
    ('company_admin', 'inventory.movements.void'),
    ('company_admin', 'inventory.kardex.read'),
    ('almacen', 'inventory.warehouses.read'),
    ('almacen', 'inventory.reasons.read'),
    ('almacen', 'inventory.movements.read'),
    ('almacen', 'inventory.movements.draft'),
    ('almacen', 'inventory.movements.confirm'),
    ('almacen', 'inventory.movements.discard'),
    ('almacen', 'inventory.movements.void'),
    ('almacen', 'inventory.kardex.read'),
    ('captura', 'inventory.warehouses.read'),
    ('captura', 'inventory.reasons.read'),
    ('captura', 'inventory.movements.read'),
    ('captura', 'inventory.movements.draft'),
    ('tecnico_campo', 'inventory.warehouses.read'),
    ('tecnico_campo', 'inventory.kardex.read'),
    ('solo_lectura', 'inventory.warehouses.read'),
    ('solo_lectura', 'inventory.reasons.read'),
    ('solo_lectura', 'inventory.movements.read'),
    ('solo_lectura', 'inventory.kardex.read')
) AS p(role_code, permission_code) ON r.code = p.role_code
WHERE r.is_seed = true
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS warehouses (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  code text NOT NULL,
  name text NOT NULL,
  status text NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL,
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT warehouses_code_chk CHECK (code <> '' AND code = upper(btrim(code))),
  CONSTRAINT warehouses_name_chk CHECK (btrim(name) <> ''),
  CONSTRAINT warehouses_status_chk CHECK (status IN ('activo', 'inactivo'))
);
CREATE UNIQUE INDEX IF NOT EXISTS warehouses_code_uidx ON warehouses (tenant_id, code);

-- revoked_at: retiro de la asignación sin borrar la fila (decisión de Luis del 29 de diciembre de 2026).
CREATE TABLE IF NOT EXISTS user_warehouses (
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  user_id uuid NOT NULL REFERENCES users(id),
  warehouse_id uuid NOT NULL REFERENCES warehouses(id),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL,
  revoked_at timestamptz NULL,
  PRIMARY KEY (user_id, warehouse_id)
);
CREATE INDEX IF NOT EXISTS user_warehouses_tenant_warehouse_idx
  ON user_warehouses (tenant_id, warehouse_id);

CREATE TABLE IF NOT EXISTS movement_reasons (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  code text NOT NULL,
  name text NOT NULL,
  is_seed boolean NOT NULL,
  linked_module_key text NULL,
  status text NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL,
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT movement_reasons_code_chk CHECK (code ~ '^[0-9]{4}$'),
  CONSTRAINT movement_reasons_name_chk CHECK (btrim(name) <> ''),
  CONSTRAINT movement_reasons_status_chk CHECK (status IN ('activa', 'inactiva')),
  CONSTRAINT movement_reasons_seed_active_chk CHECK (NOT is_seed OR status = 'activa')
);
CREATE UNIQUE INDEX IF NOT EXISTS movement_reasons_code_uidx ON movement_reasons (tenant_id, code);

CREATE TABLE IF NOT EXISTS inventory_lots (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  warehouse_id uuid NOT NULL REFERENCES warehouses(id),
  product_id uuid NOT NULL,
  code text NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL,
  CONSTRAINT inventory_lots_code_chk CHECK (code <> '' AND code = upper(btrim(code)))
);
CREATE UNIQUE INDEX IF NOT EXISTS inventory_lots_code_uidx
  ON inventory_lots (tenant_id, warehouse_id, product_id, code);

CREATE TABLE IF NOT EXISTS inventory_movements (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  branch_id uuid NOT NULL REFERENCES branches(id),
  warehouse_id uuid NOT NULL REFERENCES warehouses(id),
  movement_type text NOT NULL,
  adjustment_direction text NULL,
  reason_id uuid NOT NULL REFERENCES movement_reasons(id),
  party_id uuid NULL,
  origin_type text NOT NULL,
  origin_folio text NULL,
  status text NOT NULL,
  folio text NULL,
  confirmed_at timestamptz NULL,
  reversed_movement_id uuid NULL REFERENCES inventory_movements(id),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL,
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT inventory_movements_type_chk
    CHECK (movement_type IN ('entrada', 'salida', 'ajuste', 'contra-movimiento')),
  CONSTRAINT inventory_movements_direction_chk CHECK (
    (movement_type = 'ajuste' AND adjustment_direction IS NOT NULL
      AND adjustment_direction IN ('aumento', 'disminucion'))
    OR (movement_type <> 'ajuste' AND adjustment_direction IS NULL)
  ),
  CONSTRAINT inventory_movements_origin_type_chk
    CHECK (origin_type IN ('interno', 'field_service', 'repair', 'manufacturing')),
  CONSTRAINT inventory_movements_origin_folio_chk CHECK (
    (origin_type = 'interno' AND origin_folio IS NULL)
    OR (origin_type <> 'interno' AND origin_folio IS NOT NULL
      AND origin_folio ~ '^[A-Z0-9]+-[0-9]+$')
  ),
  CONSTRAINT inventory_movements_status_chk
    CHECK (status IN ('borrador', 'confirmado', 'anulado', 'descartado')),
  CONSTRAINT inventory_movements_confirmed_chk CHECK (
    (status IN ('confirmado', 'anulado') AND folio IS NOT NULL AND confirmed_at IS NOT NULL)
    OR (status IN ('borrador', 'descartado') AND folio IS NULL AND confirmed_at IS NULL)
  ),
  CONSTRAINT inventory_movements_reversal_chk CHECK (
    (movement_type = 'contra-movimiento' AND reversed_movement_id IS NOT NULL AND status = 'confirmado')
    OR (movement_type <> 'contra-movimiento' AND reversed_movement_id IS NULL)
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS inventory_movements_reversed_uidx
  ON inventory_movements (reversed_movement_id) WHERE reversed_movement_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS inventory_movements_warehouse_idx
  ON inventory_movements (tenant_id, warehouse_id, id);
CREATE INDEX IF NOT EXISTS inventory_movements_origin_idx
  ON inventory_movements (tenant_id, origin_type, origin_folio);

-- removed_at: retiro de una partida de borrador sin borrar la fila (decisión de Luis del 29 de diciembre de 2026).
CREATE TABLE IF NOT EXISTS inventory_movement_lines (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  movement_id uuid NOT NULL REFERENCES inventory_movements(id),
  product_id uuid NOT NULL,
  lot_id uuid NULL REFERENCES inventory_lots(id),
  lot_code text NULL,
  quantity numeric(18,6) NOT NULL,
  quantity_scale smallint NOT NULL,
  unit_cost numeric(18,6) NULL,
  unit_cost_scale smallint NULL,
  line_amount numeric(18,6) NULL,
  line_amount_scale smallint NULL,
  removed_at timestamptz NULL,
  CONSTRAINT inventory_movement_lines_quantity_chk CHECK (quantity > 0),
  CONSTRAINT inventory_movement_lines_quantity_scale_chk CHECK (quantity_scale BETWEEN 0 AND 6),
  CONSTRAINT inventory_movement_lines_cost_chk CHECK (
    (unit_cost IS NULL AND unit_cost_scale IS NULL)
    OR (unit_cost >= 0 AND unit_cost_scale IS NOT NULL AND unit_cost_scale BETWEEN 0 AND 6)
  ),
  CONSTRAINT inventory_movement_lines_amount_chk CHECK (
    (line_amount IS NULL AND line_amount_scale IS NULL)
    OR (line_amount >= 0 AND line_amount_scale IS NOT NULL AND line_amount_scale BETWEEN 0 AND 6)
  ),
  CONSTRAINT inventory_movement_lines_lot_chk CHECK (
    (lot_code IS NULL AND lot_id IS NULL)
    OR (lot_code IS NOT NULL AND lot_code <> '' AND lot_code = upper(btrim(lot_code)))
  )
);
CREATE INDEX IF NOT EXISTS inventory_movement_lines_movement_idx
  ON inventory_movement_lines (tenant_id, movement_id);

CREATE TABLE IF NOT EXISTS inventory_balances (
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  warehouse_id uuid NOT NULL REFERENCES warehouses(id),
  product_id uuid NOT NULL,
  lot_id uuid NULL REFERENCES inventory_lots(id),
  quantity numeric(18,6) NOT NULL,
  quantity_scale smallint NOT NULL,
  unit_cost numeric(18,6) NOT NULL,
  unit_cost_scale smallint NOT NULL,
  stock_value numeric(18,6) NOT NULL,
  stock_value_scale smallint NOT NULL,
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT inventory_balances_quantity_chk CHECK (quantity >= 0),
  CONSTRAINT inventory_balances_cost_chk CHECK (unit_cost >= 0),
  CONSTRAINT inventory_balances_value_chk CHECK (stock_value >= 0),
  CONSTRAINT inventory_balances_zero_chk CHECK (quantity <> 0 OR stock_value = 0),
  CONSTRAINT inventory_balances_scales_chk CHECK (
    quantity_scale BETWEEN 0 AND 6
    AND unit_cost_scale BETWEEN 0 AND 6
    AND stock_value_scale BETWEEN 0 AND 6
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS inventory_balances_lot_uidx
  ON inventory_balances (tenant_id, warehouse_id, product_id, lot_id) WHERE lot_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS inventory_balances_no_lot_uidx
  ON inventory_balances (tenant_id, warehouse_id, product_id) WHERE lot_id IS NULL;
CREATE INDEX IF NOT EXISTS inventory_balances_product_idx
  ON inventory_balances (tenant_id, product_id);

CREATE TABLE IF NOT EXISTS inventory_kardex (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  warehouse_id uuid NOT NULL REFERENCES warehouses(id),
  product_id uuid NOT NULL,
  lot_id uuid NULL REFERENCES inventory_lots(id),
  movement_id uuid NOT NULL REFERENCES inventory_movements(id),
  folio text NOT NULL,
  movement_type text NOT NULL,
  reason_id uuid NOT NULL REFERENCES movement_reasons(id),
  origin_type text NOT NULL,
  origin_folio text NULL,
  flow text NOT NULL,
  quantity numeric(18,6) NOT NULL,
  quantity_scale smallint NOT NULL,
  balance_quantity numeric(18,6) NOT NULL,
  balance_quantity_scale smallint NOT NULL,
  unit_cost numeric(18,6) NOT NULL,
  unit_cost_scale smallint NOT NULL,
  line_amount numeric(18,6) NOT NULL,
  line_amount_scale smallint NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL,
  CONSTRAINT inventory_kardex_flow_chk CHECK (flow IN ('entrada', 'salida')),
  CONSTRAINT inventory_kardex_balance_chk CHECK (balance_quantity >= 0)
);
CREATE INDEX IF NOT EXISTS inventory_kardex_warehouse_idx
  ON inventory_kardex (tenant_id, warehouse_id, id);
CREATE INDEX IF NOT EXISTS inventory_kardex_product_idx
  ON inventory_kardex (tenant_id, product_id, warehouse_id, created_at);
CREATE INDEX IF NOT EXISTS inventory_kardex_movement_idx
  ON inventory_kardex (tenant_id, movement_id);

DO $$
DECLARE
  v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'warehouses', 'user_warehouses', 'movement_reasons', 'inventory_lots',
    'inventory_movements', 'inventory_movement_lines', 'inventory_balances', 'inventory_kardex'
  ] LOOP
    EXECUTE format('ALTER TABLE %I OWNER TO erp_migrator', v_table);
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', v_table);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', v_table);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', v_table || '_isolation', v_table);
    EXECUTE format(
      'CREATE POLICY %I ON %I USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id())',
      v_table || '_isolation', v_table
    );
    EXECUTE format('REVOKE ALL ON TABLE %I FROM PUBLIC, erp_app, erp_jobs', v_table);
  END LOOP;
END
$$;

GRANT SELECT, INSERT, UPDATE ON TABLE
  warehouses, user_warehouses, movement_reasons,
  inventory_movements, inventory_movement_lines, inventory_balances
TO erp_app;
GRANT SELECT, INSERT ON TABLE inventory_lots, inventory_kardex TO erp_app;
REVOKE DELETE, TRUNCATE ON TABLE
  warehouses, user_warehouses, movement_reasons, inventory_lots,
  inventory_movements, inventory_movement_lines, inventory_balances
FROM erp_app;
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE inventory_kardex FROM erp_app;

CREATE OR REPLACE FUNCTION warehouses_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF (NEW.id, NEW.tenant_id, NEW.code, NEW.created_by, NEW.created_at)
     IS DISTINCT FROM (OLD.id, OLD.tenant_id, OLD.code, OLD.created_by, OLD.created_at) THEN
    RAISE EXCEPTION 'warehouse identity locked';
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION warehouses_guard() OWNER TO erp_migrator;
DROP TRIGGER IF EXISTS warehouses_guard ON warehouses;
CREATE TRIGGER warehouses_guard
  BEFORE UPDATE ON warehouses
  FOR EACH ROW EXECUTE FUNCTION warehouses_guard();

CREATE OR REPLACE FUNCTION movement_reasons_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF (NEW.id, NEW.tenant_id, NEW.code, NEW.is_seed, NEW.created_by, NEW.created_at)
     IS DISTINCT FROM (OLD.id, OLD.tenant_id, OLD.code, OLD.is_seed, OLD.created_by, OLD.created_at) THEN
    RAISE EXCEPTION 'movement reason identity locked';
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION movement_reasons_guard() OWNER TO erp_migrator;
DROP TRIGGER IF EXISTS movement_reasons_guard ON movement_reasons;
CREATE TRIGGER movement_reasons_guard
  BEFORE UPDATE ON movement_reasons
  FOR EACH ROW EXECUTE FUNCTION movement_reasons_guard();

CREATE OR REPLACE FUNCTION inventory_movements_lifecycle_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'borrador' AND NEW.movement_type <> 'contra-movimiento' THEN
      RAISE EXCEPTION 'movement must start as draft';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status IN ('anulado', 'descartado') THEN
    RAISE EXCEPTION 'movement lifecycle locked';
  END IF;
  IF (NEW.id, NEW.tenant_id, NEW.created_by, NEW.created_at)
     IS DISTINCT FROM (OLD.id, OLD.tenant_id, OLD.created_by, OLD.created_at) THEN
    RAISE EXCEPTION 'movement identity locked';
  END IF;

  IF OLD.status = 'borrador' THEN
    IF NEW.status NOT IN ('borrador', 'confirmado', 'descartado')
       OR NEW.movement_type = 'contra-movimiento' THEN
      RAISE EXCEPTION 'invalid draft transition';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status = 'confirmado' AND NEW.status = 'anulado' THEN
    IF (NEW.branch_id, NEW.warehouse_id, NEW.movement_type, NEW.adjustment_direction, NEW.reason_id,
        NEW.party_id, NEW.origin_type, NEW.origin_folio, NEW.folio, NEW.confirmed_at, NEW.reversed_movement_id)
       IS DISTINCT FROM
       (OLD.branch_id, OLD.warehouse_id, OLD.movement_type, OLD.adjustment_direction, OLD.reason_id,
        OLD.party_id, OLD.origin_type, OLD.origin_folio, OLD.folio, OLD.confirmed_at, OLD.reversed_movement_id) THEN
      RAISE EXCEPTION 'void cannot rewrite movement fields';
    END IF;
    IF btrim(coalesce(current_setting('app.void_reason', true), '')) = '' THEN
      RAISE EXCEPTION 'void requires a reason';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM inventory_movements r WHERE r.reversed_movement_id = OLD.id) THEN
      RAISE EXCEPTION 'void requires its reversal';
    END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'invalid movement transition';
END;
$$;
ALTER FUNCTION inventory_movements_lifecycle_guard() OWNER TO erp_migrator;
DROP TRIGGER IF EXISTS inventory_movements_lifecycle_guard ON inventory_movements;
CREATE TRIGGER inventory_movements_lifecycle_guard
  BEFORE INSERT OR UPDATE ON inventory_movements
  FOR EACH ROW EXECUTE FUNCTION inventory_movements_lifecycle_guard();

-- Las partidas solo cambian mientras el movimiento es borrador. Las de un contra-movimiento
-- solo entran antes de que el original quede anulado, dentro de la misma transacción.
CREATE OR REPLACE FUNCTION inventory_movement_lines_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_status text;
  v_reversed uuid;
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.id, NEW.tenant_id, NEW.movement_id)
     IS DISTINCT FROM (OLD.id, OLD.tenant_id, OLD.movement_id) THEN
    RAISE EXCEPTION 'movement line identity locked';
  END IF;
  SELECT m.status, m.reversed_movement_id INTO v_status, v_reversed
  FROM inventory_movements m WHERE m.id = NEW.movement_id;
  IF v_status = 'borrador' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' AND v_reversed IS NOT NULL AND EXISTS (
    SELECT 1 FROM inventory_movements o WHERE o.id = v_reversed AND o.status = 'confirmado'
  ) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'movement lines locked';
END;
$$;
ALTER FUNCTION inventory_movement_lines_guard() OWNER TO erp_migrator;
DROP TRIGGER IF EXISTS inventory_movement_lines_guard ON inventory_movement_lines;
CREATE TRIGGER inventory_movement_lines_guard
  BEFORE INSERT OR UPDATE ON inventory_movement_lines
  FOR EACH ROW EXECUTE FUNCTION inventory_movement_lines_guard();
