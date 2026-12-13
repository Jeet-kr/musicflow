import { NextResponse } from 'next/server';
import { ably, failure, identity, protect, requireMember, roomById } from '@/lib/server';
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try { await protect(request, 'token', 30); const user = await identity(); const id = (await context.params).id; const room = await roomById(id); requireMember(room, user);
    const token = await ably().auth.createTokenRequest({ clientId: user, ttl: Math.min(3600000, room.expiresAt - Date.now()), capability: JSON.stringify({ [`room:${id}`]: ['subscribe', 'presence'] }) });
    return NextResponse.json(token, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) { return failure(e); }
}
