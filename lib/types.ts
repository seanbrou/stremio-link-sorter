// Types for StreamSorter

export interface ProviderConfig {
  name: string;
  url: string; // manifest URL
  priority: number; // 1 = highest
}

export interface LLMConfig {
  enabled: boolean;
  apiKey: string;
  model: string;
}

export interface DebridConfig {
  prioritizeCached: boolean;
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
}

export interface LLMResult {
  rankings: {
    candidateId: number;
    score: number;
    reason: string;
    flags: string[];
  }[];
}

export const DEFAULT_CONFIG: SorterConfig = {
  v: 1,
  providers: [
    { name: 'Torrentio', url: '', priority: 1 },
    { name: 'TorBox', url: '', priority: 2 },
    { name: 'Debridio', url: '', priority: 3 },
  ],
  qualities: ['4K', '1080p', '720p'],
  languages: ['en'],
  codecs: ['HEVC', 'AV1', 'x264'],
  exclude: ['CAM', 'TS', 'HDCAM'],
  maxResults: 30,
  deduplicate: true,
  llm: {
    enabled: false,
    apiKey: '',
    model: 'gemini-2.0-flash-lite',
  },
  debrid: {
    prioritizeCached: true,
  },
};
