// Types for StreamSorter

export interface ProviderConfig {
  name: string;
  url: string; // manifest URL
  priority: number; // 1 = highest
}

export type LLMProvider = 'gemini' | 'openrouter' | 'openai' | 'anthropic' | 'opencode-go';

export interface LLMConfig {
  enabled: boolean;
  apiKey: string;
  model: string;
  provider: LLMProvider;
}

export interface DebridConfig {
  prioritizeCached: boolean;
  realDebridApiKey: string;
  torboxApiKey: string;
}

export interface SorterConfig {
  v: number;
  providers: ProviderConfig[];
  qualities: string[];
  languages: string[];
  codecs: string[];
  exclude: string[];
  maxResults: number;
  deduplicate: boolean;
  smartPick: boolean; // LLM selects THE single best stream
  llm: LLMConfig;
  debrid: DebridConfig;
}

export interface StreamObject {
  url?: string;
  externalUrl?: string;
  infoHash?: string;
  name?: string;
  title?: string;
  behaviorHints?: {
    filename?: string;
    [key: string]: unknown;
  };
  subtitles?: unknown[];
  [key: string]: unknown;
}

export interface ScoredStream extends StreamObject {
  _providerName: string;
  _providerPriority: number;
  _deterministicScore: number;
  _llmScore?: number;
  _finalScore: number;
  _flags: string[];
  _cached: boolean;
  _cachedOn: string[];
  _resolvedUrl?: string;
  _resolvedVia?: string;
}

export interface LLMResult {
  rankings: {
    candidateId: number;
    score: number;
    reason: string;
    flags: string[];
  }[];
  bestPick?: {
    candidateId: number;
    explanation: string;
  };
}

// Provider presets — common manifest URLs users use
export const PROVIDER_PRESETS: Record<string, { name: string; description: string; urlPlaceholder: string }> = {
  torrentio: {
    name: 'Torrentio',
    description: 'The most popular Stremio stream add-on. Supports Real-Debrid, AllDebrid, Premiumize.',
    urlPlaceholder: 'https://torrentio.strem.fun/ABCDEFGH/manifest.json',
  },
  torbox: {
    name: 'TorBox',
    description: 'Debrid service with built-in Stremio add-on. Configure at torbox.app/settings first, then paste your personal manifest URL.',
    urlPlaceholder: 'https://stremio.torbox.app/YOUR_KEY/manifest.json',
  },
  debridio: {
    name: 'Debridio',
    description: 'Paid scraper add-on ($9.99/yr). Configure at debridio.com with API key first, then paste your personal manifest URL.',
    urlPlaceholder: 'https://debridio.adobotec.com/YOUR_KEY/manifest.json',
  },
  comet: {
    name: 'Comet',
    description: 'Fast debrid-backed stream add-on.',
    urlPlaceholder: 'https://comet.elfhosted.com/ABCDEFGH/manifest.json',
  },
  mediafusion: {
    name: 'MediaFusion',
    description: 'Multi-source aggregator with Real-Debrid support.',
    urlPlaceholder: 'https://mediafusion.elfhosted.com/ABCDEFGH/manifest.json',
  },
  aiostreams: {
    name: 'AIOStreams',
    description: 'All-in-one stream aggregator add-on.',
    urlPlaceholder: 'https://aiostreams.elfhosted.com/ABCDEFGH/manifest.json',
  },
};

export const DEFAULT_CONFIG: SorterConfig = {
  v: 2,
  providers: [
    { name: 'Torrentio', url: 'https://torrentio.strem.fun/manifest.json', priority: 1 },
    { name: 'TorBox', url: '', priority: 2 },
    { name: 'Debridio', url: '', priority: 3 },
  ],
  qualities: ['4K', '1080p', '720p'],
  languages: ['en'],
  codecs: ['HEVC', 'AV1', 'x264'],
  exclude: ['CAM', 'TS', 'HDCAM'],
  maxResults: 30,
  deduplicate: true,
  smartPick: false,
  llm: {
    enabled: false,
    apiKey: '',
    model: 'gemini-2.0-flash-lite',
    provider: 'gemini',
  },
  debrid: {
    prioritizeCached: true,
    realDebridApiKey: '',
    torboxApiKey: '',
  },
};
