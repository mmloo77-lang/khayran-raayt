import { createAccount, db } from './database.mjs';
import { readFileSync } from 'node:fs';

const [command, username, value] = process.argv.slice(2);
try {
  if (command === 'interpreter' && username && value) {
    const password = readFileSync(0, 'utf8').replace(/\r?\n$/, '');
    const account = await createAccount(username.toLowerCase(), value.trim(), password, 'interpreter');
    process.stdout.write(account.id + '\n');
  } else if (command === 'grant' && username && /^[1-9][0-9]{0,5}$/.test(value || '')) {
    const target = db.prepare("SELECT id FROM accounts WHERE username = ? AND role = 'user'").get(username.toLowerCase());
    if (!target) throw new Error('Account not found.');
    db.prepare("INSERT INTO ledger (account_id, delta, kind) VALUES (?, ?, 'grant')").run(target.id, Number(value));
    process.stdout.write('Points added.\n');
  } else {
    throw new Error('Usage: interpreter USERNAME NAME (password from stdin), or grant USERNAME POINTS');
  }
} catch (error) {
  process.stderr.write(error.message + '\n');
  process.exitCode = 1;
}
