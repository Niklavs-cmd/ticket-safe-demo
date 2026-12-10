import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createChain, deploy } from "../server/chain.mjs";
import { createApplication } from "../server/application.mjs";
import { openAuth } from "../server/auth.mjs";
import { createApp } from "../server/http.mjs";

test("session identity controls customer and administrator ticket purchases", async t => {
  const ctx = await createChain(); await deploy(ctx);
  const application = createApplication(ctx);
  const auth = await openAuth({ databasePath: ":memory:", adminPassword: "identity-test-password" });
  const server = createApp(ctx, { application, auth });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await application.close(); auth.close(); await ctx.close();
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  async function request(route, payload, cookie) {
    const response = await fetch(base + route, {
      method: payload === undefined ? "GET" : "POST",
      headers: { "Content-Type": "application/json", "X-Ticket-Demo": "1", ...(cookie ? { Cookie: cookie } : {}) },
      body: payload === undefined ? undefined : JSON.stringify(payload),
    });
    return { status: response.status, cookie: response.headers.get("set-cookie"), data: await response.json() };
  }
  const first = await request("/api/register", { name: "First fan", email: "first-tab@example.test", password: "first-tab-password" });
  const second = await request("/api/register", { name: "Second fan", email: "second-tab@example.test", password: "second-tab-password" });
  assert.equal(first.status, 200); assert.equal(second.status, 200);
  const before = await application.getState();
  const staleRequest = { requestId: randomUUID(), deploymentId: before.deploymentId, role: first.data.user.role, action: "buy", ticketId: 1, revision: 1, price: "80" };
  const refused = await request("/api/action", staleRequest, second.cookie);
  assert.equal(refused.status, 401);
  assert.match(refused.data.error, /Account changed in another tab/);
  const after = await application.getState();
  assert.deepEqual(after.tickets, before.tickets);
  assert.deepEqual(after.accounts, before.accounts);
  assert.deepEqual(after.activity, before.activity);

  const changedViewer = await request("/api/state", undefined, second.cookie);
  assert.equal(changedViewer.data.viewerRole, second.data.user.role);
  assert.equal(changedViewer.data.accounts.length, 1);
  assert.equal(changedViewer.data.accounts[0].role, second.data.user.role);
  const publicState = await request("/api/state");
  assert.equal(publicState.data.viewerRole, null);
  assert.deepEqual(publicState.data.accounts, []);
  assert.deepEqual(publicState.data.activity, []);

  const recovered = await request("/api/action", staleRequest, first.cookie);
  assert.equal(recovered.status, 200);
  assert.equal(recovered.data.state.viewerRole, first.data.user.role);
  assert.equal(recovered.data.state.tickets[0].ownerRole, first.data.user.role);

  const admin = await request("/api/login", { email: "admin@ticketsafe.local", password: "identity-test-password" });
  assert.equal(admin.status, 200);
  const beforeAdmin = await application.getState();
  for (const role of ["alice", "bob", "charlie", first.data.user.role]) {
    const attempt = await request("/api/action", {
      requestId: randomUUID(), deploymentId: beforeAdmin.deploymentId,
      action: "buy", role, ticketId: 3, revision: 1, price: "55",
    }, admin.cookie);
    assert.equal(attempt.status, role === first.data.user.role ? 401 : 403, role);
    if (role !== first.data.user.role) assert.match(attempt.data.error, /Sample account access has been retired/);
  }
  const afterAdmin = await application.getState();
  assert.deepEqual(afterAdmin.tickets, beforeAdmin.tickets);
  assert.deepEqual(afterAdmin.accounts, beforeAdmin.accounts);
  const ownPurchase = await request("/api/action", {
    requestId: randomUUID(), deploymentId: beforeAdmin.deploymentId,
    action: "buy", ticketId: 3, revision: 1, price: "55",
  }, admin.cookie);
  assert.equal(ownPurchase.status, 200);
  assert.equal(ownPurchase.data.state.tickets.find(t => t.id === 3).ownerRole, admin.data.user.role);
});
