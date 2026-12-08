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
