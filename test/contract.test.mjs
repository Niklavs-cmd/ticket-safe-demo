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
const admit = async (role = "bob") => {
  const p = await signEntry(ctx, role, 1);
  return (await gate.redeem(1, p.deadline, p.signature)).wait();
};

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
test("purchase atomically changes owner and holds payment without paying the seller", async () => {
  await list();
  const receipt = await buy();
  const t = await c.tickets(1);
  assert.equal(receipt.status, 1);
  assert.equal(t.owner, ctx.addresses.bob);
  assert.equal(t.price, 0n);
  assert.equal(await c.credits(ctx.addresses.alice), 0n);
  assert.equal(await c.credits(ctx.addresses.organizer), 0n);
  assert.equal(await c.heldAmount(1), units("80"));
  assert.equal(await c.purchaseCount(1), 1n);
  const held = await c.purchaseAt(1, 0);
  assert.equal(held.buyer, ctx.addresses.bob);
  assert.equal(held.seller, ctx.addresses.alice);
  assert.equal(held.amount, units("80"));
  assert.equal(held.fee, units("4"));
  await rejected(alice.withdraw(), /Nothing to withdraw/);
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
  assert.equal(await c.credits(ctx.addresses.alice), 0n);
  assert.equal(await c.heldAmount(1), units("80"));
  assert.ok(
    [ctx.addresses.bob, ctx.addresses.charlie].includes(
      (await c.tickets(1)).owner,
    ),
  );
});
test("withdrawal pays exactly the credited amount less transaction gas", async () => {
  await list();
  await buy();
  await admit();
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
  await admit();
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

test("resale holds every purchase until admission then settles every seller exactly once", async () => {
  await list();
  await buy();
  await (await bob.list(1, units("90"))).wait();
  await buy(c.connect(ctx.signers.charlie), 3, "90");
  assert.equal(await c.heldAmount(1), units("170"));
  assert.equal(await c.credits(ctx.addresses.alice), 0n);
  assert.equal(await c.credits(ctx.addresses.bob), 0n);
  await admit("charlie");
  assert.equal(await c.heldAmount(1), 0n);
  assert.equal(await c.credits(ctx.addresses.alice), units("76"));
  assert.equal(await c.credits(ctx.addresses.bob), units("85.5"));
  assert.equal(await c.credits(ctx.addresses.organizer), units("8.5"));
  await rejected(admit("charlie"), /already used/);
  assert.equal(await ctx.provider.getBalance(ctx.address), units("170"));
});

test("approved refund unwinds every purchase and permanently voids the ticket", async () => {
  await list();
  await buy();
  await (await bob.list(1, units("90"))).wait();
  const charlie = c.connect(ctx.signers.charlie);
  await buy(charlie, 3, "90");
  await rejected(bob.reportIssue(1, 1), /Owner only/);
  await (await charlie.reportIssue(1, 1)).wait();
  assert.equal(await c.credits(ctx.addresses.charlie), 0n);
  await (await c.resolveRefund(1, true)).wait();
  assert.equal(await c.heldAmount(1), 0n);
  assert.equal(await c.credits(ctx.addresses.bob), units("80"));
  assert.equal(await c.credits(ctx.addresses.charlie), units("90"));
  assert.equal(await c.credits(ctx.addresses.alice), 0n);
  assert.equal(await c.credits(ctx.addresses.organizer), 0n);
  assert.equal((await c.tickets(1)).voided, true);
  assert.equal((await c.claims(1)).status, 3n);
  await rejected(c.resolveRefund(1, true), /No pending claim/);
  await rejected(charlie.list(1, units("90")), /refunded and void/);
  await rejected(charlie.reportIssue(1, 1), /No protected purchase/);
  await rejected(admit("charlie"), /refunded and void/);
});

test("only a protected current owner can claim and only support can resolve", async () => {
  await rejected(alice.reportIssue(1, 1), /No protected purchase/);
  await list();
  await buy();
  await rejected(alice.reportIssue(1, 1), /Owner only/);
  await rejected(bob.reportIssue(1, 0), /Invalid claim reason/);
  await rejected(bob.reportIssue(1, 4), /Invalid claim reason/);
  await (await bob.list(1, units("90"))).wait();
  await rejected(bob.reportIssue(1, 1), /Cancel listing before claim/);
  await (await bob.cancelListing(1)).wait();
  await (await bob.reportIssue(1, 2)).wait();
  await rejected(bob.resolveRefund(1, true), /Organizer only/);
  await rejected(gate.resolveRefund(1, true), /Organizer only/);
  await rejected(bob.reportIssue(1, 1), /Claim already submitted/);
  assert.equal((await c.claims(1)).reason, 2n);
  assert.equal(await c.heldAmount(1), units("80"));
});

test("pending review blocks entry and resale without paying a refund", async () => {
  await list();
  await buy();
  const p = await signEntry(ctx, "bob", 1);
  await (await bob.reportIssue(1, 1)).wait();
  await rejected(
    gate.redeem(1, p.deadline, p.signature),
    /Refund review pending/,
  );
  await rejected(bob.list(1, units("90")), /Refund review pending/);
  assert.equal(await c.credits(ctx.addresses.bob), 0n);
  assert.equal(await c.credits(ctx.addresses.alice), 0n);
  assert.equal(await c.heldAmount(1), units("80"));
});

test("rejected claim requires a fresh proof and allows valid admission", async () => {
  await list();
  await buy();
  const old = await signEntry(ctx, "bob", 1);
  await (await bob.reportIssue(1, 1)).wait();
  await (await c.resolveRefund(1, false)).wait();
  assert.equal((await c.claims(1)).status, 2n);
  assert.equal(await c.heldAmount(1), units("80"));
  await rejected(
    gate.redeem(1, old.deadline, old.signature),
    /Invalid owner proof/,
  );
  await rejected(bob.reportIssue(1, 2), /Claim already submitted/);
  await admit();
  assert.equal(await c.credits(ctx.addresses.alice), units("76"));
  await rejected(bob.reportIssue(1, 1), /No protected purchase/);
});

test("a later buyer receives their own claim opportunity after a rejected prior claim", async () => {
  await list();
  await buy();
  await (await bob.reportIssue(1, 1)).wait();
  await (await c.resolveRefund(1, false)).wait();
  await (await bob.list(1, units("90"))).wait();
  const revision = (await c.tickets(1)).revision;
  const charlie = c.connect(ctx.signers.charlie);
  await buy(charlie, revision, "90");
  assert.equal((await c.claims(1)).status, 0n);
  await (await charlie.reportIssue(1, 3)).wait();
  assert.equal((await c.claims(1)).status, 1n);
});

test("approved refund credit can be withdrawn once with no fee deduction", async () => {
  await list();
  await buy();
  await (await bob.reportIssue(1, 1)).wait();
  await (await c.resolveRefund(1, true)).wait();
  const balance = await ctx.provider.getBalance(ctx.addresses.bob);
  const receipt = await (await bob.withdraw()).wait();
  assert.equal(
    (await ctx.provider.getBalance(ctx.addresses.bob)) - balance + receipt.fee,
    units("80"),
  );
  assert.equal(await ctx.provider.getBalance(ctx.address), 0n);
  await rejected(bob.withdraw(), /Nothing to withdraw/);
});

test("settlement is bounded to twenty purchases and the final holder can still enter", async () => {
  let seller = alice;
  for (let i = 0; i < 20; i++) {
    await (await seller.list(1, units("1"))).wait();
    const buyer = i % 2 === 0 ? bob : alice;
    await buy(buyer, (await c.tickets(1)).revision, "1");
    seller = buyer;
  }
  assert.equal(await c.purchaseCount(1), 20n);
  assert.equal(await c.heldAmount(1), units("20"));
  await rejected(alice.list(1, units("1")), /Resale limit reached/);
  await admit("alice");
  assert.equal(await c.heldAmount(1), 0n);
  assert.equal(await c.credits(ctx.addresses.organizer), units("1"));
});

test("a competing claim and gate admission cannot both succeed", async () => {
  await list();
  await buy();
  const p = await signEntry(ctx, "bob", 1);
  const results = await Promise.allSettled([
    (async () => (await bob.reportIssue(1, 1)).wait())(),
    (async () => (await gate.redeem(1, p.deadline, p.signature)).wait())(),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const entered = (await c.tickets(1)).used;
  assert.equal(await c.heldAmount(1), entered ? 0n : units("80"));
  assert.equal(
    await c.credits(ctx.addresses.alice),
    entered ? units("76") : 0n,
  );
  assert.equal((await c.claims(1)).status, entered ? 0n : 1n);
});

test("refunding one ticket preserves another ticket's escrow", async () => {
  await list();
  await buy();
  await (await c.issue(1, ctx.addresses.alice)).wait();
  await (await alice.list(2, units("50"))).wait();
  await (await bob.buy(2, 1, { value: units("50") })).wait();
  await (await bob.reportIssue(1, 1)).wait();
  await (await c.resolveRefund(1, true)).wait();
  await (await bob.withdraw()).wait();
  assert.equal(await ctx.provider.getBalance(ctx.address), units("50"));
  assert.equal(await c.heldAmount(2), units("50"));
  const p = await signEntry(ctx, "bob", 2);
  await (await gate.redeem(2, p.deadline, p.signature)).wait();
  assert.equal(await c.credits(ctx.addresses.alice), units("47.5"));
  assert.equal(await c.credits(ctx.addresses.organizer), units("2.5"));
});
