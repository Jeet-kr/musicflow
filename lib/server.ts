import 'server-only';
import { Redis } from '@upstash/redis';
import * as Ably from 'ably';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Resolver } from 'node:dns/promises';
import { cookies, headers } from 'next/headers';
import { NextResponse } from 'next/server';
import type { Room } from './model';
import { isAllowedOrigin } from './request-origin';
import { localStore } from './local-store';

export const configured = () => !!(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN && process.env.ABLY_API_KEY && (process.env.SESSION_SECRET?.length || 0) >= 32);
export const localMode = () => !configured() && process.env.NODE_ENV === 'development' && !process.env.VERCEL;
let redisInstance: Redis | undefined;
let ablyInstance: Ably.Rest | undefined;
export function redis() { if (localMode()) return localStore(); if (!configured()) throw new ApiError('The server administrator needs to configure room hosting before accepting listeners.', 503); return redisInstance ??= Redis.fromEnv(); }
export async function increment(key: string, ttl: number) {
  if (localMode()) return localStore().increment(key, ttl);
  redis();
  return redisInstance!.eval<(number)[], number>("local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end; return n", [key], [ttl]);
}
function sessionSecret() { return localMode() ? localStore().secret : process.env.SESSION_SECRET!; }
export async function snapshot(room: Room, userId: string) {
  if (!localMode()) return { room, userId, serverTime: Date.now(), transport: 'ably' };
  await redis().set(`mf:presence:${room.id}:${userId}`, true, { ex: 15 });
  const onlineIds = (await Promise.all(room.members.map(async member => await redis().get(`mf:presence:${room.id}:${member.id}`) ? member.id : null))).filter(Boolean);
  return { room, userId, serverTime: Date.now(), transport: 'poll', onlineIds };
}
export function ably() { return ablyInstance ??= new Ably.Rest(process.env.ABLY_API_KEY!); }
export class ApiError extends Error { constructor(message: string, public status = 400) { super(message); } }
export function failure(error: unknown) {
  if (error instanceof ApiError) return NextResponse.json({ error: error.message }, { status: error.status });
  console.error('Music Flow request failed:', error instanceof Error ? error.name : 'unknown');
  return NextResponse.json({ error: 'Something interrupted the connection. Please try again.' }, { status: 500 });
}
function sign(value: string) { return createHmac('sha256', sessionSecret()).update(value).digest('hex'); }
export async function identity(create = false): Promise<string> {
  redis();
  const jar = await cookies();
  const token = jar.get('mf_session')?.value;
  if (token) {
    const [id, expiry, signature] = token.split('.');
    if (/^[a-f0-9]{32}$/.test(id || '') && /^[a-f0-9]{64}$/.test(signature || '') && Number(expiry) > Date.now()) {
      const expected = sign(`${id}.${expiry}`);
      if (timingSafeEqual(Buffer.from(expected), Buffer.from(signature))) return id;
    }
  }
  if (!create) throw new ApiError('Join this room to continue.', 401);
  const id = randomBytes(16).toString('hex');
  const payload = `${id}.${Date.now() + 30 * 86400000}`;
  jar.set('mf_session', `${payload}.${sign(payload)}`, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 30 * 86400 });
  return id;
}
export async function protect(request: Request, bucket: string, limit = 60) {
  if (!isAllowedOrigin(request)) throw new ApiError('This request must come from Music Flow.', 403);
  const h = await headers();
  // Vercel overwrites x-forwarded-for at its edge. Do not trust arbitrary proxies in other deployments.
  const ip = h.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  const hash = createHmac('sha256', sessionSecret()).update(ip).digest('hex').slice(0, 24);
  const key = `mf:rate:${bucket}:${hash}:${Math.floor(Date.now() / 60000)}`;
  const count = await increment(key, 120);
  if (count > (localMode() && bucket === 'read' ? 1800 : limit)) throw new ApiError('A little too fast. Please try again in a minute.', 429);
}
export async function body(request: Request) {
  const text = await request.text();
  if (text.length > 8192) throw new ApiError('This request is too large.', 413);
  try { const value = JSON.parse(text); if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('object required'); return value; } catch { throw new ApiError('Please send a valid request.'); }
}
export async function roomById(id: string): Promise<Room> {
  if (!/^[a-f0-9]{48}$/.test(id)) throw new ApiError('This room link is not valid.', 404);
  const room = await redis().get<Room>(`mf:room:${id}`);
  if (!room || room.expiresAt <= Date.now()) throw new ApiError('This room has ended or expired. Create a new room to keep listening.', 404);
  return room;
}
export function requireMember(room: Room, id: string) {
  if (!room.members.some(m => m.id === id)) throw new ApiError('Join this room to continue.', 403);
}
export async function mutate(id: string, update: (room: Room) => Room): Promise<Room> {
  for (let i = 0; i < 6; i++) {
    const current = await roomById(id);
    const next = update(current);
    const ttl = Math.max(1, Math.ceil((next.expiresAt - Date.now()) / 1000));
    const saved = localMode() ? await localStore().compareAndSwap(`mf:room:${id}`, current.revision, next, ttl) : await (redis() as Redis).eval<(string | number)[], number>(
      "local raw = redis.call('GET', KEYS[1]); if not raw then return 0 end; local old = cjson.decode(raw); if old.revision ~= tonumber(ARGV[1]) then return 0 end; redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3]); return 1",
      [`mf:room:${id}`], [current.revision, JSON.stringify(next), ttl]);
    if (saved) {
      // The database is authoritative; clients recover missed events on reconnect and periodic refresh.
      if (!localMode()) try { await ably().channels.get(`room:${id}`).publish('room', next); } catch { console.error('Room notification delayed'); }
      return next;
    }
  }
  throw new ApiError('The queue changed while you were editing. Please try again.', 409);
}
export async function validateEmail(input: unknown) {
  if (typeof input !== 'string' || input.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input)) throw new ApiError('Please enter a valid email address.');
  const domain = input.split('@')[1].toLowerCase();
  const blocked = ['example.com', 'example.org', 'example.net', 'test.com', 'mailinator.com', 'tempmail.com', '10minutemail.com', 'guerrillamail.com', 'yopmail.com'];
  if (blocked.includes(domain) || domain.endsWith('.invalid') || domain.endsWith('.test')) throw new ApiError('Please use a permanent email address with a working mail domain.');
  try {
    const resolver = new Resolver({ timeout: 2500, tries: 2 });
    const records = await resolver.resolveMx(domain);
    if (!records.some(r => r.exchange && r.exchange !== '.')) throw new Error('no mail');
  } catch { throw new ApiError('We could not confirm that this domain receives email. Check the address or try again.'); }
  // Deliberately discard the address: this is a domain check, not verified identity.
}
