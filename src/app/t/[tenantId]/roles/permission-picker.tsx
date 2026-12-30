"use client";

import { Accordion, Checkbox, ScrollArea, Stack, Text } from "@mantine/core";
import { useMemo } from "react";
import {
  groupPermissionsByModule,
  moduleSelectionState,
  toggleModulePermissions,
  togglePermission,
  type PermissionItem,
} from "./permission-groups";

export function PermissionPicker({
  permissions,
  value,
  onChange,
}: {
  permissions: PermissionItem[];
  value: string[];
  onChange: (codes: string[]) => void;
}) {
  const groups = useMemo(() => groupPermissionsByModule(permissions), [permissions]);

  if (groups.length === 0) {
    return <Text c="dimmed">No hay acciones disponibles.</Text>;
  }

  return (
    <Stack gap="xs">
      <Text size="sm" fw={500}>
        Acciones
      </Text>
      <ScrollArea.Autosize mah={360} type="auto" offsetScrollbars>
        <Accordion multiple defaultValue={groups.map((group) => group.moduleKey)} variant="contained">
          {groups.map((group) => {
            const codes = group.items.map((item) => item.code);
            const selection = moduleSelectionState(value, codes);
            return (
              <Accordion.Item key={group.moduleKey} value={group.moduleKey}>
                <Accordion.Control>{group.label}</Accordion.Control>
                <Accordion.Panel>
                  <Stack gap="xs">
                    <Checkbox
                      label={`Todas las acciones de ${group.label}`}
                      checked={selection.checked}
                      indeterminate={selection.indeterminate}
                      onChange={(event) =>
                        onChange(toggleModulePermissions(value, codes, event.currentTarget.checked))
                      }
                    />
                    {group.items.map((item) => (
                      <Checkbox
                        key={item.code}
                        label={item.description}
                        checked={value.includes(item.code)}
                        onChange={(event) =>
                          onChange(togglePermission(value, item.code, event.currentTarget.checked))
                        }
                      />
                    ))}
                  </Stack>
                </Accordion.Panel>
              </Accordion.Item>
            );
          })}
        </Accordion>
      </ScrollArea.Autosize>
    </Stack>
  );
}
