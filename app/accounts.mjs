import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { db, createAccount, deleteAccount, authenticate, validUsername, validPassword, balance, atomic, replyPoints, monthlyDate } from './database.mjs';

const sessionLifetime = 7 * 24 * 60 * 60;
const publicAccount = 'a.id, a.name, a.role, a.available';
const authAttempts = new Map();
const digest = (value) => createHash('sha256').update(value).digest('hex');
const clean = (value, max) => typeof value === 'string' && value.length <= max ? value.trim() : null;
const fail = (status, code) => { throw Object.assign(new Error(code), { status, code }); };

function send(response, status, data, cookie) {
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
  if (cookie) headers['Set-Cookie'] = cookie;
  response.writeHead(status, headers);
  response.end(JSON.stringify(data));
}

async function readBody(request) {
  if (request.headers['content-type']?.split(';')[0] !== 'application/json') fail(415, 'invalid_format');
  const chunks = [];
  let total = 0;
  for await (const chunk of request) {
    total += chunk.length;
    if (total > 6 * 1024 * 1024) fail(413, 'file_too_large');
    chunks.push(chunk);
  }
  let data;
  try { data = JSON.parse(Buffer.concat(chunks).toString()); }
  catch { fail(400, 'invalid_data'); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) fail(400, 'invalid_data');
  return data;
}

function sessionToken(request) {
  return request.headers.cookie?.match(/(?:^|;\s*)khayran_session=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
}

function sessionCookie(request, token, maxAge) {
  const local = /^(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(request.headers.host || '');
  return 'khayran_session=' + token + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + maxAge + (local ? '' : '; Secure');
}

function currentAccount(request) {
  const token = sessionToken(request);
  if (!token) return null;
  return db.prepare(`SELECT ${publicAccount} FROM sessions s JOIN accounts a ON a.id = s.account_id
    WHERE s.digest = ? AND s.expires_at > ?`).get(digest(token), Date.now()) || null;
}

function limitAuth(request, username) {
  const key = request.socket.remoteAddress + ':' + username;
  const now = Date.now();
  for (const [name, attempt] of authAttempts) if (now >= attempt.until) authAttempts.delete(name);
  if (authAttempts.size >= 5000) fail(429, 'too_many_attempts');
  const entry = authAttempts.get(key) || { count: 0, until: now + 10 * 60_000 };
  if (++entry.count > 12) fail(429, 'too_many_attempts');
  authAttempts.set(key, entry);
}

function audioValue(value) {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || value.length > 5 * 1024 * 1024 ||
      !/^data:audio\/(?:webm|ogg|mp4|mpeg|wav|x-wav|aac|m4a|x-m4a)(?:;codecs=[\w., -]+)?;base64,[a-z\d+/]+=*$/i.test(value)) {
    fail(400, 'invalid_audio');
  }
  return value;
}

function accountState(account) {
  const interpreter = account.role === 'interpreter';
  const dreams = db.prepare(`
    SELECT d.id, d.title, d.dream, d.audio IS NOT NULL AS has_audio, d.ai, d.interpreter_id, d.reply_type AS reply,
      d.points, EXISTS(SELECT 1 FROM rewards WHERE dream_id = d.id) AS usedReward,
      r.text AS response_text, r.audio IS NOT NULL AS has_reply_audio
    FROM dreams d LEFT JOIN replies r ON d.id = r.dream_id
    WHERE ${interpreter ? 'd.interpreter_id' : 'd.owner_id'} = ?
    ORDER BY d.created_at DESC, d.rowid DESC LIMIT 30
  `).all(account.id).map(({ interpreter_id, response_text, has_reply_audio, has_audio, ...dream }) => ({
    ...dream, people: interpreter_id ? [interpreter_id] : [],
    replies: response_text != null ? { [interpreter_id || 'former-interpreter']: response_text } : {},
    formerInterpreter: Boolean(dream.reply && !interpreter_id),
    audio: has_audio ? '/api/account/media/' + dream.id + '/dream' : undefined,
    replyAudio: has_reply_audio ? '/api/account/media/' + dream.id + '/reply' : undefined,
  }));
  const callRequests = db.prepare(`
    SELECT interpreter_id AS interpreter, message
    FROM call_requests WHERE ${interpreter ? 'interpreter_id' : 'owner_id'} = ?
    ORDER BY created_at DESC, rowid DESC LIMIT 100
  `).all(account.id);
  const transactions = db.prepare(`
    SELECT l.kind, abs(l.delta) AS points, d.reply_type AS reply
    FROM ledger l LEFT JOIN dreams d ON l.dream_id = d.id
    WHERE l.account_id = ? ORDER BY l.id DESC LIMIT 100
  `).all(account.id);
  return {
    account, dreams, callRequests, transactions, balance: balance(account.id),
    usedMonth: db.prepare('SELECT month FROM rewards WHERE account_id = ? AND month = ?')
      .get(account.id, monthlyDate.format())?.month || '',
    interpreters: db.prepare("SELECT id, name, available FROM accounts WHERE role = 'interpreter' ORDER BY name").all(),
  };
}

function submitDream(account, data) {
  const title = clean(data.title, 80);
  const dream = clean(data.dream, 3000);
  const audio = audioValue(data.audio);
  const interpreter = data.interpreter || null;
  const reply = interpreter && data.reply;
  if (!title || dream === null || (!dream && !audio) || (!interpreter && data.ai !== true)) fail(400, 'invalid_dream');
  if (interpreter && (typeof interpreter !== 'string' || !['voice', 'written'].includes(reply) ||
      !db.prepare("SELECT 1 FROM accounts WHERE id = ? AND role = 'interpreter'").get(interpreter))) {
    fail(400, 'invalid_interpreter');
  }
  return atomic(() => {
    const previous = db.prepare('SELECT id FROM dreams WHERE id = ? AND owner_id = ?').get(data.id, account.id);
    if (previous) return previous.id;
    const month = monthlyDate.format();
    const reward = reply === 'voice' && !db.prepare('SELECT 1 FROM rewards WHERE account_id = ? AND month = ?').get(account.id, month);
    const points = interpreter && !reward ? replyPoints : 0;
    if (balance(account.id) < points) fail(409, 'insufficient_points');
    db.prepare('INSERT INTO dreams (id, owner_id, interpreter_id, title, dream, audio, ai, reply_type, points) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(data.id, account.id, interpreter, title, dream, audio, Number(data.ai === true), reply || null, points);
    if (reward) db.prepare('INSERT INTO rewards VALUES (?, ?, ?)').run(account.id, month, data.id);
    if (points) db.prepare("INSERT INTO ledger (account_id, delta, kind, dream_id) VALUES (?, ?, 'dream', ?)")
      .run(account.id, -points, data.id);
    return data.id;
  });
}

function sendAudio(request, response, account, path) {
  if (!account) fail(401, 'sign_in_required');
  const match = path.match(/^\/api\/account\/media\/([0-9a-f-]{36})\/(dream|reply)$/);
  if (!match) fail(404, 'dream_not_found');
  const row = db.prepare(`SELECT d.audio AS dream, r.audio AS reply FROM dreams d
    LEFT JOIN replies r ON r.dream_id = d.id
    WHERE d.id = ? AND (d.owner_id = ? OR d.interpreter_id = ?)`).get(match[1], account.id, account.id);
  const media = row?.[match[2]];
  if (!media) fail(404, 'dream_not_found');
  const [header, encoded] = media.split(',', 2);
  const body = Buffer.from(encoded, 'base64');
  const headers = {
    'Content-Type': header.slice(5).split(';')[0], 'Cache-Control': 'private, no-store',
    'Accept-Ranges': 'bytes', 'X-Content-Type-Options': 'nosniff',
  };
  const range = request.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
  if (range) {
    const start = Number(range[1]);
    const end = range[2] ? Math.min(Number(range[2]), body.length - 1) : body.length - 1;
    if (start > end) {
      response.writeHead(416, { 'Content-Range': 'bytes */' + body.length });
      return response.end();
    }
    response.writeHead(206, { ...headers, 'Content-Length': end - start + 1, 'Content-Range': `bytes ${start}-${end}/${body.length}` });
    return response.end(body.subarray(start, end + 1));
  }
  response.writeHead(200, { ...headers, 'Content-Length': body.length });
  response.end(body);
}

export async function accountApi(request, response, path) {
  try {
    const account = currentAccount(request);
    if (request.method === 'GET' && path.startsWith('/api/account/media/')) return sendAudio(request, response, account, path);
    if (request.method === 'GET' && path === '/api/account') {
      return send(response, 200, account ? accountState(account) : { account: null });
    }
    if (request.method !== 'POST') fail(405, 'invalid_method');
    const data = await readBody(request);
    if (path === '/api/account/login' || path === '/api/account/register') {
      const username = clean(data.username, 32)?.toLowerCase();
      if (!validUsername(username) || !validPassword(data.password)) fail(400, 'invalid_credentials');
      limitAuth(request, username);
      let user;
      if (path.endsWith('/register')) {
        const name = clean(data.name, 70);
        if (!name) fail(400, 'invalid_name');
        try { user = await createAccount(username, name, data.password, 'user'); }
        catch (error) {
          if (error.errcode === 2067) fail(409, 'username_taken');
          throw error;
        }
      } else {
        user = await authenticate(username, data.password);
        if (!user) fail(401, 'invalid_login');
      }
      const token = randomBytes(32).toString('base64url');
      db.prepare('DELETE FROM sessions WHERE expires_at <= ? OR digest = ?').run(Date.now(), digest(sessionToken(request) || ''));
      db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(digest(token), user.id, Date.now() + sessionLifetime * 1000);
      return send(response, 200, accountState(user), sessionCookie(request, token, sessionLifetime));
    }
    if (path === '/api/account/logout') {
      if (account) db.prepare('DELETE FROM sessions WHERE digest = ?').run(digest(sessionToken(request)));
      return send(response, 200, { account: null }, sessionCookie(request, '', 0));
    }
    if (!account) fail(401, 'sign_in_required');
    if (path === '/api/account/delete') {
      if (data.confirmed !== true || !validPassword(data.password)) fail(400, 'invalid_confirmation');
      limitAuth(request, 'delete:' + account.id);
      const row = db.prepare('SELECT username FROM accounts WHERE id = ?').get(account.id);
      const verified = row && await authenticate(row.username, data.password);
      if (verified?.id !== account.id || currentAccount(request)?.id !== account.id) fail(401, 'invalid_password');
      deleteAccount(account.id);
      return send(response, 200, { account: null }, sessionCookie(request, '', 0));
    }
    if (path === '/api/account/dreams' && account.role === 'user') {
      if (typeof data.id !== 'string' || !/^[0-9a-f-]{36}$/.test(data.id)) fail(400, 'invalid_dream');
      const id = submitDream(account, data);
      return send(response, 201, { id, ...accountState(account) });
    }
    if (path === '/api/account/availability' && account.role === 'interpreter') {
      if (typeof data.available !== 'boolean') fail(400, 'invalid_data');
      const available = Number(data.available);
      db.prepare('UPDATE accounts SET available = ? WHERE id = ?').run(available, account.id);
      return send(response, 200, accountState({ ...account, available }));
    }
    if (path === '/api/account/reply' && account.role === 'interpreter') {
      if (typeof data.id !== 'string') fail(400, 'invalid_dream');
      const dream = db.prepare('SELECT reply_type FROM dreams WHERE id = ? AND interpreter_id = ?').get(data.id, account.id);
      if (!dream) fail(404, 'dream_not_found');
      const text = clean(data.text, 5000);
      const audio = audioValue(data.audio);
      if (text === null || (dream.reply_type === 'voice' ? !audio : (!text || audio))) fail(400, 'invalid_reply');
      const write = db.prepare('INSERT INTO replies (dream_id, text, audio) VALUES (?, ?, ?) ON CONFLICT(dream_id) DO NOTHING')
        .run(data.id, text, audio);
      if (!write.changes) fail(409, 'already_replied');
      return send(response, 201, accountState(account));
    }
    if (path === '/api/account/call-requests' && account.role === 'user') {
      const message = clean(data.message, 500);
      if (message === null || typeof data.interpreter !== 'string' ||
          !db.prepare("SELECT 1 FROM accounts WHERE id = ? AND role = 'interpreter'").get(data.interpreter)) fail(400, 'invalid_interpreter');
      db.prepare('INSERT INTO call_requests (id, owner_id, interpreter_id, message) VALUES (?, ?, ?, ?)')
        .run(randomUUID(), account.id, data.interpreter, message);
      return send(response, 201, accountState(account));
    }
    return send(response, 404, { error: 'unavailable' });
  } catch (error) {
    return send(response, error.status || 500, { error: error.code && error.status ? error.code : 'server_error' });
  }
}
