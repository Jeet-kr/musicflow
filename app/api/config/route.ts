import { NextResponse } from 'next/server';
import { configured, localMode } from '@/lib/server';
export async function GET() { return NextResponse.json({ live: configured() || localMode(), local: localMode(), youtubeSearch: !!process.env.YOUTUBE_API_KEY }); }
