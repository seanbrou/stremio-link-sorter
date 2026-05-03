// Multi-LLM stream evaluation: Gemini, OpenRouter, OpenAI, Anthropic
// Unified interface — one function per action, provider-agnostic

import { ScoredStream, LLMConfig, LLMResult, LLMProvider } from './types';

interface LLMResponse {
  generateContent(prompt: string, systemPrompt?: string): Promise<string>;
}

// ===== GEMINI =====

async function geminiGenerate(modelName: string, apiKey: string, prompt: string): Promise<string> {
  const { GoogleGenerativeAI } = await import('@google/generative-ai');
  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({
    model: modelName,
    generationConfig: { temperature: 0.15, maxOutputTokens: 8192 },
  });
  const result = await model.generateContent(prompt);
  return result.response.text();
}

// ===== OPENROUTER =====

async function openrouterGenerate(modelName: string, apiKey: string, prompt: string): Promise<string> {
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: modelName,
      messages: [
        { role: 'system', content: 'You are an expert stream quality evaluator. Respond with ONLY valid JSON, no markdown.' },
        { role: 'user', content: prompt },
      ],
      temperature: 0.15,
      max_tokens: 8192,
    }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`OpenRouter: ${res.status} ${text.substring(0, 200)}`);
  }
  const data = await res.json();
  return data.choices?.[0]?.message?.content || '';
}

// ===== OPENAI =====

async function openaiGenerate(modelName: string, apiKey: string, prompt: string): Promise<string> {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: modelName,
      messages: [
        { role: 'system', content: 'You are an expert stream quality evaluator. Respond with ONLY valid JSON, no markdown.' },
        { role: 'user', content: prompt },
      ],
      temperature: 0.15,
      max_tokens: 8192,
    }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`OpenAI: ${res.status} ${text.substring(0, 200)}`);
  }
  const data = await res.json();
  return data.choices?.[0]?.message?.content || '';
}

// ===== ANTHROPIC =====

async function anthropicGenerate(modelName: string, apiKey: string, prompt: string): Promise<string> {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: modelName,
      max_tokens: 8192,
      system: 'You are an expert stream quality evaluator. Respond with ONLY valid JSON, no markdown.',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.15,
    }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Anthropic: ${res.status} ${text.substring(0, 200)}`);
  }
  const data = await res.json();
  return data.content?.[0]?.text || '';
}

// ===== OPENCODE GO (OpenAI-compatible) =====

async function opencodeGoGenerate(modelName: string, apiKey: string, prompt: string): Promise<string> {
  const baseUrl = process.env.OPENCODE_GO_BASE_URL || 'https://opencode.ai/zen/go/v1';
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: modelName,
      messages: [
        { role: 'system', content: 'You are an expert stream quality evaluator. Respond with ONLY valid JSON, no markdown.' },
        { role: 'user', content: prompt },
      ],
      temperature: 0.15,
      max_tokens: 8192,
    }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`OpenCode Go: ${res.status} ${text.substring(0, 200)}`);
  }
  const data = await res.json();
  return data.choices?.[0]?.message?.content || '';
}

// ===== UNIFIED CALL =====

const PROVIDER_HANDLERS: Record<LLMProvider, (model: string, key: string, prompt: string) => Promise<string>> = {
  gemini: geminiGenerate,
  openrouter: openrouterGenerate,
  openai: openaiGenerate,
  anthropic: anthropicGenerate,
  'opencode-go': opencodeGoGenerate,
};

const DEFAULT_MODELS: Record<LLMProvider, string> = {
  gemini: 'gemini-2.0-flash-lite',
  openrouter: 'google/gemini-2.0-flash-lite',
  openai: 'gpt-4o-mini',
  anthropic: 'claude-3-haiku-20240307',
  'opencode-go': 'qwen3.6-plus',
};

// ===== PROMPT BUILDING =====

function extractSizeStr(text: string): string {
  const gb = text.match(/(\d+\.?\d*)\s*GB/i);
  const mb = text.match(/(\d+\.?\d*)\s*MB/i);
  if (gb) return `${gb[1]} GB`;
  if (mb) return `${mb[1]} MB`;
  return 'unknown';
}

function buildRerankPrompt(
  streams: ScoredStream[],
  config: { qualities: string[]; languages: string[]; codecs: string[] },
  smartPick: boolean
): string {
  const candidates = streams.map((s, i) => {
    const fn = s.behaviorHints?.filename || s.name || s.title || '';
    const name = s.name || s.title || '';
    const cacheInfo = s._cachedOn?.length ? ` ⚡CACHED on ${s._cachedOn.join('/')}` : '';
    const resolved = s._resolvedUrl ? ` ✅RESOLVED via ${s._resolvedVia}` : '';
    return `[${i}] Provider: ${s._providerName} | DetScore: ${s._deterministicScore}${cacheInfo}${resolved}
  Name: ${name}
  File: ${fn}
  InfoHash: ${s.infoHash || 'none'}
  DirectURL: ${s._resolvedUrl ? 'YES' : 'none'}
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
7. Prefer streams with resolved direct URLs (instant playback)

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
- RESOLVED DIRECT URL → +30 bonus (guaranteed playable immediately)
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

async function callLLM(prompt: string, llmConfig: LLMConfig): Promise<string> {
  const model = llmConfig.model || DEFAULT_MODELS[llmConfig.provider] || 'gemini-2.0-flash-lite';
  const handler = PROVIDER_HANDLERS[llmConfig.provider];
  if (!handler) throw new Error(`Unknown LLM provider: ${llmConfig.provider}`);
  
  // Auto-load API key from env for opencode-go
  let apiKey = llmConfig.apiKey;
  if (llmConfig.provider === 'opencode-go' && !apiKey) {
    apiKey = process.env.OPENCODE_GO_API_KEY || '';
  }
  
  return handler(model, apiKey, prompt);
}

function parseResponse(text: string): LLMResult | null {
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
}

// ===== PUBLIC API =====

export async function llmRerank(
  streams: ScoredStream[],
  config: { qualities: string[]; languages: string[]; codecs: string[] },
  llmConfig: LLMConfig
): Promise<LLMResult | null> {
  if (!llmConfig.enabled || !llmConfig.apiKey) return null;
  if (streams.length === 0) return null;

  try {
    const prompt = buildRerankPrompt(streams, config, false);
    const text = await callLLM(prompt, llmConfig);
    return parseResponse(text);
  } catch (e: any) {
    console.error('LLM rerank error:', e?.message || e);
    return null;
  }
}

export async function llmSmartPick(
  streams: ScoredStream[],
  config: { qualities: string[]; languages: string[]; codecs: string[] },
  llmConfig: LLMConfig
): Promise<LLMResult | null> {
  if (!llmConfig.enabled || !llmConfig.apiKey) return null;
  if (streams.length === 0) return null;

  try {
    const prompt = buildRerankPrompt(streams, config, true);
    const text = await callLLM(prompt, llmConfig);
    return parseResponse(text);
  } catch (e: any) {
    console.error('SmartPick error:', e?.message || e);
    return null;
  }
}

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
