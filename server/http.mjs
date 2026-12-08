import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import QRCode from "qrcode";
import { ROOT, deploy, snapshot, signEntry, units } from "./chain.mjs";

export function errorMessage(error) {
  return (
    error.reason ||
    error.info?.error?.message?.match(/reason string '([^']+)'/)?.[1] ||
    error.shortMessage ||
    error.message ||
    "Request failed"
  );
}
function integer(value, label) {
  if (!Number.isSafeInteger(Number(value)) || Number(value) < 1)
    throw Error(`Invalid ${label}`);
  return Number(value);
}
async function body(req) {
  let data = "";
  for await (const chunk of req) {
    data += chunk;
    if (Buffer.byteLength(data) > 16000) throw Error("Request too large");
  }
  return JSON.parse(data || "{}");
}
export function createApp(ctx) {
  // Serialize HTTP operations so reset, reads and writes never see a half-seeded instance.
  let queue = Promise.resolve();
  const server = http.createServer((req, res) => {
    const run = queue.then(() => handle(req, res));
    queue = run.catch(() => {});
  });
  async function handle(req, res) {
    const json = (code, payload) => {
      res.writeHead(code, { "Content-Type": "application/json" });
      res.end(JSON.stringify(payload));
    };
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'",
    );
    try {
      const port = server.address()?.port;
      const allowedHosts = [`127.0.0.1:${port}`, `localhost:${port}`];
      if (!allowedHosts.includes(req.headers.host))
        return json(403, { error: "Local demo host required" });
      const url = new URL(req.url, `http://${req.headers.host}`);
      if (req.method === "GET" && url.pathname === "/api/state")
        return json(200, await snapshot(ctx));
      if (req.method === "POST" && url.pathname === "/api/action") {
        if (
          req.headers.origin &&
          !allowedHosts.map((h) => `http://${h}`).includes(req.headers.origin)
        )
          return json(403, { error: "Same-origin requests only" });
        if (
          !req.headers["content-type"]?.startsWith("application/json") ||
          req.headers["x-ticket-demo"] !== "1"
        )
          return json(403, { error: "Demo request header required" });
        const b = await body(req);
        if (!ctx.roles.includes(b.role)) throw Error("Unknown demo account");
        const c = ctx.contract.connect(ctx.signers[b.role]);
        let tx;
        switch (b.action) {
          case "reset":
            if (b.role !== "organizer") throw Error("Organizer only");
            await deploy(ctx);
            return json(200, {
              message: "A fresh demo contract is ready",
              state: await snapshot(ctx),
            });
          case "createEvent":
            if (
              typeof b.name !== "string" ||
              Buffer.byteLength(b.name.trim()) > 80
            )
              throw Error("Event name must fit 80 bytes");
            if (
              !Number.isInteger(Number(b.feeBps)) ||
              Number(b.feeBps) < 0 ||
              Number(b.feeBps) > 1000
            )
              throw Error("Fee must be between 0 and 10%");
            tx = await c.createEvent(
              b.name.trim(),
              units(b.faceValue),
              Number(b.feeBps),
              integer(b.capacity, "capacity"),
            );
            break;
          case "issue":
            if (!["alice", "bob", "charlie"].includes(b.recipient))
              throw Error("Choose a demo fan");
            tx = await c.issue(
              integer(b.eventId, "event"),
              ctx.addresses[b.recipient],
            );
            break;
          case "list":
            tx = await c.list(integer(b.ticketId, "ticket"), units(b.price));
            break;
          case "cancel":
            tx = await c.cancelListing(integer(b.ticketId, "ticket"));
            break;
          case "buy":
            tx = await c.buy(
              integer(b.ticketId, "ticket"),
              integer(b.revision, "revision"),
              { value: units(b.price) },
            );
            break;
          case "withdraw":
            tx = await c.withdraw();
            break;
          case "reportIssue": {
            const reasons = ["entry_refused", "event_cancelled", "other"];
            const reason = reasons.indexOf(b.reason) + 1;
            if (reason === 0) throw Error("Choose a supported claim reason");
            tx = await c.reportIssue(integer(b.ticketId, "ticket"), reason);
            break;
          }
          case "resolveRefund":
            if (typeof b.approved !== "boolean")
              throw Error("Refund decision must be true or false");
            tx = await c.resolveRefund(
              integer(b.ticketId, "ticket"),
              b.approved,
            );
            break;
          case "proof": {
            const id = integer(b.ticketId, "ticket");
            const t = await c.tickets(id);
            if (t.owner !== ctx.addresses[b.role]) throw Error("Owner only");
            if (t.voided) throw Error("Ticket refunded and void");
            if ((await c.claims(id)).status === 1n)
              throw Error("Refund review pending");
            if (t.used || t.price > 0n)
              throw Error("Ticket must be unused and unlisted");
            const proof = await signEntry(ctx, b.role, id);
            const code = JSON.stringify(proof);
            return json(200, {
              proof,
              code,
              qr: await QRCode.toDataURL(code, { width: 280, margin: 2 }),
            });
          }
          case "redeem": {
            const p =
              typeof b.proof === "string" ? JSON.parse(b.proof) : b.proof;
            if (
              !p ||
              p.contract !== ctx.address ||
              p.deploymentId !== ctx.deploymentId
            )
              throw Error("Proof belongs to another demo instance");
            tx = await c.redeem(
              integer(p.ticketId, "ticket"),
              integer(p.deadline, "deadline"),
              p.signature,
            );
            break;
          }
          default:
            throw Error("Unknown action");
        }
        const receipt = await tx.wait();
        return json(200, {
          message: "Transaction confirmed",
          receipt: {
            hash: receipt.hash,
            block: receipt.blockNumber,
            gasUsed: String(receipt.gasUsed),
          },
          state: await snapshot(ctx),
        });
      }
      if (req.method !== "GET")
        return json(405, { error: "Method not allowed" });
      const routes = {
        "/": ["index.html", "text/html"],
        "/app.js": ["app.js", "text/javascript"],
        "/style.css": ["style.css", "text/css"],
        "/favicon.svg": ["favicon.svg", "image/svg+xml"],
      };
      const file = routes[url.pathname];
      if (!file) return json(404, { error: "Not found" });
      const content = await fs.readFile(path.join(ROOT, "web", file[0]));
      res.writeHead(200, { "Content-Type": file[1] + "; charset=utf-8" });
      res.end(content);
    } catch (error) {
      json(400, { error: errorMessage(error) });
    }
  }
  return server;
}
