-- RLS, privilegios y funciones SECURITY DEFINER.

CREATE OR REPLACE FUNCTION app_current_tenant_id()
RETURNS uuid
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('app.tenant_id', true), '')::uuid;
$$;

CREATE OR REPLACE FUNCTION app_current_user_id()
RETURNS uuid
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('app.user_id', true), '')::uuid;
$$;

ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenants FORCE ROW LEVEL SECURITY;
ALTER TABLE branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE branches FORCE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;
ALTER TABLE user_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_credentials FORCE ROW LEVEL SECURITY;
ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE roles FORCE ROW LEVEL SECURITY;
ALTER TABLE permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE permissions FORCE ROW LEVEL SECURITY;
ALTER TABLE role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE role_permissions FORCE ROW LEVEL SECURITY;
ALTER TABLE user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_roles FORCE ROW LEVEL SECURITY;
ALTER TABLE user_branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_branches FORCE ROW LEVEL SECURITY;
ALTER TABLE tenant_modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_modules FORCE ROW LEVEL SECURITY;
ALTER TABLE tenant_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_settings FORCE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;
ALTER TABLE platform_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_audit_logs FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenants_isolation ON tenants;
CREATE POLICY tenants_isolation ON tenants
  USING (id = app_current_tenant_id())
  WITH CHECK (id = app_current_tenant_id());

DROP POLICY IF EXISTS branches_isolation ON branches;
CREATE POLICY branches_isolation ON branches
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());

DROP POLICY IF EXISTS users_isolation ON users;
CREATE POLICY users_isolation ON users
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());

DROP POLICY IF EXISTS user_credentials_isolation ON user_credentials;
CREATE POLICY user_credentials_isolation ON user_credentials
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());

DROP POLICY IF EXISTS roles_isolation ON roles;
CREATE POLICY roles_isolation ON roles
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());

DROP POLICY IF EXISTS permissions_read ON permissions;
CREATE POLICY permissions_read ON permissions
  FOR SELECT
  USING (true);

DROP POLICY IF EXISTS role_permissions_isolation ON role_permissions;
CREATE POLICY role_permissions_isolation ON role_permissions
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());

DROP POLICY IF EXISTS user_roles_isolation ON user_roles;
CREATE POLICY user_roles_isolation ON user_roles
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());

DROP POLICY IF EXISTS user_branches_isolation ON user_branches;
CREATE POLICY user_branches_isolation ON user_branches
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());

DROP POLICY IF EXISTS tenant_modules_isolation ON tenant_modules;
CREATE POLICY tenant_modules_isolation ON tenant_modules
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());

DROP POLICY IF EXISTS tenant_settings_isolation ON tenant_settings;
CREATE POLICY tenant_settings_isolation ON tenant_settings
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());

DROP POLICY IF EXISTS audit_logs_isolation ON audit_logs;
CREATE POLICY audit_logs_isolation ON audit_logs
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());

DROP POLICY IF EXISTS platform_audit_logs_deny ON platform_audit_logs;
CREATE POLICY platform_audit_logs_deny ON platform_audit_logs
  USING (false)
  WITH CHECK (false);

REVOKE ALL ON TABLE tenants, branches, users, user_credentials, roles, permissions, role_permissions, user_roles, user_branches, tenant_modules, tenant_settings, audit_logs, platform_audit_logs FROM PUBLIC;
REVOKE ALL ON TABLE tenants, branches, users, user_credentials, roles, permissions, role_permissions, user_roles, user_branches, tenant_modules, tenant_settings, audit_logs, platform_audit_logs FROM erp_app;

GRANT SELECT, INSERT, UPDATE ON TABLE tenants, branches, users, roles, role_permissions, user_roles, user_branches, tenant_modules, tenant_settings TO erp_app;
GRANT SELECT ON TABLE permissions TO erp_app;
GRANT SELECT, INSERT ON TABLE audit_logs TO erp_app;

REVOKE UPDATE, DELETE, TRUNCATE ON TABLE audit_logs FROM erp_app;
REVOKE ALL ON TABLE platform_audit_logs FROM erp_app;
REVOKE ALL ON TABLE user_credentials FROM erp_app;

CREATE OR REPLACE FUNCTION auth_login_lookup(p_rfc text, p_login text)
RETURNS TABLE (
  id uuid,
  tenant_id uuid,
  password_hash text,
  status text,
  tenant_status text,
  must_change_password boolean,
  temporary_expired boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT
    u.id,
    u.tenant_id,
    c.password_hash,
    u.status,
    t.status,
    u.must_change_password,
    (c.temporary_expires_at IS NOT NULL AND c.temporary_expires_at <= now()) AS temporary_expired
  FROM tenants t
  JOIN users u ON u.tenant_id = t.id
  JOIN user_credentials c ON c.user_id = u.id AND c.tenant_id = t.id
  WHERE t.rfc = p_rfc
    AND u.login = p_login;
END;
$$;

CREATE OR REPLACE FUNCTION auth_get_own_credential_hash()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant uuid;
  v_user uuid;
  v_hash text;
BEGIN
  v_tenant := app_current_tenant_id();
  v_user := app_current_user_id();
  IF v_tenant IS NULL OR v_user IS NULL THEN
    RAISE EXCEPTION 'missing tenant or user context';
  END IF;
  SELECT c.password_hash INTO v_hash
  FROM user_credentials c
  WHERE c.tenant_id = v_tenant AND c.user_id = v_user;
  IF v_hash IS NULL THEN
    RAISE EXCEPTION 'credential not found';
  END IF;
  RETURN v_hash;
END;
$$;

CREATE OR REPLACE FUNCTION auth_insert_credential(
  p_user_id uuid,
  p_password_hash text,
  p_temporary_expires_at timestamptz
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant uuid;
  v_user uuid;
BEGIN
  v_tenant := app_current_tenant_id();
  v_user := app_current_user_id();
  IF v_tenant IS NULL OR v_user IS NULL THEN
    RAISE EXCEPTION 'missing tenant or user context';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM users u WHERE u.id = p_user_id AND u.tenant_id = v_tenant
  ) THEN
    RAISE EXCEPTION 'user does not belong to tenant';
  END IF;
  INSERT INTO user_credentials (
    user_id, tenant_id, password_hash, temporary_expires_at, created_by, created_at, updated_by, updated_at
  ) VALUES (
    p_user_id, v_tenant, p_password_hash, p_temporary_expires_at, v_user, now(), v_user, now()
  );
END;
$$;

CREATE OR REPLACE FUNCTION auth_reset_credential(
  p_user_id uuid,
  p_password_hash text,
  p_temporary_expires_at timestamptz
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant uuid;
  v_user uuid;
BEGIN
  v_tenant := app_current_tenant_id();
  v_user := app_current_user_id();
  IF v_tenant IS NULL OR v_user IS NULL THEN
    RAISE EXCEPTION 'missing tenant or user context';
  END IF;
  UPDATE user_credentials
  SET password_hash = p_password_hash,
      temporary_expires_at = p_temporary_expires_at,
      updated_by = v_user,
      updated_at = now()
  WHERE user_id = p_user_id
    AND tenant_id = v_tenant;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'user does not belong to tenant';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION auth_change_own_password(p_password_hash text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant uuid;
  v_user uuid;
BEGIN
  v_tenant := app_current_tenant_id();
  v_user := app_current_user_id();
  IF v_tenant IS NULL OR v_user IS NULL THEN
    RAISE EXCEPTION 'missing tenant or user context';
  END IF;
  UPDATE user_credentials
  SET password_hash = p_password_hash,
      temporary_expires_at = NULL,
      updated_by = v_user,
      updated_at = now()
  WHERE tenant_id = v_tenant
    AND user_id = v_user;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'credential not found';
  END IF;
  UPDATE users
  SET must_change_password = false,
      updated_by = v_user,
      updated_at = now()
  WHERE tenant_id = v_tenant
    AND id = v_user;
END;
$$;

CREATE OR REPLACE FUNCTION platform_audit_insert(
  p_action text,
  p_tenant_id uuid,
  p_login text,
  p_reason text,
  p_metadata jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO platform_audit_logs (id, action, tenant_id, login, reason, metadata, created_at)
  VALUES (uuidv7(), p_action, p_tenant_id, p_login, p_reason, p_metadata, now());
END;
$$;

ALTER FUNCTION auth_login_lookup(text, text) OWNER TO erp_migrator;
ALTER FUNCTION auth_get_own_credential_hash() OWNER TO erp_migrator;
ALTER FUNCTION auth_insert_credential(uuid, text, timestamptz) OWNER TO erp_migrator;
ALTER FUNCTION auth_reset_credential(uuid, text, timestamptz) OWNER TO erp_migrator;
ALTER FUNCTION auth_change_own_password(text) OWNER TO erp_migrator;
ALTER FUNCTION platform_audit_insert(text, uuid, text, text, jsonb) OWNER TO erp_migrator;
ALTER FUNCTION app_current_tenant_id() OWNER TO erp_migrator;
ALTER FUNCTION app_current_user_id() OWNER TO erp_migrator;

REVOKE ALL ON FUNCTION auth_login_lookup(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION auth_get_own_credential_hash() FROM PUBLIC;
REVOKE ALL ON FUNCTION auth_insert_credential(uuid, text, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION auth_reset_credential(uuid, text, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION auth_change_own_password(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION platform_audit_insert(text, uuid, text, text, jsonb) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION auth_login_lookup(text, text) TO erp_app;
GRANT EXECUTE ON FUNCTION auth_get_own_credential_hash() TO erp_app;
GRANT EXECUTE ON FUNCTION auth_insert_credential(uuid, text, timestamptz) TO erp_app;
GRANT EXECUTE ON FUNCTION auth_reset_credential(uuid, text, timestamptz) TO erp_app;
GRANT EXECUTE ON FUNCTION auth_change_own_password(text) TO erp_app;
GRANT EXECUTE ON FUNCTION platform_audit_insert(text, uuid, text, text, jsonb) TO erp_app;
GRANT EXECUTE ON FUNCTION app_current_tenant_id() TO erp_app;
GRANT EXECUTE ON FUNCTION app_current_user_id() TO erp_app;
