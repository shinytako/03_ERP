import { sql } from "drizzle-orm";
import { AuditService } from "@/core/audit/record";
import type { TenantContext, TenantTx } from "@/core/db/tx";
import { FolioService } from "@/core/folios/issue";
import { AppError } from "@/core/http/errors";
import { pageOf } from "@/core/http/pagination";
import { uuidv7 } from "@/core/ids";
import { MoneyService, type MoneyValue } from "@/core/money/service";
import { PartnersService } from "@/modules/partners/public";
import {
  applyInbound,
  applyOutbound,
  moneyFromDb,
  reverseInbound,
} from "../costing";
import { lockProduct } from "../locks";
import { INVENTORY_DOCUMENT_TYPES } from "../manifest";
import { normalizeCode, normalizeOriginFolio } from "../normalize";
import {
  requireAssignedWarehouse,
  requireInventoryActive,
  requireOperableWarehouse,
} from "./access";
import {
  auditCostChanges,
  balanceFor,
  lockBalances,
  resolveLots,
  saveBalances,
} from "./balances";
import { productLabels, requireProduct } from "./products";
import { requireActiveReason } from "./reasons";

export type LineInput = {
  productId: string;
  quantity: string;
  lotCode?: string | null;
  unitCost?: string | null;
};

export type MovementInput = {
  movementType: string;
  adjustmentDirection?: string | null;
  reasonId: string;
  warehouseId: string;
  partyId?: string | null;
  originType: string;
  originFolio?: string | null;
  lines: LineInput[];
};

export type MovementItem = {
  id: string;
  branchId: string;
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  movementType: string;
  adjustmentDirection: string | null;
  reasonId: string;
  reasonCode: string;
  reasonName: string;
  partyId: string | null;
  originType: string;
  originFolio: string | null;
  status: string;
  folio: string | null;
  confirmedAt: string | null;
  reversedMovementId: string | null;
  createdAt: string;
};

export type MovementRecord = MovementItem & {
  partyName: string | null;
  reversedFolio: string | null;
  reversalId: string | null;
  reversalFolio: string | null;
  lines: Array<{
    id: string;
    productId: string;
    sku: string | null;
    productName: string | null;
    lotCode: string | null;
    quantity: string;
    unitCost: string | null;
    lineAmount: string | null;
  }>;
};

type MovementType = keyof typeof INVENTORY_DOCUMENT_TYPES;

type MovementRow = {
  id: string;
  branch_id: string;
  warehouse_id: string;
  warehouse_code: string;
  warehouse_name: string;
  movement_type: MovementType;
  adjustment_direction: string | null;
  reason_id: string;
  reason_code: string;
  reason_name: string;
  party_id: string | null;
  origin_type: string;
  origin_folio: string | null;
  status: string;
  folio: string | null;
  confirmed_at: Date | string | null;
  reversed_movement_id: string | null;
  created_at: Date | string;
};

type StoredLine = {
  id: string;
  productId: string;
  lotId: string | null;
  lotCode: string | null;
  quantity: MoneyValue;
  unitCost: MoneyValue | null;
  amount: MoneyValue | null;
};

type CostedMovementLine = {
  id: string;
  productId: string;
  lotId: string | null;
  lotCode: string | null;
  quantity: MoneyValue;
  unitCost: MoneyValue;
  amount: MoneyValue;
  balanceQuantity: MoneyValue;
};

type DraftHeader = {
  movementType: "entrada" | "salida" | "ajuste";
  adjustmentDirection: "aumento" | "disminucion" | null;
  originType: string;
  originFolio: string | null;
};

const ORIGIN_TYPES = ["interno", "field_service", "repair", "manufacturing"];

const MOVEMENT_COLUMNS = sql`
  m.id, m.branch_id, m.warehouse_id, w.code as warehouse_code, w.name as warehouse_name,
  m.movement_type, m.adjustment_direction, m.reason_id, r.code as reason_code, r.name as reason_name,
  m.party_id, m.origin_type, m.origin_folio, m.status, m.folio, m.confirmed_at,
  m.reversed_movement_id, m.created_at
`;

function mapMovement(row: MovementRow): MovementItem {
  return {
    id: row.id,
    branchId: row.branch_id,
    warehouseId: row.warehouse_id,
    warehouseCode: row.warehouse_code,
    warehouseName: row.warehouse_name,
    movementType: row.movement_type,
    adjustmentDirection: row.adjustment_direction,
    reasonId: row.reason_id,
    reasonCode: row.reason_code,
    reasonName: row.reason_name,
    partyId: row.party_id,
    originType: row.origin_type,
    originFolio: row.origin_folio,
    status: row.status,
    folio: row.folio,
    confirmedAt: row.confirmed_at === null ? null : new Date(row.confirmed_at).toISOString(),
    reversedMovementId: row.reversed_movement_id,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

function isInbound(movement: { movementType: string; adjustmentDirection: string | null }): boolean {
  return movement.movementType === "entrada" || movement.adjustmentDirection === "aumento";
}

async function loadMovement(
  tx: TenantTx,
  context: TenantContext,
  id: string,
  lock = false,
): Promise<MovementRow> {
  if (lock) {
    await tx.execute(sql`
      select id from inventory_movements
      where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
      for update
    `);
  }
  const rows = await tx.execute<MovementRow>(sql`
    select ${MOVEMENT_COLUMNS}
    from inventory_movements m
    join warehouses w on w.id = m.warehouse_id
    join movement_reasons r on r.id = m.reason_id
    where m.tenant_id = ${context.tenantId}::uuid and m.id = ${id}::uuid
  `);
  const row = rows[0];
  if (!row) {
    throw new AppError(404, "not_found", "El movimiento no existe.");
  }
  await requireAssignedWarehouse(tx, context, row.warehouse_id);
  return row;
}

async function loadLines(
  tx: TenantTx,
  context: TenantContext,
  movementId: string,
): Promise<StoredLine[]> {
  const rows = await tx.execute<{
    id: string;
    product_id: string;
    lot_id: string | null;
    lot_code: string | null;
    quantity: string;
    quantity_scale: number;
    unit_cost: string | null;
    unit_cost_scale: number | null;
    line_amount: string | null;
    line_amount_scale: number | null;
  }>(sql`
    select id, product_id, lot_id, lot_code, quantity, quantity_scale,
           unit_cost, unit_cost_scale, line_amount, line_amount_scale
    from inventory_movement_lines
    where tenant_id = ${context.tenantId}::uuid
      and movement_id = ${movementId}::uuid
      and removed_at is null
    order by id
  `);
  return rows.map((row) => ({
    id: row.id,
    productId: row.product_id,
    lotId: row.lot_id,
    lotCode: row.lot_code,
    quantity: moneyFromDb(row.quantity, row.quantity_scale),
    unitCost:
      row.unit_cost === null || row.unit_cost_scale === null
        ? null
        : moneyFromDb(row.unit_cost, row.unit_cost_scale),
    amount:
      row.line_amount === null || row.line_amount_scale === null
        ? null
        : moneyFromDb(row.line_amount, row.line_amount_scale),
  }));
}

function resolveHeader(input: MovementInput): DraftHeader {
  const { movementType } = input;
  if (movementType !== "entrada" && movementType !== "salida" && movementType !== "ajuste") {
    throw new AppError(400, "bad_request", "El tipo de movimiento no es válido.");
  }
  const direction = input.adjustmentDirection ?? null;
  let adjustmentDirection: DraftHeader["adjustmentDirection"] = null;
  if (movementType === "ajuste") {
    if (direction !== "aumento" && direction !== "disminucion") {
      throw new AppError(400, "bad_request", "El ajuste exige sentido: aumento o disminución.");
    }
    adjustmentDirection = direction;
  } else if (direction !== null) {
    throw new AppError(400, "bad_request", "Solo un ajuste lleva sentido.");
  }
  if (!ORIGIN_TYPES.includes(input.originType)) {
    throw new AppError(400, "bad_request", "El tipo de origen no es válido.");
  }
  const originText = input.originFolio?.trim() ?? "";
  if (input.originType === "interno" && originText) {
    throw new AppError(400, "bad_request", "Un origen interno no lleva folio de origen.");
  }
  return {
    movementType,
    adjustmentDirection,
    originType: input.originType,
    originFolio: input.originType === "interno" ? null : normalizeOriginFolio(originText),
  };
}

function requireLotCode(
  product: { sku: string; lotTracked: boolean },
  lotCode: string | null,
): void {
  if (product.lotTracked && !lotCode) {
    throw new AppError(400, "bad_request", `El producto ${product.sku} exige código de lote.`);
  }
  if (!product.lotTracked && lotCode) {
    throw new AppError(400, "bad_request", `El producto ${product.sku} no se controla por lote.`);
  }
}

type PreparedLine = {
  productId: string;
  lotCode: string | null;
  quantity: MoneyValue;
  unitCost: MoneyValue | null;
  amount: MoneyValue | null;
};

async function prepareLines(
  tx: TenantTx,
  context: TenantContext,
  header: DraftHeader,
  lines: LineInput[],
): Promise<PreparedLine[]> {
  if (lines.length === 0) {
    throw new AppError(400, "bad_request", "El movimiento exige al menos una partida.");
  }
  const inbound = isInbound(header);
  const prepared: PreparedLine[] = [];
  for (const line of lines) {
    const product = await requireProduct(tx, context, line.productId);
    const lotCode = normalizeCode(line.lotCode ?? "") || null;
    requireLotCode(product, lotCode);
    const quantity = MoneyService.acceptCaptured(line.quantity);
    if (MoneyService.compare(quantity, MoneyService.compute("0")) !== 1) {
      throw new AppError(400, "bad_request", "La cantidad debe ser mayor que cero.");
    }
    const costText = line.unitCost ?? null;
    if (!inbound && costText !== null) {
      throw new AppError(400, "bad_request", "Una salida no captura costo unitario.");
    }
    if (inbound && costText === null) {
      throw new AppError(400, "bad_request", "La entrada y el aumento exigen costo unitario.");
    }
    prepared.push({
      productId: product.id,
      lotCode,
      quantity,
      unitCost: costText === null ? null : MoneyService.acceptCaptured(costText),
      amount: costText === null ? null : MoneyService.multiplyCaptured(line.quantity, costText),
    });
  }
  return prepared;
}

async function insertLine(
  tx: TenantTx,
  context: TenantContext,
  movementId: string,
  line: PreparedLine & { lotId?: string | null },
): Promise<string> {
  // uuidv7() de PostgreSQL conserva el orden de captura dentro del mismo milisegundo.
  const rows = await tx.execute<{ id: string }>(sql`
    insert into inventory_movement_lines (
      id, tenant_id, movement_id, product_id, lot_id, lot_code, quantity, quantity_scale,
      unit_cost, unit_cost_scale, line_amount, line_amount_scale
    ) values (
      uuidv7(), ${context.tenantId}::uuid, ${movementId}::uuid, ${line.productId}::uuid,
      ${line.lotId ?? null}::uuid, ${line.lotCode},
      ${line.quantity.amount}::numeric, ${line.quantity.writtenScale},
      ${line.unitCost?.amount ?? null}::numeric, ${line.unitCost?.writtenScale ?? null}::smallint,
      ${line.amount?.amount ?? null}::numeric, ${line.amount?.writtenScale ?? null}::smallint
    )
    returning id
  `);
  return rows[0]?.id ?? "";
}

export async function listMovements(
  tx: TenantTx,
  context: TenantContext,
  input: { limit: number; cursor?: string },
): Promise<{ items: MovementItem[]; next_cursor: string | null }> {
  await requireInventoryActive(tx, context);
  const rows = await tx.execute<MovementRow>(sql`
    select ${MOVEMENT_COLUMNS}
    from inventory_movements m
    join warehouses w on w.id = m.warehouse_id
    join movement_reasons r on r.id = m.reason_id
    join user_warehouses uw
      on uw.warehouse_id = m.warehouse_id
      and uw.user_id = ${context.userId}::uuid
      and uw.revoked_at is null
    where m.tenant_id = ${context.tenantId}::uuid
      and (${input.cursor ?? null}::uuid is null or m.id < ${input.cursor ?? null}::uuid)
    order by m.id desc
    limit ${input.limit + 1}
  `);
  return pageOf(rows.map(mapMovement), input.limit);
}

export async function getMovement(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<MovementRecord> {
  await requireInventoryActive(tx, context);
  const row = await loadMovement(tx, context, id);
  const lines = await loadLines(tx, context, id);
  const labels = await productLabels(tx, context, lines.map((line) => line.productId));
  const linked = await tx.execute<{ id: string; folio: string; is_reversal: boolean }>(sql`
    select id, folio, (reversed_movement_id = ${id}::uuid) is true as is_reversal
    from inventory_movements
    where tenant_id = ${context.tenantId}::uuid
      and (reversed_movement_id = ${id}::uuid or id = ${row.reversed_movement_id}::uuid)
  `);
  const reversal = linked.find((item) => item.is_reversal);
  let partyName: string | null = null;
  if (row.party_id) {
    try {
      partyName = (await PartnersService.getActiveParty(tx, context, row.party_id)).displayName;
    } catch (error) {
      if (!(error instanceof AppError)) {
        throw error;
      }
    }
  }
  return {
    ...mapMovement(row),
    partyName,
    reversedFolio: linked.find((item) => !item.is_reversal)?.folio ?? null,
    reversalId: reversal?.id ?? null,
    reversalFolio: reversal?.folio ?? null,
    lines: lines.map((line) => ({
      id: line.id,
      productId: line.productId,
      sku: labels.get(line.productId)?.sku ?? null,
      productName: labels.get(line.productId)?.name ?? null,
      lotCode: line.lotCode,
      quantity: line.quantity.amount,
      unitCost: line.unitCost?.amount ?? null,
      lineAmount: line.amount?.amount ?? null,
    })),
  };
}

export async function createMovement(
  tx: TenantTx,
  context: TenantContext,
  input: MovementInput,
): Promise<MovementRecord> {
  await requireInventoryActive(tx, context);
  if (!context.branchId) {
    throw new AppError(400, "bad_request", "Falta la sucursal.");
  }
  await requireOperableWarehouse(tx, context, input.warehouseId);
  const header = resolveHeader(input);
  await requireActiveReason(tx, context, input.reasonId);
  if (input.partyId) {
    await PartnersService.getActiveParty(tx, context, input.partyId);
  }
  const lines = await prepareLines(tx, context, header, input.lines);
  const id = uuidv7();
  await tx.execute(sql`
    insert into inventory_movements (
      id, tenant_id, branch_id, warehouse_id, movement_type, adjustment_direction, reason_id,
      party_id, origin_type, origin_folio, status, created_by, created_at, updated_by, updated_at
    ) values (
      ${id}::uuid, ${context.tenantId}::uuid, ${context.branchId}::uuid, ${input.warehouseId}::uuid,
      ${header.movementType}, ${header.adjustmentDirection}, ${input.reasonId}::uuid,
      ${input.partyId ?? null}::uuid, ${header.originType}, ${header.originFolio}, 'borrador',
      ${context.userId}::uuid, now(), ${context.userId}::uuid, now()
    )
  `);
  for (const line of lines) {
    await insertLine(tx, context, id, line);
  }
  await AuditService.record(tx, context, {
    action: "inventory_movement.created",
    entity: "inventory_movement",
    entityId: id,
    metadata: {
      movementType: header.movementType,
      warehouseId: input.warehouseId,
      lines: lines.length,
    },
  });
  return getMovement(tx, context, id);
}

export async function updateDraftMovement(
  tx: TenantTx,
  context: TenantContext,
  id: string,
  input: MovementInput,
): Promise<MovementRecord> {
  await requireInventoryActive(tx, context);
  const current = await loadMovement(tx, context, id, true);
  if (current.status !== "borrador") {
    throw new AppError(409, "conflict", "Solo un borrador se puede editar.");
  }
  await requireOperableWarehouse(tx, context, input.warehouseId);
  const header = resolveHeader(input);
  if (input.reasonId.toLowerCase() !== current.reason_id) {
    await requireActiveReason(tx, context, input.reasonId);
  }
  if (input.partyId) {
    await PartnersService.getActiveParty(tx, context, input.partyId);
  }
  const lines = await prepareLines(tx, context, header, input.lines);
  await tx.execute(sql`
    update inventory_movements
    set warehouse_id = ${input.warehouseId}::uuid,
        movement_type = ${header.movementType},
        adjustment_direction = ${header.adjustmentDirection},
        reason_id = ${input.reasonId}::uuid,
        party_id = ${input.partyId ?? null}::uuid,
        origin_type = ${header.originType},
        origin_folio = ${header.originFolio},
        updated_by = ${context.userId}::uuid,
        updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
  `);
  // El rol de aplicación no borra: las partidas anteriores quedan retiradas.
  await tx.execute(sql`
    update inventory_movement_lines set removed_at = now()
    where tenant_id = ${context.tenantId}::uuid
      and movement_id = ${id}::uuid
      and removed_at is null
  `);
  for (const line of lines) {
    await insertLine(tx, context, id, line);
  }
  await AuditService.record(tx, context, {
    action: "inventory_movement.updated",
    entity: "inventory_movement",
    entityId: id,
    metadata: {
      movementType: header.movementType,
      warehouseId: input.warehouseId,
      lines: lines.length,
    },
  });
  return getMovement(tx, context, id);
}

export async function discardMovement(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<MovementRecord> {
  await requireInventoryActive(tx, context);
  const current = await loadMovement(tx, context, id, true);
  if (current.status !== "borrador") {
    throw new AppError(409, "conflict", "Solo un borrador se puede descartar.");
  }
  await tx.execute(sql`
    update inventory_movements
    set status = 'descartado', updated_by = ${context.userId}::uuid, updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
  `);
  await AuditService.record(tx, context, {
    action: "inventory_movement.discarded",
    entity: "inventory_movement",
    entityId: id,
  });
  return getMovement(tx, context, id);
}

async function lockProducts(
  tx: TenantTx,
  context: TenantContext,
  lines: StoredLine[],
): Promise<string[]> {
  const productIds = [...new Set(lines.map((line) => line.productId))].sort();
  for (const productId of productIds) {
    await lockProduct(tx, context, productId, "shared");
  }
  return productIds;
}

/** Fecha del servidor, tomada con las existencias ya bloqueadas: respeta el orden real. */
async function serverNow(tx: TenantTx): Promise<string> {
  const rows = await tx.execute<{ now: string }>(sql`select clock_timestamp()::text as now`);
  return rows[0]?.now ?? "";
}

async function insertKardex(
  tx: TenantTx,
  context: TenantContext,
  input: {
    movement: MovementRow;
    movementId: string;
    movementType: MovementType;
    folio: string;
    confirmedAt: string;
    flow: "entrada" | "salida";
    lines: CostedMovementLine[];
  },
): Promise<void> {
  for (const line of input.lines) {
    await tx.execute(sql`
      insert into inventory_kardex (
        id, tenant_id, warehouse_id, product_id, lot_id, movement_id, folio, movement_type,
        reason_id, origin_type, origin_folio, flow, quantity, quantity_scale,
        balance_quantity, balance_quantity_scale, unit_cost, unit_cost_scale,
        line_amount, line_amount_scale, created_by, created_at
      ) values (
        uuidv7(), ${context.tenantId}::uuid, ${input.movement.warehouse_id}::uuid,
        ${line.productId}::uuid, ${line.lotId}::uuid, ${input.movementId}::uuid, ${input.folio},
        ${input.movementType}, ${input.movement.reason_id}::uuid, ${input.movement.origin_type},
        ${input.movement.origin_folio}, ${input.flow},
        ${line.quantity.amount}::numeric, ${line.quantity.writtenScale},
        ${line.balanceQuantity.amount}::numeric, ${line.balanceQuantity.writtenScale},
        ${line.unitCost.amount}::numeric, ${line.unitCost.writtenScale},
        ${line.amount.amount}::numeric, ${line.amount.writtenScale},
        ${context.userId}::uuid, ${input.confirmedAt}::timestamptz
      )
    `);
  }
}

export async function confirmMovement(
  tx: TenantTx,
  context: TenantContext,
  id: string,
): Promise<MovementRecord> {
  await requireInventoryActive(tx, context);
  const movement = await loadMovement(tx, context, id, true);
  if (movement.status !== "borrador") {
    throw new AppError(409, "conflict", "Solo un borrador se puede confirmar.");
  }
  await requireOperableWarehouse(tx, context, movement.warehouse_id);
  if (movement.party_id) {
    await PartnersService.getActiveParty(tx, context, movement.party_id);
  }
  const lines = await loadLines(tx, context, id);
  if (lines.length === 0) {
    throw new AppError(400, "bad_request", "El movimiento exige al menos una partida.");
  }
  for (const productId of await lockProducts(tx, context, lines)) {
    const product = await requireProduct(tx, context, productId);
    for (const line of lines.filter((item) => item.productId === productId)) {
      requireLotCode(product, line.lotCode);
    }
  }

  const inbound = isInbound(mapMovement(movement));
  const lotIdOf = await resolveLots(
    tx,
    context,
    movement.warehouse_id,
    lines,
    movement.movement_type === "entrada",
  );
  const keyed = lines.map((line) => ({ ...line, lotId: lotIdOf(line.productId, line.lotCode) }));
  const balances = await lockBalances(tx, context, movement.warehouse_id, keyed);
  const costed: CostedMovementLine[] = keyed.map((line) => {
    const balance = balanceFor(balances, line);
    let unitCost: MoneyValue;
    let amount: MoneyValue;
    if (inbound) {
      if (!line.unitCost) {
        throw new AppError(400, "bad_request", "La entrada y el aumento exigen costo unitario.");
      }
      unitCost = line.unitCost;
      amount = MoneyService.multiplyCaptured(line.quantity.amount, unitCost.amount);
      balance.current = applyInbound(balance.current, line.quantity, amount);
    } else {
      const outbound = applyOutbound(balance.current, line.quantity);
      ({ unitCost, amount } = outbound);
      balance.current = outbound.next;
    }
    return { ...line, unitCost, amount, balanceQuantity: balance.current.quantity };
  });
  await saveBalances(tx, context, movement.warehouse_id, balances);
  for (const line of costed) {
    await tx.execute(sql`
      update inventory_movement_lines
      set lot_id = ${line.lotId}::uuid,
          unit_cost = ${line.unitCost.amount}::numeric,
          unit_cost_scale = ${line.unitCost.writtenScale},
          line_amount = ${line.amount.amount}::numeric,
          line_amount_scale = ${line.amount.writtenScale}
      where tenant_id = ${context.tenantId}::uuid and id = ${line.id}::uuid
    `);
  }

  const confirmedAt = await serverNow(tx);
  // La serie se bloquea al final, con las existencias ya validadas (000A §5 punto 5).
  const { folio } = await FolioService.issue(tx, context, {
    documentType: INVENTORY_DOCUMENT_TYPES[movement.movement_type],
  });
  await tx.execute(sql`
    update inventory_movements
    set status = 'confirmado', branch_id = ${context.branchId ?? null}::uuid, folio = ${folio},
        confirmed_at = ${confirmedAt}::timestamptz,
        updated_by = ${context.userId}::uuid, updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
  `);
  await insertKardex(tx, context, {
    movement,
    movementId: id,
    movementType: movement.movement_type,
    folio,
    confirmedAt,
    flow: inbound ? "entrada" : "salida",
    lines: costed,
  });
  await AuditService.record(tx, context, {
    action: "inventory_movement.confirmed",
    entity: "inventory_movement",
    entityId: id,
    metadata: { previousStatus: "borrador", status: "confirmado", folio },
  });
  await auditCostChanges(tx, context, {
    warehouseId: movement.warehouse_id,
    movementId: id,
    folio,
    balances,
  });
  return getMovement(tx, context, id);
}

/** Una salida o disminución ya anulada no cuenta (decisión de Luis del 29 de diciembre de 2026). */
async function rejectLaterOutbound(
  tx: TenantTx,
  context: TenantContext,
  movement: MovementRow,
  productIds: string[],
): Promise<void> {
  for (const productId of productIds) {
    const later = await tx.execute<{ folio: string }>(sql`
      select m.folio
      from inventory_movements m
      join inventory_movements origin on origin.id = ${movement.id}::uuid
      join inventory_movement_lines l on l.movement_id = m.id and l.removed_at is null
      where m.tenant_id = ${context.tenantId}::uuid
        and m.warehouse_id = ${movement.warehouse_id}::uuid
        and m.status = 'confirmado'
        and (m.movement_type = 'salida' or m.adjustment_direction = 'disminucion')
        and m.confirmed_at > origin.confirmed_at
        and l.product_id = ${productId}::uuid
      limit 1
    `);
    if (later[0]) {
      throw new AppError(
        409,
        "conflict",
        `No se puede anular: hay una salida posterior de ese producto (${later[0].folio}).`,
      );
    }
  }
}

export async function voidMovement(
  tx: TenantTx,
  context: TenantContext,
  id: string,
  reason: string,
): Promise<MovementRecord> {
  await requireInventoryActive(tx, context);
  const motive = reason.trim();
  if (!motive) {
    throw new AppError(400, "bad_request", "La anulación exige un motivo.");
  }
  const movement = await loadMovement(tx, context, id, true);
  if (movement.movement_type === "contra-movimiento") {
    throw new AppError(409, "conflict", "Un contra-movimiento no se anula.");
  }
  if (movement.status !== "confirmado") {
    throw new AppError(409, "conflict", "Solo un movimiento confirmado se puede anular.");
  }
  if (context.branchId?.toLowerCase() !== movement.branch_id) {
    throw new AppError(
      409,
      "conflict",
      "Activa la sucursal del movimiento: ahí se emite el folio del contra-movimiento.",
    );
  }
  await requireOperableWarehouse(tx, context, movement.warehouse_id);

  const lines = await loadLines(tx, context, id);
  const productIds = await lockProducts(tx, context, lines);
  const inbound = isInbound(mapMovement(movement));
  if (!inbound) {
    // El reverso de una salida regresa existencia: el artículo debe seguir confirmado.
    for (const productId of productIds) {
      await requireProduct(tx, context, productId);
    }
  }
  const balances = await lockBalances(tx, context, movement.warehouse_id, lines);
  if (inbound) {
    await rejectLaterOutbound(tx, context, movement, [
      ...new Set(lines.filter((line) => line.lotId === null).map((line) => line.productId)),
    ]);
  }
  const reversed = lines.map((line) => {
    if (!line.unitCost || !line.amount) {
      throw new AppError(500, "internal", "El movimiento confirmado no tiene costo.");
    }
    const balance = balanceFor(balances, line);
    balance.current = inbound
      ? reverseInbound(balance.current, line.quantity, line.amount)
      : applyInbound(balance.current, line.quantity, line.amount);
    return {
      ...line,
      unitCost: line.unitCost,
      amount: line.amount,
      balanceQuantity: balance.current.quantity,
    };
  });
  await saveBalances(tx, context, movement.warehouse_id, balances);

  const confirmedAt = await serverNow(tx);
  const { folio } = await FolioService.issue(tx, context, {
    documentType: INVENTORY_DOCUMENT_TYPES["contra-movimiento"],
  });
  const reversalId = uuidv7();
  await tx.execute(sql`
    insert into inventory_movements (
      id, tenant_id, branch_id, warehouse_id, movement_type, adjustment_direction, reason_id,
      party_id, origin_type, origin_folio, status, folio, confirmed_at, reversed_movement_id,
      created_by, created_at, updated_by, updated_at
    ) values (
      ${reversalId}::uuid, ${context.tenantId}::uuid, ${movement.branch_id}::uuid,
      ${movement.warehouse_id}::uuid, 'contra-movimiento', null, ${movement.reason_id}::uuid,
      ${movement.party_id}::uuid, ${movement.origin_type}, ${movement.origin_folio}, 'confirmado',
      ${folio}, ${confirmedAt}::timestamptz, ${id}::uuid,
      ${context.userId}::uuid, now(), ${context.userId}::uuid, now()
    )
  `);
  for (const line of reversed) {
    await insertLine(tx, context, reversalId, line);
  }
  await insertKardex(tx, context, {
    movement,
    movementId: reversalId,
    movementType: "contra-movimiento",
    folio,
    confirmedAt,
    flow: inbound ? "salida" : "entrada",
    lines: reversed,
  });
  await tx.execute(sql`select set_config('app.void_reason', ${motive}, true)`);
  await tx.execute(sql`
    update inventory_movements
    set status = 'anulado', updated_by = ${context.userId}::uuid, updated_at = now()
    where tenant_id = ${context.tenantId}::uuid and id = ${id}::uuid
  `);
  await AuditService.record(tx, context, {
    action: "inventory_movement.voided",
    entity: "inventory_movement",
    entityId: id,
    reason: motive,
    metadata: { folio: movement.folio, reversalId, reversalFolio: folio },
  });
  await AuditService.record(tx, context, {
    action: "inventory_movement.reversal_created",
    entity: "inventory_movement",
    entityId: reversalId,
    reason: motive,
    metadata: { folio, reversedMovementId: id, reversedFolio: movement.folio },
  });
  await auditCostChanges(tx, context, {
    warehouseId: movement.warehouse_id,
    movementId: reversalId,
    folio,
    balances,
  });
  return getMovement(tx, context, id);
}
