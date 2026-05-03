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

  const providerNames = config.providers.filter(p => p.url).map(p => p.name).join(', ') || 'Torrentio, TorBox, Debridio';
  const features: string[] = [];
  if (config.smartPick && config.llm.enabled) features.push('🤖 Smart Pick');
  else if (config.llm.enabled) features.push('🤖 AI-ranked');
  if (config.debrid.realDebridApiKey || config.debrid.torboxApiKey) features.push('⚡ Cache verified');

  const manifest = {
    id: 'com.streamsorter.addon',
    version: '2.0.0',
    name: `StreamSorter${features.length ? ' ' + features.join(' ') : ''}`,
    description: `Intelligently sorts streams from ${providerNames} — ranked by quality, language, source, codec, seeds, and verified debrid cache status${config.llm.enabled ? ', with AI-powered' + (config.smartPick ? ' best stream selection' : ' reranking') : ''}.`,
    resources: ['stream'],
    types: ['movie', 'series'],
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
