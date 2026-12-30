import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "../../proxy.ts";

describe("proxy", () => {
  it("el primer GET /login entrega CSRF y cabeceras de seguridad", () => {
    const request = new NextRequest("https://localhost/login", {
      headers: { "x-real-ip": "10.0.0.8" },
    });
    const response = proxy(request);
    const csrf = response.cookies.get("__Host-erp_login_csrf");
    expect(csrf?.value).toBeTruthy();
    expect(csrf?.httpOnly).toBe(true);
    expect(response.headers.get("Content-Security-Policy")).toContain("nonce-");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("X-Frame-Options")).toBe("DENY");
    expect(response.headers.get("X-Request-Id")).toBeTruthy();
  });
});
