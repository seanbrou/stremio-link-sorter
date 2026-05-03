// Offline Smart Pick: heuristic best-stream selection without LLM
// Analyzes top candidates and picks THE single best stream with explanation

import { ScoredStream, SorterConfig } from './types';

interface SmartPickResult {
  stream: ScoredStream;
  explanation: string;
  confidence: 'high' | 'medium' | 'low';
}

export function offlineSmartPick(
  streams: ScoredStream[],
  config: SorterConfig
): SmartPickResult | null {
  if (streams.length === 0) return null;

  // Only consider top candidates (already sorted by _finalScore)
  const candidates = streams.slice(0, Math.min(15, streams.length));

  // Score each candidate on multiple dimensions
  const analyzed = candidates.map((s, i) => {
    const filename = (s.behaviorHints?.filename || s.name || s.title || '').toLowerCase();
    const name = (s.name || s.title || '').toLowerCase();
    let score = 0;
    const reasons: string[] = [];
    const concerns: string[] = [];

    // ===== PLAYABILITY (most important) =====
    const hasDirectUrl = !!(s._resolvedUrl || s.url || s.externalUrl);
    const isDebridCached = s._cached && s._cachedOn.length > 0;

    if (hasDirectUrl) {
      score += 500;
      reasons.push('has a direct playable URL');
    } else if (isDebridCached) {
      score += 400;
      reasons.push(`cached on ${s._cachedOn.join('/')}`);
    } else if (s.infoHash) {
      score += 200;
      concerns.push('needs torrenting (no direct link)');
    } else {
      score -= 1000;
      concerns.push('no playable source');
    }

    // ===== QUALITY MATCH =====
    const qualityIdx = config.qualities.findIndex(q =>
      filename.includes(q.toLowerCase()) || filename.includes(q.replace('K', ''))
    );
    if (qualityIdx === 0) {
      score += 300;
      reasons.push(`matches top quality preference (${config.qualities[0]})`);
    } else if (qualityIdx === 1) {
      score += 200;
      reasons.push(`matches quality preference (${config.qualities[1]})`);
    } else if (qualityIdx === 2) {
      score += 120;
    } else if (qualityIdx >= 0) {
      score += 60;
    } else {
      concerns.push('quality unknown');
    }

    // ===== SOURCE TYPE =====
    if (filename.includes('remux')) {
      score += 250;
      reasons.push('REMUX — lossless BluRay quality');
    } else if (filename.includes('bluray') || filename.includes('blu-ray')) {
      score += 200;
      reasons.push('BluRay source');
    } else if (filename.includes('web-dl') || filename.includes('webdl')) {
      score += 160;
      reasons.push('WEB-DL source');
    } else if (filename.includes('webrip')) {
      score += 100;
      reasons.push('WEBRip source');
    } else if (filename.includes('hdtv')) {
      score += 60;
      concerns.push('HDTV source (not remux/bluray)');
    }

    // ===== HDR =====
    if (filename.includes('dolby vision') || filename.includes('dv ')) {
      score += 150;
      reasons.push('Dolby Vision HDR');
    } else if (filename.includes('hdr10+') || filename.includes('hdr10plus')) {
      score += 130;
      reasons.push('HDR10+');
    } else if (filename.includes('hdr10') || filename.includes('hdr')) {
      score += 100;
      reasons.push('HDR10');
    }

    // ===== CODEC =====
    if (filename.includes('av1')) {
      score += 100;
      reasons.push('AV1 codec (best compression)');
    } else if (filename.includes('x265') || filename.includes('hevc') || filename.includes('h265')) {
      score += 80;
      reasons.push('HEVC/x265 codec');
    } else if (filename.includes('x264') || filename.includes('h264') || filename.includes('avc')) {
      score += 50;
    }

    // ===== LANGUAGE =====
    const langMatches = config.languages.some(l => {
      const patterns: Record<string, string[]> = {
        en: ['english', '.en.', ' eng '],
        es: ['spanish', '.es.', 'español', 'espanol', 'latino'],
        fr: ['french', '.fr.', 'francais', 'français', 'vostfr'],
        de: ['german', '.de.', 'deutsch'],
        it: ['italian', '.it.'],
        pt: ['portuguese', '.pt.', 'brazilian'],
        ja: ['japanese', '.ja.', 'jpn'],
        ko: ['korean', '.ko.', 'kor'],
        zh: ['chinese', '.zh.', 'mandarin', 'cantonese'],
        ru: ['russian', '.ru.'],
        hi: ['hindi', '.hi.'],
        multi: ['multi', 'dual-audio', 'dual audio', 'multi-audio'],
      };
      return (patterns[l] || [l]).some(p => filename.includes(p) || name.includes(p));
    });

    if (langMatches) {
      score += 120;
      reasons.push(`matches language preference (${config.languages.join('/')})`);
    } else {
      const hasMulti = filename.includes('multi') || filename.includes('dual');
      if (hasMulti) {
        score += 80;
        reasons.push('multi-audio available');
      } else {
        concerns.push('language match uncertain');
      }
    }

    // ===== SEEDS =====
    if (s._deterministicScore > 0) {
      // seeds info is baked into deterministic score
      const seedMatch = name.match(/👤\s*(\d+)/);
      if (seedMatch) {
        const seeds = parseInt(seedMatch[1]);
        if (seeds >= 100) {
          score += 80;
          reasons.push(`${seeds} seeds — very healthy`);
        } else if (seeds >= 50) {
          score += 50;
          reasons.push(`${seeds} seeds — healthy`);
        } else if (seeds >= 20) {
          score += 30;
        } else if (seeds >= 5) {
          score += 10;
        } else if (seeds === 0) {
          score -= 200;
          concerns.push('0 seeds — likely dead torrent');
        }
      }
    }

    // ===== FILE SIZE SANITY =====
    const gbMatch = name.match(/(\d+\.?\d*)\s*GB/i);
    if (gbMatch) {
      const gb = parseFloat(gbMatch[1]);
      const is4K = filename.includes('2160p') || filename.includes('4k');
      const is1080p = filename.includes('1080p');

      if (is4K && gb >= 10 && gb <= 80) {
        score += 50;
        reasons.push(`${gb}GB — ideal size for 4K`);
      } else if (is4K && gb < 3) {
        score -= 300;
        concerns.push(`${gb}GB is suspiciously small for 4K`);
      } else if (is4K && gb > 100) {
        score -= 30;
        concerns.push(`${gb}GB is very large`);
      } else if (is1080p && gb >= 3 && gb <= 25) {
        score += 40;
        reasons.push(`${gb}GB — ideal size for 1080p`);
      } else if (is1080p && gb < 1) {
        score -= 200;
        concerns.push(`${gb}GB is suspiciously small for 1080p`);
      }
    }

    // ===== PROVIDER TRUST =====
    const provider = s._providerName.toLowerCase();
    if (provider.includes('torrentio')) score += 30;
    if (provider.includes('debrid') || provider.includes('torbox')) score += 20;

    // ===== BONUS: already resolved =====
    if (s._resolvedUrl) {
      score += 150;
      reasons.push(`resolved to direct link via ${s._resolvedVia}`);
    }

    return { stream: s, score, reasons, concerns, originalIndex: i };
  });

  // Sort by analysis score
  analyzed.sort((a, b) => b.score - a.score);
  const best = analyzed[0];

  // Build explanation
  const explanationParts: string[] = [];

  // What makes it good
  if (best.reasons.length > 0) {
    explanationParts.push(best.reasons.slice(0, 3).join(', '));
  }

  // Quality context
  const qualityLabel = best.stream.behaviorHints?.filename?.match(/2160p|1080p|720p|480p/)?.[0] || '';
  const sourceLabel = best.stream.behaviorHints?.filename?.match(/REMUX|BluRay|WEB-DL|WEBRip|HDTV/i)?.[0] || '';
  if (qualityLabel && sourceLabel) {
    explanationParts.push(`${qualityLabel} ${sourceLabel}`);
  }

  // Provider
  explanationParts.push(`via ${best.stream._providerName}`);

  // Concerns
  if (best.concerns.length === 0) {
    explanationParts.push('✅ no issues detected');
  } else if (best.concerns.length <= 2) {
    explanationParts.push(`⚠️ ${best.concerns.join(', ')}`);
  }

  // Confidence
  const scoreDelta = best.score - (analyzed[1]?.score || 0);
  let confidence: 'high' | 'medium' | 'low' = 'medium';
  if (scoreDelta > 200 && best.concerns.length === 0) confidence = 'high';
  else if (scoreDelta > 100) confidence = 'medium';
  else confidence = 'low';

  return {
    stream: best.stream,
    explanation: explanationParts.join(' | '),
    confidence,
  };
}
