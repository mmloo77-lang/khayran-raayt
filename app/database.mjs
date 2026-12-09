import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomUUID, scrypt as derive, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const scrypt = promisify(derive);
const path = resolve(process.env.APP_DATABASE || 'data/khayran.sqlite');
mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
export const db = new DatabaseSync(path, { timeout: 5000 });
db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;
  PRAGMA secure_delete = ON;
  CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
    credential TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('user', 'interpreter')),
    available INTEGER NOT NULL DEFAULT 0 CHECK(available IN (0, 1))
  ) STRICT;
  CREATE TABLE IF NOT EXISTS sessions (
    digest TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id), expires_at INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS dreams (
    id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES accounts(id),
    interpreter_id TEXT REFERENCES accounts(id), title TEXT NOT NULL, dream TEXT NOT NULL, audio TEXT,
    ai INTEGER NOT NULL CHECK(ai IN (0, 1)), reply_type TEXT CHECK(reply_type IN ('voice','written')),
    points INTEGER NOT NULL CHECK(points >= 0), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) STRICT;
  CREATE INDEX IF NOT EXISTS dream_owner ON dreams(owner_id, created_at);
  CREATE INDEX IF NOT EXISTS dream_interpreter ON dreams(interpreter_id, created_at);
  CREATE TABLE IF NOT EXISTS rewards (
    account_id TEXT NOT NULL REFERENCES accounts(id), month TEXT NOT NULL,
    dream_id TEXT NOT NULL UNIQUE REFERENCES dreams(id), PRIMARY KEY(account_id, month)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS ledger (
    id INTEGER PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id),
    delta INTEGER NOT NULL CHECK(delta <> 0), kind TEXT NOT NULL CHECK(kind IN ('grant','dream')),
    dream_id TEXT UNIQUE REFERENCES dreams(id), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) STRICT;
  CREATE INDEX IF NOT EXISTS ledger_owner ON ledger(account_id);
  CREATE TABLE IF NOT EXISTS anonymous_ledger (
    id INTEGER PRIMARY KEY, delta INTEGER NOT NULL, kind TEXT NOT NULL, created_at TEXT NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS replies (
    dream_id TEXT PRIMARY KEY REFERENCES dreams(id), text TEXT NOT NULL, audio TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) STRICT;
  CREATE TABLE IF NOT EXISTS call_requests (
    id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES accounts(id),
    interpreter_id TEXT NOT NULL REFERENCES accounts(id), message TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) STRICT;
`);

export const replyPoints = 19;
export const monthlyDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kuwait', year: 'numeric', month: '2-digit',
});
export const validUsername = (name) => typeof name === 'string' && /^[a-z0-9._-]{3,32}$/.test(name);
export const validPassword = (password) => typeof password === 'string' && password.length >= 10 && password.length <= 128;
export const balance = (accountId) => db.prepare('SELECT coalesce(sum(delta), 0) AS total FROM ledger WHERE account_id = ?').get(accountId).total;

export async function createAccount(username, name, password, role) {
  if (!validUsername(username) || !validPassword(password) || !name || name.length > 70) {
    throw new Error('invalid_credentials');
  }
  const salt = randomBytes(16).toString('hex');
  const hash = (await scrypt(password, salt, 64)).toString('hex');
  const id = randomUUID();
  db.prepare('INSERT INTO accounts (id, username, name, credential, role) VALUES (?, ?, ?, ?, ?)')
    .run(id, username, name, salt + ':' + hash, role);
  return { id, name, role };
}

export async function authenticate(username, password) {
  const account = db.prepare('SELECT id, name, role, available, credential FROM accounts WHERE username = ?').get(username);
  const [salt, hash] = account?.credential.split(':') || ['0'.repeat(32), '0'.repeat(128)];
  const actual = await scrypt(password, salt, 64);
  if (!timingSafeEqual(actual, Buffer.from(hash, 'hex')) || !account) return null;
  return { id: account.id, name: account.name, role: account.role, available: account.available };
}

export function atomic(operation) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = operation();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function deleteAccount(accountId) {
  atomic(() => {
    // Return points and unused monthly entitlements for unanswered requests.
    db.prepare(`INSERT INTO ledger (account_id, delta, kind)
      SELECT l.account_id, -l.delta, 'grant' FROM ledger l JOIN dreams d ON d.id = l.dream_id
      WHERE d.interpreter_id = ? AND d.owner_id <> ? AND l.kind = 'dream'
      AND NOT EXISTS (SELECT 1 FROM replies r WHERE r.dream_id = d.id)`).run(accountId, accountId);
    db.prepare(`DELETE FROM rewards WHERE dream_id IN (
      SELECT d.id FROM dreams d WHERE d.interpreter_id = ?
      AND NOT EXISTS (SELECT 1 FROM replies r WHERE r.dream_id = d.id)
    )`).run(accountId);
    db.prepare('UPDATE dreams SET interpreter_id = NULL WHERE interpreter_id = ?').run(accountId);
    db.prepare('DELETE FROM call_requests WHERE owner_id = ? OR interpreter_id = ?').run(accountId, accountId);
    db.prepare('DELETE FROM rewards WHERE account_id = ?').run(accountId);
    db.prepare(`INSERT INTO anonymous_ledger (delta, kind, created_at)
      SELECT delta, kind, created_at FROM ledger WHERE account_id = ?`).run(accountId);
    db.prepare('DELETE FROM ledger WHERE account_id = ?').run(accountId);
    db.prepare('DELETE FROM replies WHERE dream_id IN (SELECT id FROM dreams WHERE owner_id = ?)').run(accountId);
    db.prepare('DELETE FROM dreams WHERE owner_id = ?').run(accountId);
    db.prepare('DELETE FROM sessions WHERE account_id = ?').run(accountId);
    db.prepare('DELETE FROM accounts WHERE id = ?').run(accountId);
  });
}
