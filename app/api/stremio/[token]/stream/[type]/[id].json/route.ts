import { NextRequest, NextResponse } from 'next/server';
import { decodeConfig } from '@/lib/token';
import { fetchAllStreams, CORS_HEADERS } from '@/lib/providers';
import { rankStreams, mergeLLMScores } from '@/lib/scoring';
import { llmRerank, llmSmartPick, selectLLMCandidates } from '@/lib/llm';
import { checkAllDebridCache } from '@/lib/debrid';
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

    // 2. Check debrid cache if API keys are configured
    let cacheResults: Map<string, Set<string>> | undefined;
    const hasDebrid = config.debrid.realDebridApiKey || config.debrid.torboxApiKey;
    
    if (hasDebrid) {
      const allInfoHashes: string[] = [];
      for (const result of results) {
        for (const stream of result.streams) {
          if (stream.infoHash) allInfoHashes.push(stream.infoHash);
        }
      }
      
      if (allInfoHashes.length > 0) {
        cacheResults = await checkAllDebridCache(
          {
            realDebrid: config.debrid.realDebridApiKey ? { apiKey: config.debrid.realDebridApiKey } : undefined,
            torbox: config.debrid.torboxApiKey ? { apiKey: config.debrid.torboxApiKey } : undefined,
          },
          allInfoHashes
        );
      }
    }

    // 3. Score all streams deterministically (with real cache data)
    let ranked = rankStreams(results, config, cacheResults);

    // 4. LLM evaluation
    let bestPick: ScoredStream | undefined;
    let bestPickExplanation: string | undefined;

    if (config.llm.enabled && config.llm.apiKey && ranked.length > 0) {
      const candidates = selectLLMCandidates(ranked, 25, 3);
      
      if (config.smartPick) {
        // Smart Pick: LLM selects THE single best stream
        const llmResult = await llmSmartPick(candidates, config, config.llm);
        if (llmResult) {
          const merged = mergeLLMScores(ranked, llmResult);
          ranked = merged.streams;
          bestPick = merged.bestPick;
          bestPickExplanation = merged.bestPickExplanation;
        }
      } else {
        // Standard rerank
        const llmResult = await llmRerank(candidates, config, config.llm);
        if (llmResult) {
          const merged = mergeLLMScores(ranked, llmResult);
          ranked = merged.streams;
        }
      }
    } else {
      // No LLM — top deterministic is the best pick
      if (ranked.length > 0) bestPick = ranked[0];
    }

    // 5. Format for Stremio
    let streams = ranked.slice(0, config.maxResults).map((s: ScoredStream) => {
      const { 
        _providerName, _providerPriority, _deterministicScore, 
        _llmScore, _finalScore, _flags, _cached, _cachedOn,
        ...original 
      } = s;

      const filename = s.behaviorHints?.filename || '';
      const qualityMatch = filename.match(/2160p|1080p|720p|480p/)?.[0] || '';
      const sourceMatch = filename.match(/BluRay|WEB-DL|WEBRip|HDTV|REMUX/i)?.[0] || '';
      const codecMatch = filename.match(/HEVC|x265|x264|AV1|H\.264/i)?.[0] || '';
      
      const parts = [qualityMatch, sourceMatch, codecMatch].filter(Boolean);
      const nameStr = parts.length > 0 ? parts.join(' · ') : (s.name || 'Unknown');
      
      // Build rich title with scores, cache info, and flags
      const scoreLabel = config.llm.enabled ? `🤖${_finalScore.toFixed(0)}` : `📊${_deterministicScore.toFixed(0)}`;
      const cacheBadges = _cachedOn?.length ? ' ⚡' + _cachedOn.join('/') : (_cached ? ' ⚡' : '');
      const flagBadges = _flags.filter(f => !f.startsWith('cached:') && !f.startsWith('llm:')).slice(0, 2).map(f => '🏷' + f).join(' ');
      
      // Best pick gets a crown
      const isBest = bestPick && (s.infoHash === bestPick.infoHash || s.url === bestPick.url);
      const crown = isBest ? '👑 BEST PICK · ' : '';
      
      const title = `${crown}${scoreLabel} · ${_providerName}${cacheBadges} ${flagBadges}`.trim();

      return {
        ...original,
        name: nameStr || s.name || s.title || 'Unknown',
        title: title || undefined,
      };
    });

    // 6. If smart pick is on, promote the best pick with explanation
    if (bestPick && bestPickExplanation) {
      // Find the best pick in the stream list and enhance its title
      const bestIdx = streams.findIndex(s => 
        s.url === bestPick!.url || s.infoHash === bestPick!.infoHash
      );
      if (bestIdx >= 0) {
        streams[bestIdx].name = '👑 BEST: ' + (streams[bestIdx].name || '');
        streams[bestIdx].title = `🤖 ${bestPickExplanation?.substring(0, 100) || ''}`;
      }
    }

    return NextResponse.json({ streams }, { headers: CORS_HEADERS });
  } catch (e: any) {
    console.error('Stream fetch error:', e?.message || e);
    return NextResponse.json({ streams: [] }, { status: 200, headers: CORS_HEADERS });
  }
}
