import { DatabaseSync } from "node:sqlite";
import { randomBytes, scrypt, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const derive = promisify(scrypt);
const SESSION_SECONDS = 8 * 60 * 60;
const COOKIE = "ticketsafe_session";
const hashToken = (token) => createHash("sha256").update(token).digest("hex");
const fail = (message, status = 400) => Object.assign(Error(message), { status });
function email(value) {
  if (typeof value !== "string") throw fail("Enter a valid email address");
  const result = value.trim().toLowerCase();
  if (result.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result))
    throw fail("Enter a valid email address");
  return result;
}
function password(value) {
  if (typeof value !== "string" || value.length < 10 || value.length > 128)
    throw fail("Use a password between 10 and 128 characters");
  return value;
}
function sessionToken(header) {
  if (typeof header !== "string") return null;
  const matches = header.split(";").map((part) => part.trim())
    .filter((part) => part.startsWith(`${COOKIE}=`));
  if (matches.length !== 1) return null;
  const token = matches[0].slice(COOKIE.length + 1);
  return /^[a-f0-9]{64}$/.test(token) ? token : null;
}
function publicUser(row) {
  return row ? {
    id: row.id, name: row.name, email: row.email,
    isAdmin: Boolean(row.is_admin),
    role: `user_${row.id}`,
  } : null;
}

/** Local account storage. Passwords and session tokens never enter the chain journal. */
export async function openAuth({ dataDir, databasePath, adminEmail = "admin@ticketsafe.local", adminPassword, now = Date.now } = {}) {
  if (!databasePath) {
    if (!dataDir) throw Error("Account data directory required");
    await mkdir(dataDir, { recursive: true, mode: 0o700 });
    databasePath = path.join(dataDir, "accounts.sqlite");
  }
  const db = new DatabaseSync(databasePath);
  db.exec(`PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL, salt TEXT NOT NULL, is_admin INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires_at);
  `);
  let activeHashes = 0;
  let closed = false;
  const attempts = new Map();
  const registrations = [];
  const seconds = () => Math.floor(now() / 1000);
  async function digest(value, salt) {
    if (activeHashes >= 4) throw fail("Sign-in is busy. Please try again shortly.", 503);
    activeHashes++;
    try { return await derive(value, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }); }
    finally { activeHashes--; }
  }
  function rateLimit(key) {
    const time = seconds();
    for (const [k, item] of attempts) if (item.until <= time) attempts.delete(k);
    const item = attempts.get(key) ?? { count: 0, until: time + 900 };
    if (item.count >= 8 || (!attempts.has(key) && attempts.size >= 1000))
      throw fail("Too many sign-in attempts. Try again in 15 minutes.", 429);
    item.count++;
    attempts.set(key, item);
  }
  async function insertUser(name, address, secret, isAdmin = false) {
    const salt = randomBytes(32).toString("hex");
    const hashed = (await digest(secret, salt)).toString("hex");
    try {
      const { lastInsertRowid } = db.prepare("INSERT INTO users(name,email,password_hash,salt,is_admin) VALUES(?,?,?,?,?)")
        .run(name, address, hashed, salt, Number(isAdmin));
      return publicUser(db.prepare("SELECT * FROM users WHERE id=?").get(Number(lastInsertRowid)));
    } catch (error) {
      if (db.prepare("SELECT id FROM users WHERE email=?").get(address))
        throw fail("An account already uses this email. Sign in instead.", 409);
      throw error;
    }
  }
  let bootstrap = null;
  try {
    if (!db.prepare("SELECT id FROM users WHERE is_admin=1 LIMIT 1").get()) {
      const address = email(adminEmail);
      const secret = adminPassword === undefined ? randomBytes(18).toString("base64url") : password(adminPassword);
      await insertUser("Administrator", address, secret, true);
      bootstrap = { email: address, password: secret };
    }
  } catch (error) { db.close(); throw error; }
  return {
    bootstrap,
    async register(input) {
      if (!input || typeof input !== "object") throw fail("Enter your account details");
      const name = typeof input.name === "string" ? input.name.trim() : "";
      if (name.length < 2 || name.length > 60) throw fail("Use a name between 2 and 60 characters");
      const address = email(input.email);
      const secret = password(input.password);
      const time = seconds();
      while (registrations.length && registrations[0] <= time - 3600) registrations.shift();
      if (registrations.length >= 20) throw fail("Too many registrations. Please try again in an hour.", 429);
      registrations.push(time);
      return insertUser(name, address, secret);
    },
    async login(input) {
      const invalid = () => fail("Email or password is incorrect", 401);
      let address;
      try { address = email(input?.email); } catch { throw invalid(); }
      if (typeof input?.password !== "string" || input.password.length > 128) throw invalid();
      rateLimit(address);
      const row = db.prepare("SELECT * FROM users WHERE email=?").get(address);
      const candidate = await digest(input.password, row?.salt ?? "0".repeat(64));
      const expected = row ? Buffer.from(row.password_hash, "hex") : Buffer.alloc(64);
      if (!timingSafeEqual(candidate, expected) || !row) throw invalid();
      attempts.delete(address);
      return publicUser(row);
    },
    session(header) {
      const token = sessionToken(header);
      if (!token) return null;
      return publicUser(db.prepare(`SELECT users.* FROM users JOIN sessions ON users.id=sessions.user_id
        WHERE sessions.token_hash=? AND sessions.expires_at>?`).get(hashToken(token), seconds()));
    },
    startSession(userId) {
      db.prepare("DELETE FROM sessions WHERE expires_at<=?").run(seconds());
      // Bound sessions per identity; a new login does not inherit an older token.
      db.prepare(`DELETE FROM sessions WHERE user_id=? AND token_hash NOT IN
        (SELECT token_hash FROM sessions WHERE user_id=? ORDER BY expires_at DESC LIMIT 4)`).run(userId, userId);
      const token = randomBytes(32).toString("hex");
      db.prepare("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)")
        .run(hashToken(token), userId, seconds() + SESSION_SECONDS);
      return token;
    },
    endSession(header) {
      const token = sessionToken(header);
      if (token) db.prepare("DELETE FROM sessions WHERE token_hash=?").run(hashToken(token));
    },
    cookie(token) { return `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_SECONDS}`; },
    clearCookie() { return `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`; },
    close() { if (!closed) { closed = true; db.close(); } },
  };
}
