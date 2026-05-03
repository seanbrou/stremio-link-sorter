import { StreamObject } from './types';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

// Browser-mimicking User-Agent to avoid VPS/datacenter blocks
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

// Derive stream endpoint from manifest URL
export function getStreamUrl(manifestUrl: string, type: string, id: string): string {
  const base = manifestUrl.replace(/\/manifest\.json$/, '').replace(/\/$/, '');
  return `${base}/stream/${type}/${id}.json`;
}

// Fetch streams from a single provider
export async function fetchProviderStreams(
  manifestUrl: string,
  type: string,
  id: string,
  timeoutMs = 8000
): Promise<StreamObject[]> {
  if (!manifestUrl) return [];
  
  try {
    const url = getStreamUrl(manifestUrl, type, id);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    
    const res = await fetch(url, {
      headers: { 
        Accept: 'application/json',
        'User-Agent': BROWSER_UA,
      },
      signal: controller.signal,
    });
    clearTimeout(timeout);
    
    if (!res.ok) return [];
    const data = await res.json();
    return (data.streams || []).map((s: StreamObject) => ({ ...s }));
  } catch {
    return [];
  }
}

// Fetch streams from all configured providers in parallel
export async function fetchAllStreams(
  manifestUrls: { name: string; url: string; priority: number }[],
  type: string,
  id: string
): Promise<{ streams: StreamObject[]; provider: string; priority: number }[]> {
  const results = await Promise.allSettled(
    manifestUrls.map(async (p) => {
      const streams = await fetchProviderStreams(p.url, type, id);
      return { streams, provider: p.name, priority: p.priority };
    })
  );
  
  return results
    .filter((r): r is PromiseFulfilledResult<{ streams: StreamObject[]; provider: string; priority: number }> => 
      r.status === 'fulfilled')
    .map(r => r.value)
    .filter(r => r.streams.length > 0);
}

export { CORS_HEADERS };
