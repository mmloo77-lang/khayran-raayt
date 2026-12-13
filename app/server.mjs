import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { accountApi } from './accounts.mjs';

const rooms = new Map();
const token = () => randomBytes(18).toString('base64url');
const files = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/style.css': ['style.css', 'text/css'],
  '/app.js': ['app.js', 'text/javascript'],
  '/calls.js': ['calls.js', 'text/javascript'],
  '/call-audio.js': ['call-audio.js', 'text/javascript'],
  '/assets/logo.svg': ['assets/logo.svg', 'image/svg+xml'],
  '/assets/lalezar-arabic.woff2': ['assets/lalezar-arabic.woff2', 'font/woff2'],
  '/assets/lalezar-latin.woff2': ['assets/lalezar-latin.woff2', 'font/woff2'],
};
function json(response, status, body = {}) {
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(body));
}
async function signal(request, response) {
  if (request.method !== 'POST') return json(response, 405);
  if (!request.headers['content-type']?.startsWith('application/json')) return json(response, 415);
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > 32768) return json(response, 413);
    chunks.push(chunk);
  }
  let data;
  try {
    data = JSON.parse(Buffer.concat(chunks));
    if (!data || typeof data !== 'object') return json(response, 400);
  } catch {
    return json(response, 400);
  }
  const now = Date.now();
  for (const [id, room] of rooms) if (room.expires < now) rooms.delete(id);
  if (data.action === 'create') {
    if (rooms.size >= 200) return json(response, 503);
    const id = token();
    const host = token();
    const guest = token();
    rooms.set(id, {
      host, guest, joined: false, expires: now + 15 * 60_000,
      hostAudio: [], guestAudio: [], lastHost: now, lastGuest: now,
    });
    return json(response, 201, { id, host, guest });
  }
  const room = rooms.get(data.id);
  if (!room || (data.key !== room.host && data.key !== room.guest)) return json(response, 404);
  if (data.action === 'end') {
    rooms.delete(data.id);
    return json(response, 200);
  }
  if (data.action === 'join' && data.key === room.guest && !room.joined) {
    room.joined = true;
    room.lastGuest = now;
    return json(response, 200);
  }
  if (data.action !== 'audio') return json(response, 409);

  const host = data.key === room.host;
  if (!host && !room.joined) return json(response, 409);
  if (room.joined && now - (host ? room.lastGuest : room.lastHost) > 12000) {
    rooms.delete(data.id);
    return json(response, 410);
  }
  if (host) room.lastHost = now;
  else room.lastGuest = now;
  const outgoing = host ? room.hostAudio : room.guestAudio;
  const incoming = host ? room.guestAudio : room.hostAudio;
  if (room.joined) {
    for (const pcm of Array.isArray(data.packets) ? data.packets.slice(-4) : []) {
      if (typeof pcm === 'string' && pcm.length <= 4300 && /^[a-z0-9+/]+={0,2}$/i.test(pcm)) {
        outgoing.push({ pcm, time: now });
      }
    }
    if (outgoing.length > 6) outgoing.splice(0, outgoing.length - 6);
  }
  const packets = incoming.splice(0).filter((packet) => now - packet.time < 700).map((packet) => packet.pcm);
  return json(response, 200, { joined: room.joined, packets });
}

createServer(async (request, response) => {
  try {
    const path = new URL(request.url, 'http://localhost').pathname;
    if (path === '/api/health') return request.method === 'GET'
      ? json(response, 200, { app: 'khayran-raayt', bundleId: 'app.tastekin.beta', status: 'ok' })
      : json(response, 405);
    if (path === '/api/account' || path.startsWith('/api/account/')) return await accountApi(request, response, path);
    if (path === '/api/call') return await signal(request, response);
    if (!['GET', 'HEAD'].includes(request.method) || !Object.hasOwn(files, path)) return json(response, 404);
    const [file, type] = files[path];
    const body = await readFile(new URL(file, import.meta.url));
    response.writeHead(200, {
      'Content-Type': type,
      'Content-Length': body.length,
      'Cache-Control': 'no-cache',
      'Permissions-Policy': 'microphone=(self)',
      'Referrer-Policy': 'no-referrer',
    });
    response.end(request.method === 'HEAD' ? undefined : body);
  } catch {
    if (!response.headersSent) json(response, 500);
  }
}).listen(Number(process.env.APP_PORT || 3000), '0.0.0.0');
