import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { randomUUID, createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { openApplication } from "../server/application.mjs";

const command = (role, action, fields = {}) => ({ role, action, requestId: randomUUID(), ...fields });
const temp = () => fs.mkdtemp(path.join(os.tmpdir(), "ticket-safe-recovery-"));

test("restart preserves ownership, held funds, exact receipts and current entry proofs", async () => {
  const dataDir = await temp();
  let app = await openApplication({ dataDir });
  try {
    const buy = command("bob", "buy", { ticketId: 1, revision: 1, price: "80" });
    const result = await app.execute(buy);
    const pass = await app.execute({ role: "bob", action: "proof", ticketId: 1 });
    const before = await app.getState();
    await app.close();
    app = await openApplication({ dataDir });
    const after = await app.getState();
    assert.equal(after.contract, before.contract);
    assert.equal(after.deploymentId, before.deploymentId);
    assert.deepEqual(after.tickets, before.tickets);
    assert.deepEqual(after.accounts, before.accounts);
    assert.deepEqual(after.activity, before.activity);
    const retry = await app.execute(buy);
    assert.equal(retry.replayed, true);
    assert.equal(retry.receipt.hash, result.receipt.hash);
    assert.equal(retry.state.tickets[0].purchases.length, 1);
    const admitted = await app.execute(command("gate", "redeem", { proof: pass.code }));
    assert.equal(admitted.state.tickets[0].used, true);
    await app.close();
    app = await openApplication({ dataDir });
    await assert.rejects(app.execute(command("gate", "redeem", { proof: pass.code })), /already used/);
    assert.equal((await app.getState()).accounts.find(a => a.role === "alice").credits, "76.0");
  } finally { await app.close(); }
});

test("approved refund and withdrawal recover without paying twice", async () => {
  const dataDir = await temp();
  let app = await openApplication({ dataDir });
  try {
    await app.execute(command("bob", "buy", { ticketId: 1, revision: 1, price: "80" }));
    await app.execute(command("bob", "reportIssue", { ticketId: 1, reason: "entry_refused" }));
    await app.close(); app = await openApplication({ dataDir });
    assert.equal((await app.getState()).tickets[0].claimStatus, "pending");
    await app.execute(command("organizer", "resolveRefund", { ticketId: 1, approved: true }));
    const withdraw = command("bob", "withdraw");
    const original = await app.execute(withdraw);
    await app.close(); app = await openApplication({ dataDir });
    const replay = await app.execute(withdraw);
    assert.equal(replay.receipt.hash, original.receipt.hash);
    assert.equal(replay.state.accounts.find(a => a.role === "bob").credits, "0.0");
    assert.equal(replay.state.tickets[0].voided, true);
    await assert.rejects(app.execute(command("bob", "withdraw")), /Nothing to withdraw/);
  } finally { await app.close(); }
});

test("a failed durable save rolls back the EVM and leaves the same request safe to retry", async () => {
  const dataDir = await temp(); let fail = false;
  const app = await openApplication({ dataDir, beforeCommit: () => { if (fail) throw Error("disk unavailable"); } });
  try {
    const before = await app.getState();
    const buy = command("bob", "buy", { ticketId: 1, revision: 1, price: "80" });
    fail = true;
    await assert.rejects(app.execute(buy), /could not be saved/i);
    const after = await app.getState();
    assert.deepEqual(after.tickets, before.tickets);
    assert.deepEqual(after.accounts, before.accounts);
    fail = false;
    assert.equal((await app.execute(buy)).state.tickets[0].ownerRole, "bob");
  } finally { await app.close(); }
});

test("reset persists and duplicate reset does not erase later activity", async () => {
  const dataDir = await temp(); let app = await openApplication({ dataDir });
  try {
    const old = await app.execute({ role: "alice", action: "proof", ticketId: 2 });
    const reset = command("organizer", "reset");
    const resetResult = await app.execute(reset);
    await app.execute(command("bob", "buy", { ticketId: 1, revision: 1, price: "80" }));
    await app.close(); app = await openApplication({ dataDir });
    const retry = await app.execute(reset);
    assert.equal(retry.state.contract, resetResult.state.contract);
    assert.equal(retry.state.tickets[0].ownerRole, "bob");
    await assert.rejects(app.execute(command("gate", "redeem", { proof: old.code })), /another demo instance/);
  } finally { await app.close(); }
});

test("request IDs cannot be reused for a different action and concurrent retries execute once", async () => {
  const app = await openApplication({ dataDir: await temp() });
  try {
    const buy = command("bob", "buy", { ticketId: 1, revision: 1, price: "80" });
    const results = await Promise.all([app.execute(buy), app.execute(buy)]);
    assert.equal(results[0].receipt.hash, results[1].receipt.hash);
    assert.equal(results[1].replayed, true);
    await assert.rejects(app.execute({ ...buy, ticketId: 3 }), /already used for another request/);
    await assert.rejects(app.execute({ role: "bob", action: "withdraw" }), /requestId/);
  } finally { await app.close(); }
});

test("data lock prevents simultaneous writers and corrupted state fails closed", async () => {
  const dataDir = await temp(); const app = await openApplication({ dataDir });
  await assert.rejects(openApplication({ dataDir }), /already open/);
  await app.close();
  const file = path.join(dataDir, "state.json");
  const before = await fs.readFile(file, "utf8");
  await fs.writeFile(file, before.slice(0, -20));
  await assert.rejects(openApplication({ dataDir }), /Cannot recover saved activity/);
  assert.equal(await fs.readFile(file, "utf8"), before.slice(0, -20));
});

test("deadline settlement survives clock advancement and a pending claim pauses payout", async () => {
  const dataDir = await temp(); let app = await openApplication({ dataDir });
  try {
    await app.execute(command("bob", "buy", { ticketId: 1, revision: 1, price: "80" }));
    await app.execute(command("alice", "list", { ticketId: 2, price: "50" }));
    await app.execute(command("charlie", "buy", { ticketId: 2, revision: 1, price: "50" }));
    await app.execute(command("charlie", "reportIssue", { ticketId: 2, reason: "entry_refused" }));
    const jumped = await app.execute(command("organizer", "advanceClock", { eventId: 1 }));
    assert.equal(jumped.state.tickets[0].settlementReason, "event_ended");
    assert.equal(jumped.state.tickets[0].used, false);
    assert.equal(jumped.state.tickets[1].claimStatus, "pending");
    assert.equal(jumped.state.tickets[1].escrow.totalHeld, "50.0");
    await app.close(); app = await openApplication({ dataDir });
    assert.equal((await app.getState()).tickets[0].settlementReason, "event_ended");
    const declined = await app.execute(command("organizer", "resolveRefund", { ticketId: 2, approved: false }));
    assert.equal(declined.state.tickets[1].settlementReason, "event_ended");
    assert.equal(declined.state.accounts.find(a => a.role === "alice").credits, "123.5");
    const reset = await app.execute(command("organizer", "reset"));
    assert.equal(reset.state.tickets.length, 6);
    assert.ok(reset.state.events.every(e => e.endsAt > reset.state.now));
  } finally { await app.close(); }
});

test("funded registered fan wallets recover without being funded a second time", async () => {
  const dataDir = await temp(); let app = await openApplication({ dataDir });
  try {
    const role = await app.ensureFan(42);
    await app.execute(command(role, "buy", { ticketId: 1, revision: 1, price: "80" }));
    const before = (await app.getState()).accounts.find(a => a.role === role);
    await app.close(); app = await openApplication({ dataDir });
    assert.equal(await app.ensureFan(42), role);
    assert.deepEqual((await app.getState()).accounts.find(a => a.role === role), before);
    const pass = await app.execute({ role, action: "proof", ticketId: 1 });
    assert.ok(pass.code);
  } finally { await app.close(); }
});

test("recovery advances an old local clock before releasing funds due during downtime", async t => {
  const dataDir = await temp(); let app;
  const old = Date.parse("2025-01-01T00:00:00Z");
  t.mock.method(Date, "now", () => old);
  try {
    app = await openApplication({ dataDir });
    await app.execute(command("organizer", "createEvent", {
      name: "Historical preview", faceValue: "20", feeBps: 500, capacity: 2,
      startsAt: old / 1000 + 300, endsAt: old / 1000 + 3600,
      city: "Riga", venue: "Preview room", category: "Other", description: "A saved event used to exercise downtime recovery.",
    }));
    await app.execute(command("organizer", "issue", { eventId: 4, recipient: "alice" }));
    await app.execute(command("alice", "list", { ticketId: 7, price: "10" }));
    await app.execute(command("bob", "buy", { ticketId: 7, revision: 1, price: "10" }));
    await app.close(); app = null;
    t.mock.restoreAll();
    app = await openApplication({ dataDir });
    const state = await app.getState();
    assert.equal(state.tickets[6].settlementReason, "event_ended");
    assert.equal(state.accounts.find(a => a.role === "alice").credits, "9.5");
    await app.close(); app = await openApplication({ dataDir });
    assert.equal((await app.getState()).accounts.find(a => a.role === "alice").credits, "9.5");
  } finally { t.mock.restoreAll(); await app?.close(); }
});

test("incompatible saved state is preserved and never silently replaced", async () => {
  const dataDir = await temp(); const app = await openApplication({ dataDir });
  await app.close();
  const file = path.join(dataDir, "state.json");
  const envelope = JSON.parse(await fs.readFile(file, "utf8"));
  envelope.payload.runtime = "incompatible-runtime";
  envelope.checksum = createHash("sha256").update(JSON.stringify(envelope.payload)).digest("hex");
  const content = JSON.stringify(envelope);
  await fs.writeFile(file, content);
  await assert.rejects(openApplication({ dataDir }), /incompatible/);
  assert.equal(await fs.readFile(file, "utf8"), content);
});

test("failed reset restores the prior deployment and listing", async () => {
  const dataDir = await temp(); let fail = false;
  const app = await openApplication({ dataDir, beforeCommit: () => { if (fail) throw Error("disk unavailable"); } });
  try {
    await app.execute(command("bob", "buy", { ticketId: 1, revision: 1, price: "80" }));
    const before = await app.getState();
    fail = true;
    await assert.rejects(app.execute(command("organizer", "reset")), /could not be saved/);
    const after = await app.getState();
    assert.equal(after.contract, before.contract);
    assert.equal(after.deploymentId, before.deploymentId);
    assert.deepEqual(after.tickets, before.tickets);
  } finally { await app.close(); }
});

test("the data lock is exclusive across processes and is released after a crash", async () => {
  const dataDir = await temp();
  let app = await openApplication({ dataDir });
  await app.execute(command("bob", "buy", { ticketId: 1, revision: 1, price: "80" }));
  await app.close();
  const script = `import { openJournal } from ${JSON.stringify(new URL("../server/journal.mjs", import.meta.url).href)};
    await openJournal(process.argv[1]); console.log('locked'); setInterval(() => {}, 1000);`;
  const child = spawn(process.execPath, ["--input-type=module", "--eval", script, dataDir], {
    stdio: ["ignore", "pipe", "pipe"], windowsHide: true,
  });
  const exited = new Promise(resolve => child.once("exit", resolve));
  try {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error("Lock child did not start")), 5000);
      child.once("error", error => { clearTimeout(timeout); reject(error); });
      child.stdout.once("data", data => {
        clearTimeout(timeout);
        try { assert.match(String(data), /locked/); resolve(); } catch (error) { reject(error); }
      });
      child.once("exit", () => { clearTimeout(timeout); reject(Error("Lock child exited before acquiring the lock")); });
    });
    await assert.rejects(openApplication({ dataDir }), /already open/);
    child.kill("SIGKILL"); await exited;
    app = await openApplication({ dataDir });
    assert.equal((await app.getState()).tickets[0].ownerRole, "bob");
  } finally {
    if (child.exitCode === null && child.signalCode === null) { child.kill("SIGKILL"); await exited; }
    await app.close();
  }
});

test("a reset rejects an unexecuted old checkout but preserves committed request recovery", async () => {
  const app = await openApplication({ dataDir: await temp() });
  try {
    const deploymentId = (await app.getState()).deploymentId;
    const committed = command("bob", "buy", { deploymentId, ticketId: 1, revision: 1, price: "80" });
    const result = await app.execute(committed);
    const unexecuted = command("charlie", "buy", { deploymentId, ticketId: 3, revision: 1, price: "55" });
    const reset = await app.execute(command("organizer", "reset", { deploymentId }));
    assert.notEqual(reset.state.deploymentId, deploymentId);
    await assert.rejects(app.execute(unexecuted), error => error.status === 409 && /Preview changed/.test(error.message));
    await assert.rejects(app.execute({ role: "alice", action: "proof", ticketId: 2, deploymentId }),
      error => error.status === 409 && /Preview changed/.test(error.message));
    const after = await app.getState();
    assert.deepEqual(after.tickets, reset.state.tickets);
    assert.deepEqual(after.accounts, reset.state.accounts);
    const recovered = await app.execute(committed);
    assert.equal(recovered.replayed, true);
    assert.equal(recovered.receipt.hash, result.receipt.hash);
    assert.equal(recovered.state.deploymentId, reset.state.deploymentId);
    assert.equal(recovered.state.tickets[0].ownerRole, "alice");
  } finally { await app.close(); }
});
