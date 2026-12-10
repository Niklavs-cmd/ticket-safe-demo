import { test } from "node:test";
import assert from "node:assert/strict";
import { createApiClient, RequestError } from "../web/api.js";
import { renderPresenter } from "../web/presenter.js";
import {
  accessibleRoute,
  ticketActions,
  ticketStatus,
  money,
  eventMetadata,
  stateBelongsToSession,
} from "../web/model.js";

const response = (data, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => data,
});
function storage() {
  const data = new Map();
  return {
    getItem: (k) => data.get(k) || null,
    setItem: (k, v) => data.set(k, v),
    removeItem: (k) => data.delete(k),
  };
}
const ready = {
  ownerRole: "user_2",
  price: "0",
  used: false,
  voided: false,
  settled: false,
  claimStatus: "none",
  eventEnd: 200,
  claimDeadline: 300,
  escrow: { purchaseCount: 1 },
};

test("authentication sends credentials only to its endpoint without persisting or replaying them", async () => {
  const saved = storage(),
    calls = [];
  const api = createApiClient({
    storage: saved,
    fetchImpl: async (url, options) => {
      calls.push({ url, body: JSON.parse(options.body) });
      return response({ user: { id: 2, role: "user_2", name: "Sample fan" } });
    },
  });
  await api.auth("login", {
    email: "fan@example.test",
    password: "only-a-test-value",
  });
  assert.equal(calls[0].url, "/api/login");
  assert.equal(calls[0].body.requestId, undefined);
  assert.equal(api.pending, null);
  assert.equal(saved.getItem("ticketsafe-pending-request"), null);
  await assert.rejects(api.retry(), (e) => e.code === "NO_PENDING");
});

test("ticket actions respect ownership, claims, resale limits and event deadlines", () => {
  assert.deepEqual(ticketActions(ready, "user_2", 100), {
    entry: true,
    sell: true,
    cancel: false,
    claim: true,
  });
  for (const changed of [
    { ownerRole: "user_3" },
    { used: true },
    { voided: true },
    { settled: true },
    { claimStatus: "pending" },
  ]) {
    assert.deepEqual(ticketActions({ ...ready, ...changed }, "user_2", 100), {
      entry: false,
      sell: false,
      cancel: false,
      claim: false,
    });
  }
  assert.deepEqual(ticketActions({ ...ready, price: "70" }, "user_2", 100), {
    entry: false,
    sell: false,
    cancel: true,
    claim: false,
  });
  assert.equal(
    ticketActions({ ...ready, escrow: { purchaseCount: 20 } }, "user_2", 100)
      .sell,
    false,
  );
  assert.equal(
    ticketActions({ ...ready, claimStatus: "rejected" }, "user_2", 100).entry,
    true,
  );
  assert.equal(
    ticketActions({ ...ready, claimStatus: "rejected" }, "user_2", 100).claim,
    false,
  );
  assert.equal(ticketActions(ready, "user_2", 200).entry, false);
  assert.equal(ticketActions(ready, "user_2", 200).sell, false);
  assert.equal(ticketActions(ready, "user_2", 300).claim, true);
  assert.equal(ticketActions(ready, "user_2", 301).claim, false);
});
test("no-show settlement is never described as admission and pending claims stay visible", () => {
  assert.equal(
    ticketStatus({ ...ready, settled: true }, 400),
    "Event ended · payout released",
  );
  assert.equal(
    ticketStatus({ ...ready, claimStatus: "pending" }, 400),
    "Claim in review",
  );
  assert.equal(ticketStatus({ ...ready, used: true }, 400), "Attended");
  assert.equal(
    ticketStatus({ ...ready, voided: true }, 400),
    "Refund approved",
  );
  assert.equal(ticketStatus(ready, 210), "Event ended");
});
test("account routes distinguish guests, customers and admins", () => {
  assert.equal(accessibleRoute("market", null), "market");
  assert.equal(accessibleRoute("wallet", null), "login");
  assert.equal(accessibleRoute("sell", null), "login");
  assert.equal(accessibleRoute("presenter", null), "login");
  assert.equal(
    accessibleRoute("presenter", { role: "user_2", isAdmin: false }),
    "market",
  );
  assert.equal(
    accessibleRoute("wallet", { role: "user_2", isAdmin: false }),
    "wallet",
  );
  assert.equal(
    accessibleRoute("presenter", { role: "user_1", isAdmin: true }),
    "presenter",
  );
});
test("admin issuance uses registered accounts and test controls stay collapsed", () => {
  const state = {
    tickets: [],
    events: [{ id: 1, name: "Night music", claimDeadline: 1800000000 }],
    accounts: ["user_1", "user_2", "alice", "bob", "organizer", "gate"].map(
      (role) => ({ role }),
    ),
  };
  const html = renderPresenter(
    { state, tool: "organizer", savedProof: "", gateResult: "" },
    {
      heading: (title) => `<h1>${title}</h1>`,
      esc: String,
      money,
      roleName: (role) => role,
      deadlineLabel: () => "Tomorrow",
    },
  );
  const recipients = html.match(
    /<select name="recipient"[^>]*>([\s\S]*?)<\/select>/,
  )[1];
  assert.match(recipients, /value="user_1"/);
  assert.match(recipients, /value="user_2"/);
  assert.doesNotMatch(recipients, /alice|bob|organizer|gate/);
  const controls = html.match(
    /<details class="panel test-controls">[\s\S]*?<\/details>/,
  )[0];
  assert.match(controls, /id="reset-test-data"/);
  assert.match(controls, /data-advance-event="1"/);
  assert.doesNotMatch(
    html.replace(controls, ""),
    /id="reset-test-data"|data-advance-event=/,
  );
});
test("state belongs to the authenticated account and includes its wallet", () => {
  const user = { role: "user_2" };
  assert.equal(
    stateBelongsToSession({ viewerRole: null, accounts: [] }, null),
    true,
  );
  assert.equal(
    stateBelongsToSession({ viewerRole: "user_2", accounts: [user] }, user),
    true,
  );
  assert.equal(
    stateBelongsToSession(
      { viewerRole: "user_3", accounts: [{ role: "user_3" }] },
      user,
    ),
    false,
  );
  assert.equal(
    stateBelongsToSession({ viewerRole: "user_2", accounts: [] }, user),
    false,
  );
  assert.equal(stateBelongsToSession({}, user), false);
  assert.equal(
    stateBelongsToSession({ viewerRole: "user_2", accounts: [user] }, null),
    false,
  );
  const admin = { role: "user_1", isAdmin: true };
  assert.equal(
    stateBelongsToSession(
      { viewerRole: "user_1", accounts: [admin, { role: "alice" }] },
      admin,
    ),
    true,
  );
});

test("a state for another account is rejected before clearing the original pending request", async () => {
  const saved = storage(),
    applied = [],
    requests = [];
  let viewerRole = "user_3";
  const user = { role: "user_2" };
  const api = createApiClient({
    storage: saved,
    storageKey: "user-2",
    idFactory: () => "identity-bound-request",
    onState: (snapshot) => {
      if (!stateBelongsToSession(snapshot, user))
        throw new RequestError("Account changed in another tab", {
          status: 401,
          code: "ACCOUNT_CHANGED",
        });
      applied.push(snapshot);
    },
    fetchImpl: async (url, options) => {
      const state = { viewerRole, accounts: [{ role: viewerRole }] };
      if (url === "/api/state") return response(state);
      requests.push(JSON.parse(options.body));
      return response({ state, replayed: requests.length > 1 });
    },
  });
  await assert.rejects(
    api.run("buy", { ticketId: 1 }, user.role),
    (e) => e.status === 401 && e.code === "ACCOUNT_CHANGED",
  );
  await assert.rejects(api.refresh(), (e) => e.status === 401);
  assert.equal(applied.length, 0);
  assert.equal(api.pending.requestId, "identity-bound-request");
  assert.equal(api.pending.role, user.role);
  assert.equal(
    createApiClient({ storage: saved, storageKey: "user-3" }).pending,
    null,
  );
  viewerRole = user.role;
  assert.equal((await api.retry()).replayed, true);
  assert.deepEqual(requests[0], requests[1]);
  assert.equal(applied.length, 1);
  assert.equal(api.pending, null);
});

test("mutations preserve the displayed deployment across a refresh and exact retry", async () => {
  const saved = storage(),
    requests = [];
  let deploymentId = "new-scenario",
    fail = true;
  const api = createApiClient({
    storage: saved,
    idFactory: () => "scenario-bound-request",
    getDeploymentId: () => deploymentId,
    fetchImpl: async (url, options) => {
      if (url === "/api/state") return response({ deploymentId });
      requests.push(JSON.parse(options.body));
      if (fail) throw new TypeError("Connection lost");
      return response({ replayed: true, state: { deploymentId } });
    },
  });
  await assert.rejects(
    api.run(
      "buy",
      { ticketId: 1, deploymentId: "displayed-scenario" },
      "user_2",
    ),
    (e) => e.uncertain,
  );
  deploymentId = "another-scenario";
  fail = false;
  await api.retry();
  assert.equal(requests[0].deploymentId, "displayed-scenario");
  assert.deepEqual(requests[0], requests[1]);
  await api.run("list", { ticketId: 2 }, "user_2");
  assert.equal(requests[2].deploymentId, "another-scenario");
});
test("money does not round fractional credits into an overstated withdrawable cent", () => {
  assert.equal(money("0.0095"), "Less than €0.01");
  assert.equal(money("0"), "€0.00");
  assert.equal(money("85.5"), "€85.50");
});
test("event appearance uses server metadata rather than event position", () => {
  assert.equal(
    eventMetadata({ id: 99, venue: "Sample room", style: "sound" }).venue,
    "Sample room",
  );
  assert.equal(
    eventMetadata({ id: 1, style: 'untrusted"class' }).style,
    "forum",
  );
});
test("a concurrent mutation rejects instead of producing an apparent success", async () => {
  let release,
    calls = 0;
  const pending = [];
  const api = createApiClient({
    storage: storage(),
    idFactory: () => "first-request",
    onPending: (value) => pending.push(value),
    fetchImpl: async () => {
      calls++;
      return await new Promise(
        (resolve) =>
          (release = () => resolve(response({ state: { version: 1 } }))),
      );
    },
  });
  const first = api.run("buy", { ticketId: 1 }, "user_2");
  assert.equal(api.busy, true);
  await assert.rejects(
    api.run("list", { ticketId: 2 }, "user_2"),
    (e) => e.code === "BUSY",
  );
  assert.equal(calls, 1);
  release();
  await first;
  assert.equal(api.busy, false);
  assert.equal(api.pending, null);
  assert.deepEqual(pending, [true, false]);
});
test("a rejected checkout refreshes current state and clears the definitive failed request", async () => {
  const states = [],
    calls = [];
  const api = createApiClient({
    storage: storage(),
    idFactory: () => "stale-request",
    onState: (s) => states.push(s),
    fetchImpl: async (url) => {
      calls.push(url);
      return url === "/api/action"
        ? response({ error: "Listing changed" }, 400)
        : response({ tickets: [{ id: 1, price: "0" }] });
    },
  });
  await assert.rejects(
    api.run("buy", { ticketId: 1, revision: 1 }, "user_2"),
    (e) => e.action === "buy" && !e.uncertain,
  );
  assert.deepEqual(calls, ["/api/action", "/api/state"]);
  assert.equal(states[0].tickets[0].price, "0");
  assert.equal(api.pending, null);
  assert.equal(api.busy, false);
});
test("an uncertain mutation persists across reload and retries the exact identity and request", async () => {
  const saved = storage(),
    requests = [];
  let fail = true;
  const fetchImpl = async (url, options) => {
    if (url === "/api/state") return response({ version: 1 });
    requests.push(JSON.parse(options.body));
    if (fail) throw new TypeError("Connection lost");
    return response({ replayed: true, state: { version: 2 } });
  };
  const first = createApiClient({
    storage: saved,
    storageKey: "user-2",
    idFactory: () => "durable-request",
    fetchImpl,
  });
  await assert.rejects(
    first.run("buy", { ticketId: 1, price: "80" }, "user_2"),
    (e) => e.uncertain,
  );
  await assert.rejects(
    first.run("list", { ticketId: 2 }, "user_2"),
    (e) => e.code === "UNCERTAIN",
  );
  const other = createApiClient({
    storage: saved,
    storageKey: "user-3",
    fetchImpl,
  });
  assert.equal(other.pending, null);
  fail = false;
  const reloaded = createApiClient({
    storage: saved,
    storageKey: "user-2",
    fetchImpl,
  });
  const outcome = await reloaded.retry();
  assert.equal(outcome.replayed, true);
  assert.deepEqual(requests[0], requests[1]);
  assert.equal(reloaded.pending, null);
});
test("503 and request timeout preserve pending identity for safe recovery", async () => {
  for (const timeout of [false, true]) {
    const api = createApiClient({
      storage: storage(),
      timeoutMs: 5,
      idFactory: () => "recover-me",
      fetchImpl: async (url, options) => {
        if (url === "/api/state") return response({});
        if (!timeout)
          return response({ error: "Storage temporarily unavailable" }, 503);
        return new Promise((resolve, reject) =>
          options.signal.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          ),
        );
      },
    });
    await assert.rejects(api.run("withdraw", {}, "user_2"), (e) => e.uncertain);
    assert.equal(api.pending.requestId, "recover-me");
    assert.equal(api.busy, false);
  }
});
test("expired sessions retain the old identity request without replaying it for another user", async () => {
  const saved = storage();
  const api = createApiClient({
    storage: saved,
    storageKey: "user-2",
    idFactory: () => "awaiting-auth",
    fetchImpl: async (url) =>
      url === "/api/action"
        ? response({ error: "Sign in required" }, 401)
        : response({}),
  });
  await assert.rejects(
    api.run("buy", { ticketId: 1 }, "user_2"),
    (e) => e.status === 401,
  );
  assert.equal(api.pending.role, "user_2");
  assert.equal(
    createApiClient({ storage: saved, storageKey: "user-3" }).pending,
    null,
  );
});

test("a retired account rejection clears saved pending and allows an own-account request", async () => {
  const saved = storage();
  saved.setItem("user-1", JSON.stringify({
    requestId: "retired-sample-request", role: "bob", action: "buy",
    ticketId: 1, revision: 1, price: "80", deploymentId: "current-instance",
  }));
  const calls = [];
  const api = createApiClient({
    storage: saved,
    storageKey: "user-1",
    idFactory: () => "own-account-request",
    fetchImpl: async (url, options) => {
      if (url === "/api/state") return response({ deploymentId: "current-instance", viewerRole: "user_1" });
      const payload = JSON.parse(options.body); calls.push(payload);
      if (payload.role === "bob") return response({ error: "Sample account access has been retired." }, 403);
      return response({ state: { deploymentId: "current-instance", viewerRole: "user_1" } });
    },
  });
  await assert.rejects(api.retry(), error => error.status === 403 && !error.uncertain);
  assert.equal(api.pending, null);
  assert.equal(saved.getItem("user-1"), null);
  await api.run("buy", { ticketId: 1, revision: 1, price: "80", deploymentId: "current-instance" }, "user_1");
  assert.deepEqual(calls.map(call => call.role), ["bob", "user_1"]);
  assert.equal(calls[1].requestId, "own-account-request");
  assert.equal(api.pending, null);
});
test("read-only pass generation needs no persisted mutation and storage failures block writes", async () => {
  let calls = 0;
  const api = createApiClient({
    fetchImpl: async () => {
      calls++;
      return response({ code: "signed-pass" });
    },
  });
  assert.equal(
    (await api.run("proof", { ticketId: 1 }, "user_2")).code,
    "signed-pass",
  );
  await assert.rejects(
    api.run("buy", { ticketId: 1 }, "user_2"),
    (e) => e.code === "STORAGE",
  );
  assert.equal(calls, 1);
});
