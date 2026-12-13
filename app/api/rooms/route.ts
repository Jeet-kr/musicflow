import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { body, failure, identity, protect, redis, validateEmail } from '@/lib/server';
import type { Room } from '@/lib/model';
export async function POST(request: Request) {
  try {
    await protect(request, 'create', 5);
    const data = await body(request);
    await validateEmail(data.email);
    const user = await identity(true); const now = Date.now(); const id = randomBytes(24).toString('hex');
    const room: Room = { id, title: 'Your little listening room', host: user, members: [{ id: user, nickname: 'Host', avatar: 'cat' }], queue: [], current: 0, playing: false, position: 0, updatedAt: now, revision: 0, createdAt: now, expiresAt: now + 86400000, mood: 'After hours' };
    await redis().set(`mf:room:${id}`, room, { ex: 86400, nx: true });
    return NextResponse.json({ id }, { status: 201 });
  } catch (e) { return failure(e); }
}
