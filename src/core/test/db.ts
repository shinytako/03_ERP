import postgres from "postgres";

export function superSql() {
  return postgres(process.env.DATABASE_URL_SUPER!, { prepare: false, max: 1 });
}

export function appSql() {
  return postgres(process.env.DATABASE_URL_APP!, { prepare: false, max: 1 });
}

export function migratorSql() {
  return postgres(process.env.DATABASE_URL_MIGRATOR!, { prepare: false, max: 1 });
}
