import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { ZeroAddress, ContractFactory } from "ethers";
import {
  createChain,
  deploy,
  compile,
  signEntry,
  entryTypes,
  units,
  UNIT,
} from "../server/chain.mjs";

let ctx, c, alice, bob, gate;
before(async () => {
  ctx = await createChain();
});
after(async () => {
  await ctx.close();
});
beforeEach(async () => {
  await deploy(ctx, false);
  c = ctx.contract;
  alice = c.connect(ctx.signers.alice);
  bob = c.connect(ctx.signers.bob);
  gate = c.connect(ctx.signers.gate);
  await (await c.createEvent("Test event", units("100"), 500, 3)).wait();
  await (await c.issue(1, ctx.addresses.alice)).wait();
});
const rejected = (promise, pattern) => assert.rejects(promise, pattern);
const buy = async (buyer = bob, revision = 1, price = "80") =>
  (await buyer.buy(1, revision, { value: units(price) })).wait();
const list = async (price = "80") => (await alice.list(1, units(price))).wait();

test("only the organizer creates events and issues tickets", async () => {
  await rejected(alice.createEvent("Fake", UNIT, 500, 3), /Organizer only/);
  await rejected(bob.issue(1, ctx.addresses.bob), /Organizer only/);
  assert.equal(await c.ticketCount(), 1n);
});
test("issuer rejects missing events, invalid owners and sold-out capacity", async () => {
  await rejected(c.issue(99, ctx.addresses.bob), /missing or full/);
  await rejected(c.issue(1, ZeroAddress), /Invalid owner/);
  await (await c.issue(1, ctx.addresses.bob)).wait();
  await (await c.issue(1, ctx.addresses.bob)).wait();
  await rejected(c.issue(1, ctx.addresses.bob), /missing or full/);
});
test("invalid event policy and invalid gate are rejected", async () => {
  for (const args of [
    ["", UNIT, 500, 3],
    ["Test", 0, 500, 3],
    ["Test", UNIT, 1001, 3],
    ["Test", UNIT, 500, 0],
  ])
    await rejected(c.createEvent(...args), /Invalid/);
  const a = compile();
  await rejected(
    new ContractFactory(
      a.abi,
      a.evm.bytecode.object,
      ctx.signers.organizer,
    ).deploy(ZeroAddress, ctx.deploymentId),
    /Invalid gate/,
  );
});
test("only owner lists and cancels; zero or above-cap prices fail", async () => {
  await rejected(bob.list(1, UNIT), /Owner only/);
  await rejected(alice.list(1, 0), /cap or is zero/);
  await rejected(alice.list(1, units("100.01")), /cap or is zero/);
  await list("100");
  await rejected(bob.cancelListing(1), /Owner only/);
  assert.equal((await c.tickets(1)).price, units("100"));
});
test("purchase atomically changes owner, clears listing and splits proceeds", async () => {
  await list();
  const receipt = await buy();
  const t = await c.tickets(1);
  assert.equal(receipt.status, 1);
  assert.equal(t.owner, ctx.addresses.bob);
  assert.equal(t.price, 0n);
  assert.equal(await c.credits(ctx.addresses.alice), units("76"));
  assert.equal(await c.credits(ctx.addresses.organizer), units("4"));
  assert.equal(await ctx.provider.getBalance(ctx.address), units("80"));
  assert.equal(t.nonce, 2n);
});
test("underpayment, overpayment, self-purchase and missing tickets revert without transfer", async () => {
  await list();
  for (const price of ["79", "81"])
    await rejected(buy(bob, 1, price), /Exact payment/);
  await rejected(buy(alice), /own ticket/);
  await rejected(bob.buy(999, 1, { value: UNIT }), /unavailable/);
  assert.equal((await c.tickets(1)).owner, ctx.addresses.alice);
  assert.equal(await c.credits(ctx.addresses.alice), 0n);
});
test("cancelled listing and stale listing revision cannot be purchased", async () => {
  await list();
  await (await alice.cancelListing(1)).wait();
  await rejected(buy(), /unavailable/);
  await list();
  await rejected(buy(), /Listing changed/);
  await buy(bob, 3);
});
test("two competing buyers cannot both acquire the same listing", async () => {
  await list();
  const results = await Promise.allSettled([
    buy(),
    buy(c.connect(ctx.signers.charlie)),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(await c.credits(ctx.addresses.alice), units("76"));
  assert.ok(
    [ctx.addresses.bob, ctx.addresses.charlie].includes(
      (await c.tickets(1)).owner,
    ),
  );
});
test("withdrawal pays exactly the credited amount less transaction gas", async () => {
  await list();
  await buy();
  const beforeBalance = await ctx.provider.getBalance(ctx.addresses.alice);
  const r = await (await alice.withdraw()).wait();
  const afterBalance = await ctx.provider.getBalance(ctx.addresses.alice);
  assert.equal(afterBalance - beforeBalance + r.fee, units("76"));
  assert.equal(await c.credits(ctx.addresses.alice), 0n);
  await rejected(alice.withdraw(), /Nothing to withdraw/);
  assert.equal(await ctx.provider.getBalance(ctx.address), units("4"));
});
test("a current owner proof allows exactly one gate redemption", async () => {
  const p = await signEntry(ctx, "alice", 1);
  await (await gate.redeem(1, p.deadline, p.signature)).wait();
  assert.equal((await c.tickets(1)).used, true);
  await rejected(gate.redeem(1, p.deadline, p.signature), /already used/);
  await rejected(alice.list(1, UNIT), /already used/);
});
test("unauthorized gate and forged holder proof are rejected", async () => {
  const p = await signEntry(ctx, "alice", 1);
  await rejected(bob.redeem(1, p.deadline, p.signature), /Gate only/);
  const forged = await signEntry(ctx, "bob", 1);
  await rejected(
    gate.redeem(1, forged.deadline, forged.signature),
    /Invalid owner proof/,
  );
});
test("listing locks entry and cancellation invalidates previously signed proof", async () => {
  const p = await signEntry(ctx, "alice", 1);
  await list();
  await rejected(gate.redeem(1, p.deadline, p.signature), /Cancel listing/);
  await (await alice.cancelListing(1)).wait();
  await rejected(
    gate.redeem(1, p.deadline, p.signature),
    /Invalid owner proof/,
  );
});
test("former owner proof fails after a sale and buyer proof succeeds", async () => {
  const old = await signEntry(ctx, "alice", 1);
  await list();
  await buy();
  await rejected(
    gate.redeem(1, old.deadline, old.signature),
    /Invalid owner proof/,
  );
  const fresh = await signEntry(ctx, "bob", 1);
  await (await gate.redeem(1, fresh.deadline, fresh.signature)).wait();
});
test("expired or excessively long proofs are rejected", async () => {
  const now = (await ctx.provider.getBlock("latest")).timestamp;
  for (const deadline of [BigInt(now - 1), BigInt(now + 10000)]) {
    const p = await signEntry(ctx, "alice", 1, { deadline });
    await rejected(
      gate.redeem(1, p.deadline, p.signature),
      /expired or too long/,
    );
  }
});
test("proof is bound to the intended gate, nonce and instance", async () => {
  for (const override of [
    { gate: ctx.addresses.bob },
    { nonce: 999n },
    { deploymentId: "0x" + "00".repeat(32) },
  ]) {
    const p = await signEntry(ctx, "alice", 1, override);
    await rejected(
      gate.redeem(1, p.deadline, p.signature),
      /Invalid owner proof/,
    );
  }
});
test("proof cannot cross chain or contract domains", async () => {
  const t = await c.tickets(1);
  const now = (await ctx.provider.getBlock("latest")).timestamp;
  const value = {
    ticketId: 1,
    owner: t.owner,
    gate: ctx.addresses.gate,
    nonce: t.nonce,
    deadline: now + 180,
    deploymentId: ctx.deploymentId,
  };
  for (const domain of [
    { chainId: 1, verifyingContract: ctx.address },
    { chainId: 31337, verifyingContract: ctx.addresses.organizer },
  ]) {
    const sig = await ctx.signers.alice.signTypedData(
      { name: "TicketSafe", version: "1", ...domain },
      entryTypes,
      value,
    );
    await rejected(gate.redeem(1, value.deadline, sig), /Invalid owner proof/);
  }
});
test("two competing redemptions allow one admission", async () => {
  const p = await signEntry(ctx, "alice", 1);
  const send = async () =>
    (await gate.redeem(1, p.deadline, p.signature)).wait();
  const r = await Promise.allSettled([send(), send()]);
  assert.equal(r.filter((x) => x.status === "fulfilled").length, 1);
});
test("fee rounding conserves every wei at fractional prices", async () => {
  await list("0.01");
  await buy(bob, 1, "0.01");
  const seller = await c.credits(ctx.addresses.alice),
    fee = await c.credits(ctx.addresses.organizer);
  assert.equal(seller + fee, units("0.01"));
  assert.equal(fee, (units("0.01") * 500n) / 10000n);
});
test("no unrestricted ERC-721 transfer or approval bypass exists", () => {
  const names = compile()
    .abi.filter((a) => a.type === "function")
    .map((a) => a.name);
  for (const name of [
    "transferFrom",
    "safeTransferFrom",
    "approve",
    "setApprovalForAll",
  ])
    assert.ok(!names.includes(name));
});
