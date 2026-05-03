import { ScoredStream, LLMConfig, LLMResult, DebridConfig } from './types';

// Build the standard LLM prompt for stream evaluation
function buildRerankPrompt(
  streams: ScoredStream[], 
  config: { qualities: string[]; languages: string[]; codecs: string[] },
  smartPick: boolean
): string {
  const candidates = streams.map((s, i) => {
    const fn = s.behaviorHints?.filename || s.name || s.title || '';
    const name = s.name || s.title || '';
    const cacheInfo = s._cachedOn?.length ? ` ⚡CACHED on ${s._cachedOn.join('/')}` : '';
    return `[${i}] Provider: ${s._providerName} | DetScore: ${s._deterministicScore}${cacheInfo}
  Name: ${name}
  File: ${fn}
  InfoHash: ${s.infoHash || 'none'}
  URL: ${s.url || s.externalUrl || 'none'}
  Size: ${extractSizeStr(name)}`;
  }).join('\n\n');

  const smartPickSection = smartPick ? `
SMART PICK INSTRUCTIONS:
After scoring all candidates, you MUST also pick the SINGLE BEST STREAM for the user to watch.
Choose the one that is:
1. Highest quality that matches user preferences
2. Actually playable (has URL or cached on debrid)
3. Correct language
4. Best source (REMUX > BluRay > WEB-DL)
5. Reasonable file size for the quality
6. From a trusted provider

Your bestPick should be the optimal choice — the one stream you'd press play on yourself.` : '';

  return `You are an expert stream quality evaluator for a media streaming app.

Evaluate these ${streams.length} torrent/stream candidates. 
User preferences: quality=${config.qualities.join('>')}, language=${config.languages.join('/')}, codec=${config.codecs.join('>')}.

SCORING RULES (score 0-100 per candidate):
- QUALITY MATCH: top quality = 90-100, 2nd = 70-89, 3rd = 40-69, unwanted = 0-39
- FAKE QUALITY: 1080p <800MB or 4K <3GB is mislabeled → score 10-30, flag "mislabeled_source"
- DEAD TORRENT: 0 seeds → score 0-15, flag "likely_dead"
- LANGUAGE MISMATCH: non-${config.languages.join('/')} audio → flag "wrong_language", score 10-30
- MULTI-AUDIO including user language → +15-25 bonus
- CACHED ON DEBRID → +20 bonus (instant playback)
- HDR/Dolby Vision → small bonus
- OVERSIZED (>50GB for 1080p, >100GB for 4K) → flag "oversized"

Candidates:
${candidates}
${smartPickSection}

Respond with ONLY valid JSON:
{
  "rankings": [
    {"candidateId": 0, "score": 85, "reason": "Good 4K HEVC with 50+ seeds, cached", "flags": []}
  ]${smartPick ? ',\n  "bestPick": {"candidateId": 2, "explanation": "This 4K REMUX is cached on RD, has Dolby Vision, multi-audio, and perfect file size. The best overall pick."}' : ''}
}`;
}

function extractSizeStr(text: string): string {
  const gb = text.match(/(\d+\.?\d*)\s*GB/i);
  const mb = text.match(/(\d+\.?\d*)\s*MB/i);
  if (gb) return `${gb[1]} GB`;
  if (mb) return `${mb[1]} MB`;
  return 'unknown';
}

// Call Gemini API for stream evaluation
export async function llmRerank(
  streams: ScoredStream[],
  config: { qualities: string[]; languages: string[]; codecs: string[] },
  llmConfig: LLMConfig
): Promise<LLMResult | null> {
  if (!llmConfig.enabled || !llmConfig.apiKey) return null;
  if (streams.length === 0) return null;

  try {
    const { GoogleGenerativeAI } = await import('@google/generative-ai');
    const genAI = new GoogleGenerativeAI(llmConfig.apiKey);
    const model = genAI.getGenerativeModel({ 
      model: llmConfig.model || 'gemini-2.0-flash-lite',
      generationConfig: { temperature: 0.15, maxOutputTokens: 8192 },
    });

    const prompt = buildRerankPrompt(streams, config, false);
    const result = await model.generateContent(prompt);
    const text = result.response.text();

    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      console.error('LLM: no JSON found in response:', text.substring(0, 200));
      return null;
    }

    const parsed = JSON.parse(jsonMatch[0]) as LLMResult;
    if (!parsed.rankings || !Array.isArray(parsed.rankings)) {
      console.error('LLM: invalid response structure');
      return null;
    }

    return parsed;
  } catch (e: any) {
    console.error('LLM rerank error:', e?.message || e);
    return null;
  }
}

// Smart Pick: Ask LLM to select THE single best stream
export async function llmSmartPick(
  streams: ScoredStream[],
  config: { qualities: string[]; languages: string[]; codecs: string[] },
  llmConfig: LLMConfig
): Promise<LLMResult | null> {
  if (!llmConfig.enabled || !llmConfig.apiKey) return null;
  if (streams.length === 0) return null;

  try {
    const { GoogleGenerativeAI } = await import('@google/generative-ai');
    const genAI = new GoogleGenerativeAI(llmConfig.apiKey);
    const model = genAI.getGenerativeModel({ 
      model: llmConfig.model || 'gemini-2.0-flash-lite',
      generationConfig: { temperature: 0.2, maxOutputTokens: 8192 },
    });

    const prompt = buildRerankPrompt(streams, config, true);
    const result = await model.generateContent(prompt);
    const text = result.response.text();

    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      console.error('SmartPick: no JSON found:', text.substring(0, 200));
      return null;
    }

    const parsed = JSON.parse(jsonMatch[0]) as LLMResult;
    if (!parsed.rankings || !Array.isArray(parsed.rankings)) {
      console.error('SmartPick: invalid response structure');
      return null;
    }

    return parsed;
  } catch (e: any) {
    console.error('SmartPick error:', e?.message || e);
    return null;
  }
}

// Select top N + bottom M candidates for LLM evaluation (token efficient)
export function selectLLMCandidates(
  streams: ScoredStream[],
  topN = 25,
  bottomM = 3
): ScoredStream[] {
  if (streams.length <= topN + bottomM) return streams;
  
  const top = streams.slice(0, topN);
  const bottom = streams.slice(-bottomM);
  return [...top, ...bottom];
}
