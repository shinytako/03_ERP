-- Servicio técnico, Hito 4: órdenes, técnico responsable, reportes en línea y días por tercero.
-- Dueño: erp_migrator. Se puede volver a ejecutar sin error y sin borrar datos.
-- party_id e item_id no llevan llave foránea: este módulo no toca tablas de Terceros ni de Catálogo.

INSERT INTO permissions (code, description) VALUES
  ('field_service.orders.read', 'Consultar las órdenes de las que la cuenta es técnico responsable'),
  ('field_service.orders.read_all', 'Consultar todas las órdenes de las sucursales asignadas a la cuenta'),
  ('field_service.orders.draft', 'Crear y editar un borrador de orden'),
  ('field_service.orders.confirm', 'Confirmar una orden'),
  ('field_service.orders.discard', 'Descartar un borrador de orden que nunca fue confirmado'),
  ('field_service.orders.void', 'Anular una orden confirmada, con motivo'),
  ('field_service.orders.assign', 'Asignar y reasignar al técnico responsable'),
  ('field_service.reports.read', 'Consultar los reportes de las órdenes que la cuenta puede ver'),
  ('field_service.reports.draft', 'Crear y editar un borrador de reporte propio'),
  ('field_service.reports.confirm', 'Confirmar un reporte propio'),
  ('field_service.reports.discard', 'Descartar un borrador de reporte'),
  ('field_service.reports.void', 'Anular un reporte confirmado, con motivo'),
  ('field_service.days.read', 'Consultar cargas, saldo e historial de días por tercero'),
  ('field_service.days.draft', 'Crear y editar un borrador de carga de días'),
  ('field_service.days.confirm', 'Confirmar una carga de días'),
  ('field_service.days.discard', 'Descartar un borrador de carga que nunca fue confirmado'),
  ('field_service.days.void', 'Anular una carga confirmada, con motivo'),
  ('field_service.days.review', 'Recibir el aviso trimestral de saldos y marcarlo como revisado'),
  ('field_service.reconciliation.read', 'Consultar la conciliación de órdenes contra Almacén')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (tenant_id, role_id, permission_code, created_by, created_at)
SELECT r.tenant_id, r.id, p.permission_code, r.created_by, now()
FROM roles r
JOIN (
  VALUES
    ('company_admin', 'field_service.orders.read'),
    ('company_admin', 'field_service.orders.read_all'),
    ('company_admin', 'field_service.orders.draft'),
    ('company_admin', 'field_service.orders.confirm'),
    ('company_admin', 'field_service.orders.discard'),
    ('company_admin', 'field_service.orders.void'),
    ('company_admin', 'field_service.orders.assign'),
    ('company_admin', 'field_service.reports.read'),
    ('company_admin', 'field_service.reports.draft'),
    ('company_admin', 'field_service.reports.confirm'),
    ('company_admin', 'field_service.reports.discard'),
    ('company_admin', 'field_service.reports.void'),
    ('company_admin', 'field_service.days.read'),
    ('company_admin', 'field_service.days.draft'),
    ('company_admin', 'field_service.days.confirm'),
    ('company_admin', 'field_service.days.discard'),
    ('company_admin', 'field_service.days.void'),
    ('company_admin', 'field_service.days.review'),
    ('company_admin', 'field_service.reconciliation.read'),
    ('captura', 'field_service.orders.read_all'),
    ('captura', 'field_service.orders.draft'),
    ('captura', 'field_service.reports.read'),
    ('tecnico_campo', 'field_service.orders.read'),
    ('tecnico_campo', 'field_service.reports.read'),
    ('tecnico_campo', 'field_service.reports.draft'),
    ('tecnico_campo', 'field_service.reports.confirm'),
    ('tecnico_campo', 'field_service.reports.discard'),
    ('solo_lectura', 'field_service.orders.read_all'),
    ('solo_lectura', 'field_service.reports.read'),
    ('solo_lectura', 'field_service.days.read'),
    ('solo_lectura', 'field_service.reconciliation.read')
) AS p(role_code, permission_code) ON r.code = p.role_code
WHERE r.is_seed = true
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS service_orders (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  branch_id uuid NOT NULL REFERENCES branches(id),
  party_id uuid NOT NULL,
  party_name text NULL,
  description text NOT NULL,
  service_address text NULL,
  site_contact text NULL,
  scheduled_on date NULL,
  status text NOT NULL,
  folio text NULL,
  confirmed_at timestamptz NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL,
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT service_orders_description_chk CHECK (btrim(description) <> ''),
  CONSTRAINT service_orders_status_chk
    CHECK (status IN ('borrador', 'confirmado', 'anulado', 'descartado')),
  CONSTRAINT service_orders_confirmed_chk CHECK (
    (status IN ('confirmado', 'anulado')
      AND folio IS NOT NULL AND confirmed_at IS NOT NULL AND party_name IS NOT NULL)
    OR (status IN ('borrador', 'descartado') AND folio IS NULL AND confirmed_at IS NULL)
  )
);
-- Único en toda la empresa: Almacén guarda el folio de origen sin sucursal.
CREATE UNIQUE INDEX IF NOT EXISTS service_orders_folio_uidx
  ON service_orders (tenant_id, folio) WHERE folio IS NOT NULL;
CREATE INDEX IF NOT EXISTS service_orders_branch_idx
  ON service_orders (tenant_id, branch_id, id);
CREATE INDEX IF NOT EXISTS service_orders_confirmed_idx
  ON service_orders (tenant_id, confirmed_at) WHERE status = 'confirmado';

-- removed_at: retiro de una partida de borrador sin borrar la fila.
CREATE TABLE IF NOT EXISTS service_order_lines (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  order_id uuid NOT NULL REFERENCES service_orders(id),
  item_id uuid NOT NULL,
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
  CONSTRAINT service_order_lines_quantity_chk CHECK (quantity > 0),
  CONSTRAINT service_order_lines_scale_chk CHECK (quantity_scale BETWEEN 0 AND 6)
);
CREATE INDEX IF NOT EXISTS service_order_lines_order_idx
  ON service_order_lines (tenant_id, order_id);

-- revoked_at: retiro de la asignación anterior sin borrar la fila.
CREATE TABLE IF NOT EXISTS service_order_assignments (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  order_id uuid NOT NULL REFERENCES service_orders(id),
  user_id uuid NOT NULL REFERENCES users(id),
  reason text NULL,
  revoked_at timestamptz NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL,
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS service_order_assignments_active_uidx
  ON service_order_assignments (tenant_id, order_id) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS service_order_assignments_user_idx
  ON service_order_assignments (tenant_id, user_id) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS service_reports (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  branch_id uuid NOT NULL REFERENCES branches(id),
  order_id uuid NOT NULL REFERENCES service_orders(id),
  occurred_at timestamptz NOT NULL,
  work_done text NULL,
  result text NULL,
  observations text NULL,
  received_by_name text NULL,
  status text NOT NULL,
  folio text NULL,
  confirmed_at timestamptz NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL,
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT service_reports_result_chk CHECK (result IS NULL OR result IN ('resuelto', 'pendiente')),
  CONSTRAINT service_reports_status_chk
    CHECK (status IN ('borrador', 'confirmado', 'anulado', 'descartado')),
  CONSTRAINT service_reports_confirmed_chk CHECK (
    (status IN ('confirmado', 'anulado')
      AND folio IS NOT NULL AND confirmed_at IS NOT NULL AND occurred_at <= confirmed_at
      AND result IS NOT NULL AND work_done IS NOT NULL AND btrim(work_done) <> '')
    OR (status IN ('borrador', 'descartado') AND folio IS NULL AND confirmed_at IS NULL)
  )
);
CREATE INDEX IF NOT EXISTS service_reports_order_idx
  ON service_reports (tenant_id, order_id, id);

-- item_type se copia al confirmar: la conciliación ignora un servicio aunque después se anule en Catálogo.
CREATE TABLE IF NOT EXISTS service_report_lines (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  report_id uuid NOT NULL REFERENCES service_reports(id),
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
  CONSTRAINT service_report_lines_type_chk
    CHECK (item_type IS NULL OR item_type IN ('producto', 'servicio')),
  CONSTRAINT service_report_lines_quantity_chk CHECK (quantity > 0),
  CONSTRAINT service_report_lines_scale_chk CHECK (quantity_scale BETWEEN 0 AND 6)
);
CREATE INDEX IF NOT EXISTS service_report_lines_report_idx
  ON service_report_lines (tenant_id, report_id);

CREATE TABLE IF NOT EXISTS service_day_loads (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  branch_id uuid NOT NULL REFERENCES branches(id),
  party_id uuid NOT NULL,
  party_name text NULL,
  days numeric(18,6) NOT NULL,
  days_scale smallint NOT NULL,
  expires_on date NOT NULL,
  reference text NULL,
  status text NOT NULL,
  folio text NULL,
  confirmed_at timestamptz NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL,
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT service_day_loads_days_chk
    CHECK (days > 0 AND days = trunc(days) AND days_scale = 0),
  CONSTRAINT service_day_loads_status_chk
    CHECK (status IN ('borrador', 'confirmado', 'anulado', 'descartado')),
  CONSTRAINT service_day_loads_confirmed_chk CHECK (
    (status IN ('confirmado', 'anulado')
      AND folio IS NOT NULL AND confirmed_at IS NOT NULL AND party_name IS NOT NULL)
    OR (status IN ('borrador', 'descartado') AND folio IS NULL AND confirmed_at IS NULL)
  )
);
CREATE INDEX IF NOT EXISTS service_day_loads_party_idx
  ON service_day_loads (tenant_id, party_id, id);

-- El saldo vive aparte porque una carga confirmada no se reescribe.
CREATE TABLE IF NOT EXISTS service_day_balances (
  load_id uuid PRIMARY KEY REFERENCES service_day_loads(id),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  party_id uuid NOT NULL,
  expires_on date NOT NULL,
  remaining numeric(18,6) NOT NULL,
  remaining_scale smallint NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL,
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT service_day_balances_remaining_chk
    CHECK (remaining >= 0 AND remaining = trunc(remaining) AND remaining_scale = 0)
);
CREATE INDEX IF NOT EXISTS service_day_balances_party_idx
  ON service_day_balances (tenant_id, party_id, expires_on, load_id);

CREATE TABLE IF NOT EXISTS service_day_ledger (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  party_id uuid NOT NULL,
  load_id uuid NOT NULL REFERENCES service_day_loads(id),
  report_id uuid NULL REFERENCES service_reports(id),
  entry_type text NOT NULL,
  days numeric(18,6) NOT NULL,
  days_scale smallint NOT NULL,
  remaining_after numeric(18,6) NOT NULL,
  remaining_after_scale smallint NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL,
  CONSTRAINT service_day_ledger_type_chk CHECK (
    (entry_type IN ('carga', 'anulacion') AND report_id IS NULL)
    OR (entry_type IN ('consumo', 'devolucion') AND report_id IS NOT NULL)
  ),
  CONSTRAINT service_day_ledger_days_chk CHECK (days > 0 AND remaining_after >= 0)
);
-- Un reporte descuenta un solo día y lo devuelve una sola vez.
CREATE UNIQUE INDEX IF NOT EXISTS service_day_ledger_report_uidx
  ON service_day_ledger (tenant_id, report_id, entry_type) WHERE report_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS service_day_ledger_party_idx
  ON service_day_ledger (tenant_id, party_id, id);

CREATE TABLE IF NOT EXISTS service_day_reviews (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  reviewed_at timestamptz NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS service_day_reviews_tenant_idx
  ON service_day_reviews (tenant_id, reviewed_at);

DO $$
DECLARE
  v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'service_orders', 'service_order_lines', 'service_order_assignments',
    'service_reports', 'service_report_lines',
    'service_day_loads', 'service_day_balances', 'service_day_ledger', 'service_day_reviews'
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
  service_orders, service_order_lines, service_order_assignments,
  service_reports, service_report_lines, service_day_loads, service_day_balances
TO erp_app;
GRANT SELECT, INSERT ON TABLE service_day_ledger, service_day_reviews TO erp_app;
REVOKE DELETE, TRUNCATE ON TABLE
  service_orders, service_order_lines, service_order_assignments,
  service_reports, service_report_lines, service_day_loads, service_day_balances
FROM erp_app;
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE service_day_ledger, service_day_reviews FROM erp_app;

-- Ciclo de vida común de orden, reporte y carga de días (000A §5 puntos 5 y 6).
CREATE OR REPLACE FUNCTION field_service_document_guard()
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
      RAISE EXCEPTION 'service document must start as draft';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status IN ('anulado', 'descartado') THEN
    RAISE EXCEPTION 'service document lifecycle locked';
  END IF;

  v_new := to_jsonb(NEW);
  v_old := to_jsonb(OLD);
  -- order_id solo existe en el reporte; en los demás ambos lados son nulos.
  FOREACH v_field IN ARRAY ARRAY[
    'id', 'tenant_id', 'branch_id', 'order_id', 'created_by', 'created_at'
  ] LOOP
    IF v_new -> v_field IS DISTINCT FROM v_old -> v_field THEN
      RAISE EXCEPTION 'service document identity locked';
    END IF;
  END LOOP;

  IF OLD.status = 'borrador' THEN
    IF NEW.status NOT IN ('borrador', 'confirmado', 'descartado') THEN
      RAISE EXCEPTION 'invalid service draft transition';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status = 'confirmado' AND NEW.status = 'anulado' THEN
    IF v_new - 'status' - 'updated_by' - 'updated_at'
       IS DISTINCT FROM v_old - 'status' - 'updated_by' - 'updated_at' THEN
      RAISE EXCEPTION 'void cannot rewrite service document fields';
    END IF;
    IF btrim(coalesce(current_setting('app.void_reason', true), '')) = '' THEN
      RAISE EXCEPTION 'void requires a reason';
    END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'invalid service document transition';
END;
$$;
ALTER FUNCTION field_service_document_guard() OWNER TO erp_migrator;
DROP TRIGGER IF EXISTS service_orders_guard ON service_orders;
CREATE TRIGGER service_orders_guard
  BEFORE INSERT OR UPDATE ON service_orders
  FOR EACH ROW EXECUTE FUNCTION field_service_document_guard();
DROP TRIGGER IF EXISTS service_reports_guard ON service_reports;
CREATE TRIGGER service_reports_guard
  BEFORE INSERT OR UPDATE ON service_reports
  FOR EACH ROW EXECUTE FUNCTION field_service_document_guard();
DROP TRIGGER IF EXISTS service_day_loads_guard ON service_day_loads;
CREATE TRIGGER service_day_loads_guard
  BEFORE INSERT OR UPDATE ON service_day_loads
  FOR EACH ROW EXECUTE FUNCTION field_service_document_guard();

-- Las partidas solo cambian mientras su documento es borrador.
CREATE OR REPLACE FUNCTION service_order_lines_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.id, NEW.tenant_id, NEW.order_id, NEW.created_by, NEW.created_at)
     IS DISTINCT FROM (OLD.id, OLD.tenant_id, OLD.order_id, OLD.created_by, OLD.created_at) THEN
    RAISE EXCEPTION 'service line identity locked';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM service_orders o WHERE o.id = NEW.order_id AND o.status = 'borrador'
  ) THEN
    RAISE EXCEPTION 'service lines locked';
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION service_order_lines_guard() OWNER TO erp_migrator;
DROP TRIGGER IF EXISTS service_order_lines_guard ON service_order_lines;
CREATE TRIGGER service_order_lines_guard
  BEFORE INSERT OR UPDATE ON service_order_lines
  FOR EACH ROW EXECUTE FUNCTION service_order_lines_guard();

CREATE OR REPLACE FUNCTION service_report_lines_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.id, NEW.tenant_id, NEW.report_id, NEW.created_by, NEW.created_at)
     IS DISTINCT FROM (OLD.id, OLD.tenant_id, OLD.report_id, OLD.created_by, OLD.created_at) THEN
    RAISE EXCEPTION 'service line identity locked';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM service_reports r WHERE r.id = NEW.report_id AND r.status = 'borrador'
  ) THEN
    RAISE EXCEPTION 'service lines locked';
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION service_report_lines_guard() OWNER TO erp_migrator;
DROP TRIGGER IF EXISTS service_report_lines_guard ON service_report_lines;
CREATE TRIGGER service_report_lines_guard
  BEFORE INSERT OR UPDATE ON service_report_lines
  FOR EACH ROW EXECUTE FUNCTION service_report_lines_guard();

-- Una asignación solo se retira; no se reescribe ni se reactiva.
CREATE OR REPLACE FUNCTION service_order_assignments_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL
     OR (NEW.id, NEW.tenant_id, NEW.order_id, NEW.user_id, NEW.reason, NEW.created_by, NEW.created_at)
        IS DISTINCT FROM
        (OLD.id, OLD.tenant_id, OLD.order_id, OLD.user_id, OLD.reason, OLD.created_by, OLD.created_at) THEN
    RAISE EXCEPTION 'service assignment locked';
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION service_order_assignments_guard() OWNER TO erp_migrator;
DROP TRIGGER IF EXISTS service_order_assignments_guard ON service_order_assignments;
CREATE TRIGGER service_order_assignments_guard
  BEFORE UPDATE ON service_order_assignments
  FOR EACH ROW EXECUTE FUNCTION service_order_assignments_guard();

-- El saldo nace con la carga confirmada y nunca supera sus días.
CREATE OR REPLACE FUNCTION service_day_balances_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.load_id, NEW.tenant_id, NEW.party_id, NEW.expires_on, NEW.created_by, NEW.created_at)
     IS DISTINCT FROM (OLD.load_id, OLD.tenant_id, OLD.party_id, OLD.expires_on, OLD.created_by, OLD.created_at) THEN
    RAISE EXCEPTION 'service day balance identity locked';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM service_day_loads l
    WHERE l.id = NEW.load_id
      AND l.party_id = NEW.party_id
      AND l.expires_on = NEW.expires_on
      AND l.status = 'confirmado'
      AND NEW.remaining <= l.days
  ) THEN
    RAISE EXCEPTION 'service day balance does not match its load';
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION service_day_balances_guard() OWNER TO erp_migrator;
DROP TRIGGER IF EXISTS service_day_balances_guard ON service_day_balances;
CREATE TRIGGER service_day_balances_guard
  BEFORE INSERT OR UPDATE ON service_day_balances
  FOR EACH ROW EXECUTE FUNCTION service_day_balances_guard();
