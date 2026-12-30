-- Privilegios de la rebanada del módulo maestro.
-- No reescribe las migraciones ya aplicadas.
-- Las tablas de asignación se reemplazan; cuentas, sucursales y roles no se borran.

GRANT DELETE ON TABLE user_branches, user_roles, role_permissions TO erp_app;

REVOKE DELETE, TRUNCATE ON TABLE tenants, branches, users, roles FROM erp_app;
REVOKE DELETE, TRUNCATE ON TABLE user_credentials, audit_logs, platform_audit_logs FROM erp_app;
