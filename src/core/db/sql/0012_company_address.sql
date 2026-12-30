-- Domicilio estructurado de la empresa. Dueño: erp_migrator.
-- Se puede volver a ejecutar sin error y sin borrar datos.

ALTER TABLE tenants ADD COLUMN IF NOT EXISTS street text NULL;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS exterior_number text NULL;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS interior_number text NULL;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS neighborhood text NULL;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS municipality text NULL;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS state text NULL;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS country text NULL;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS postal_code text NULL;

UPDATE tenants
SET street = address
WHERE street IS NULL
  AND address IS NOT NULL
  AND btrim(address) <> ''
  AND exterior_number IS NULL
  AND interior_number IS NULL
  AND neighborhood IS NULL
  AND municipality IS NULL
  AND state IS NULL
  AND country IS NULL
  AND postal_code IS NULL;
