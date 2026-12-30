"use client";

import { Table, Text } from "@mantine/core";
import type { ReactNode } from "react";

export type StandardColumn<T> = {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
};

export function StandardTable<T>({
  columns,
  rows,
  rowKey,
  emptyLabel = "No hay registros.",
}: {
  columns: Array<StandardColumn<T>>;
  rows: T[];
  rowKey: (row: T) => string;
  emptyLabel?: string;
}) {
  return (
    <Table striped highlightOnHover withTableBorder>
      <Table.Thead>
        <Table.Tr>
          {columns.map((column) => (
            <Table.Th key={column.key}>{column.header}</Table.Th>
          ))}
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {rows.length === 0 ? (
          <Table.Tr>
            <Table.Td colSpan={columns.length}>
              <Text size="sm">{emptyLabel}</Text>
            </Table.Td>
          </Table.Tr>
        ) : (
          rows.map((row) => (
            <Table.Tr key={rowKey(row)}>
              {columns.map((column) => (
                <Table.Td key={column.key}>{column.render(row)}</Table.Td>
              ))}
            </Table.Tr>
          ))
        )}
      </Table.Tbody>
    </Table>
  );
}
