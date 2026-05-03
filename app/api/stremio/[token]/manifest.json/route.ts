import { NextRequest, NextResponse } from 'next/server';
import { decodeConfig } from '@/lib/token';
import { CORS_HEADERS } from '@/lib/providers';

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  const config = decodeConfig(token);
  
  if (!config) {
    return NextResponse.json({ error: 'Invalid or expired config token' }, { 
      status: 400, 
      headers: CORS_HEADERS 
    });
  }

  // Determine which content types this addon supports based on providers
  // Default to movie + series (most common for stream addons)
  const types = ['movie', 'series'];

  const manifest = {
    id: 'com.streamsorter.addon',
    version: '1.0.0',
    name: `StreamSorter${config.llm.enabled ? ' AI' : ''}`,
    description: `Intelligently sorts streams from ${config.providers.filter(p => p.url).map(p => p.name).join(', ') || 'Torrentio, TorBox, Debridio'} — ranked by quality, language, source, and cache status${config.llm.enabled ? ' with LLM verification' : ''}`,
    resources: ['stream'],
    types,
    idPrefixes: ['tt', 'kitsu'],
    catalogs: [],
    behaviorHints: {
      configurable: false,
      configurationRequired: false,
      p2p: true,
    },
  };

  return NextResponse.json(manifest, { headers: CORS_HEADERS });
}
