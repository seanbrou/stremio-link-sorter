// Real-Debrid and TorBox cache checking
// Uses batch APIs to check which torrents are instantly available

export interface DebridAccounts {
  realDebrid?: { apiKey: string };
  torbox?: { apiKey: string };
}

export interface CacheResult {
  cachedHashes: Set<string>;
  provider: string;
  error?: string;
}

// Check Real-Debrid instant availability for a list of infoHashes
// RD batch API: GET /rest/1.0/torrents/instantAvailability/{hash1}/{hash2}/...
// Returns: { "hash": { "rd": [ { filename, filesize } ] } }
// Empty hash object = not cached. Populated = cached.
export async function checkRealDebridCache(
  apiKey: string,
  infoHashes: string[]
): Promise<CacheResult> {
  const cached = new Set<string>();
  if (!infoHashes.length) return { cachedHashes: cached, provider: 'RD' };

  try {
    // Batch up to 100 hashes per call
    const batches: string[][] = [];
    for (let i = 0; i < infoHashes.length; i += 100) {
      batches.push(infoHashes.slice(i, i + 100));
    }

    for (const batch of batches) {
      const hashPath = batch.map(h => h.toLowerCase()).join('/');
      const res = await fetch(
        `https://api.real-debrid.com/rest/1.0/torrents/instantAvailability/${hashPath}`,
        {
          headers: { Authorization: `Bearer ${apiKey}` },
          signal: AbortSignal.timeout(8000),
        }
      );

      if (!res.ok) {
        console.error(`RD cache check failed: ${res.status}`);
        continue;
      }

      const data = await res.json();
      for (const [hash, info] of Object.entries(data)) {
        // If the hash has any entries (rd key with array), it's cached
        const rdData = (info as any)?.rd;
        if (rdData && Array.isArray(rdData) && rdData.length > 0) {
          cached.add(hash.toLowerCase());
        }
      }
    }

    return { cachedHashes: cached, provider: 'RD' };
  } catch (e: any) {
    return { cachedHashes: cached, provider: 'RD', error: e?.message };
  }
}

// Check TorBox cache for a list of infoHashes
// TorBox API: GET /v1/api/torrents/checkcached?hash=hash1,hash2,...&format=list
// Returns: { data: { cached: ["hash1", "hash2"] } }
export async function checkTorboxCache(
  apiKey: string,
  infoHashes: string[]
): Promise<CacheResult> {
  const cached = new Set<string>();
  if (!infoHashes.length) return { cachedHashes: cached, provider: 'TorBox' };

  try {
    // Batch up to 50 hashes per call
    const batches: string[][] = [];
    for (let i = 0; i < infoHashes.length; i += 50) {
      batches.push(infoHashes.slice(i, i + 50));
    }

    for (const batch of batches) {
      const hashList = batch.map(h => h.toLowerCase()).join(',');
      const res = await fetch(
        `https://api.torbox.app/v1/api/torrents/checkcached?hash=${hashList}&format=list`,
        {
          headers: { Authorization: `Bearer ${apiKey}` },
          signal: AbortSignal.timeout(8000),
        }
      );

      if (!res.ok) {
        console.error(`TorBox cache check failed: ${res.status}`);
        continue;
      }

      const data = await res.json();
      const cachedList = data?.data?.cached || [];
      if (Array.isArray(cachedList)) {
        for (const h of cachedList) {
          cached.add((h as string).toLowerCase());
        }
      }
    }

    return { cachedHashes: cached, provider: 'TorBox' };
  } catch (e: any) {
    return { cachedHashes: cached, provider: 'TorBox', error: e?.message };
  }
}

// Combined cache check across all configured debrid services
export async function checkAllDebridCache(
  accounts: DebridAccounts,
  infoHashes: string[]
): Promise<Map<string, Set<string>>> {
  const results = new Map<string, Set<string>>();
  const uniqueHashes = [...new Set(infoHashes.map(h => h.toLowerCase()))];

  const checks: Promise<void>[] = [];

  if (accounts.realDebrid?.apiKey) {
    checks.push(
      checkRealDebridCache(accounts.realDebrid.apiKey, uniqueHashes).then(r => {
        results.set('RD', r.cachedHashes);
      })
    );
  }

  if (accounts.torbox?.apiKey) {
    checks.push(
      checkTorboxCache(accounts.torbox.apiKey, uniqueHashes).then(r => {
        results.set('TorBox', r.cachedHashes);
      })
    );
  }

  await Promise.allSettled(checks);
  return results;
}

// Check if a specific hash is cached on any configured debrid service
export function isCachedOnAny(
  infoHash: string | undefined,
  cacheResults: Map<string, Set<string>>
): { cached: boolean; services: string[] } {
  if (!infoHash) return { cached: false, services: [] };
  
  const hash = infoHash.toLowerCase();
  const services: string[] = [];

  for (const [provider, cachedHashes] of cacheResults) {
    if (cachedHashes.has(hash)) {
      services.push(provider);
    }
  }

  return { cached: services.length > 0, services };
}
