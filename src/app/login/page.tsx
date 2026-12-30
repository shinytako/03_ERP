import { headers } from "next/headers";
import { LoginForm } from "./login-form";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const headerStore = await headers();
  const csrf = headerStore.get("x-login-csrf-token") ?? "";
  return <LoginForm csrf={csrf} />;
}
