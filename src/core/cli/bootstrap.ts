import { createTenantWithAdmin } from "../bootstrap/create-tenant.ts";
import { closeDb, migratorSql } from "../db/client.ts";

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) {
    return undefined;
  }
  return process.argv[index + 1];
}

async function main(): Promise<void> {
  const rfc = arg("rfc");
  const legalName = arg("legal-name");
  const adminLogin = arg("admin-login");
  const adminName = arg("admin-name");
  if (!rfc || !legalName || !adminLogin || !adminName) {
    throw new Error(
      "Uso: pnpm cli:bootstrap --rfc --legal-name --admin-login --admin-name [--trade-name] [--address] [--branch-code MATRIZ] [--branch-name Matriz]",
    );
  }

  const sql = migratorSql();
  const existing = await sql<{ count: string }[]>`select count(*)::text as count from tenants`;
  if (Number(existing[0]?.count ?? "0") > 0) {
    console.log("Ya existe una empresa. El bootstrap no crea otra.");
    await closeDb();
    return;
  }

  const created = await createTenantWithAdmin({
    rfc,
    legalName,
    adminLogin,
    adminName,
    tradeName: arg("trade-name"),
    address: arg("address"),
    branchCode: arg("branch-code"),
    branchName: arg("branch-name"),
  });

  console.log("Empresa creada.");
  console.log(`RFC: ${rfc.trim().toUpperCase()}`);
  console.log(`Usuario: ${adminLogin.trim().toLowerCase()}`);
  console.log(`Contraseña temporal (un solo uso): ${created.temporaryPassword}`);
  await closeDb();
}

main().catch(async (error: unknown) => {
  console.error(error);
  await closeDb();
  process.exit(1);
});
