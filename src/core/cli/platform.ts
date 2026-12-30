import { closeValkey } from "../auth/valkey.ts";
import { closeDb } from "../db/client.ts";
import {
  PlatformError,
  platformCorrectRfc,
  platformCreateTenant,
  platformReactivateTenant,
  platformRescueAdmin,
  platformSuspendTenant,
} from "../platform/commands.ts";

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) {
    return undefined;
  }
  return process.argv[index + 1];
}

function usage(): string {
  return [
    "Uso:",
    "  pnpm cli:platform tenant create --rfc --legal-name --admin-login --admin-name [--trade-name] [--address]",
    "  pnpm cli:platform tenant correct-rfc --rfc-actual --rfc-nuevo --reason",
    "  pnpm cli:platform tenant suspend --rfc --reason",
    "  pnpm cli:platform tenant reactivate --rfc --reason",
    "  pnpm cli:platform admin rescue --rfc --login --reason",
  ].join("\n");
}

async function shutdown(): Promise<void> {
  await closeDb();
  await closeValkey();
}

async function main(): Promise<void> {
  const group = process.argv[2];
  const command = process.argv[3];

  if (group === "tenant" && command === "create") {
    const rfc = arg("rfc");
    const legalName = arg("legal-name");
    const adminLogin = arg("admin-login");
    const adminName = arg("admin-name");
    if (!rfc || !legalName || !adminLogin || !adminName) {
      throw new PlatformError(usage());
    }
    const created = await platformCreateTenant({
      rfc,
      legalName,
      adminLogin,
      adminName,
      tradeName: arg("trade-name"),
      address: arg("address"),
    });
    console.log("Empresa creada.");
    console.log(`RFC: ${created.rfc}`);
    console.log(`Usuario: ${created.login}`);
    console.log(`Contraseña temporal (un solo uso): ${created.temporaryPassword}`);
    return;
  }

  if (group === "tenant" && command === "correct-rfc") {
    const rfcActual = arg("rfc-actual");
    const rfcNuevo = arg("rfc-nuevo");
    const reason = arg("reason");
    if (!rfcActual || !rfcNuevo || !reason) {
      throw new PlatformError(usage());
    }
    const corrected = await platformCorrectRfc({ rfcActual, rfcNuevo, reason });
    console.log("RFC corregido.");
    console.log(`RFC: ${corrected.rfc}`);
    return;
  }

  if (group === "tenant" && command === "suspend") {
    const rfc = arg("rfc");
    const reason = arg("reason");
    if (!rfc || !reason) {
      throw new PlatformError(usage());
    }
    await platformSuspendTenant({ rfc, reason });
    console.log("Empresa suspendida.");
    return;
  }

  if (group === "tenant" && command === "reactivate") {
    const rfc = arg("rfc");
    const reason = arg("reason");
    if (!rfc || !reason) {
      throw new PlatformError(usage());
    }
    await platformReactivateTenant({ rfc, reason });
    console.log("Empresa reactivada.");
    return;
  }

  if (group === "admin" && command === "rescue") {
    const rfc = arg("rfc");
    const login = arg("login");
    const reason = arg("reason");
    if (!rfc || !login || !reason) {
      throw new PlatformError(usage());
    }
    const rescued = await platformRescueAdmin({ rfc, login, reason });
    console.log("Administrador rescatado.");
    console.log(`RFC: ${rfc.trim().toUpperCase()}`);
    console.log(`Usuario: ${rescued.login}`);
    console.log(`Contraseña temporal (un solo uso): ${rescued.temporaryPassword}`);
    return;
  }

  throw new PlatformError(usage());
}

main()
  .then(async () => {
    await shutdown();
  })
  .catch(async (error: unknown) => {
    if (error instanceof PlatformError) {
      console.error(error.message);
    } else {
      console.error(error);
    }
    await shutdown();
    process.exit(1);
  });
