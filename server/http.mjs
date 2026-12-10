import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { ROOT } from "./chain.mjs";
import { createApplication } from "./application.mjs";

export function errorMessage(error) {
  return error.reason || error.info?.error?.message?.match(/reason string '([^']+)'/)?.[1]
    || error.shortMessage || error.message || "Request failed";
}
const fail = (status, message) => Object.assign(Error(message), { status });
const ADMIN_ACTIONS = new Set(["reset", "createEvent", "issue", "resolveRefund", "redeem", "advanceClock"]);
const FAN_ACTIONS = new Set(["addTicket", "list", "cancel", "buy", "withdraw", "proof", "reportIssue"]);
const MAX_BODY_BYTES = 16000;

function body(req, timeoutMs) {
  return new Promise((resolve, reject) => {
    let bytes = 0, settled = false;
    const chunks = [];
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      req.off("data", data); req.off("end", end); req.off("error", rejectBody); req.off("aborted", aborted);
      if (error) { req.resume(); reject(error); } else resolve(value);
    };
    const rejectBody = error => finish(error);
    const aborted = () => finish(fail(400, "Request was interrupted"));
    const data = chunk => {
      bytes += chunk.length;
      if (bytes > MAX_BODY_BYTES) return finish(fail(413, "Request too large"));
      chunks.push(chunk);
    };
    const end = () => {
      try { finish(null, JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}")); }
      catch { finish(fail(400, "Request must contain valid JSON")); }
    };
    const timer = setTimeout(() => finish(fail(408, "Request body timed out")), timeoutMs);
    timer.unref();
    req.on("data", data); req.on("end", end); req.on("error", rejectBody); req.on("aborted", aborted);
    if (Number(req.headers["content-length"]) > MAX_BODY_BYTES) finish(fail(413, "Request too large"));
  });
}

function visibleState(state, user, authEnabled) {
  if (!authEnabled) return state;
  state = { ...state, viewerRole: user?.role ?? null };
  if (user?.isAdmin) return state;
  const tickets = state.tickets.filter(t => (Number(t.price) > 0 && !t.used && !t.voided && !t.settled)
    || (user && (t.ownerRole === user.role || t.purchases.some(p => p.buyerRole === user.role || p.sellerRole === user.role))));
  return { ...state,
    tickets: tickets.map(t => {
      if (user && (t.ownerRole === user.role || t.purchases.some(p => p.buyerRole === user.role || p.sellerRole === user.role))) return t;
      const { owner, purchases, escrow, ...listing } = t;
      return { ...listing, purchases: [], escrow: null };
    }),
    accounts: state.accounts.filter(a => user && a.role === user.role), activity: [],
  };
}

export function createApp(ctx, { application, auth, bodyTimeoutMs = 10000 } = {}) {
  const app = application ?? createApplication(ctx);
  const server = http.createServer((req, res) => { void handle(req, res); });
  server.requestTimeout = 15000;
  server.headersTimeout = 10000;
  server.keepAliveTimeout = 5000;
  if (!application) server.once("close", () => { void app.close(); });
  async function handle(req, res) {
    const json = (code, payload) => {
      if (res.destroyed || res.writableEnded) return;
      res.writeHead(code, { "Content-Type": "application/json" });
      res.end(JSON.stringify(payload));
    };
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Content-Security-Policy", "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'");
    let authRequest = false;
    try {
      const port = server.address()?.port;
      const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
      if (!hosts.includes(req.headers.host)) throw fail(403, "Local application host required");
      const url = new URL(req.url, `http://${req.headers.host}`);
      authRequest = Boolean(auth);
      const user = auth?.session(req.headers.cookie) ?? null;
      authRequest = false;
      if (req.method === "GET" && url.pathname === "/api/session") return json(200, { user });
      if (req.method === "GET" && url.pathname === "/api/state")
        return json(200, visibleState(await app.getState(), user, Boolean(auth)));
      if (req.method === "POST" && ["/api/action", "/api/register", "/api/login", "/api/logout"].includes(url.pathname)) {
        if (req.headers.origin && !hosts.map(h => `http://${h}`).includes(req.headers.origin))
          throw fail(403, "Same-origin requests only");
        if (!/^application\/json(?:\s*;|$)/i.test(req.headers["content-type"] ?? "") || req.headers["x-ticket-demo"] !== "1")
          throw fail(403, "Application request header required");
        const command = await body(req, bodyTimeoutMs);
        if (!command || typeof command !== "object" || Array.isArray(command)) throw fail(400, "A request object is required");
        authRequest = url.pathname !== "/api/action";
        if (authRequest) {
          if (!auth) throw fail(404, "Accounts are not enabled in this test instance");
          if (url.pathname === "/api/logout") {
            auth.endSession(req.headers.cookie);
            res.setHeader("Set-Cookie", auth.clearCookie());
            return json(200, { user: null });
          }
          const account = url.pathname === "/api/register" ? await auth.register(command) : await auth.login(command);
          await app.ensureFan(account.id);
          auth.endSession(req.headers.cookie);
          res.setHeader("Set-Cookie", auth.cookie(auth.startSession(account.id)));
          return json(200, { user: account, state: visibleState(await app.getState(), account, true) });
        }
        if (auth) {
          if (!user) throw fail(401, "Sign in to continue");
          if (command.action !== "proof" && typeof command.deploymentId !== "string")
            throw fail(400, "Refresh the page before changing a ticket; deploymentId is required.");
          if (ADMIN_ACTIONS.has(command.action)) {
            if (!user.isAdmin) throw fail(403, "Administrator access required");
            command.role = command.action === "redeem" ? "gate" : "organizer";
          } else {
            if (!FAN_ACTIONS.has(command.action)) throw fail(400, "Unknown action");
            if (command.role !== undefined && command.role !== user.role) {
              if (["alice", "bob", "charlie"].includes(command.role))
                throw fail(403, "Sample account access has been retired. Review your tickets and continue with your own account.");
              throw fail(401, "Account changed in another tab. Sign in again to continue.");
            }
            command.role = user.role;
          }
        }
        const result = await app.execute(command);
        if (result.state) result.state = visibleState(result.state, user, Boolean(auth));
        return json(200, result);
      }
      if (req.method !== "GET") throw fail(405, "Method not allowed");
      const routes = {
        "/": ["index.html", "text/html"], "/app.js": ["app.js", "text/javascript"],
        "/api.js": ["api.js", "text/javascript"], "/model.js": ["model.js", "text/javascript"],
        "/presenter.js": ["presenter.js", "text/javascript"],
        "/style.css": ["style.css", "text/css"], "/favicon.svg": ["favicon.svg", "image/svg+xml"],
        "/assets/afterglow.jpg": ["assets/afterglow.jpg", "image/jpeg"],
        "/assets/sound.jpg": ["assets/sound.jpg", "image/jpeg"],
        "/assets/forum.jpg": ["assets/forum.jpg", "image/jpeg"],
      };
      const file = routes[url.pathname];
      if (!file) throw fail(404, "Not found");
      const content = await fs.readFile(path.join(ROOT, "web", file[0]));
      res.writeHead(200, { "Content-Type": file[1].startsWith("image/") ? file[1] : `${file[1]}; charset=utf-8` }); res.end(content);
    } catch (error) {
      if (error.code === "ENOENT") return json(404, { error: "Not found" });
      if ([408, 413].includes(error.status)) res.setHeader("Connection", "close");
      if (authRequest && !error.status) return json(500, { error: "Account service is unavailable. Please try again." });
      json(error.status ?? 400, { error: errorMessage(error) });
    }
  }
  return server;
}
