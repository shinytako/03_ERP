-- Reparaciones: órdenes de taller, reportes con refacciones usadas y entrega del equipo.
-- Dueño: erp_migrator. Se puede volver a ejecutar sin error y sin borrar datos.
-- party_id e item_id no llevan llave foránea: este módulo no toca tablas de Terceros ni de Catálogo.

INSERT INTO permissions (code, description) VALUES
  ('repairs.orders.read', 'Consultar las órdenes de las sucursales asignadas, con su entrega'),
  ('repairs.orders.draft', 'Crear y editar un borrador de orden'),
  ('repairs.orders.confirm', 'Confirmar una orden'),
  ('repairs.orders.discard', 'Descartar un borrador de orden'),
  ('repairs.orders.void', 'Anular una orden confirmada, con motivo'),
  ('repairs.reports.read', 'Consultar los reportes de taller de las sucursales asignadas'),
  ('repairs.reports.draft', 'Crear y editar un borrador de reporte'),
  ('repairs.reports.confirm', 'Confirmar un reporte'),
  ('repairs.reports.discard', 'Descartar un borrador de reporte'),
  ('repairs.reports.void', 'Anular un reporte confirmado, con motivo'),
  ('repairs.deliveries.confirm', 'Registrar la entrega del equipo'),
  ('repairs.deliveries.void', 'Anular una entrega registrada, con motivo'),
  ('repairs.reconciliation.read', 'Consultar la conciliación de órdenes contra Almacén')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (tenant_id, role_id, permission_code, created_by, created_at)
SELECT r.tenant_id, r.id, p.permission_code, r.created_by, now()
FROM roles r
JOIN (
  VALUES
    ('company_admin', 'repairs.orders.read'),
    ('company_admin', 'repairs.orders.draft'),
    ('company_admin', 'repairs.orders.confirm'),
    ('company_admin', 'repairs.orders.discard'),
    ('company_admin', 'repairs.orders.void'),
    ('company_admin', 'repairs.reports.read'),
    ('company_admin', 'repairs.reports.draft'),
    ('company_admin', 'repairs.reports.confirm'),
    ('company_admin', 'repairs.reports.discard'),
    ('company_admin', 'repairs.reports.void'),
    ('company_admin', 'repairs.deliveries.confirm'),
    ('company_admin', 'repairs.deliveries.void'),
    ('company_admin', 'repairs.reconciliation.read'),
    ('captura', 'repairs.orders.read'),
    ('captura', 'repairs.orders.draft'),
    ('captura', 'repairs.reports.read'),
    ('captura', 'repairs.reports.draft'),
    ('solo_lectura', 'repairs.orders.read'),
    ('solo_lectura', 'repairs.reports.read'),
    ('solo_lectura', 'repairs.reconciliation.read')
) AS p(role_code, permission_code) ON r.code = p.role_code
WHERE r.is_seed = true
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS repair_orders (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  branch_id uuid NOT NULL REFERENCES branches(id),
  party_id uuid NOT NULL,
  party_name text NULL,
  equipment_description text NOT NULL,
  brand text NULL,
  model text NULL,
  serial_number text NULL,
  reported_issue text NOT NULL,
  status text NOT NULL,
  folio text NULL,
  confirmed_at timestamptz NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL,
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT repair_orders_equipment_chk CHECK (btrim(equipment_description) <> ''),
  CONSTRAINT repair_orders_issue_chk CHECK (btrim(reported_issue) <> ''),
  CONSTRAINT repair_orders_status_chk
    CHECK (status IN ('borrador', 'confirmado', 'anulado', 'descartado')),
  CONSTRAINT repair_orders_confirmed_chk CHECK (
    (status IN ('confirmado', 'anulado')
      AND folio IS NOT NULL AND confirmed_at IS NOT NULL AND party_name IS NOT NULL)
    OR (status IN ('borrador', 'descartado') AND folio IS NULL AND confirmed_at IS NULL)
  )
);
-- Único en toda la empresa: Almacén guarda el folio de origen sin sucursal.
CREATE UNIQUE INDEX IF NOT EXISTS repair_orders_folio_uidx
  ON repair_orders (tenant_id, folio) WHERE folio IS NOT NULL;
CREATE INDEX IF NOT EXISTS repair_orders_branch_idx
  ON repair_orders (tenant_id, branch_id, id);
CREATE INDEX IF NOT EXISTS repair_orders_confirmed_idx
  ON repair_orders (tenant_id, confirmed_at) WHERE status = 'confirmado';

CREATE TABLE IF NOT EXISTS repair_reports (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  branch_id uuid NOT NULL REFERENCES branches(id),
  order_id uuid NOT NULL REFERENCES repair_orders(id),
  work_done text NULL,
  result text NULL,
  status text NOT NULL,
  folio text NULL,
  confirmed_at timestamptz NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL,
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT repair_reports_result_chk CHECK (result IS NULL OR result IN ('pendiente', 'terminado')),
  CONSTRAINT repair_reports_status_chk
    CHECK (status IN ('borrador', 'confirmado', 'anulado', 'descartado')),
  CONSTRAINT repair_reports_confirmed_chk CHECK (
    (status IN ('confirmado', 'anulado')
      AND folio IS NOT NULL AND confirmed_at IS NOT NULL
      AND result IS NOT NULL AND work_done IS NOT NULL AND btrim(work_done) <> '')
    OR (status IN ('borrador', 'descartado') AND folio IS NULL AND confirmed_at IS NULL)
  )
);
CREATE INDEX IF NOT EXISTS repair_reports_order_idx
  ON repair_reports (tenant_id, order_id, id);

-- item_type se copia al confirmar: la conciliación ignora un servicio aunque después se anule en Catálogo.
-- removed_at: retiro de una partida de borrador sin borrar la fila.
CREATE TABLE IF NOT EXISTS repair_report_lines (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  report_id uuid NOT NULL REFERENCES repair_reports(id),
  item_id uuid NOT NULL,
  item_type text NULL,
  sku text NULL,
  item_name text NULL,
  unit_code text NULL,
  quantity numeric(18,6) NOT NULL,
  quantity_scale smallint NOT NULL,
  removed_at timestamptz NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL,
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT repair_report_lines_type_chk
    CHECK (item_type IS NULL OR item_type IN ('producto', 'servicio')),
  CONSTRAINT repair_report_lines_quantity_chk CHECK (quantity > 0),
  CONSTRAINT repair_report_lines_scale_chk CHECK (quantity_scale BETWEEN 0 AND 6)
);
CREATE INDEX IF NOT EXISTS repair_report_lines_report_idx
  ON repair_report_lines (tenant_id, report_id);

-- Vive aparte porque una orden confirmada no se reescribe.
CREATE TABLE IF NOT EXISTS repair_deliveries (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  order_id uuid NOT NULL REFERENCES repair_orders(id),
  invoice_ref text NOT NULL,
  delivery_method text NOT NULL,
  delivered_at timestamptz NOT NULL,
  voided_at timestamptz NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL,
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT repair_deliveries_invoice_chk CHECK (btrim(invoice_ref) <> ''),
  CONSTRAINT repair_deliveries_method_chk CHECK (btrim(delivery_method) <> '')
);
CREATE UNIQUE INDEX IF NOT EXISTS repair_deliveries_active_uidx
  ON repair_deliveries (tenant_id, order_id) WHERE voided_at IS NULL;

DO $$
DECLARE
  v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'repair_orders', 'repair_reports', 'repair_report_lines', 'repair_deliveries'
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
  repair_orders, repair_reports, repair_report_lines, repair_deliveries
TO erp_app;
REVOKE DELETE, TRUNCATE ON TABLE
  repair_orders, repair_reports, repair_report_lines, repair_deliveries
FROM erp_app;

-- Ciclo de vida común de orden y reporte (000A §5 puntos 5 y 6).
CREATE OR REPLACE FUNCTION repair_document_guard()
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
      RAISE EXCEPTION 'repair document must start as draft';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status IN ('anulado', 'descartado') THEN
    RAISE EXCEPTION 'repair document lifecycle locked';
  END IF;

  v_new := to_jsonb(NEW);
  v_old := to_jsonb(OLD);
  -- order_id solo existe en el reporte; en la orden ambos lados son nulos.
  FOREACH v_field IN ARRAY ARRAY[
    'id', 'tenant_id', 'branch_id', 'order_id', 'created_by', 'created_at'
  ] LOOP
    IF v_new -> v_field IS DISTINCT FROM v_old -> v_field THEN
      RAISE EXCEPTION 'repair document identity locked';
    END IF;
  END LOOP;

  IF OLD.status = 'borrador' THEN
    IF NEW.status NOT IN ('borrador', 'confirmado', 'descartado') THEN
      RAISE EXCEPTION 'invalid repair draft transition';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status = 'confirmado' AND NEW.status = 'anulado' THEN
    IF v_new - 'status' - 'updated_by' - 'updated_at'
       IS DISTINCT FROM v_old - 'status' - 'updated_by' - 'updated_at' THEN
      RAISE EXCEPTION 'void cannot rewrite repair document fields';
    END IF;
    IF btrim(coalesce(current_setting('app.void_reason', true), '')) = '' THEN
      RAISE EXCEPTION 'void requires a reason';
    END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'invalid repair document transition';
END;
$$;
ALTER FUNCTION repair_document_guard() OWNER TO erp_migrator;
DROP TRIGGER IF EXISTS repair_orders_guard ON repair_orders;
CREATE TRIGGER repair_orders_guard
  BEFORE INSERT OR UPDATE ON repair_orders
  FOR EACH ROW EXECUTE FUNCTION repair_document_guard();
DROP TRIGGER IF EXISTS repair_reports_guard ON repair_reports;
CREATE TRIGGER repair_reports_guard
  BEFORE INSERT OR UPDATE ON repair_reports
  FOR EACH ROW EXECUTE FUNCTION repair_document_guard();

-- Las partidas solo cambian mientras su reporte es borrador.
CREATE OR REPLACE FUNCTION repair_report_lines_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.id, NEW.tenant_id, NEW.report_id, NEW.created_by, NEW.created_at)
     IS DISTINCT FROM (OLD.id, OLD.tenant_id, OLD.report_id, OLD.created_by, OLD.created_at) THEN
    RAISE EXCEPTION 'repair line identity locked';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM repair_reports r WHERE r.id = NEW.report_id AND r.status = 'borrador'
  ) THEN
    RAISE EXCEPTION 'repair lines locked';
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION repair_report_lines_guard() OWNER TO erp_migrator;
DROP TRIGGER IF EXISTS repair_report_lines_guard ON repair_report_lines;
CREATE TRIGGER repair_report_lines_guard
  BEFORE INSERT OR UPDATE ON repair_report_lines
  FOR EACH ROW EXECUTE FUNCTION repair_report_lines_guard();

-- Una entrega nace vigente sobre una orden confirmada y solo se anula, una vez y con motivo.
CREATE OR REPLACE FUNCTION repair_deliveries_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.voided_at IS NOT NULL OR NOT EXISTS (
      SELECT 1 FROM repair_orders o WHERE o.id = NEW.order_id AND o.status = 'confirmado'
    ) THEN
      RAISE EXCEPTION 'repair delivery needs a confirmed order';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.voided_at IS NOT NULL OR NEW.voided_at IS NULL
     OR to_jsonb(NEW) - 'voided_at' - 'updated_by' - 'updated_at'
        IS DISTINCT FROM to_jsonb(OLD) - 'voided_at' - 'updated_by' - 'updated_at' THEN
    RAISE EXCEPTION 'repair delivery locked';
  END IF;
  IF btrim(coalesce(current_setting('app.void_reason', true), '')) = '' THEN
    RAISE EXCEPTION 'void requires a reason';
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION repair_deliveries_guard() OWNER TO erp_migrator;
DROP TRIGGER IF EXISTS repair_deliveries_guard ON repair_deliveries;
CREATE TRIGGER repair_deliveries_guard
  BEFORE INSERT OR UPDATE ON repair_deliveries
  FOR EACH ROW EXECUTE FUNCTION repair_deliveries_guard();
