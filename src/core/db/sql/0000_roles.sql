-- Roles de PostgreSQL. Corre con el superusuario local `erp`.
-- Las contraseñas locales se sustituyen desde el script de migración.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'erp_migrator') THEN
    CREATE ROLE erp_migrator LOGIN PASSWORD 'erp_migrator_dev' NOSUPERUSER NOCREATEDB NOCREATEROLE BYPASSRLS;
  ELSE
    ALTER ROLE erp_migrator WITH LOGIN PASSWORD 'erp_migrator_dev' NOSUPERUSER NOCREATEDB NOCREATEROLE BYPASSRLS;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'erp_app') THEN
    CREATE ROLE erp_app LOGIN PASSWORD 'erp_app_dev' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  ELSE
    ALTER ROLE erp_app WITH LOGIN PASSWORD 'erp_app_dev' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'erp_jobs') THEN
    CREATE ROLE erp_jobs LOGIN PASSWORD 'erp_jobs_dev' NOSUPERUSER NOCREATEDB NOCREATEROLE BYPASSRLS;
  ELSE
    ALTER ROLE erp_jobs WITH LOGIN PASSWORD 'erp_jobs_dev' NOSUPERUSER NOCREATEDB NOCREATEROLE BYPASSRLS;
  END IF;
END
$$;

GRANT CONNECT ON DATABASE erp TO erp_migrator, erp_app, erp_jobs;
GRANT USAGE, CREATE ON SCHEMA public TO erp_migrator;
GRANT USAGE ON SCHEMA public TO erp_app, erp_jobs;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
