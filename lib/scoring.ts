import { SorterConfig, ScoredStream, StreamObject } from './types';
import { getMetadata } from './metadata';

// Main scoring function
export function scoreStream(
  stream: StreamObject,
  providerName: string,
  providerPriority: number,
  config: SorterConfig,
  isCached: boolean = false
): ScoredStream {
  const filename = stream.behaviorHints?.filename || stream.name || stream.title || '';
  const name = stream.name || stream.title || '';
  const meta = getMetadata(filename, name);
  
  let score = 0;
  const flags: string[] = [];

  // ===== QUALITY SCORING =====
  const qIdx = config.qualities.indexOf(meta.quality);
  if (qIdx === 0) score += 300;        // 4K first choice
  else if (qIdx === 1) score += 200;   // 1080p
  else if (qIdx === 2) score += 120;   // 720p
  else if (qIdx === 3) score += 60;    // 480p
  else if (qIdx >= 4) score += 30;     // lower quality but listed
  else score += 10;                     // unknown quality

  // ===== SOURCE TYPE =====
  const sourceScores: Record<string, number> = {
    REMUX: 100, BluRay: 90, 'WEB-DL': 70, WEBRip: 50,
    HDTV: 30, DVDRip: 15, CAM: -200, HDCAM: -200, TS: -200,
  };
  score += sourceScores[meta.source] || 0;
  
  // Excluded sources get massive penalty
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
  else score += 5; // unknown codec

  // ===== HDR =====
  if (meta.hdr === 'DV') score += 60;
  else if (meta.hdr === 'HDR10+') score += 50;
  else if (meta.hdr === 'HDR10' || meta.hdr === 'HDR') score += 40;

  // ===== LANGUAGE =====
  if (meta.language === 'multi') {
    score += 100; // multi-audio is great
  } else if (config.languages.includes(meta.language)) {
    score += 80;
  } else if (meta.language !== 'unknown') {
    score -= 100; // wrong language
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

  // ===== DEBRID / CACHED =====
  if (isCached && config.debrid.prioritizeCached) {
    score += 150;
    flags.push('cached');
  }
  if (meta.cached) {
    score += 20;
    flags.push('cached_indicator');
  }

  // ===== PROVIDER PRIORITY =====
  // priority 1 = highest preference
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
    _cached: isCached || meta.cached,
  };
}

// Deduplicate streams by infoHash or url
export function deduplicateStreams(streams: ScoredStream[]): ScoredStream[] {
  const seen = new Set<string>();
  const result: ScoredStream[] = [];
  
  for (const s of streams) {
    const key = s.infoHash?.toLowerCase() || s.url || s.externalUrl || JSON.stringify(s);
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
  cachedHashes?: Set<string>
): ScoredStream[] {
  let scored: ScoredStream[] = [];
  
  for (const result of allResults) {
    for (const stream of result.streams) {
      const isCached = stream.infoHash 
        ? cachedHashes?.has(stream.infoHash.toLowerCase()) ?? false 
        : false;
      const s = scoreStream(stream, result.provider, result.priority, config, isCached);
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
  llmResults: { rankings: { candidateId: number; score: number; reason: string; flags: string[] }[] }
): ScoredStream[] {
  const rankingMap = new Map<number, { score: number; flags: string[] }>();
  for (const r of llmResults.rankings) {
    rankingMap.set(r.candidateId, { score: r.score, flags: r.flags });
  }
  
  for (let i = 0; i < streams.length; i++) {
    const llm = rankingMap.get(i);
    if (llm) {
      streams[i]._llmScore = llm.score;
      // Weight: 40% deterministic, 60% LLM (but LLM score is 0-100, deterministic is much larger)
      // Normalize: LLM score gets scaled up to match deterministic range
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
  return streams;
}
