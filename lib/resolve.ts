// Stream resolution: convert infoHashes to direct playable URLs via debrid services
// Real-Debrid: magnet → add → select files → unrestrict → direct HTTPS link
// TorBox: check cache → create torrent → wait → request download link

import { ScoredStream, DebridConfig } from './types';

export interface ResolutionResult {
  url: string;
  filename?: string;
  service: 'RD' | 'TorBox';
  expiresAt?: number;
}

// ===== REAL-DEBRID RESOLUTION =====

async function rdApi(apiKey: string, path: string, options?: RequestInit) {
  const res = await fetch(`https://api.real-debrid.com/rest/1.0${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      ...options?.headers,
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`RD API ${path}: ${res.status} ${text.substring(0, 100)}`);
  }
  return res.json();
}

async function resolveRealDebrid(
  infoHash: string,
  apiKey: string
): Promise<ResolutionResult | null> {
  try {
    const magnet = `magnet:?xt=urn:btih:${infoHash.toLowerCase()}`;

    // Step 1: Check instant availability first (faster)
    const cache = await rdApi(apiKey, `/torrents/instantAvailability/${infoHash.toLowerCase()}`);
    const rdData = cache?.[infoHash.toLowerCase()]?.rd;
    
    let links: string[];
    
    if (rdData && Array.isArray(rdData) && rdData.length > 0) {
      // It's cached! Get the largest file.
      const sorted = rdData.sort((a: any, b: any) => (b.filesize || 0) - (a.filesize || 0));
      const fileId = sorted[0];
      
      // Add magnet to get links
      const form = new URLSearchParams();
      form.append('magnet', magnet);
      const added = await rdApi(apiKey, '/torrents/addMagnet', {
        method: 'POST',
        body: form,
      });
      
      // Select the largest file
      const selForm = new URLSearchParams();
      selForm.append('files', fileId ? String(Object.keys(rdData).indexOf(fileId) || 0) : 'all');
      await rdApi(apiKey, `/torrents/selectFiles/${added.id}`, {
        method: 'POST',
        body: selForm,
      }).catch(() => {}); // Ignore select errors
      
      // Get torrent info for links
      const info = await rdApi(apiKey, `/torrents/info/${added.id}`);
      links = info.links || [];
      if (links.length === 0) return null;
    } else {
      // Not cached — try adding magnet and selecting
      const form = new URLSearchParams();
      form.append('magnet', magnet);
      const added = await rdApi(apiKey, '/torrents/addMagnet', {
        method: 'POST',
        body: form,
      });
      
      // Select all files
      const selForm = new URLSearchParams();
      selForm.append('files', 'all');
      await rdApi(apiKey, `/torrents/selectFiles/${added.id}`, {
        method: 'POST',
        body: selForm,
      });
      
      // Get torrent info
      const info = await rdApi(apiKey, `/torrents/info/${added.id}`);
      links = info.links || [];
      if (links.length === 0) return null;
    }

    // Unrestrict the first link
    const linkForm = new URLSearchParams();
    linkForm.append('link', links[0]);
    const unrestricted = await rdApi(apiKey, '/unrestrict/link', {
      method: 'POST',
      body: linkForm,
    });
    
    return {
      url: unrestricted.download,
      filename: unrestricted.filename,
      service: 'RD',
    };
  } catch (e: any) {
    console.error(`RD resolve ${infoHash}: ${e?.message}`);
    return null;
  }
}

// ===== TORBOX RESOLUTION =====

async function tbApi(apiKey: string, path: string, options?: RequestInit) {
  const res = await fetch(`https://api.torbox.app/v1/api${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      ...options?.headers,
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`TorBox API ${path}: ${res.status} ${text.substring(0, 100)}`);
  }
  return res.json();
}

async function resolveTorbox(
  infoHash: string,
  apiKey: string
): Promise<ResolutionResult | null> {
  try {
    const hash = infoHash.toLowerCase();
    
    // First check if it's cached
    const cacheRes = await tbApi(apiKey, `/torrents/checkcached?hash=${hash}&format=object`);
    const cacheData = cacheRes?.data?.[hash];
    
    if (!cacheData || Object.keys(cacheData).length === 0) {
      // Not cached — try creating the torrent anyway
      // TorBox might have it in their index
      const magnet = `magnet:?xt=urn:btih:${hash}`;
      const form = new URLSearchParams();
      form.append('magnet', magnet);
      form.append('seed', '1'); // Try to download if not cached
      
      const created = await tbApi(apiKey, '/torrents/createtorrent', {
        method: 'POST',
        body: form,
      });
      
      // Wait a moment for processing
      await new Promise(resolve => setTimeout(resolve, 2000));
      
      const torrentId = created?.data?.torrent_id || created?.data?.id;
      if (!torrentId) return null;
      
      const dlRes = await tbApi(apiKey, `/torrents/requestdl?token=${apiKey}&torrent_id=${torrentId}`);
      const dlUrl = dlRes?.data;
      
      if (typeof dlUrl === 'string' && dlUrl.startsWith('http')) {
        return { url: dlUrl, service: 'TorBox' };
      }
      return null;
    }

    // It's cached — get the largest file
    const files = Array.isArray(cacheData) ? cacheData : cacheData.files || [];
    if (files.length === 0) return null;
    
    const sorted = files.sort((a: any, b: any) => (b.size || 0) - (a.size || 0));
    const bestFile = sorted[0];
    const fileId = bestFile?.id || bestFile?.file_id;

    // Create the torrent in TorBox (marks it for download)
    const magnet = `magnet:?xt=urn:btih:${hash}`;
    const form = new URLSearchParams();
    form.append('magnet', magnet);
    
    const created = await tbApi(apiKey, '/torrents/createtorrent', {
      method: 'POST',
      body: form,
    });
    
    const torrentId = created?.data?.torrent_id || created?.data?.id;
    if (!torrentId) return null;
    
    // Request download link
    const dlUrl = `https://api.torbox.app/v1/api/torrents/requestdl?token=${apiKey}&torrent_id=${torrentId}${fileId ? `&file_id=${fileId}` : ''}`;
    const dlResult = await fetch(dlUrl, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(10000),
    });
    const dlData = await dlResult.json();
    const resolvedDl = dlData?.data;
    
    if (typeof resolvedDl === 'string' && resolvedDl.startsWith('http')) {
      return { url: resolvedDl, service: 'TorBox' };
    }
    
    return null;
  } catch (e: any) {
    console.error(`TorBox resolve ${infoHash}: ${e?.message}`);
    return null;
  }
}

// ===== BATCH RESOLUTION =====
// Resolve the top N cached streams to direct playable URLs
// Returns a map of infoHash → resolved URL

export async function resolveTopStreams(
  streams: ScoredStream[],
  config: DebridConfig,
  maxPerService = 3
): Promise<Map<string, ResolutionResult>> {
  const resolved = new Map<string, ResolutionResult>();
  
  // Sort by score, only consider streams with infoHashes that are cached
  const cached = streams
    .filter(s => s.infoHash && s._cached)
    .sort((a, b) => b._finalScore - a._finalScore);
  
  // Separate by which service they're cached on
  const rdStreams: ScoredStream[] = [];
  const tbStreams: ScoredStream[] = [];
  
  for (const s of cached) {
    if (s._cachedOn.includes('RD') && config.realDebridApiKey) {
      rdStreams.push(s);
    }
    if (s._cachedOn.includes('TorBox') && config.torboxApiKey) {
      tbStreams.push(s);
    }
    // If not cached on either but has hash and debrid keys, try anyway
    if (s._cachedOn.length === 0) {
      if (config.realDebridApiKey) rdStreams.push(s);
      if (config.torboxApiKey) tbStreams.push(s);
    }
  }
  
  // Resolve top-N for Real-Debrid
  const rdToResolve = rdStreams.slice(0, maxPerService);
  const rdPromises = rdToResolve.map(async (s) => {
    if (!s.infoHash) return;
    const result = await resolveRealDebrid(s.infoHash, config.realDebridApiKey);
    if (result) {
      resolved.set(s.infoHash!.toLowerCase(), result);
      s._resolvedUrl = result.url;
      s._resolvedVia = result.service;
    }
  });
  
  // Resolve top-N for TorBox
  const tbToResolve = tbStreams.slice(0, maxPerService);
  const tbPromises = tbToResolve.map(async (s) => {
    if (!s.infoHash) return;
    const result = await resolveTorbox(s.infoHash, config.torboxApiKey);
    if (result) {
      resolved.set(s.infoHash!.toLowerCase(), result);
      // Only set if not already resolved by RD
      if (!s._resolvedUrl) {
        s._resolvedUrl = result.url;
        s._resolvedVia = result.service;
      }
    }
  });
  
  await Promise.allSettled([...rdPromises, ...tbPromises]);
  
  // Boost scores for resolved streams
  for (const s of streams) {
    if (s._resolvedUrl) {
      s._finalScore += 200;
      if (!s._flags.includes('resolved_link')) {
        s._flags.push(`resolved:${s._resolvedVia}`);
      }
    }
  }
  
  return resolved;
}

// ===== TORBOX DIRECT SEARCH =====
// Search TorBox's index directly (bypasses Stremio add-on) 
// This gives USENET results and TorBox-only cached torrents

export interface TorboxSearchResult {
  hash: string;
  name: string;
  size: number;
  seeds: number;
  peers: number;
  cached: boolean;
}

export async function searchTorboxDirect(
  apiKey: string,
  query: string,
  type: 'movie' | 'series' = 'movie'
): Promise<TorboxSearchResult[]> {
  try {
    // TorBox search endpoint
    const res = await fetch(
      `https://api.torbox.app/v1/api/torrents/search?query=${encodeURIComponent(query)}`,
      {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(10000),
      }
    );
    
    if (!res.ok) {
      console.error(`TorBox search failed: ${res.status}`);
      return [];
    }
    
    const data = await res.json();
    const results = data?.data || [];
    
    return results.map((r: any) => ({
      hash: r.hash || r.info_hash,
      name: r.name || r.title || r.filename,
      size: r.size || 0,
      seeds: r.seeds || r.seeders || 0,
      peers: r.peers || r.leechers || 0,
      cached: r.cached || false,
    }));
  } catch (e: any) {
    console.error(`TorBox search error: ${e?.message}`);
    return [];
  }
}
