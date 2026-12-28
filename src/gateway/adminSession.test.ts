import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { buildApp } from "./app.js";
import { loadConfig } from "./config.js";
import { openDatabase } from "./database.js";

test("admin browser session uses an HttpOnly cookie and requires CSRF on writes", async () => {
  const directory = mkdtempSync(join(tmpdir(), "einvoice-admin-session-"));
  const database = openDatabase(join(directory, "gateway.sqlite"));
  const app = await buildApp(loadConfig({
    DATABASE_URL: join(directory, "gateway.sqlite"),
    ENCRYPTION_KEY: "66".repeat(32),
    BOOTSTRAP_API_KEY: "stage11-admin-bootstrap"
  }), database);
  try {
    const login = await app.inject({
      method: "POST", url: "/api/v1/admin/session",
      payload: { apiKey: "stage11-admin-bootstrap" }
    });
    assert.equal(login.statusCode, 200);
    const spec = app.swagger();
    const documentedPaths = [
      "/health", "/api/v1/admin/session", "/api/v1/admin/tenant", "/api/v1/admin/api-keys",
      "/api/v1/admin/api-keys/{id}", "/api/v1/invoices", "/api/v1/invoices/{id}",
      "/api/v1/invoices/{id}/pdf", "/api/v1/invoices/{id}/cancel", "/api/v1/admin/jobs",
      "/api/v1/admin/jobs/{id}/retry", "/api/v1/receipts/b2c", "/r/{token}",
      "/api/v1/invoices/batch-upload", "/api/v1/batches/{id}/errors", "/api/v1/consolidation/run"
    ];
    for (const path of documentedPaths) {
      assert.ok(spec.paths?.[path], `Missing OpenAPI path ${path}`);
      for (const operation of Object.values(spec.paths[path] ?? {})) {
        if (operation && typeof operation === "object" && "summary" in operation) {
          assert.ok(operation.summary, `Missing summary for ${path}`);
          assert.ok(Array.isArray(operation.tags) && operation.tags.length > 0, `Missing tags for ${path}`);
        }
      }
    }
    const cookie = login.headers["set-cookie"];
    assert.match(String(cookie), /HttpOnly/);
    const sessionCookie = String(cookie).split(";")[0];
    const session = await app.inject({ method: "GET", url: "/api/v1/admin/session", headers: { cookie: sessionCookie } });
    assert.equal(session.statusCode, 200);
    const invoiceList = await app.inject({ method: "GET", url: "/api/v1/invoices", headers: { cookie: sessionCookie } });
    assert.equal(invoiceList.statusCode, 200);
    assert.deepEqual(invoiceList.json().invoices, []);

    const withoutCsrf = await app.inject({
      method: "POST", url: "/api/v1/admin/api-keys", headers: { cookie: sessionCookie }
    });
    assert.equal(withoutCsrf.statusCode, 403);
    const withCsrf = await app.inject({
      method: "POST", url: "/api/v1/admin/api-keys",
      headers: { cookie: sessionCookie, "x-csrf-token": login.json().csrfToken }
    });
    assert.equal(withCsrf.statusCode, 201);

    const logout = await app.inject({ method: "DELETE", url: "/api/v1/admin/session", headers: { cookie: sessionCookie } });
    assert.equal(logout.statusCode, 204);
    const expired = await app.inject({ method: "GET", url: "/api/v1/admin/tenant", headers: { cookie: sessionCookie } });
    assert.equal(expired.statusCode, 401);
  } finally {
    await app.close();
    database.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
