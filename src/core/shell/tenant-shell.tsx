"use client";

import {
  AppShell,
  Burger,
  Button,
  Group,
  Loader,
  Menu,
  NavLink,
  Select,
  Stack,
  Text,
  Tooltip,
} from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ErrorAlert } from "./error-alert";
import { trackingMessage } from "./errors";
import { isNavActive, isSystemNavItem, visibleNav } from "./nav";
import type { ShellSession } from "./session";
import { ShellContextProvider } from "./shell-context";

export function TenantShell({
  tenantId,
  children,
}: {
  tenantId: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [opened, { toggle, close }] = useDisclosure();
  const [session, setSession] = useState<ShellSession | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [systemOpened, setSystemOpened] = useState(false);
  const [systemNavKey, setSystemNavKey] = useState("");
  const isPasswordGate = pathname === `/t/${tenantId}/password`;

  const loadSession = useCallback(async () => {
    const response = await fetch(`/api/t/${tenantId}/session`);
    const payload = (await response.json()) as ShellSession;
    if (response.status === 401) {
      router.push("/login");
      return;
    }
    if (payload.error?.code === "password_change_required" || payload.mustChangePassword) {
      router.push(`/t/${tenantId}/password`);
      return;
    }
    if (!response.ok) {
      setError(trackingMessage(payload, "No se pudo abrir la pantalla."));
      return;
    }
    setError(null);
    setSession(payload);
  }, [router, tenantId]);

  useEffect(() => {
    if (isPasswordGate) {
      return;
    }
    let cancelled = false;
    void (async () => {
      const response = await fetch(`/api/t/${tenantId}/session`);
      const payload = (await response.json()) as ShellSession;
      if (cancelled) {
        return;
      }
      if (response.status === 401) {
        router.push("/login");
        return;
      }
      if (payload.error?.code === "password_change_required" || payload.mustChangePassword) {
        router.push(`/t/${tenantId}/password`);
        return;
      }
      if (!response.ok) {
        setError(trackingMessage(payload, "No se pudo abrir la pantalla."));
        return;
      }
      setError(null);
      setSession(payload);
    })();
    return () => {
      cancelled = true;
    };
  }, [isPasswordGate, router, tenantId]);

  const navItems = session ? visibleNav(session.permissions, session.modules) : [];
  const systemItems = navItems.filter(isSystemNavItem);
  const systemActive = systemItems.some((item) =>
    isNavActive(pathname, item.href(tenantId), item.exact),
  );

  const nextSystemNavKey = `${pathname}:${systemActive ? "1" : "0"}`;
  if (nextSystemNavKey !== systemNavKey) {
    setSystemNavKey(nextSystemNavKey);
    if (systemActive) {
      setSystemOpened(true);
    }
  }

  async function logout() {
    if (!session) {
      return;
    }
    await fetch("/api/logout", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": session.csrfToken,
      },
      body: "{}",
    });
    router.push("/login");
  }

  async function changeBranch(branchId: string | null) {
    if (!session || !branchId) {
      return;
    }
    const response = await fetch(`/api/t/${tenantId}/session/branch`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": session.csrfToken,
        "X-Branch-Id": branchId,
      },
      body: JSON.stringify({ branchId }),
    });
    const payload = (await response.json()) as { error?: { message?: string; request_id?: string } };
    if (!response.ok) {
      setError(trackingMessage(payload, "No se pudo activar la sucursal."));
      return;
    }
    setSession({ ...session, branchId });
  }

  if (isPasswordGate) {
    return children;
  }

  if (error && !session) {
    return (
      <Stack p="md">
        <ErrorAlert message={error} />
      </Stack>
    );
  }

  if (!session) {
    return (
      <Stack align="center" justify="center" mih="100vh">
        <Loader />
      </Stack>
    );
  }

  return (
    <ShellContextProvider value={{ tenantId, session, reload: loadSession }}>
      <AppShell
        header={{ height: 72 }}
        navbar={{ width: 240, breakpoint: "sm", collapsed: { mobile: !opened } }}
        padding="md"
      >
        <AppShell.Header>
          <Group justify="space-between" h="100%" px="md">
            <Group>
              <Burger opened={opened} onClick={toggle} hiddenFrom="sm" size="sm" aria-label="Abrir navegación" />
              <Stack gap={0}>
                <Text fw={600}>{session.tenant.tradeName ?? session.tenant.legalName}</Text>
                <Text size="sm">RFC {session.tenant.rfc}</Text>
              </Stack>
            </Group>
            <Group>
              <Tooltip label="Sucursal activa para folios">
                <Select
                  aria-label="Sucursal activa"
                  data={session.branches.map((branch) => ({
                    value: branch.id,
                    label: `${branch.code} · ${branch.name}`,
                  }))}
                  value={session.branchId}
                  onChange={(value) => void changeBranch(value)}
                  allowDeselect={false}
                />
              </Tooltip>
              <Menu shadow="md" width={220}>
                <Menu.Target>
                  <Button variant="default">{session.user.displayName}</Button>
                </Menu.Target>
                <Menu.Dropdown>
                  <Menu.Item onClick={() => router.push(`/t/${tenantId}/password`)}>
                    Cambiar contraseña
                  </Menu.Item>
                  <Menu.Item onClick={() => void logout()}>Cerrar sesión</Menu.Item>
                </Menu.Dropdown>
              </Menu>
            </Group>
          </Group>
        </AppShell.Header>
        <AppShell.Navbar p="sm">
          <Stack gap={4}>
            {navItems.flatMap((item) => {
              if (isSystemNavItem(item)) {
                if (systemItems[0] !== item) {
                  return [];
                }
                return [
                  <NavLink
                    key="system"
                    component="button"
                    type="button"
                    label="Sistema"
                    childrenOffset={28}
                    opened={systemOpened}
                    onChange={setSystemOpened}
                    active={systemActive}
                  >
                    {systemItems.map((systemItem) => {
                      const href = systemItem.href(tenantId);
                      return (
                        <NavLink
                          key={href}
                          component={Link}
                          href={href}
                          label={systemItem.label}
                          active={isNavActive(pathname, href, systemItem.exact)}
                          onClick={close}
                        />
                      );
                    })}
                  </NavLink>,
                ];
              }
              const href = item.href(tenantId);
              return [
                <NavLink
                  key={href}
                  component={Link}
                  href={href}
                  label={item.label}
                  active={isNavActive(pathname, href, item.exact)}
                  onClick={close}
                />,
              ];
            })}
          </Stack>
        </AppShell.Navbar>
        <AppShell.Main>
          {error ? (
            <Stack mb="md">
              <ErrorAlert message={error} />
            </Stack>
          ) : null}
          {children}
        </AppShell.Main>
      </AppShell>
    </ShellContextProvider>
  );
}
