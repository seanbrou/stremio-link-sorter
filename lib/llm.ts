import { ScoredStream, LLMConfig, LLMResult } from './types';

// Rate limit: 15 RPM for free tier, we stay conservative
const MIN_INTERVAL_MS = 4000;

// Build the LLM prompt for stream evaluation
function buildLLMPrompt(streams: ScoredStream[], config: { qualities: string[]; languages: string[] }): string {
  const candidates = streams.map((s, i) => {
    const fn = s.behaviorHints?.filename || s.name || s.title || '';
    const name = s.name || s.title || '';
    return `[${i}] Provider: ${s._providerName} | Score: ${s._deterministicScore}
  Name: ${name}
  File: ${fn}
  InfoHash: ${s.infoHash || 'none'}
  URL: ${s.url || s.externalUrl || 'none'}
  Flags: ${s._flags.join(', ') || 'none'}`;
  }).join('\n\n');

  return `You are a stream quality evaluator for a media streaming app. 
Evaluate these ${streams.length} torrent/stream candidates for a ${config.qualities[0] || '4K'} movie/TV show. 
User wants: quality=${config.qualities.join('>')}, language=${config.languages.join('/')}.

RATE EACH CANDIDATE honestly - mark fake/mislabeled/suspicious streams LOW.

SCORING RULES (score 0-100 per candidate):
- Quality match to user preferences: matching top quality = 90-100, second = 70-89, lower = 40-69, unwanted = 0-39
- FAKE QUALITY: 1080p under 800MB or 4K under 3GB is likely mislabeled → score 10-30
- SOURCE MISLABEL: CAM/TS claiming to be BluRay/WEB-DL → score 0-20, flag "mislabeled_source"
- DEAD TORRENT: 0 seeds → score 0-15, flag "likely_dead"
- LOW SEEDS: <5 seeds → subtract 20-30
- LANGUAGE MISMATCH: KORSUB/VOSTFR/GERDUB/RUSDUB when user wants English → flag "wrong_language", score 10-30
- MULTI-AUDIO that includes user's language → bonus 15-25
- SIZE SANITY: absurdly huge files (>50GB for 1080p, >100GB for 4K) → flag "oversized", subtract 10-20
- HDR/Dolby Vision matching user display → small bonus
- HC (hardcoded subs) in name → minor penalty

Candidates:
${candidates}

Respond with JSON only:
{
  "rankings": [
    {"candidateId": 0, "score": 85, "reason": "Good 4K HEVC with 50+ seeds", "flags": []},
    {"candidateId": 1, "score": 15, "reason": "Likely CAM mislabeled as BluRay", "flags": ["mislabeled_source"]}
  ]
}`;
}

// Call Gemini API for stream evaluation
export async function llmRerank(
  streams: ScoredStream[],
  config: { qualities: string[]; languages: string[] },
  llmConfig: LLMConfig
): Promise<LLMResult | null> {
  if (!llmConfig.enabled || !llmConfig.apiKey) return null;

  try {
    // Import dynamically to avoid build issues if not installed
    const { GoogleGenerativeAI } = await import('@google/generative-ai');
    const genAI = new GoogleGenerativeAI(llmConfig.apiKey);
    const model = genAI.getGenerativeModel({ 
      model: llmConfig.model || 'gemini-2.0-flash-lite',
      generationConfig: { temperature: 0.15, maxOutputTokens: 4096 },
    });

    const prompt = buildLLMPrompt(streams, config);
    const result = await model.generateContent(prompt);
    const text = result.response.text();

    // Extract JSON from response (Gemini sometimes wraps in markdown)
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      console.error('LLM: no JSON found in response:', text.substring(0, 200));
      return null;
    }

    const parsed = JSON.parse(jsonMatch[0]) as LLMResult;
    
    // Validate structure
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

// Select top N + bottom M candidates for LLM evaluation (token efficient)
export function selectLLMCandidates(
  streams: ScoredStream[],
  topN = 25,
  bottomM = 3
): ScoredStream[] {
  if (streams.length <= topN + bottomM) return streams;
  
  const top = streams.slice(0, topN);
  const bottom = streams.slice(-bottomM);
  
  // Combine and sort by original index for consistent candidateIds
  return [...top, ...bottom];
}
