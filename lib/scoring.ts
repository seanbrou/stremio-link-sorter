import { SorterConfig, ScoredStream, StreamObject } from './types';
import { getMetadata } from './metadata';

// Main scoring function
export function scoreStream(
  stream: StreamObject,
  providerName: string,
  providerPriority: number,
  config: SorterConfig,
  cachedOn: string[] = []
): ScoredStream {
  const filename = stream.behaviorHints?.filename || stream.name || stream.title || '';
  const name = stream.name || stream.title || '';
  const meta = getMetadata(filename, name);
  
  let score = 0;
  const flags: string[] = [];

  // ===== QUALITY SCORING =====
  const qIdx = config.qualities.indexOf(meta.quality);
  if (qIdx === 0) score += 300;
  else if (qIdx === 1) score += 200;
  else if (qIdx === 2) score += 120;
  else if (qIdx === 3) score += 60;
  else if (qIdx >= 4) score += 30;
  else score += 10;

  // ===== SOURCE TYPE =====
  const sourceScores: Record<string, number> = {
    REMUX: 100, BluRay: 90, 'WEB-DL': 70, WEBRip: 50,
    HDTV: 30, DVDRip: 15, CAM: -200, HDCAM: -200, TS: -200,
  };
  score += sourceScores[meta.source] || 0;
  
  for (const excl of config.exclude) {
    if (meta.source.toLowerCase() === excl.toLowerCase()) {
      score -= 500;
      flags.push(`excluded_source:${excl}`);
    }
    if (filename.toLowerCase().includes(excl.toLowerCase())) {
      score -= 300;
      flags.push(`excluded_in_name:${excl}`);
    }
  }

  // ===== CODEC =====
  const cIdx = config.codecs.indexOf(meta.codec);
  if (cIdx === 0) score += 80;
  else if (cIdx === 1) score += 60;
  else if (cIdx === 2) score += 35;
  else if (cIdx >= 3) score += 15;
  else score += 5;

  // ===== HDR =====
  if (meta.hdr === 'DV') score += 60;
  else if (meta.hdr === 'HDR10+') score += 50;
  else if (meta.hdr === 'HDR10' || meta.hdr === 'HDR') score += 40;

  // ===== LANGUAGE =====
  if (meta.language === 'multi') {
    score += 100;
  } else if (config.languages.includes(meta.language)) {
    score += 80;
  } else if (meta.language !== 'unknown') {
    score -= 100;
    flags.push(`language_mismatch:${meta.language}`);
  }

  // ===== SEEDS/HEALTH =====
  if (meta.seeds !== undefined) {
    if (meta.seeds >= 100) score += 40;
    else if (meta.seeds >= 50) score += 30;
    else if (meta.seeds >= 20) score += 20;
    else if (meta.seeds >= 5) score += 10;
    else if (meta.seeds === 0) {
      score -= 50;
      flags.push('dead_torrent');
    }
  }

  // ===== DEBRID CACHE (from real API calls) =====
  if (cachedOn.length > 0 && config.debrid.prioritizeCached) {
    // Big bonus for verified cached streams
    score += 180;
    for (const svc of cachedOn) {
      flags.push(`cached:${svc}`);
    }
  }
  // Fallback: cached indicators in name (RD+, TB+, ⚡)
  if (meta.cached && cachedOn.length === 0) {
    score += 30;
    flags.push('cache_indicator');
  }

  // ===== PROVIDER PRIORITY =====
  if (providerPriority === 1) score += 50;
  else if (providerPriority === 2) score += 30;
  else if (providerPriority === 3) score += 15;
  else score += 5;

  // ===== SIZE SANITY =====
  if (meta.sizeMB !== undefined) {
    if (meta.quality === '4K' && meta.sizeMB < 3000) {
      score -= 100;
      flags.push('suspicious_size_4k');
    }
    if (meta.quality === '1080p' && meta.sizeMB < 800) {
      score -= 60;
      flags.push('suspicious_size_1080p');
    }
    if (meta.sizeMB > 50000) {
      score -= 20;
      flags.push('oversized');
    }
  }

  // ===== PLAYABILITY =====
  const hasUrl = !!(stream.url || stream.externalUrl);
  const hasHash = !!stream.infoHash;
  
  if (hasUrl) score += 30;
  if (hasHash) score += 10;
  if (!hasUrl && !hasHash) {
    score -= 500;
    flags.push('unplayable');
  }

  return {
    ...stream,
    _providerName: providerName,
    _providerPriority: providerPriority,
    _deterministicScore: score,
    _finalScore: score,
    _flags: flags,
    _cached: cachedOn.length > 0 || meta.cached,
    _cachedOn: cachedOn,
  };
}

// Deduplicate streams by infoHash or url
export function deduplicateStreams(streams: ScoredStream[]): ScoredStream[] {
  const seen = new Set<string>();
  const result: ScoredStream[] = [];
  
  for (const s of streams) {
    const key = s.infoHash?.toLowerCase() || s.url || s.externalUrl || 
                `${s.name || ''}|${s._providerName}`;
    if (!seen.has(key)) {
      seen.add(key);
      result.push(s);
    }
  }
  
  return result;
}

// Score and sort all streams
export function rankStreams(
  allResults: { streams: StreamObject[]; provider: string; priority: number }[],
  config: SorterConfig,
  cacheResults?: Map<string, Set<string>>
): ScoredStream[] {
  let scored: ScoredStream[] = [];
  
  for (const result of allResults) {
    for (const stream of result.streams) {
      const cachedOn: string[] = [];
      if (stream.infoHash && cacheResults) {
        const hash = stream.infoHash.toLowerCase();
        for (const [svc, hashes] of cacheResults) {
          if (hashes.has(hash)) cachedOn.push(svc);
        }
      }
      const s = scoreStream(stream, result.provider, result.priority, config, cachedOn);
      scored.push(s);
    }
  }
  
  if (config.deduplicate) {
    scored = deduplicateStreams(scored);
  }
  
  scored.sort((a, b) => b._deterministicScore - a._deterministicScore);
  
  return scored;
}

// Merge LLM scores with deterministic scores
export function mergeLLMScores(
  streams: ScoredStream[],
  llmResults: { rankings?: { candidateId: number; score: number; reason: string; flags: string[] }[]; bestPick?: { candidateId: number; explanation: string } }
): { streams: ScoredStream[]; bestPick?: ScoredStream; bestPickExplanation?: string } {
  const rankings = llmResults.rankings || [];
  const rankingMap = new Map<number, { score: number; flags: string[] }>();
  for (const r of rankings) {
    rankingMap.set(r.candidateId, { score: r.score, flags: r.flags });
  }
  
  for (let i = 0; i < streams.length; i++) {
    const llm = rankingMap.get(i);
    if (llm) {
      streams[i]._llmScore = llm.score;
      streams[i]._finalScore = streams[i]._deterministicScore * 0.35 + (llm.score / 100) * 600;
      
      // Apply LLM flag penalties
      for (const flag of llm.flags) {
        if (flag === 'likely_dead' || flag === 'mislabeled_source') {
          streams[i]._finalScore -= 200;
        } else if (flag === 'suspicious_size') {
          streams[i]._finalScore -= 100;
        } else if (flag === 'wrong_language') {
          streams[i]._finalScore -= 150;
        } else if (flag === 'oversized') {
          streams[i]._finalScore -= 30;
        }
        if (!streams[i]._flags.includes(flag)) {
          streams[i]._flags.push(`llm:${flag}`);
        }
      }
    }
  }
  
  streams.sort((a, b) => b._finalScore - a._finalScore);

  // Smart Pick: the LLM explicitly chose the single best stream
  let bestPick: ScoredStream | undefined;
  let bestPickExplanation: string | undefined;
  if (llmResults.bestPick && streams.length > 0) {
    const pickIdx = llmResults.bestPick.candidateId;
    if (pickIdx >= 0 && pickIdx < streams.length) {
      bestPick = streams[pickIdx];
      bestPickExplanation = llmResults.bestPick.explanation;
    }
  }
  // Fallback: if no explicit bestPick, use the top-ranked stream
  if (!bestPick && streams.length > 0) {
    bestPick = streams[0];
  }
  
  return { streams, bestPick, bestPickExplanation };
}
