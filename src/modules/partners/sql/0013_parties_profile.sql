-- Ficha ampliada de terceros: tipo nacional o extranjero, domicilio y contacto.
-- Dueño: erp_migrator.
-- Se puede volver a ejecutar sin error y sin borrar datos.

UPDATE permissions
SET description = 'Editar un tercero confirmado'
WHERE code = 'partners.parties.edit';

ALTER TABLE parties ADD COLUMN IF NOT EXISTS origin text NULL;
ALTER TABLE parties ADD COLUMN IF NOT EXISTS street text NULL;
ALTER TABLE parties ADD COLUMN IF NOT EXISTS exterior_number text NULL;
ALTER TABLE parties ADD COLUMN IF NOT EXISTS interior_number text NULL;
ALTER TABLE parties ADD COLUMN IF NOT EXISTS neighborhood text NULL;
ALTER TABLE parties ADD COLUMN IF NOT EXISTS municipality text NULL;
ALTER TABLE parties ADD COLUMN IF NOT EXISTS state text NULL;
ALTER TABLE parties ADD COLUMN IF NOT EXISTS country text NULL;
ALTER TABLE parties ADD COLUMN IF NOT EXISTS postal_code text NULL;
ALTER TABLE parties ADD COLUMN IF NOT EXISTS email text NULL;
ALTER TABLE parties ADD COLUMN IF NOT EXISTS phone text NULL;
ALTER TABLE parties ADD COLUMN IF NOT EXISTS whatsapp text NULL;

ALTER TABLE parties DISABLE TRIGGER parties_lifecycle_guard;

UPDATE parties
SET origin = CASE
  WHEN rfc_origin IN ('nacional', 'extranjero') THEN rfc_origin
  WHEN rfc = 'XEXX010101000' THEN 'extranjero'
  ELSE 'nacional'
END
WHERE origin IS NULL;

ALTER TABLE parties ENABLE TRIGGER parties_lifecycle_guard;

ALTER TABLE parties ALTER COLUMN origin SET NOT NULL;

ALTER TABLE parties DROP CONSTRAINT IF EXISTS parties_origin_chk;
ALTER TABLE parties ADD CONSTRAINT parties_origin_chk CHECK (origin IN ('nacional', 'extranjero'));

ALTER TABLE parties DROP CONSTRAINT IF EXISTS parties_rfc_origin_chk;
ALTER TABLE parties ADD CONSTRAINT parties_rfc_origin_chk CHECK (
  (rfc_source = 'generico' AND rfc_origin IN ('nacional', 'extranjero') AND rfc_origin = origin)
  OR (rfc_source = 'capturado' AND rfc_origin IS NULL)
);

CREATE OR REPLACE FUNCTION parties_lifecycle_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.status IN ('anulado', 'descartado') THEN
    RAISE EXCEPTION 'party lifecycle locked';
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id
     OR NEW.created_by IS DISTINCT FROM OLD.created_by
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'party identity locked';
  END IF;

  IF OLD.status = 'borrador' THEN
    IF NEW.status NOT IN ('borrador', 'confirmado', 'descartado') THEN
      RAISE EXCEPTION 'invalid draft transition';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status = 'confirmado' AND NEW.status = 'anulado' THEN
    IF NEW.display_name IS DISTINCT FROM OLD.display_name
       OR NEW.person_type IS DISTINCT FROM OLD.person_type
       OR NEW.origin IS DISTINCT FROM OLD.origin
       OR NEW.rfc IS DISTINCT FROM OLD.rfc
       OR NEW.rfc_source IS DISTINCT FROM OLD.rfc_source
       OR NEW.rfc_origin IS DISTINCT FROM OLD.rfc_origin
       OR NEW.street IS DISTINCT FROM OLD.street
       OR NEW.exterior_number IS DISTINCT FROM OLD.exterior_number
       OR NEW.interior_number IS DISTINCT FROM OLD.interior_number
       OR NEW.neighborhood IS DISTINCT FROM OLD.neighborhood
       OR NEW.municipality IS DISTINCT FROM OLD.municipality
       OR NEW.state IS DISTINCT FROM OLD.state
       OR NEW.country IS DISTINCT FROM OLD.country
       OR NEW.postal_code IS DISTINCT FROM OLD.postal_code
       OR NEW.email IS DISTINCT FROM OLD.email
       OR NEW.phone IS DISTINCT FROM OLD.phone
       OR NEW.whatsapp IS DISTINCT FROM OLD.whatsapp THEN
      RAISE EXCEPTION 'void cannot rewrite party fields';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status = 'confirmado' AND NEW.status = 'confirmado' THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'invalid party transition';
END;
$$;

ALTER FUNCTION parties_lifecycle_guard() OWNER TO erp_migrator;
