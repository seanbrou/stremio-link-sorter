// Parse stream metadata from behaviorHints.filename, name, title

export function getQualityLabel(filename?: string): string {
  if (!filename) return 'Unknown';
  const f = filename.toLowerCase();
  if (f.includes('2160p') || f.includes('4k') || f.includes('uhd') || /\b2160\b/.test(f)) return '4K';
  if (f.includes('1080p') || /\b1080\b/.test(f)) return '1080p';
  if (f.includes('720p') || /\b720\b/.test(f)) return '720p';
  if (f.includes('480p') || /\b480\b/.test(f) || f.includes('576p')) return '480p';
  if (f.includes('360p') || /\b360\b/.test(f)) return '360p';
  return 'Unknown';
}

export function detectLanguage(text?: string): string {
  if (!text) return 'unknown';
  const f = text.toLowerCase();
  const langPatterns: Record<string, string[]> = {
    en: ['.en.', 'english', ' eng ', '[eng]', '(eng)', '.eng.', 'eng.'],
    es: ['.es.', 'spanish', 'español', 'espanol', 'latino'],
    fr: ['.fr.', 'french', 'francais', 'français', 'vostfr', 'truefrench'],
    de: ['.de.', 'german', 'deutsch', 'ger.'],
    it: ['.it.', 'italian', 'ita.'],
    pt: ['.pt.', 'portuguese', 'brazilian', 'dual pt'],
    ja: ['.ja.', 'japanese', 'jpn.', '.jap.'],
    ko: ['.ko.', 'korean', 'kor.'],
    zh: ['.zh.', 'chinese', 'mandarin', 'cantonese', 'cht', 'chs'],
    ru: ['.ru.', 'russian', 'rus.'],
    hi: ['.hi.', 'hindi', 'hin.'],
    ar: ['.ar.', 'arabic', 'ara.'],
    nl: ['.nl.', 'dutch', 'nederlands'],
    pl: ['.pl.', 'polish', 'polski'],
    tr: ['.tr.', 'turkish', 'turkce'],
    sv: ['.sv.', 'swedish', 'svenska'],
    no: ['.no.', 'norwegian', 'norsk'],
    da: ['.da.', 'danish', 'dansk'],
    fi: ['.fi.', 'finnish', 'suomi'],
    th: ['.th.', 'thai'],
    vi: ['.vi.', 'vietnamese'],
    multi: ['multi', 'dual-audio', 'dual audio', 'multi-audio', 'multi audio', 'multisubs', 'multi-subs'],
  };

  for (const [code, patterns] of Object.entries(langPatterns)) {
    if (patterns.some(p => f.includes(p))) return code;
  }
  return 'unknown';
}

export function detectSource(filename?: string): string {
  if (!filename) return 'Unknown';
  const f = filename.toLowerCase();
  if (f.includes('remux')) return 'REMUX';
  if (f.includes('bluray') || f.includes('blu-ray') || f.includes('bdrip') || f.includes('bdrip') || f.includes('complete.bluray')) return 'BluRay';
  if (f.includes('web-dl') || f.includes('webdl')) return 'WEB-DL';
  if (f.includes('webrip') || f.includes('web rip')) return 'WEBRip';
  if (f.includes('hdtv')) return 'HDTV';
  if (f.includes('dvdrip') || f.includes('dvd rip')) return 'DVDRip';
  if (f.includes('hdcam')) return 'HDCAM';
  if (f.includes('cam') || f.includes('telesync')) return 'CAM';
  if (f.includes('ts') && !f.includes('hdtv')) return 'TS';
  return 'Unknown';
}

export function detectCodec(filename?: string): string {
  if (!filename) return 'Unknown';
  const f = filename.toLowerCase();
  if (f.includes('av1')) return 'AV1';
  if (f.includes('x265') || f.includes('hevc') || f.includes('h265') || f.includes('h.265')) return 'HEVC';
  if (f.includes('x264') || f.includes('h264') || f.includes('h.264') || f.includes('avc')) return 'x264';
  if (f.includes('xvid') || f.includes('divx')) return 'XviD';
  return 'Unknown';
}

export function detectHDR(filename?: string): string {
  if (!filename) return 'None';
  const f = filename.toLowerCase();
  if (f.includes('dolby vision') || f.includes('dovi') || f.includes('dv ')) return 'DV';
  if (f.includes('hdr10+') || f.includes('hdr10plus')) return 'HDR10+';
  if (f.includes('hdr10') || f.includes('hdr ')) return 'HDR10';
  if (f.includes('hdr')) return 'HDR';
  return 'None';
}

export function extractSeedsPeers(name?: string): { seeds?: number; peers?: number } {
  if (!name) return {};
  // Pattern: 👤 54 💾 12
  const emojiSeed = name.match(/👤\s*(\d+)/);
  const emojiPeer = name.match(/💾\s*(\d+)/);
  // Pattern: [54/12]
  const bracketMatch = name.match(/\[(\d+)[/\s](\d+)\]/);
  if (bracketMatch) {
    return { seeds: parseInt(bracketMatch[1]), peers: parseInt(bracketMatch[2]) };
  }
  if (emojiSeed) {
    return { seeds: parseInt(emojiSeed[1]), peers: emojiPeer ? parseInt(emojiPeer[1]) : undefined };
  }
  return {};
}

export function extractSizeMB(name?: string): number | undefined {
  if (!name) return undefined;
  // Pattern: 4.2 GB, 1.5GB, 800 MB
  const gbMatch = name.match(/(\d+\.?\d*)\s*GB/i);
  const mbMatch = name.match(/(\d+\.?\d*)\s*MB/i);
  if (gbMatch) return parseFloat(gbMatch[1]) * 1024;
  if (mbMatch) return parseFloat(mbMatch[1]);
  return undefined;
}

export function isCachedIndicator(name?: string): boolean {
  if (!name) return false;
  const f = name.toLowerCase();
  return f.includes('rd+') || f.includes('tb+') || f.includes('ad+') || 
         f.includes('cached') || f.includes('debrid') ||
         f.includes('⚡') || f.includes('instant');
}

export function getMetadata(filename?: string, name?: string) {
  const fn = filename || name || '';
  return {
    quality: getQualityLabel(fn),
    language: detectLanguage(fn),
    source: detectSource(fn),
    codec: detectCodec(fn),
    hdr: detectHDR(fn),
    ...extractSeedsPeers(name || fn),
    sizeMB: extractSizeMB(name || fn),
    cached: isCachedIndicator(name || fn),
  };
}
