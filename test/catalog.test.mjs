import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { SAMPLE_EVENTS, validateEventMetadata, ticketReferenceHash } from "../server/catalog.mjs";
import { createChain, createFan, deploy, snapshot, units } from "../server/chain.mjs";

let ctx;
const futureYear = new Date().getUTCFullYear() + 1;
before(async () => { ctx = await createChain(); await deploy(ctx); });
after(async () => { await ctx.close(); });

test("seed events expose their complete customer details and time zone", async () => {
  const state = await snapshot(ctx);
  assert.equal(state.events.length, 3);
  for (const [index, event] of state.events.entries()) {
    assert.equal(event.name, SAMPLE_EVENTS[index].name);
    assert.equal(event.venue, SAMPLE_EVENTS[index].venue);
    assert.ok(event.startsAt > state.now);
    assert.equal(event.claimDeadline, event.endsAt + 86400);
    assert.equal(event.timeZone, "Europe/Riga");
    assert.ok(event.description);
  }
  assert.match(state.events[0].date, /^18 JUN \d{4}$/);
  assert.equal(state.events[0].time, "19:00");
  assert.equal(state.tickets[0].provenance, "sample_issued");
});

test("a new event keeps its own metadata through submission and resale", async () => {
  const metadata = validateEventMetadata({
    startsAt: Date.parse(`${futureYear}-08-20T16:00:00Z`) / 1000,
    endsAt: Date.parse(`${futureYear}-08-20T19:00:00Z`) / 1000,
    city: "  Liepāja  ", venue: "Coast Stage", category: "Music",
    description: "A fictional concert by the sea.",
  });
  await (await ctx.contract.createEvent("Coastal night", units("30"), 500, 10, metadata.startsAt, metadata.endsAt)).wait();
  const eventId = Number(await ctx.contract.eventCount());
  ctx.catalog[eventId] = metadata;
  await (await ctx.contract.connect(ctx.signers.alice).submitTicket(eventId, ticketReferenceHash("COAST-1234"))).wait();
  const ticketId = Number(await ctx.contract.ticketCount());
  await (await ctx.contract.connect(ctx.signers.alice).list(ticketId, units("25"))).wait();
  await (await ctx.contract.connect(ctx.signers.bob).buy(ticketId, 1, { value: units("25") })).wait();
  const state = await snapshot(ctx);
  const event = state.events.find((e) => e.id === eventId);
  assert.equal(event.city, "Liepāja");
  assert.equal(event.venue, "Coast Stage");
  assert.equal(event.date, `20 AUG ${futureYear}`);
  assert.equal(event.time, "19:00");
  const ticket = state.tickets.find((t) => t.id === ticketId);
  assert.equal(ticket.ownerRole, "bob");
  assert.equal(ticket.provenance, "seller_submitted");
  assert.equal(ticket.protectionStatus, "held");
  assert.equal(ticket.eventEnd, metadata.endsAt);
  assert.equal(JSON.stringify(state).includes("COAST-1234"), false);
  await ctx.connection.provider.request({ method: "evm_setNextBlockTimestamp", params: [metadata.endsAt + 86401] });
  await ctx.connection.provider.request({ method: "evm_mine", params: [] });
  await (await ctx.contract.releaseExpired(ticketId)).wait();
  const settled = (await snapshot(ctx)).tickets.find((t) => t.id === ticketId);
  assert.equal(settled.settled, true);
  assert.equal(settled.used, false);
  assert.equal(settled.settlementReason, "event_ended");
  assert.equal(settled.protectionStatus, "released");
  assert.equal(settled.purchases[0].status, "released");
});

test("metadata rejects missing details, invalid dates and unsupported categories", () => {
  for (const fields of [
    { startsAt: null }, { startsAt: true }, { endsAt: SAMPLE_EVENTS[0].startsAt },
    { endsAt: "yesterday" }, { city: "" }, { venue: "x".repeat(121) },
    { category: "Unknown" }, { description: "" }, { style: "../external" },
  ]) assert.throws(() => validateEventMetadata({ ...SAMPLE_EVENTS[0], ...fields }));
  assert.equal(validateEventMetadata({ ...SAMPLE_EVENTS[0], description: "First line.\nSecond line." }).description, "First line.\nSecond line.");
});

test("sample references normalize case and separators but reject empty or malformed values", () => {
  assert.equal(ticketReferenceHash(" abc-123 "), ticketReferenceHash("ABC 123"));
  assert.notEqual(ticketReferenceHash("ABC123"), ticketReferenceHash("ABC124"));
  for (const reference of [null, "", "-----", "ABC12", "A".repeat(65), "ABC/123", "ABC\u200b123"])
    assert.throws(() => ticketReferenceHash(reference));
});

test("registered fans receive distinct deterministic local wallets and funding only once", async () => {
  const role = await createFan(ctx, 1);
  const address = ctx.addresses[role];
  const balance = await ctx.provider.getBalance(address);
  assert.equal(balance, 10n * 10n ** 18n);
  assert.equal(await createFan(ctx, 1), role);
  assert.equal(await ctx.provider.getBalance(address), balance);
  assert.deepEqual(ctx.fanIds, [1]);
  const other = await createChain();
  try {
    await createFan(other, 1, { fund: false });
    assert.equal(other.addresses.user_1, address);
    assert.equal(await other.provider.getBalance(address), 0n);
    await createFan(other, 2, { fund: false });
    assert.notEqual(other.addresses.user_2, address);
  } finally { await other.close(); }
});

test("reset after an advanced clock creates future sample events and preserves fan wallets", async () => {
  const address = ctx.addresses.user_1;
  const oldContract = ctx.address;
  await deploy(ctx);
  const state = await snapshot(ctx);
  assert.notEqual(state.contract, oldContract);
  assert.equal(state.tickets.length, 6);
  assert.ok(state.events.every(event => event.startsAt > state.now));
  assert.equal(state.events[0].date, `18 JUN ${futureYear + 1}`);
  assert.equal(ctx.addresses.user_1, address);
});
