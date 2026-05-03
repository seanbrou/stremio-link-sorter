import { NextResponse } from 'next/server';
import { getCacheStats } from '@/lib/cache';
import { CORS_HEADERS } from '@/lib/providers';

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET() {
  return NextResponse.json(
    {
      status: 'ok',
      version: '2.1.0',
      features: {
        providers: ['torrentio', 'torbox', 'debridio', 'comet', 'mediafusion', 'aiostreams'],
        debrid: ['real-debrid', 'torbox'],
        scoring: 'deterministic + debrid cache verification + stream resolution',
        llm: ['gemini', 'openrouter', 'openai', 'anthropic'],
        smartPick: true,
        caching: true,
      },
      cache: getCacheStats(),
      uptime: process.uptime(),
    },
    { headers: CORS_HEADERS }
  );
}
