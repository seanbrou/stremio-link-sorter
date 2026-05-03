import { SorterConfig, DEFAULT_CONFIG } from './types';

// Encode config to base64url token for use in Stremio addon URL
export function encodeConfig(config: SorterConfig): string {
  const json = JSON.stringify(config);
  return Buffer.from(json).toString('base64url');
}

// Decode config from token
export function decodeConfig(token: string): SorterConfig | null {
  try {
    const json = Buffer.from(token, 'base64url').toString('utf-8');
    const config = JSON.parse(json) as SorterConfig;
    if (!validateConfig(config)) return null;
    return config;
  } catch {
    return null;
  }
}

// Validate config structure
function validateConfig(config: unknown): config is SorterConfig {
  if (!config || typeof config !== 'object') return false;
  const c = config as SorterConfig;
  if (!c.v || !Array.isArray(c.providers) || !Array.isArray(c.qualities)) return false;
  return true;
}

// Merge partial config with defaults
export function mergeConfig(partial: Partial<SorterConfig>): SorterConfig {
  return {
    ...DEFAULT_CONFIG,
    ...partial,
    providers: partial.providers?.map((p, i) => ({
      ...DEFAULT_CONFIG.providers[i] || { name: `Provider ${i + 1}`, url: '', priority: i + 1 },
      ...p,
    })) || DEFAULT_CONFIG.providers,
    qualities: partial.qualities || DEFAULT_CONFIG.qualities,
    languages: partial.languages || DEFAULT_CONFIG.languages,
    codecs: partial.codecs || DEFAULT_CONFIG.codecs,
    exclude: partial.exclude || DEFAULT_CONFIG.exclude,
    llm: { ...DEFAULT_CONFIG.llm, ...partial.llm },
    debrid: { ...DEFAULT_CONFIG.debrid, ...partial.debrid },
  };
}
