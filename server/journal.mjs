import fs from "node:fs/promises";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

const MAX_BYTES = 16 * 1024 * 1024;
const digest = value => createHash("sha256").update(value).digest("hex");
// SQLite holds the operating-system lock for the process lifetime. The OS
// releases it after a crash, without a stale-file deletion race at startup.
export async function openJournal(dataDir, { beforeCommit } = {}) {
  await fs.mkdir(dataDir, { recursive: true });
  const file = path.join(dataDir, "state.json");
  const lockFile = path.join(dataDir, "lock.sqlite");
  const token = randomUUID();
  let lock;
  try {
    lock = new DatabaseSync(lockFile);
    lock.exec("PRAGMA busy_timeout=0; CREATE TABLE IF NOT EXISTS local_lock (id INTEGER PRIMARY KEY); BEGIN EXCLUSIVE;");
  } catch (error) {
    lock?.close();
    if (/locked|busy/i.test(error.message)) throw Error("Saved activity is already open in another process");
    throw Error("Cannot acquire the saved activity lock. Check the local data directory before restarting.");
  }
  let closed = false;
  return {
    file,
    async load() {
      try {
        const stat = await fs.stat(file);
        if (stat.size > MAX_BYTES) throw Error("saved file exceeds the local storage limit");
        const envelope = JSON.parse(await fs.readFile(file, "utf8"));
        if (!envelope.payload || digest(JSON.stringify(envelope.payload)) !== envelope.checksum)
          throw Error("saved file checksum does not match");
        return envelope.payload;
      } catch (error) {
        if (error.code === "ENOENT") return null;
        throw Error(`Cannot recover saved activity: ${error.message}. The saved file was not changed.`);
      }
    },
    async save(payload) {
      const serialized = JSON.stringify(payload);
      const content = JSON.stringify({ checksum: digest(serialized), payload });
      if (Buffer.byteLength(content) > MAX_BYTES) throw Error("Local activity storage is full");
      const temporary = path.join(dataDir, `.state-${token}-${randomUUID()}.tmp`);
      try {
        const handle = await fs.open(temporary, "wx");
        try { await handle.writeFile(content); await handle.sync(); }
        finally { await handle.close(); }
        await beforeCommit?.();
        await fs.rename(temporary, file);
      } finally { await fs.unlink(temporary).catch(error => { if (error.code !== "ENOENT") throw error; }); }
    },
    async close() {
      if (closed) return;
      closed = true;
      lock.close();
    },
  };
}
