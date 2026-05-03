import { NextRequest, NextResponse } from 'next/server';
import { decodeConfig } from '@/lib/token';
import { fetchAllStreams, CORS_HEADERS } from '@/lib/providers';
import { rankStreams, mergeLLMScores } from '@/lib/scoring';
import { llmRerank, llmSmartPick, selectLLMCandidates } from '@/lib/multi-llm';
import { checkAllDebridCache } from '@/lib/debrid';
import { resolveTopStreams } from '@/lib/resolve';
import { getCachedStreams, setCachedStreams } from '@/lib/cache';
import { offlineSmartPick } from '@/lib/smart-pick';
import { ScoredStream, SorterConfig } from '@/lib/types';

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ token: string; type: string; id: string }> }
) {
  const startTime = Date.now();
  const { token, type, id } = await params;
  const cleanId = id.replace(/\.json$/, '');

  const config = decodeConfig(token);
  if (!config) {
    return NextResponse.json({ streams: [] }, { status: 200, headers: CORS_HEADERS });
  }

  const activeProviders = config.providers.filter(p => p.url);
  if (activeProviders.length === 0) {
    return NextResponse.json({ streams: [] }, { status: 200, headers: CORS_HEADERS });
  }

  // === CACHE CHECK ===
  const cached = getCachedStreams(type, cleanId);
  if (cached) {
    const age = (Date.now() - cached.timestamp) / 1000;
    return NextResponse.json(
      { streams: cached.streams, _cache: 'hit', _age: age.toFixed(1) },
      { headers: { ...CORS_HEADERS, 'X-Cache': 'HIT' } }
    );
  }

  try {
    // === 1. FETCH FROM ALL PROVIDERS ===
    const results = await fetchAllStreams(activeProviders, type, cleanId);

    if (results.length === 0) {
      return NextResponse.json({ streams: [] }, { status: 200, headers: CORS_HEADERS });
    }

    // === 2. CHECK DEBRID CACHE ===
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
        const uniqueHashes = [...new Set(allInfoHashes.map(h => h.toLowerCase()))];
        cacheResults = await checkAllDebridCache(
          {
            realDebrid: config.debrid.realDebridApiKey
              ? { apiKey: config.debrid.realDebridApiKey }
              : undefined,
            torbox: config.debrid.torboxApiKey
              ? { apiKey: config.debrid.torboxApiKey }
              : undefined,
          },
          uniqueHashes
        );
      }
    }

    // === 3. SCORE ALL STREAMS ===
    let ranked = rankStreams(results, config, cacheResults);

    // === 4. RESOLVE TOP CACHED STREAMS TO DIRECT LINKS ===
    if (hasDebrid && ranked.length > 0) {
      await resolveTopStreams(ranked, config.debrid, 5);
      // Re-sort after resolution (resolved links get +200 bonus)
      ranked.sort((a, b) => b._finalScore - a._finalScore);
    }

    // === 5. LLM EVALUATION ===
    let bestPick: ScoredStream | undefined;
    let bestPickExplanation: string | undefined;

    if (config.llm.enabled && config.llm.apiKey && ranked.length > 0) {
      const candidates = selectLLMCandidates(ranked, 25, 3);

      if (config.smartPick) {
        const llmResult = await llmSmartPick(candidates, config, config.llm);
        if (llmResult) {
          const merged = mergeLLMScores(ranked, llmResult);
          ranked = merged.streams;
          bestPick = merged.bestPick;
          bestPickExplanation = merged.bestPickExplanation;
        }
      } else {
        const llmResult = await llmRerank(candidates, config, config.llm);
        if (llmResult) {
          const merged = mergeLLMScores(ranked, llmResult);
          ranked = merged.streams;
        }
      }
    } else if (config.smartPick && ranked.length > 0) {
      // Offline Smart Pick: heuristic best-stream selection (no API key needed)
      const pick = offlineSmartPick(ranked, config);
      if (pick) {
        bestPick = pick.stream;
        bestPickExplanation = `🧠 ${pick.explanation}`;
      }
    } else {
      // No LLM, no Smart Pick — best pick is the top scored + resolved stream
      bestPick = ranked.find(s => s._resolvedUrl) || ranked[0];
    }

    // === 6. FORMAT FOR STREMIO ===
    const streams = ranked.slice(0, config.maxResults).map((s: ScoredStream) => {
      const {
        _providerName, _providerPriority, _deterministicScore,
        _llmScore, _finalScore, _flags, _cached, _cachedOn,
        _resolvedUrl, _resolvedVia,
        ...original
      } = s;

      const filename = s.behaviorHints?.filename || '';
      const qualityMatch = filename.match(/2160p|1080p|720p|480p/)?.[0] || '';
      const sourceMatch = filename.match(/BluRay|WEB-DL|WEBRip|HDTV|REMUX/i)?.[0] || '';
      const codecMatch = filename.match(/HEVC|x265|x264|AV1|H\.264/i)?.[0] || '';

      const parts = [qualityMatch, sourceMatch, codecMatch].filter(Boolean);
      const nameStr = parts.length > 0 ? parts.join(' · ') : (s.name || 'Unknown');

      // Rich title with scores, badges
      const scoreLabel = config.llm.enabled
        ? `🤖${_finalScore.toFixed(0)}`
        : `📊${_deterministicScore.toFixed(0)}`;

      // Cache + resolution badges
      const badges: string[] = [];
      if (_cachedOn?.length) badges.push('⚡' + _cachedOn.join('/'));
      if (_resolvedUrl) badges.push('✅' + (_resolvedVia || 'direct'));

      // Warning flags
      const warningFlags = _flags
        .filter(f => !f.startsWith('cached:') && !f.startsWith('llm:') && !f.startsWith('resolved:'))
        .slice(0, 2)
        .map(f => '🏷' + f);

      const titleParts = [
        scoreLabel,
        '·',
        _providerName,
        ...badges,
        ...warningFlags,
      ];

      // Best pick badge
      const isBest = bestPick && (
        (s.infoHash && bestPick.infoHash && s.infoHash === bestPick.infoHash) ||
        (s.url && bestPick.url && s.url === bestPick.url) ||
        (_resolvedUrl && bestPick._resolvedUrl && _resolvedUrl === bestPick._resolvedUrl)
      );

      // Inject resolved URL into the stream object for direct playback
      const streamObj: any = { ...original };
      if (_resolvedUrl) {
        streamObj.url = _resolvedUrl;
        streamObj.name = '🎬 ' + nameStr;
        if (isBest) {
          streamObj.name = '👑 BEST · 🎬 ' + nameStr;
        }
      } else if (isBest) {
        streamObj.name = '👑 BEST PICK · ' + nameStr;
      }

      if (bestPickExplanation && isBest) {
        streamObj.title = `🤖 ${bestPickExplanation?.substring(0, 120) || 'AI-selected best stream'}`;
      } else {
        streamObj.title = titleParts.join(' ').trim();
      }

      return streamObj;
    });

    // === 7. CACHE RESULT ===
    setCachedStreams(type, cleanId, streams, 5 * 60 * 1000); // 5 min TTL

    const elapsed = ((Date.now() - startTime) / 1000).toFixed(2);
    const resolvedCount = streams.filter((s: any) => s.url && s.url.startsWith('http')).length;

    return NextResponse.json(
      {
        streams,
        _meta: {
          total: ranked.length,
          returned: streams.length,
          resolved: resolvedCount,
          providers: results.length,
          elapsed: `${elapsed}s`,
          cacheResults: cacheResults
            ? Object.fromEntries(
                [...cacheResults].map(([k, v]) => [k, v.size])
              )
            : null,
          llmUsed: config.llm.enabled && !!config.llm.apiKey,
        },
      },
      { headers: { ...CORS_HEADERS, 'X-Cache': 'MISS' } }
    );
  } catch (e: any) {
    console.error('Stream fetch error:', e?.message || e);
    return NextResponse.json(
      { streams: [], _error: e?.message?.substring(0, 200) },
      { status: 200, headers: CORS_HEADERS }
    );
  }
}
