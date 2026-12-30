export type ApiErrorPayload = {
  error?: { code?: string; message?: string; request_id?: string };
};

export function trackingMessage(payload: ApiErrorPayload, fallback: string): string {
  const message = payload.error?.message ?? fallback;
  const requestId = payload.error?.request_id;
  if (!requestId) {
    return message;
  }
  return `${message} Código de rastreo: ${requestId}`;
}

export function splitTracking(text: string): { message: string; requestId: string | null } {
  const marker = " Código de rastreo: ";
  const index = text.lastIndexOf(marker);
  if (index === -1) {
    return { message: text, requestId: null };
  }
  return {
    message: text.slice(0, index),
    requestId: text.slice(index + marker.length),
  };
}
