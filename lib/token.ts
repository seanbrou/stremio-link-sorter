import { SorterConfig, DEFAULT_CONFIG } from './types';

export function encodeConfig(config: SorterConfig): string {
  const json = JSON.stringify(config);
  return Buffer.from(json).toString('base64url');
}

export function decodeConfig(token: string): SorterConfig | null {
  try {
    const json = Buffer.from(token, 'base64url').toString('utf-8');
    const config = JSON.parse(json) as SorterConfig;
    if (!validateConfig(config)) return null;
    // Migrate v1 -> v2
    return migrateConfig(config);
  } catch {
    return null;
  }
}

function validateConfig(config: unknown): config is SorterConfig {
  if (!config || typeof config !== 'object') return false;
  const c = config as SorterConfig;
  if (!c.v || !Array.isArray(c.providers) || !Array.isArray(c.qualities)) return false;
  return true;
}

// Migrate v1 configs to v2 (adds new fields)
function migrateConfig(config: SorterConfig): SorterConfig {
  const c = config as any;
  if (c.smartPick === undefined) c.smartPick = false;
  if (c.debrid) {
    if (c.debrid.realDebridApiKey === undefined) c.debrid.realDebridApiKey = '';
    if (c.debrid.torboxApiKey === undefined) c.debrid.torboxApiKey = '';
  }
  return c;
}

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
    smartPick: partial.smartPick ?? DEFAULT_CONFIG.smartPick,
    llm: { ...DEFAULT_CONFIG.llm, ...partial.llm },
    debrid: { ...DEFAULT_CONFIG.debrid, ...partial.debrid },
  };
}
