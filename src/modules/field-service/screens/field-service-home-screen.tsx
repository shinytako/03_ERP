"use client";

import { Button, Text } from "@mantine/core";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ErrorAlert } from "@/core/shell/error-alert";
import { useShell } from "@/core/shell/shell-context";
import { StandardTable } from "@/core/shell/standard-table";
import type { DaysReview } from "../services/days-review";
import { formatDate, formatDecimal, partyText, requestJson, sendJson } from "./client";
import { FIELD_SERVICE_SCREENS, FieldServiceFrame } from "./field-service-frame";
import { MoreButton } from "./shared";

const REVIEW = "field_service.days.review";

/** Muestra el aviso trimestral si toca; si no, lleva a la primera pantalla que la cuenta puede leer. */
export function FieldServiceHomeScreen({ tenantId }: { tenantId: string }) {
  const router = useRouter();
  const { session } = useShell();
  const [review, setReview] = useState<DaysReview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const canReview = session.permissions.includes(REVIEW);
  const first = FIELD_SERVICE_SCREENS.find((screen) =>
    screen.permissions.some((permission) => session.permissions.includes(permission)),
  );
  const target = first ? `/t/${tenantId}/field-service/${first.path}` : null;
  const url = `/api/t/${tenantId}/field-service/days-review`;

  const load = useCallback(
    async (after: string | null) => {
      const result = await requestJson<DaysReview>(
        `${url}${after ? `?cursor=${after}` : ""}`,
        "No se pudo leer el aviso trimestral.",
      );
      if (!result.ok) {
        setError(result.message);
        return;
      }
      if (!result.data.due && target) {
        router.replace(target);
        return;
      }
      setReview((current) =>
        after && current
          ? { ...result.data, items: [...current.items, ...result.data.items] }
          : result.data,
      );
    },
    [router, target, url],
  );

  useEffect(() => {
    void (async () => {
      if (canReview) {
        await load(null);
      } else if (target) {
        router.replace(target);
      }
    })();
  }, [canReview, load, router, target]);

  async function markReviewed() {
    setPending(true);
    setError(null);
    const result = await sendJson<DaysReview>(session, "POST", url, {});
    setPending(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    if (target) {
      router.replace(target);
    }
  }

  if (!canReview) {
    return target ? null : <ErrorAlert message="No tienes permiso." />;
  }
  return (
    <FieldServiceFrame
      permissions={[REVIEW]}
      title="Servicio técnico"
      error={error}
      actions={
        review?.due ? (
          <Button loading={pending} onClick={() => void markReviewed()}>
            Marcar como revisado
          </Button>
        ) : null
      }
    >
      {review?.due ? (
        <>
          <Text fw={600}>Aviso trimestral de días disponibles</Text>
          <Text size="sm">
            Revisa los días de cada cliente para programar sus servicios. El aviso se quita al
            marcarlo como revisado y vuelve en 3 meses.
          </Text>
          <StandardTable
            rows={review.items}
            rowKey={(item) => item.id}
            emptyLabel="Ningún cliente tiene cargas de días confirmadas."
            columns={[
              { key: "party", header: "Cliente", render: (item) => partyText(item.partyName) },
              {
                key: "available",
                header: "Días disponibles",
                render: (item) => formatDecimal(item.available),
              },
              {
                key: "next",
                header: "Próximo vencimiento",
                render: (item) => formatDate(item.nextExpiry),
              },
            ]}
          />
          {review.next_cursor ? (
            <MoreButton onClick={() => void load(review.next_cursor)} />
          ) : null}
        </>
      ) : null}
    </FieldServiceFrame>
  );
}
