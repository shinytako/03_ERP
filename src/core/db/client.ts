import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { databaseUrlApp, databaseUrlMigrator } from "../env.ts";

function createClient(url: string) {
  return postgres(url, {
    prepare: false,
    max: 10,
  });
}

const globalStore = globalThis as typeof globalThis & {
  erpAppSql?: ReturnType<typeof postgres>;
  erpMigratorSql?: ReturnType<typeof postgres>;
};

export function appSql() {
  globalStore.erpAppSql ??= createClient(databaseUrlApp());
  return globalStore.erpAppSql;
}

export function migratorSql() {
  globalStore.erpMigratorSql ??= createClient(databaseUrlMigrator());
  return globalStore.erpMigratorSql;
}

export function appDb() {
  return drizzle(appSql());
}

export function migratorDb() {
  return drizzle(migratorSql());
}

export async function closeDb(): Promise<void> {
  if (globalStore.erpAppSql) {
    await globalStore.erpAppSql.end({ timeout: 5 });
    globalStore.erpAppSql = undefined;
  }
  if (globalStore.erpMigratorSql) {
    await globalStore.erpMigratorSql.end({ timeout: 5 });
    globalStore.erpMigratorSql = undefined;
  }
}
