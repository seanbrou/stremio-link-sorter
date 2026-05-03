import { NextRequest, NextResponse } from 'next/server';
import { decodeConfig } from '@/lib/token';
import { fetchAllStreams, CORS_HEADERS } from '@/lib/providers';
import { rankStreams, mergeLLMScores } from '@/lib/scoring';
import { llmRerank, selectLLMCandidates } from '@/lib/llm';
import { ScoredStream } from '@/lib/types';

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ token: string; type: string; id: string }> }
) {
  const { token, type, id } = await params;
  
  const config = decodeConfig(token);
  if (!config) {
    return NextResponse.json({ streams: [] }, { status: 200, headers: CORS_HEADERS });
  }

  // Filter to only providers with URLs configured
  const activeProviders = config.providers.filter(p => p.url);
  if (activeProviders.length === 0) {
    return NextResponse.json({ streams: [] }, { status: 200, headers: CORS_HEADERS });
  }

  try {
    // 1. Fetch streams from all providers in parallel
    const results = await fetchAllStreams(activeProviders, type, id);
    
    if (results.length === 0) {
      return NextResponse.json({ streams: [] }, { status: 200, headers: CORS_HEADERS });
    }

    // 2. Score all streams deterministically
    let ranked = rankStreams(results, config);

    // 3. Optional LLM reranking
    if (config.llm.enabled && config.llm.apiKey && ranked.length > 0) {
      const candidates = selectLLMCandidates(ranked, 25, 3);
      const llmResult = await llmRerank(candidates, config, config.llm);
      if (llmResult) {
        ranked = mergeLLMScores(ranked, llmResult);
      }
    }

    // 4. Limit results
    ranked = ranked.slice(0, config.maxResults);

    // 5. Format for Stremio — preserve all original fields, enhance name/title
    const streams = ranked.map((s: ScoredStream) => {
      const { 
        _providerName, _providerPriority, _deterministicScore, 
        _llmScore, _finalScore, _flags, _cached,
        ...original 
      } = s;

      // Build display labels
      const filename = s.behaviorHints?.filename || '';
      const qualityMatch = filename.match(/2160p|1080p|720p|480p/)?.[0] || '';
      const sourceMatch = filename.match(/BluRay|WEB-DL|WEBRip|HDTV|REMUX/i)?.[0] || '';
      const codecMatch = filename.match(/HEVC|x265|x264|AV1|H\.264/i)?.[0] || '';
      
      const parts = [qualityMatch, sourceMatch, codecMatch].filter(Boolean);
      const name = parts.length > 0 ? parts.join(' · ') : (s.name || 'Unknown');
      
      // Title with score and provider info
      const scoreStr = config.llm.enabled 
        ? `${_finalScore.toFixed(0)}pts` 
        : `${_deterministicScore.toFixed(0)}pts`;
      const flags = _flags.length > 0 ? ` ${_flags.slice(0, 2).join(' ')}` : '';
      const cacheStr = _cached ? '⚡ ' : '';
      const title = `${cacheStr}${_providerName} · ${scoreStr}${flags}`;

      return {
        ...original,
        name: name || s.name || s.title || 'Unknown',
        title: title,
      };
    });

    return NextResponse.json({ streams }, { headers: CORS_HEADERS });
  } catch (e: any) {
    console.error('Stream fetch error:', e?.message || e);
    return NextResponse.json({ streams: [] }, { status: 200, headers: CORS_HEADERS });
  }
}
