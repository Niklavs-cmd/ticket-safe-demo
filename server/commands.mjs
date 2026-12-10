import QRCode from "qrcode";
import { deploy, signEntry, units } from "./chain.mjs";
import { validateEventMetadata, ticketReferenceHash } from "./catalog.mjs";

export const isMutation = command => command.action !== "proof";
export function integer(value, label) {
  if ((typeof value !== "number" && typeof value !== "string") ||
      (typeof value === "string" && !/^\d+$/.test(value)) ||
      !Number.isSafeInteger(Number(value)) || Number(value) < 1)
    throw Error(`Invalid ${label}`);
  return Number(value);
}
export const effectiveTime = async ctx => Math.max(
  (await ctx.provider.getBlock("latest")).timestamp,
  Math.floor(Date.now() / 1000),
);

export async function executeCommand(ctx, b) {
  if (!b || typeof b !== "object" || Array.isArray(b)) throw Error("A command object is required");
  if (!ctx.roles.includes(b.role)) throw Error("Unknown account");
  const c = ctx.contract.connect(ctx.signers[b.role]);
  let tx, metadata;
  switch (b.action) {
    case "reset":
      if (b.role !== "organizer") throw Error("Organizer only");
      await deploy(ctx);
      return { message: "Sample inventory has been restored" };
    case "createEvent":
      if (typeof b.name !== "string" || !b.name.trim() || Buffer.byteLength(b.name.trim()) > 80)
        throw Error("Event name must fit 80 bytes");
      if ((typeof b.feeBps !== "number" && typeof b.feeBps !== "string") ||
          !/^\d+$/.test(String(b.feeBps)) || !Number.isSafeInteger(Number(b.feeBps)) ||
          Number(b.feeBps) > 1000)
        throw Error("Fee must be between 0 and 10%");
      metadata = validateEventMetadata(b);
      tx = await c.createEvent(b.name.trim(), units(b.faceValue), Number(b.feeBps),
        integer(b.capacity, "capacity"), metadata.startsAt, metadata.endsAt);
      break;
    case "issue":
      if (!ctx.roles.includes(b.recipient) || ["organizer", "gate"].includes(b.recipient))
        throw Error("Choose a fan account");
      tx = await c.issue(integer(b.eventId, "event"), ctx.addresses[b.recipient]);
      break;
    case "addTicket":
      if (["organizer", "gate"].includes(b.role)) throw Error("Choose a fan account");
      tx = await c.submitTicket(integer(b.eventId, "event"), ticketReferenceHash(b.reference));
      break;
    case "list": tx = await c.list(integer(b.ticketId, "ticket"), units(b.price)); break;
    case "cancel": tx = await c.cancelListing(integer(b.ticketId, "ticket")); break;
    case "buy":
      tx = await c.buy(integer(b.ticketId, "ticket"), integer(b.revision, "revision"), { value: units(b.price) });
      break;
    case "withdraw": tx = await c.withdraw(); break;
    case "reportIssue": {
      const reason = ["entry_refused", "event_cancelled", "other"].indexOf(b.reason) + 1;
      if (!reason) throw Error("Choose a supported claim reason");
      tx = await c.reportIssue(integer(b.ticketId, "ticket"), reason);
      break;
    }
    case "resolveRefund":
      if (typeof b.approved !== "boolean") throw Error("Refund decision must be true or false");
      tx = await c.resolveRefund(integer(b.ticketId, "ticket"), b.approved);
      break;
    case "proof": {
      const id = integer(b.ticketId, "ticket");
      const t = await c.tickets(id);
      if (t.owner !== ctx.addresses[b.role]) throw Error("Owner only");
      if (t.voided) throw Error("Ticket refunded and void");
      if ((await c.claims(id)).status === 1n) throw Error("Refund review pending");
      if (t.used || t.price > 0n) throw Error("Ticket must be unused and unlisted");
      const event = await c.events(t.eventId);
      if (t.settled || Number(event.endsAt) <= await effectiveTime(ctx)) throw Error("Event has ended");
      const proof = await signEntry(ctx, b.role, id);
      const code = JSON.stringify(proof);
      return { proof, code, qr: await QRCode.toDataURL(code, { width: 280, margin: 2 }) };
    }
    case "redeem": {
      const p = typeof b.proof === "string" ? JSON.parse(b.proof) : b.proof;
      if (!p || p.contract !== ctx.address || p.deploymentId !== ctx.deploymentId)
        throw Error("Proof belongs to another demo instance");
      tx = await c.redeem(integer(p.ticketId, "ticket"), integer(p.deadline, "deadline"), p.signature);
      break;
    }
    case "advanceClock": {
      if (b.role !== "organizer") throw Error("Organizer only");
      const event = await c.events(integer(b.eventId, "event"));
      if (!event.capacity) throw Error("Unknown event");
      const target = Number(event.endsAt) + 86401;
      if (target <= await effectiveTime(ctx)) throw Error("The claim window has already ended");
      await ctx.provider.send("evm_setNextBlockTimestamp", [target]);
      await ctx.provider.send("evm_mine", []);
      return { message: "Local preview clock moved past the claim window" };
    }
    default: throw Error("Unknown action");
  }
  const receipt = await tx.wait();
  if (metadata) ctx.catalog[Number(await c.eventCount())] = metadata;
  return { message: "Transaction confirmed", receipt: {
    hash: receipt.hash, block: receipt.blockNumber, gasUsed: String(receipt.gasUsed),
  } };
}

// Every caller runs this inside the same serialized, recoverable transaction
// boundary as purchases. A pending claim always pauses scheduled settlement.
export async function dueTickets(ctx) {
  const now = await effectiveTime(ctx);
  const count = Number(await ctx.contract.ticketCount());
  const due = [];
  for (let id = 1; id <= count; id++) {
    const ticket = await ctx.contract.tickets(id);
    if (ticket.used || ticket.voided || ticket.settled || await ctx.contract.heldAmount(id) === 0n) continue;
    if ((await ctx.contract.claims(id)).status === 1n) continue;
    const event = await ctx.contract.events(ticket.eventId);
    if (now > Number(event.endsAt) + 86400) due.push(id);
  }
  return due;
}
export async function releaseDue(ctx) {
  for (const id of await dueTickets(ctx)) await (await ctx.contract.releaseExpired(id)).wait();
}
