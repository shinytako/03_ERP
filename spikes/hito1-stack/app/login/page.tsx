import { headers } from "next/headers";
import { LoginForm } from "./login-form";

export default async function LoginPage() {
  const headerStore = await headers();
  const csrfToken = headerStore.get("x-login-csrf-token") ?? "";
  const requestId = headerStore.get("x-request-id") ?? "";
  const nonce = headerStore.get("x-nonce") ?? "";

  return (
    <LoginForm csrfToken={csrfToken} requestId={requestId} noncePresent={nonce.length > 0} />
  );
}
