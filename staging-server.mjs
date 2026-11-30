import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { mkdirSync, existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import { demoProfiles } from './src/data.js';

const derive = promisify(scrypt);
const lifetime = 8 * 60 * 60 * 1000;
const normalize = email => typeof email === 'string' ? email.trim().toLowerCase() : '';
const validEmail = email => email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
const [command, profile, rawEmail] = process.argv.slice(2);
if (command && command !== 'provision') throw new Error('Expected provision or no arguments.');
const dbPath = resolve(process.env.AUTH_DB ?? '.staging/auth.sqlite');
mkdirSync(dirname(dbPath), { recursive: true, mode: 0o700 });
process.umask(0o077);
const db = new DatabaseSync(dbPath);
db.exec(`
 CREATE TABLE IF NOT EXISTS accounts (
  profile TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, salt TEXT NOT NULL, hash TEXT NOT NULL
 ) STRICT;
 CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY, profile TEXT NOT NULL REFERENCES accounts(profile) ON DELETE CASCADE, expires INTEGER NOT NULL
 ) STRICT;
 CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
`);

if (command === 'provision') {
 const email = normalize(rawEmail);
 if (!Object.hasOwn(demoProfiles, profile ?? '') || !validEmail(email)) {
  throw new Error('Usage: node staging-server.mjs provision <Alex|Jordan|Morgan|Taylor> <email>');
 }
 const password = process.env.STAGING_PASSWORD;
 if (!password || password.length < 12 || password.length > 128) {
  throw new Error('Set STAGING_PASSWORD to a password between 12 and 128 characters.');
 }
 const salt = randomBytes(16).toString('hex');
 const hash = (await derive(password, salt, 64)).toString('hex');
 db.exec('BEGIN IMMEDIATE');
 try {
  db.prepare(`INSERT INTO accounts VALUES (?, ?, ?, ?)
   ON CONFLICT(profile) DO UPDATE SET email=excluded.email, salt=excluded.salt, hash=excluded.hash`)
   .run(profile, email, salt, hash);
  db.prepare('DELETE FROM sessions WHERE profile = ?').run(profile);
  db.exec('COMMIT');
 } catch (error) {
  db.exec('ROLLBACK');
  throw error;
 }
 console.log('Sign-in provisioned for ' + profile + '.');
 db.close();
} else {
 const port = Number(process.env.PORT ?? 4173);
 const origin = new URL(process.env.APP_ORIGIN ?? 'http://127.0.0.1:' + port);
 const secure = origin.protocol === 'https:';
 if (!secure && (origin.protocol !== 'http:' || !['127.0.0.1','localhost'].includes(origin.hostname))) {
  throw new Error('Remote staging requires an HTTPS APP_ORIGIN.');
 }
 const cookieName = secure ? '__Host-tracker_session' : 'tracker_session';
 const cookie = (token, maxAge) => `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
 const digest = token => createHash('sha256').update(token).digest('hex');
 const lookup = db.prepare('SELECT profile, email FROM sessions JOIN accounts USING(profile) WHERE token = ? AND expires > ?');
 const attempts = new Map();
 const sweep = setInterval(() => {
  const now = Date.now();
  db.prepare('DELETE FROM sessions WHERE expires <= ?').run(now);
  for (const [ip, entry] of attempts) if (entry.until <= now) attempts.delete(ip);
 }, 60_000);
 sweep.unref();

 function send(res, status, data = {}) {
  res.writeHead(status, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
  res.end(JSON.stringify(data));
 }
 function tokenFrom(req) {
  const match = req.headers.cookie?.split(/;\s*/).find(item => item.startsWith(cookieName + '='));
  const token = match?.slice(cookieName.length + 1);
  return token && /^[0-9a-f]{64}$/.test(token) ? digest(token) : null;
 }
 function identity({ profile, email }) {
  return {profile, email, role:demoProfiles[profile].role};
 }
 async function handle(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  const path = new URL(req.url, 'http://localhost').pathname;
  if (path.startsWith('/api/')) {
   const token = tokenFrom(req);
   if (path === '/api/session' && req.method === 'GET') {
    const account = token && lookup.get(token, Date.now());
    return account ? send(res, 200, identity(account)) : send(res, 401);
   }
   if (req.method !== 'POST' || req.headers.origin !== origin.origin) return send(res, 403);
   if (path === '/api/logout') {
    if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    res.setHeader('Set-Cookie', cookie('', 0));
    return send(res, 200);
   }
   if (path !== '/api/login') return send(res, 404);
   if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] ?? '')) return send(res, 415);
   const ip = req.socket.remoteAddress;
   const now = Date.now();
   let entry = attempts.get(ip);
   if (!entry || entry.until <= now) {
    if (!entry && attempts.size >= 4096) return send(res, 429);
    entry = {until:now + 60_000, count:0};
    attempts.set(ip, entry);
   }
   if (++entry.count > 10) return send(res, 429);
   req.setEncoding('utf8');
   let body = '';
   for await (const chunk of req) {
    body += chunk;
    if (body.length > 4096) return send(res, 413);
   }
   let fields;
   try { fields = JSON.parse(body); } catch { return send(res, 400); }
   const email = normalize(fields?.email);
   const password = fields?.password;
   if (!validEmail(email) || typeof password !== 'string' || password.length > 128) return send(res, 401);
   const account = db.prepare('SELECT * FROM accounts WHERE email = ?').get(email);
   const actual = await derive(password, account?.salt ?? '0'.repeat(32), 64);
   const expected = Buffer.from(account?.hash ?? '0'.repeat(128), 'hex');
   if (!timingSafeEqual(actual, expected) || !account) return send(res, 401);
   if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
   const nextToken = randomBytes(32).toString('hex');
   const session = db.prepare(`INSERT INTO sessions
    SELECT ?, profile, ? FROM accounts WHERE profile = ? AND email = ? AND hash = ?`)
    .run(digest(nextToken), Date.now() + lifetime, account.profile, email, account.hash);
   if (!session.changes) return send(res, 401);
   res.setHeader('Set-Cookie', cookie(nextToken, lifetime / 1000));
   return send(res, 200, identity(account));
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405);
  const asset = /^\/assets\/[\w-]+\.(js|css)$/.exec(path);
  if (path !== '/' && path !== '/index.html' && !asset) return send(res, 404);
  let content;
  try { content = await readFile(resolve('dist', asset ? path.slice(1) : 'index.html')); }
  catch (error) { if (error.code === 'ENOENT') return send(res, 404); throw error; }
  const mime = asset?.[1] === 'js' ? 'text/javascript' : asset ? 'text/css' : 'text/html';
  res.writeHead(200, {'Content-Type':mime + '; charset=utf-8','Cache-Control':asset ? 'public, max-age=31536000, immutable' : 'no-store'});
  res.end(req.method === 'GET' ? content : undefined);
 }
 if (!existsSync('dist/index.html')) throw new Error('Run npm run build before starting staging.');
 createServer((req, res) => handle(req, res).catch(error => {
  console.error(error);
  if (!res.headersSent) send(res, 500);
  else res.end();
 })).listen(port, '127.0.0.1', () => console.log('Tracker staging listening at ' + origin.origin));
}
