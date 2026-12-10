import test from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import { spawn } from "node:child_process";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ROOT } from "../server/chain.mjs";
import { openAuth } from "../server/auth.mjs";

test("a busy port does not hide a newly generated administrator password", { timeout: 30000 }, async (t) => {
  const tempRoot = await realpath(os.tmpdir());
  const dataDir = await mkdtemp(path.join(tempRoot, "ticketsafe-startup-test-"));
  const occupied = net.createServer();
  await new Promise(resolve => occupied.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise(resolve => occupied.close(resolve));
    const resolved = await realpath(dataDir);
    assert.equal(path.dirname(resolved), tempRoot);
    await rm(resolved, { recursive: true });
  });
  const env = { ...process.env, PORT: String(occupied.address().port), TICKETSAFE_DATA_DIR: dataDir };
  delete env.TICKETSAFE_ADMIN_PASSWORD;
  delete env.TICKETSAFE_ADMIN_EMAIL;
  const child = spawn(process.execPath, ["server/start.mjs"], { cwd: ROOT, env, windowsHide: true });
  let output = "", errors = "";
  child.stdout.on("data", chunk => { output += chunk; });
  child.stderr.on("data", chunk => { errors += chunk; });
  const timeout = setTimeout(() => child.kill(), 25000);
  const code = await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", resolve);
  }).finally(() => clearTimeout(timeout));
  assert.equal(code, 1);
  assert.match(errors, /Port \d+ is busy/);
  const generated = output.match(/Administrator password \(shown once\): (\S+)/)?.[1];
  assert.ok(generated, "First-run administrator access must be shown even when the port is occupied");
  const auth = await openAuth({ dataDir });
  try {
    assert.equal(auth.bootstrap, null);
    assert.equal((await auth.login({ email: "admin@ticketsafe.local", password: generated })).isAdmin, true);
  } finally { auth.close(); }
});
