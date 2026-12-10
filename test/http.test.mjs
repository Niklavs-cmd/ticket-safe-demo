import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createChain, deploy } from "../server/chain.mjs";
import { createApp } from "../server/http.mjs";
let ctx, server, base;
before(async () => {
  ctx = await createChain();
  await deploy(ctx);
  server = createApp(ctx);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await new Promise((r) => server.close(r));
  await ctx.close();
});
const post = async (data, extra = {}) => {
  const r = await fetch(base + "/api/action", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Ticket-Demo": "1",
      ...extra,
    },
    body: JSON.stringify(data),
  });
  return { status: r.status, ...(await r.json()) };
};
test("homepage and state are served without external assets", async () => {
  const r = await fetch(base);
  assert.equal(r.status, 200);
  assert.match(await r.text(), /TicketSafe/);
  assert.match(
    r.headers.get("content-security-policy"),
    /frame-ancestors 'none'/,
  );
  const s = await (await fetch(base + "/api/state")).json();
  assert.equal(s.tickets.length, 6);
  assert.equal(s.events.length, 3);
  assert.equal(s.chainId, 31337);
});
test("origin, host, custom header and unknown routes are checked", async () => {
  assert.equal(
    (
      await post(
        { role: "organizer", action: "reset" },
        { Origin: "https://example.com" },
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await fetch(base + "/api/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      })
    ).status,
    403,
  );
  const hostileStatus = await new Promise((resolve, reject) => {
    const req = http.get(
      base + "/api/state",
      { headers: { Host: "evil.example" } },
      (r) => {
        r.resume();
        resolve(r.statusCode);
      },
    );
    req.on("error", reject);
  });
  assert.equal(hostileStatus, 403);
  assert.equal((await fetch(base + "/../package.json")).status, 404);
});
test("API refuses invalid roles, malformed amounts, unauthorized issue and reset", async () => {
  for (const data of [
    { role: "unknown", action: "withdraw" },
    { role: "alice", action: "list", ticketId: 2, price: "1e2" },
    { role: "bob", action: "issue", eventId: 1, recipient: "bob" },
    { role: "bob", action: "reset" },
  ])
    assert.equal((await post(data)).status, 400);
});
test("browser API completes purchase, pass generation, redemption and replay rejection", async () => {
  const sale = await post({
    role: "bob",
    action: "buy",
    ticketId: 1,
    revision: 1,
    price: "80",
  });
  assert.equal(sale.status, 200);
  assert.equal(sale.state.tickets[0].ownerRole, "bob");
  assert.equal(sale.state.tickets[0].protectionStatus, "held");
  assert.equal(sale.state.tickets[0].escrow.amount, "80.0");
  assert.equal(
    sale.state.accounts.find((a) => a.role === "alice").credits,
    "0.0",
  );
  assert.equal(
    sale.state.accounts.find((a) => a.role === "alice").pendingSales,
    "76.0",
  );
  const pass = await post({ role: "bob", action: "proof", ticketId: 1 });
  assert.equal(pass.status, 200);
  assert.match(pass.qr, /^data:image\/png/);
  const entry = await post({
    role: "gate",
    action: "redeem",
    proof: pass.code,
  });
  assert.equal(entry.status, 200);
  assert.equal(entry.state.tickets[0].used, true);
  assert.equal(entry.state.tickets[0].protectionStatus, "released");
  assert.equal(entry.state.tickets[0].escrow.totalHeld, "0.0");
  assert.equal(
    entry.state.accounts.find((a) => a.role === "alice").credits,
    "76.0",
  );
  const replay = await post({
    role: "gate",
    action: "redeem",
    proof: pass.code,
  });
  assert.equal(replay.status, 400);
  assert.match(replay.error, /already used/);
});
test("reset rotates contract and invalidates earlier passes", async () => {
  const pass = await post({ role: "alice", action: "proof", ticketId: 2 });
  const old = ctx.address;
  const r = await post({ role: "organizer", action: "reset" });
  assert.equal(r.status, 200);
  assert.notEqual(ctx.address, old);
  assert.equal(r.state.tickets.length, 6);
  assert.equal(
    (await post({ role: "gate", action: "redeem", proof: pass.code })).status,
    400,
  );
});
test("organizer API creates a policy and issues a new ticket", async () => {
  const created = await post({
    role: "organizer",
    action: "createEvent",
    name: "Demo workshop",
    faceValue: "25",
    feeBps: 250,
    capacity: 10,
    startsAt: Math.floor(Date.now() / 1000) + 3600,
    endsAt: Math.floor(Date.now() / 1000) + 7200,
    city: "Riga",
    venue: "Workshop Hall",
    category: "Other",
    description: "An event created through the browser API.",
  });
  assert.equal(created.status, 200);
  const issued = await post({
    role: "organizer",
    action: "issue",
    eventId: 4,
    recipient: "charlie",
  });
  assert.equal(issued.status, 200);
  assert.equal(issued.state.tickets.at(-1).ownerRole, "charlie");
});

test("body size, malformed JSON, content type and scalar identifiers are rejected", async () => {
  const raw = async body => fetch(base + "/api/action", {
    method: "POST", headers: { "Content-Type": "application/json", "X-Ticket-Demo": "1" }, body,
  });
  assert.equal((await raw(" ".repeat(16000))).status, 400);
  assert.equal((await raw(" ".repeat(16001))).status, 413);
  assert.equal((await raw("{" )).status, 400);
  assert.equal((await raw("null")).status, 400);
  assert.equal((await raw("[]")).status, 400);
  assert.equal((await post({ role: "alice", action: "list", ticketId: true, price: "10" })).status, 400);
  assert.equal((await post({ role: "alice", action: "withdraw" }, { "Content-Type": "application/jsonp" })).status, 403);
  const chunked = await new Promise((resolve, reject) => {
    const request = http.request(base + "/api/action", { method: "POST", headers: {
      "Content-Type": "application/json", "X-Ticket-Demo": "1",
    } }, response => { response.resume(); response.on("end", () => resolve(response.statusCode)); });
    request.on("error", reject); request.write(" ".repeat(8000)); request.end(" ".repeat(8001));
  });
  assert.equal(chunked, 413);
});

test("an unfinished request body cannot block unrelated reads and times out", async () => {
  const isolated = createApp(ctx, { bodyTimeoutMs: 1000, application: {
    getState: async () => ({ healthy: true }), execute: async () => ({}),
  } });
  await new Promise(resolve => isolated.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${isolated.address().port}`;
  let slow;
  try {
    const completed = new Promise((resolve, reject) => {
      slow = http.request(url + "/api/action", { method: "POST", headers: {
        "Content-Type": "application/json", "X-Ticket-Demo": "1", "Content-Length": "100",
      } }, response => { response.resume(); response.on("end", () => resolve(response.statusCode)); });
      slow.on("error", reject); slow.write("{");
    });
    await new Promise(resolve => setTimeout(resolve, 25));
    const read = await fetch(url + "/api/state", { signal: AbortSignal.timeout(700) });
    assert.deepEqual(await read.json(), { healthy: true });
    assert.equal(await completed, 408);
  } finally { slow?.destroy(); await new Promise(resolve => isolated.close(resolve)); }
});

test("claim API freezes entry and requires support approval before a full refund", async () => {
  await post({ role: "organizer", action: "reset" });
  await post({
    role: "bob",
    action: "buy",
    ticketId: 1,
    revision: 1,
    price: "80",
  });
  const pass = await post({ role: "bob", action: "proof", ticketId: 1 });
  const claim = await post({
    role: "bob",
    action: "reportIssue",
    ticketId: 1,
    reason: "entry_refused",
  });
  assert.equal(claim.status, 200);
  assert.equal(claim.state.tickets[0].claimStatus, "pending");
  assert.equal(claim.state.tickets[0].protectionStatus, "under_review");
  assert.equal(
    claim.state.accounts.find((a) => a.role === "bob").credits,
    "0.0",
  );
  assert.equal(
    (await post({ role: "bob", action: "proof", ticketId: 1 })).status,
    400,
  );
  assert.equal(
    (await post({ role: "gate", action: "redeem", proof: pass.code })).status,
    400,
  );
  assert.equal(
    (
      await post({
        role: "bob",
        action: "resolveRefund",
        ticketId: 1,
        approved: true,
      })
    ).status,
    400,
  );
  const refund = await post({
    role: "organizer",
    action: "resolveRefund",
    ticketId: 1,
    approved: true,
  });
  assert.equal(refund.status, 200);
  assert.equal(refund.state.tickets[0].voided, true);
  assert.equal(refund.state.tickets[0].protectionStatus, "refunded");
  assert.equal(
    refund.state.accounts.find((a) => a.role === "bob").credits,
    "80.0",
  );
  assert.equal(
    (await post({ role: "bob", action: "proof", ticketId: 1 })).status,
    400,
  );
});

test("API validates claim reason and boolean decision, and rejected claims can enter", async () => {
  await post({ role: "organizer", action: "reset" });
  await post({
    role: "bob",
    action: "buy",
    ticketId: 1,
    revision: 1,
    price: "80",
  });
  assert.equal(
    (
      await post({
        role: "bob",
        action: "reportIssue",
        ticketId: 1,
        reason: "arbitrary text",
      })
    ).status,
    400,
  );
  await post({
    role: "bob",
    action: "reportIssue",
    ticketId: 1,
    reason: "other",
  });
  for (const approved of ["false", 0, null])
    assert.equal(
      (
        await post({
          role: "organizer",
          action: "resolveRefund",
          ticketId: 1,
          approved,
        })
      ).status,
      400,
    );
  const decision = await post({
    role: "organizer",
    action: "resolveRefund",
    ticketId: 1,
    approved: false,
  });
  assert.equal(decision.status, 200);
  assert.equal(decision.state.tickets[0].claimStatus, "rejected");
  const pass = await post({ role: "bob", action: "proof", ticketId: 1 });
  assert.equal(
    (await post({ role: "gate", action: "redeem", proof: pass.code })).status,
    200,
  );
});

test("snapshot preserves fractional pending proceeds without rejecting small fees", async () => {
  await post({ role: "organizer", action: "reset" });
  await post({ role: "alice", action: "list", ticketId: 2, price: "0.01" });
  const purchase = await post({
    role: "bob",
    action: "buy",
    ticketId: 2,
    revision: 1,
    price: "0.01",
  });
  assert.equal(purchase.status, 200);
  assert.equal(purchase.state.tickets[1].escrow.fee, "0.0005");
  assert.equal(
    purchase.state.accounts.find((a) => a.role === "alice").pendingSales,
    "0.0095",
  );
  assert.equal(
    purchase.state.accounts.find((a) => a.role === "bob").pendingPurchases,
    "0.01",
  );
});
