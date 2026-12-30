-- Esquema mínimo de la rebanada login, RLS y shell.
-- Dueño: erp_migrator.

CREATE TABLE IF NOT EXISTS tenants (
  id uuid PRIMARY KEY,
  rfc text NOT NULL,
  legal_name text NOT NULL,
  trade_name text NULL,
  address text NULL,
  status text NOT NULL,
  created_by uuid NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  updated_by uuid NULL,
  CONSTRAINT tenants_rfc_uidx UNIQUE (rfc),
  CONSTRAINT tenants_rfc_normalized_chk CHECK (rfc = upper(btrim(rfc))),
  CONSTRAINT tenants_rfc_len_chk CHECK (char_length(rfc) IN (12, 13)),
  CONSTRAINT tenants_rfc_pattern_chk CHECK (rfc ~ '^[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{3}$'),
  CONSTRAINT tenants_status_chk CHECK (status IN ('activa', 'suspendida'))
);

CREATE TABLE IF NOT EXISTS branches (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  code text NOT NULL,
  name text NOT NULL,
  status text NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL,
  updated_by uuid NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT branches_tenant_code_uidx UNIQUE (tenant_id, code),
  CONSTRAINT branches_code_normalized_chk CHECK (code = upper(btrim(code))),
  CONSTRAINT branches_code_pattern_chk CHECK (code ~ '^[A-Z0-9]+$'),
  CONSTRAINT branches_status_chk CHECK (status IN ('activa', 'inactiva'))
);
CREATE INDEX IF NOT EXISTS branches_tenant_idx ON branches (tenant_id);

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  login text NOT NULL,
  display_name text NOT NULL,
  status text NOT NULL,
  must_change_password boolean NOT NULL,
  created_by uuid NULL,
  created_at timestamptz NOT NULL,
  updated_by uuid NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT users_tenant_login_uidx UNIQUE (tenant_id, login),
  CONSTRAINT users_login_normalized_chk CHECK (login = lower(btrim(login))),
  CONSTRAINT users_status_chk CHECK (status IN ('activo', 'bloqueado'))
);
CREATE INDEX IF NOT EXISTS users_tenant_idx ON users (tenant_id);

CREATE TABLE IF NOT EXISTS user_credentials (
  user_id uuid PRIMARY KEY REFERENCES users(id),
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  password_hash text NOT NULL,
  temporary_expires_at timestamptz NULL,
  created_by uuid NULL,
  created_at timestamptz NOT NULL,
  updated_by uuid NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT user_credentials_tenant_user_uidx UNIQUE (tenant_id, user_id)
);
CREATE INDEX IF NOT EXISTS user_credentials_tenant_idx ON user_credentials (tenant_id);

CREATE TABLE IF NOT EXISTS roles (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  code text NOT NULL,
  name text NOT NULL,
  is_seed boolean NOT NULL,
  status text NOT NULL,
  created_by uuid NULL,
  created_at timestamptz NOT NULL,
  updated_by uuid NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT roles_tenant_code_uidx UNIQUE (tenant_id, code),
  CONSTRAINT roles_status_chk CHECK (status IN ('activo', 'inactivo'))
);
CREATE INDEX IF NOT EXISTS roles_tenant_idx ON roles (tenant_id);

CREATE TABLE IF NOT EXISTS permissions (
  code text PRIMARY KEY,
  description text NOT NULL
);

CREATE TABLE IF NOT EXISTS role_permissions (
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  role_id uuid NOT NULL REFERENCES roles(id),
  permission_code text NOT NULL REFERENCES permissions(code),
  created_by uuid NULL,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (role_id, permission_code)
);
CREATE INDEX IF NOT EXISTS role_permissions_tenant_idx ON role_permissions (tenant_id);

CREATE TABLE IF NOT EXISTS user_roles (
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  user_id uuid NOT NULL REFERENCES users(id),
  role_id uuid NOT NULL REFERENCES roles(id),
  created_by uuid NULL,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, role_id)
);
CREATE INDEX IF NOT EXISTS user_roles_tenant_idx ON user_roles (tenant_id);
CREATE INDEX IF NOT EXISTS user_roles_tenant_user_idx ON user_roles (tenant_id, user_id);

CREATE TABLE IF NOT EXISTS user_branches (
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  user_id uuid NOT NULL REFERENCES users(id),
  branch_id uuid NOT NULL REFERENCES branches(id),
  created_by uuid NULL,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, branch_id)
);
CREATE INDEX IF NOT EXISTS user_branches_tenant_idx ON user_branches (tenant_id);
CREATE INDEX IF NOT EXISTS user_branches_tenant_user_idx ON user_branches (tenant_id, user_id);

CREATE TABLE IF NOT EXISTS tenant_modules (
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  module_key text NOT NULL,
  status text NOT NULL,
  created_by uuid NULL,
  created_at timestamptz NOT NULL,
  updated_by uuid NULL,
  updated_at timestamptz NOT NULL,
  PRIMARY KEY (tenant_id, module_key),
  CONSTRAINT tenant_modules_key_chk CHECK (module_key IN ('core', 'partners', 'catalog', 'inventory', 'field_service', 'repairs', 'manufacturing')),
  CONSTRAINT tenant_modules_status_chk CHECK (status IN ('activo', 'inactivo'))
);

CREATE TABLE IF NOT EXISTS tenant_settings (
  tenant_id uuid PRIMARY KEY REFERENCES tenants(id),
  currency_code text NOT NULL,
  exchange_rate numeric(18,6) NOT NULL,
  locale text NOT NULL,
  timezone text NOT NULL,
  costing_policy text NULL,
  created_by uuid NULL,
  created_at timestamptz NOT NULL,
  updated_by uuid NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT tenant_settings_currency_chk CHECK (currency_code = 'MXN'),
  CONSTRAINT tenant_settings_rate_chk CHECK (exchange_rate = 1.000000),
  CONSTRAINT tenant_settings_locale_chk CHECK (locale = 'es-MX'),
  CONSTRAINT tenant_settings_tz_chk CHECK (timezone = 'America/Mexico_City')
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES tenants(id),
  actor_user_id uuid NOT NULL REFERENCES users(id),
  branch_id uuid NULL REFERENCES branches(id),
  action text NOT NULL,
  entity text NOT NULL,
  entity_id uuid NULL,
  reason text NULL,
  metadata jsonb NULL,
  created_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS audit_logs_tenant_created_idx ON audit_logs (tenant_id, created_at);
CREATE INDEX IF NOT EXISTS audit_logs_tenant_entity_idx ON audit_logs (tenant_id, entity, entity_id);

CREATE TABLE IF NOT EXISTS platform_audit_logs (
  id uuid PRIMARY KEY,
  action text NOT NULL,
  tenant_id uuid NULL,
  login text NULL,
  reason text NULL,
  metadata jsonb NULL,
  created_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS platform_audit_logs_created_idx ON platform_audit_logs (created_at);
CREATE INDEX IF NOT EXISTS platform_audit_logs_tenant_created_idx ON platform_audit_logs (tenant_id, created_at);

INSERT INTO permissions (code, description) VALUES
  ('core.session.use', 'Entrar al shell, activar sucursal, cambiar la propia contraseña y cerrar sesión'),
  ('core.company.configure', 'Editar datos de la empresa y consultar definiciones generales'),
  ('core.branches.manage', 'Administrar sucursales y asignarlas a cuentas'),
  ('core.folios.manage', 'Administrar series de folios'),
  ('core.modules.manage', 'Activar o desactivar módulos de la empresa'),
  ('core.roles.manage', 'Crear y editar roles y permisos'),
  ('core.users.manage', 'Administrar cuentas de la empresa'),
  ('core.users.reset_password', 'Restablecer la contraseña de una cuenta de la empresa'),
  ('core.audit.read', 'Consultar la bitácora de la empresa')
ON CONFLICT (code) DO NOTHING;

ALTER TABLE tenants OWNER TO erp_migrator;
ALTER TABLE branches OWNER TO erp_migrator;
ALTER TABLE users OWNER TO erp_migrator;
ALTER TABLE user_credentials OWNER TO erp_migrator;
ALTER TABLE roles OWNER TO erp_migrator;
ALTER TABLE permissions OWNER TO erp_migrator;
ALTER TABLE role_permissions OWNER TO erp_migrator;
ALTER TABLE user_roles OWNER TO erp_migrator;
ALTER TABLE user_branches OWNER TO erp_migrator;
ALTER TABLE tenant_modules OWNER TO erp_migrator;
ALTER TABLE tenant_settings OWNER TO erp_migrator;
ALTER TABLE audit_logs OWNER TO erp_migrator;
ALTER TABLE platform_audit_logs OWNER TO erp_migrator;
