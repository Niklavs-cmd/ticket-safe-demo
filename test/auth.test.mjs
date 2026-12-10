import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, realpath } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { openAuth } from "../server/auth.mjs";

const ADMIN = "admin-password-for-tests";
const FAN = { name: "Demo Fan", email: "fan@example.test", password: "fan-password-for-tests" };
async function memory(t, options = {}) {
  const auth = await openAuth({ databasePath: ":memory:", adminPassword: ADMIN, ...options });
  t.after(() => auth.close());
  return auth;
}
test("registration normalizes identity without granting requested privileges", async (t) => {
  const auth = await memory(t);
  const user = await auth.register({ ...FAN, email: " FAN@EXAMPLE.TEST ", isAdmin: true, role: "organizer" });
  assert.equal(user.email, FAN.email);
  assert.equal(user.isAdmin, false);
  assert.equal(user.role, `user_${user.id}`);
  assert.deepEqual(Object.keys(user).sort(), ["email", "id", "isAdmin", "name", "role"]);
  assert.deepEqual(await auth.login({ ...FAN, email: "FAN@example.test" }), user);
  await assert.rejects(auth.register(FAN), (e) => e.status === 409);
});
test("invalid account fields fail and unknown identities share the wrong-password response", async (t) => {
  const auth = await memory(t);
  await auth.register(FAN);
  for (const fields of [{ name: "x" }, { email: "bad" }, { password: "short" }, { password: "x".repeat(129) }])
    await assert.rejects(auth.register({ ...FAN, ...fields }), (e) => e.status === 400);
  for (const input of [{ email: FAN.email, password: "wrong" }, { email: "absent@example.test", password: "wrong" }])
    await assert.rejects(auth.login(input), (e) => e.status === 401 && e.message === "Email or password is incorrect");
});
test("sessions are opaque, expiring, revocable and cannot be forged from a user ID", async (t) => {
  let time = Date.now();
  const auth = await memory(t, { now: () => time });
  const user = await auth.register(FAN);
  const token = auth.startSession(user.id);
  const cookie = auth.cookie(token);
  assert.match(cookie, /HttpOnly; SameSite=Strict; Path=\//);
  assert.deepEqual(auth.session(cookie), user);
  assert.equal(auth.session(`ticketsafe_session=${user.id}`), null);
  assert.equal(auth.session(`${cookie}; ticketsafe_session=${token}`), null);
  time += 8 * 60 * 60 * 1000;
  assert.equal(auth.session(cookie), null);
  const renewed = auth.cookie(auth.startSession(user.id));
  auth.endSession(renewed);
  assert.equal(auth.session(renewed), null);
  assert.match(auth.clearCookie(), /Max-Age=0/);
});
test("repeated failed logins are limited, then recover after the cooldown", async (t) => {
  let time = Date.now();
  const auth = await memory(t, { now: () => time });
  await auth.register(FAN);
  for (let i = 0; i < 8; i++)
    await assert.rejects(auth.login({ ...FAN, password: "wrong" }), (e) => e.status === 401);
  await assert.rejects(auth.login(FAN), (e) => e.status === 429);
  time += 901000;
  assert.equal((await auth.login(FAN)).email, FAN.email);
});
test("accounts and sessions survive restart; disk stores neither passwords nor bearer tokens", async (t) => {
  const tempRoot = await realpath(os.tmpdir());
  const dataDir = await mkdtemp(path.join(tempRoot, "ticketsafe-auth-test-"));
  t.after(async () => {
    const resolved = await realpath(dataDir);
    assert.equal(path.dirname(resolved), tempRoot);
    await rm(resolved, { recursive: true });
  });
  let auth = await openAuth({ dataDir, adminPassword: ADMIN });
  assert.equal(auth.bootstrap.password, ADMIN);
  const user = await auth.register(FAN);
  const token = auth.startSession(user.id);
  const cookie = auth.cookie(token);
  auth.close();
  const bytes = await readFile(path.join(dataDir, "accounts.sqlite"));
  assert.equal(bytes.includes(Buffer.from(FAN.password)), false);
  assert.equal(bytes.includes(Buffer.from(token)), false);
  auth = await openAuth({ dataDir, adminPassword: "a-different-password" });
  t.after(() => auth.close());
  assert.equal(auth.bootstrap, null);
  assert.deepEqual(auth.session(cookie), user);
  const admin = await auth.login({ email: "admin@ticketsafe.local", password: ADMIN });
  assert.equal(admin.isAdmin, true);
  assert.equal(admin.role, `user_${admin.id}`);
  assert.deepEqual(await auth.login(FAN), user);
  auth.close();
});
