-- Fabricaciones: órdenes con insumos previstos y reportes de producción con insumos usados.
-- Dueño: erp_migrator. Se puede volver a ejecutar sin error y sin borrar datos.
-- product_id no lleva llave foránea: este módulo no toca tablas de Catálogo.

INSERT INTO permissions (code, description) VALUES
  ('manufacturing.orders.read', 'Consultar las órdenes de las sucursales asignadas, con sus insumos previstos, su avance y sus totales'),
  ('manufacturing.orders.draft', 'Crear y editar un borrador de orden'),
  ('manufacturing.orders.confirm', 'Confirmar una orden'),
  ('manufacturing.orders.discard', 'Descartar un borrador de orden'),
  ('manufacturing.orders.void', 'Anular una orden confirmada, con motivo'),
  ('manufacturing.reports.read', 'Consultar los reportes de producción de las sucursales asignadas'),
  ('manufacturing.reports.draft', 'Crear y editar un borrador de reporte'),
  ('manufacturing.reports.confirm', 'Confirmar un reporte, parcial o final'),
  ('manufacturing.reports.discard', 'Descartar un borrador de reporte'),
  ('manufacturing.reports.void', 'Anular un reporte confirmado, con motivo'),
  ('manufacturing.reconciliation.read', 'Consultar la conciliación de órdenes contra Almacén')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (tenant_id, role_id, permission_code, created_by, created_at)
SELECT r.tenant_id, r.id, p.permission_code, r.created_by, now()
FROM roles r
JOIN (
  VALUES
    ('company_admin', 'manufacturing.orders.read'),
    ('company_admin', 'manufacturing.orders.draft'),
    ('company_admin', 'manufacturing.orders.confirm'),
    ('company_admin', 'manufacturing.orders.discard'),
    ('company_admin', 'manufacturing.orders.void'),
    ('company_admin', 'manufacturing.reports.read'),
    ('company_admin', 'manufacturing.reports.draft'),
    ('company_admin', 'manufacturing.reports.confirm'),
    ('company_admin', 'manufacturing.reports.discard'),
    ('company_admin', 'manufacturing.reports.void'),
    ('company_admin', 'manufacturing.reconciliation.read'),
    ('captura', 'manufacturing.orders.read'),
    ('captura', 'manufacturing.orders.draft'),
    ('captura', 'manufacturing.reports.read'),
    ('captura', 'manufacturing.reports.draft'),
    ('solo_lectura', 'manufacturing.orders.read'),
    ('solo_lectura', 'manufacturing.reports.read'),
    ('solo_lectura', 'manufacturing.reconciliation.read')
) AS p(role_code, permission_code) ON r.code = p.role_code
WHERE r.is_seed = true
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS manufacturing_orders (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  branch_id uuid NOT NULL REFERENCES branches(id),
  product_id uuid NOT NULL,
  sku text NULL,
  product_name text NULL,
  unit_code text NULL,
  requested_quantity numeric(18,6) NOT NULL,
  requested_quantity_scale smallint NOT NULL,
  notes text NULL,
  status text NOT NULL,
  folio text NULL,
  confirmed_at timestamptz NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL,
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT manufacturing_orders_quantity_chk CHECK (requested_quantity > 0),
  CONSTRAINT manufacturing_orders_scale_chk CHECK (requested_quantity_scale BETWEEN 0 AND 6),
  CONSTRAINT manufacturing_orders_status_chk
    CHECK (status IN ('borrador', 'confirmado', 'anulado', 'descartado')),
  CONSTRAINT manufacturing_orders_confirmed_chk CHECK (
    (status IN ('confirmado', 'anulado')
      AND folio IS NOT NULL AND confirmed_at IS NOT NULL
      AND sku IS NOT NULL AND product_name IS NOT NULL AND unit_code IS NOT NULL)
    OR (status IN ('borrador', 'descartado') AND folio IS NULL AND confirmed_at IS NULL)
  )
);
-- Único en toda la empresa: Almacén guarda el folio de origen sin sucursal.
CREATE UNIQUE INDEX IF NOT EXISTS manufacturing_orders_folio_uidx
  ON manufacturing_orders (tenant_id, folio) WHERE folio IS NOT NULL;
CREATE INDEX IF NOT EXISTS manufacturing_orders_branch_idx
  ON manufacturing_orders (tenant_id, branch_id, id);
CREATE INDEX IF NOT EXISTS manufacturing_orders_confirmed_idx
  ON manufacturing_orders (tenant_id, confirmed_at) WHERE status = 'confirmado';

-- removed_at: retiro de un insumo de borrador sin borrar la fila.
CREATE TABLE IF NOT EXISTS manufacturing_order_lines (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  order_id uuid NOT NULL REFERENCES manufacturing_orders(id),
  product_id uuid NOT NULL,
  sku text NULL,
  product_name text NULL,
  unit_code text NULL,
  quantity numeric(18,6) NOT NULL,
  quantity_scale smallint NOT NULL,
  removed_at timestamptz NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL,
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT manufacturing_order_lines_quantity_chk CHECK (quantity > 0),
  CONSTRAINT manufacturing_order_lines_scale_chk CHECK (quantity_scale BETWEEN 0 AND 6)
);
CREATE UNIQUE INDEX IF NOT EXISTS manufacturing_order_lines_product_uidx
  ON manufacturing_order_lines (tenant_id, order_id, product_id) WHERE removed_at IS NULL;
CREATE INDEX IF NOT EXISTS manufacturing_order_lines_order_idx
  ON manufacturing_order_lines (tenant_id, order_id);

CREATE TABLE IF NOT EXISTS manufacturing_reports (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  branch_id uuid NOT NULL REFERENCES branches(id),
  order_id uuid NOT NULL REFERENCES manufacturing_orders(id),
  report_type text NULL,
  produced_quantity numeric(18,6) NULL,
  produced_quantity_scale smallint NULL,
  notes text NULL,
  status text NOT NULL,
  folio text NULL,
  confirmed_at timestamptz NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL,
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT manufacturing_reports_type_chk
    CHECK (report_type IS NULL OR report_type IN ('parcial', 'final')),
  CONSTRAINT manufacturing_reports_quantity_chk
    CHECK (produced_quantity IS NULL OR produced_quantity >= 0),
  CONSTRAINT manufacturing_reports_scale_chk CHECK (
    (produced_quantity IS NULL AND produced_quantity_scale IS NULL)
    OR (produced_quantity IS NOT NULL AND produced_quantity_scale IS NOT NULL
      AND produced_quantity_scale BETWEEN 0 AND 6)
  ),
  CONSTRAINT manufacturing_reports_status_chk
    CHECK (status IN ('borrador', 'confirmado', 'anulado', 'descartado')),
  CONSTRAINT manufacturing_reports_confirmed_chk CHECK (
    (status IN ('confirmado', 'anulado')
      AND folio IS NOT NULL AND confirmed_at IS NOT NULL
      AND report_type IS NOT NULL AND produced_quantity IS NOT NULL)
    OR (status IN ('borrador', 'descartado') AND folio IS NULL AND confirmed_at IS NULL)
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS manufacturing_reports_final_uidx
  ON manufacturing_reports (tenant_id, order_id)
  WHERE report_type = 'final' AND status = 'confirmado';
CREATE INDEX IF NOT EXISTS manufacturing_reports_order_idx
  ON manufacturing_reports (tenant_id, order_id, id);

CREATE TABLE IF NOT EXISTS manufacturing_report_lines (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  report_id uuid NOT NULL REFERENCES manufacturing_reports(id),
  product_id uuid NOT NULL,
  sku text NULL,
  product_name text NULL,
  unit_code text NULL,
  quantity numeric(18,6) NOT NULL,
  quantity_scale smallint NOT NULL,
  removed_at timestamptz NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL,
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT manufacturing_report_lines_quantity_chk CHECK (quantity > 0),
  CONSTRAINT manufacturing_report_lines_scale_chk CHECK (quantity_scale BETWEEN 0 AND 6)
);
CREATE UNIQUE INDEX IF NOT EXISTS manufacturing_report_lines_product_uidx
  ON manufacturing_report_lines (tenant_id, report_id, product_id) WHERE removed_at IS NULL;
CREATE INDEX IF NOT EXISTS manufacturing_report_lines_report_idx
  ON manufacturing_report_lines (tenant_id, report_id);

DO $$
DECLARE
  v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'manufacturing_orders', 'manufacturing_order_lines',
    'manufacturing_reports', 'manufacturing_report_lines'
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
  manufacturing_orders, manufacturing_order_lines, manufacturing_reports, manufacturing_report_lines
TO erp_app;
REVOKE DELETE, TRUNCATE ON TABLE
  manufacturing_orders, manufacturing_order_lines, manufacturing_reports, manufacturing_report_lines
FROM erp_app;

-- Ciclo de vida común de orden y reporte (000A §5 puntos 5 y 6).
CREATE OR REPLACE FUNCTION manufacturing_document_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_new jsonb;
  v_old jsonb;
  v_field text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'borrador' THEN
      RAISE EXCEPTION 'manufacturing document must start as draft';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status IN ('anulado', 'descartado') THEN
    RAISE EXCEPTION 'manufacturing document lifecycle locked';
  END IF;

  v_new := to_jsonb(NEW);
  v_old := to_jsonb(OLD);
  -- order_id solo existe en el reporte; en la orden ambos lados son nulos.
  FOREACH v_field IN ARRAY ARRAY[
    'id', 'tenant_id', 'branch_id', 'order_id', 'created_by', 'created_at'
  ] LOOP
    IF v_new -> v_field IS DISTINCT FROM v_old -> v_field THEN
      RAISE EXCEPTION 'manufacturing document identity locked';
    END IF;
  END LOOP;

  IF OLD.status = 'borrador' THEN
    IF NEW.status NOT IN ('borrador', 'confirmado', 'descartado') THEN
      RAISE EXCEPTION 'invalid manufacturing draft transition';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status = 'confirmado' AND NEW.status = 'anulado' THEN
    IF v_new - 'status' - 'updated_by' - 'updated_at'
       IS DISTINCT FROM v_old - 'status' - 'updated_by' - 'updated_at' THEN
      RAISE EXCEPTION 'void cannot rewrite manufacturing document fields';
    END IF;
    IF btrim(coalesce(current_setting('app.void_reason', true), '')) = '' THEN
      RAISE EXCEPTION 'void requires a reason';
    END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'invalid manufacturing document transition';
END;
$$;
ALTER FUNCTION manufacturing_document_guard() OWNER TO erp_migrator;
DROP TRIGGER IF EXISTS manufacturing_orders_guard ON manufacturing_orders;
CREATE TRIGGER manufacturing_orders_guard
  BEFORE INSERT OR UPDATE ON manufacturing_orders
  FOR EACH ROW EXECUTE FUNCTION manufacturing_document_guard();
DROP TRIGGER IF EXISTS manufacturing_reports_guard ON manufacturing_reports;
CREATE TRIGGER manufacturing_reports_guard
  BEFORE INSERT OR UPDATE ON manufacturing_reports
  FOR EACH ROW EXECUTE FUNCTION manufacturing_document_guard();

-- Los insumos solo cambian mientras su orden o su reporte es borrador.
CREATE OR REPLACE FUNCTION manufacturing_lines_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_new jsonb := to_jsonb(NEW);
  v_old jsonb;
  v_field text;
  v_draft boolean;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    v_old := to_jsonb(OLD);
    FOREACH v_field IN ARRAY ARRAY[
      'id', 'tenant_id', 'order_id', 'report_id', 'created_by', 'created_at'
    ] LOOP
      IF v_new -> v_field IS DISTINCT FROM v_old -> v_field THEN
        RAISE EXCEPTION 'manufacturing line identity locked';
      END IF;
    END LOOP;
  END IF;
  IF TG_TABLE_NAME = 'manufacturing_order_lines' THEN
    SELECT EXISTS (
      SELECT 1 FROM manufacturing_orders o
      WHERE o.id = (v_new ->> 'order_id')::uuid AND o.status = 'borrador'
    ) INTO v_draft;
  ELSE
    SELECT EXISTS (
      SELECT 1 FROM manufacturing_reports r
      WHERE r.id = (v_new ->> 'report_id')::uuid AND r.status = 'borrador'
    ) INTO v_draft;
  END IF;
  IF NOT v_draft THEN
    RAISE EXCEPTION 'manufacturing lines locked';
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION manufacturing_lines_guard() OWNER TO erp_migrator;
DROP TRIGGER IF EXISTS manufacturing_order_lines_guard ON manufacturing_order_lines;
CREATE TRIGGER manufacturing_order_lines_guard
  BEFORE INSERT OR UPDATE ON manufacturing_order_lines
  FOR EACH ROW EXECUTE FUNCTION manufacturing_lines_guard();
DROP TRIGGER IF EXISTS manufacturing_report_lines_guard ON manufacturing_report_lines;
CREATE TRIGGER manufacturing_report_lines_guard
  BEFORE INSERT OR UPDATE ON manufacturing_report_lines
  FOR EACH ROW EXECUTE FUNCTION manufacturing_lines_guard();
