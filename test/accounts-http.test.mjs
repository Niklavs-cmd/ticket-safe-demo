import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createChain, deploy } from "../server/chain.mjs";
import { createApplication } from "../server/application.mjs";
import { openAuth } from "../server/auth.mjs";
import { createApp } from "../server/http.mjs";

test("registered customers trade through sessions while administrative actions remain protected", async (t) => {
  const ctx = await createChain();
  await deploy(ctx);
  const application = createApplication(ctx);
  const auth = await openAuth({ databasePath: ":memory:", adminPassword: "admin-test-password" });
  const server = createApp(ctx, { application, auth });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await application.close();
    auth.close();
    await ctx.close();
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  async function request(route, fields, cookie, extraHeaders = {}) {
    const response = await fetch(base + route, {
      method: fields === undefined ? "GET" : "POST",
      headers: { "Content-Type": "application/json", "X-Ticket-Demo": "1", ...(cookie ? { Cookie: cookie } : {}), ...extraHeaders },
      body: fields === undefined ? undefined : JSON.stringify(fields),
    });
    return { status: response.status, cookie: response.headers.get("set-cookie"), data: await response.json() };
  }
  const deploymentId = (await request("/api/state")).data.deploymentId;
  const command = (fields, cookie) => request("/api/action", { requestId: randomUUID(), deploymentId, ...fields }, cookie);
  assert.equal((await request("/api/session")).data.user, null);
  assert.equal((await command({ action: "reset", role: "organizer" })).status, 401);
  assert.equal((await request("/api/login", { email: "admin@ticketsafe.local", password: "admin-test-password" }, null,
    { Origin: "https://unrelated.example" })).status, 403);

  const first = await request("/api/register", {
    name: "First fan", email: "first@example.test", password: "first-test-password", isAdmin: true,
  });
  assert.equal(first.status, 200);
  assert.equal(first.data.user.isAdmin, false);
  assert.match(first.cookie, /HttpOnly/);
  assert.ok(first.data.state.accounts.some((account) => account.role === first.data.user.role));
  const second = await request("/api/register", {
    name: "Second fan", email: "second@example.test", password: "second-test-password",
  });
  assert.equal(second.status, 200);
  assert.notEqual(first.data.user.role, second.data.user.role);

  for (const action of ["reset", "createEvent", "issue", "resolveRefund", "redeem", "advanceClock"])
    assert.equal((await command({ action, role: "organizer" }, first.cookie)).status, 403, action);
  const bought = await command({ action: "buy", role: first.data.user.role, ticketId: 1, revision: 1, price: "80" }, first.cookie);
  assert.equal(bought.status, 200, JSON.stringify(bought.data));
  assert.equal(bought.data.state.tickets[0].ownerRole, first.data.user.role);
  const impersonation = await command({ action: "list", role: first.data.user.role, ticketId: 1, price: "90" }, second.cookie);
  assert.equal(impersonation.status, 401);
  assert.match(impersonation.data.error, /Account changed/);
  const listed = await command({ action: "list", role: first.data.user.role, ticketId: 1, price: "90" }, first.cookie);
  assert.equal(listed.status, 200);
  const resale = await command({ action: "buy", role: second.data.user.role, ticketId: 1,
    revision: listed.data.state.tickets[0].revision, price: "90" }, second.cookie);
  assert.equal(resale.status, 200);
  assert.equal(resale.data.state.tickets[0].escrow.totalHeld, "170.0");
  const claim = await command({ action: "reportIssue", role: second.data.user.role, ticketId: 1, reason: "entry_refused" }, second.cookie);
  assert.equal(claim.status, 200);
  const admin = await request("/api/login", { email: "admin@ticketsafe.local", password: "admin-test-password" });
  assert.equal(admin.status, 200);
  assert.equal(admin.data.user.isAdmin, true);
  assert.equal(admin.data.user.role, "user_1");
  assert.equal((await command({ action: "withdraw", role: first.data.user.role }, admin.cookie)).status, 401);
  const review = await command({ action: "resolveRefund", role: "organizer", ticketId: 1, approved: true }, admin.cookie);
  assert.equal(review.status, 200, JSON.stringify(review.data));
  assert.equal(review.data.state.tickets[0].voided, true);
  assert.equal(review.data.state.accounts.find((account) => account.role === first.data.user.role).credits, "80.0");
  assert.equal(review.data.state.accounts.find((account) => account.role === second.data.user.role).credits, "90.0");
  const collect = await command({ action: "withdraw", role: second.data.user.role }, second.cookie);
  assert.equal(collect.status, 200);
  assert.equal(collect.data.state.accounts.find((account) => account.role === second.data.user.role).credits, "0.0");

  const publicState = await request("/api/state");
  assert.equal(JSON.stringify(publicState.data).includes("first@example.test"), false);
  const logout = await request("/api/logout", {}, first.cookie);
  assert.equal(logout.status, 200);
  assert.equal((await request("/api/session", undefined, first.cookie)).data.user, null);
  assert.equal((await command({ action: "withdraw", role: first.data.user.role }, first.cookie)).status, 401);
});
