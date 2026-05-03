'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { 
  Zap, Sparkles, Trash2, Copy, Link, QrCode, 
  ArrowUp, ArrowDown, Settings, Check, Globe, Monitor,
  Database, Key, Brain, Shield, Star, Clock, Plus
} from 'lucide-react';
import { SorterConfig, DEFAULT_CONFIG, ProviderConfig, PROVIDER_PRESETS } from '@/lib/types';
import { encodeConfig, mergeConfig } from '@/lib/token';

const DRAFT_KEY = 'streamsorter-config-v2';

export default function ConfigureForm() {
  const [config, setConfig] = useState<SorterConfig>(DEFAULT_CONFIG);
  const [saved, setSaved] = useState(false);
  const [installUrl, setInstallUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showApiKeys, setShowApiKeys] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const draft = JSON.parse(raw);
        setConfig(mergeConfig(draft));
      }
    } catch {}
  }, []);

  useEffect(() => {
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(config)); } catch {}
  }, [config]);

  // Provider management
  const updateProvider = useCallback((index: number, updates: Partial<ProviderConfig>) => {
    setConfig(prev => ({
      ...prev,
      providers: prev.providers.map((p, i) => i === index ? { ...p, ...updates } : p),
    }));
    setSaved(false);
  }, []);

  const moveProvider = useCallback((index: number, direction: -1 | 1) => {
    setConfig(prev => {
      const providers = [...prev.providers];
      const target = index + direction;
      if (target < 0 || target >= providers.length) return prev;
      [providers[index], providers[target]] = [providers[target], providers[index]];
      return { ...prev, providers: providers.map((p, i) => ({ ...p, priority: i + 1 })) };
    });
    setSaved(false);
  }, []);

  const addProvider = useCallback(() => {
    setConfig(prev => ({
      ...prev,
      providers: [...prev.providers, { name: '', url: '', priority: prev.providers.length + 1 }],
    }));
    setSaved(false);
  }, []);

  const removeProvider = useCallback((index: number) => {
    setConfig(prev => ({
      ...prev,
      providers: prev.providers.filter((_, i) => i !== index).map((p, i) => ({ ...p, priority: i + 1 })),
    }));
    setSaved(false);
  }, []);

  // Apply preset to a provider slot
  const applyPreset = useCallback((index: number, presetKey: string) => {
    const preset = PROVIDER_PRESETS[presetKey];
    if (!preset) return;
    updateProvider(index, { name: preset.name, url: '' });
  }, [updateProvider]);

  // Toggles
  const toggleQuality = useCallback((q: string) => {
    setConfig(prev => ({
      ...prev,
      qualities: prev.qualities.includes(q) 
        ? prev.qualities.filter(x => x !== q) 
        : [...prev.qualities, q],
    }));
    setSaved(false);
  }, []);

  const toggleLanguage = useCallback((l: string) => {
    setConfig(prev => ({
      ...prev,
      languages: prev.languages.includes(l) 
        ? prev.languages.filter(x => x !== l) 
        : [...prev.languages, l],
    }));
    setSaved(false);
  }, []);

  const toggleExclude = useCallback((e: string) => {
    setConfig(prev => ({
      ...prev,
      exclude: prev.exclude.includes(e) 
        ? prev.exclude.filter(x => x !== e) 
        : [...prev.exclude, e],
    }));
    setSaved(false);
  }, []);

  // URL generation
  const generateUrl = useCallback(() => {
    const token = encodeConfig(config);
    const baseUrl = typeof window !== 'undefined' ? window.location.origin : '';
    const url = `${baseUrl}/api/stremio/${token}/manifest.json`;
    setInstallUrl(url);
    setSaved(true);
  }, [config]);

  const copyToClipboard = useCallback(() => {
    navigator.clipboard.writeText(installUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }, [installUrl]);

  const openInStremio = useCallback(() => {
    window.open(`https://web.strem.io/#/addons?addon=${encodeURIComponent(installUrl)}`, '_blank');
  }, [installUrl]);

  const stremioProtocol = useCallback(() => {
    window.location.href = `stremio://${installUrl.replace(/^https?:\/\//, '')}`;
  }, [installUrl]);

  const hasLLM = config.llm.enabled && config.llm.apiKey;
  const hasDebrid = config.debrid.realDebridApiKey || config.debrid.torboxApiKey;
  const activeProviders = config.providers.filter(p => p.url);

  return (
    <div className="min-h-screen bg-background text-white">
      <div className="max-w-3xl mx-auto px-4 py-12">
        {/* Header */}
        <div className="text-center mb-12">
          <div className="inline-flex items-center gap-3 mb-4">
            <Zap className="w-10 h-10 text-accent" />
            <h1 className="text-4xl font-bold bg-gradient-to-r from-accent to-purple-300 bg-clip-text text-transparent">
              StreamSorter
            </h1>
          </div>
          <p className="text-muted text-lg max-w-xl mx-auto">
            The intelligent Stremio stream sorter. Merges Torrentio, TorBox, Debridio 
            into one ranked list — with real debrid cache verification and optional AI-powered best stream selection.
          </p>
          <div className="flex justify-center gap-3 mt-4">
            {hasLLM && <span className="px-3 py-1 bg-accent/20 border border-accent/30 rounded-full text-xs text-accent flex items-center gap-1"><Brain className="w-3 h-3" /> AI Active</span>}
            {hasDebrid && <span className="px-3 py-1 bg-green-500/20 border border-green-500/30 rounded-full text-xs text-green-400 flex items-center gap-1"><Database className="w-3 h-3" /> Cache Check</span>}
            {config.smartPick && <span className="px-3 py-1 bg-yellow-500/20 border border-yellow-500/30 rounded-full text-xs text-yellow-400 flex items-center gap-1"><Star className="w-3 h-3" /> Smart Pick</span>}
          </div>
        </div>

        <div className="space-y-6">
          {/* Stream Providers */}
          <section className="bg-surface rounded-xl p-6">
            <h2 className="text-xl font-semibold mb-1 flex items-center gap-2">
              <Settings className="w-5 h-5 text-accent" /> Stream Providers
            </h2>
            <p className="text-muted text-sm mb-4">
              Add your Stremio stream add-on manifest URLs. Reorder by priority — #1 is preferred when all else is equal.
            </p>
            
            <div className="space-y-3">
              {config.providers.map((provider, i) => (
                <div key={i} className="flex items-center gap-3 bg-background rounded-lg p-3 border border-white/5 group">
                  <div className="flex flex-col gap-0.5">
                    <button onClick={() => moveProvider(i, -1)} disabled={i === 0} 
                      className="text-muted hover:text-white disabled:opacity-30" title="Move up">
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <button onClick={() => moveProvider(i, 1)} disabled={i === config.providers.length - 1}
                      className="text-muted hover:text-white disabled:opacity-30" title="Move down">
                      <ArrowDown className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex-shrink-0 w-8 h-8 rounded-full bg-accent/20 flex items-center justify-center text-sm font-bold text-accent">
                    {i + 1}
                  </div>
                  <div className="flex-1 space-y-2">
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={provider.name}
                        onChange={e => updateProvider(i, { name: e.target.value })}
                        placeholder="Provider name"
                        className="w-32 bg-transparent border border-white/10 rounded px-3 py-2 text-sm focus:border-accent outline-none"
                      />
                      <input
                        type="text"
                        value={provider.url}
                        onChange={e => updateProvider(i, { url: e.target.value })}
                        placeholder="https://...manifest.json"
                        className="flex-1 bg-transparent border border-white/10 rounded px-3 py-2 text-sm font-mono focus:border-accent outline-none"
                      />
                    </div>
                    {/* Preset buttons */}
                    <div className="flex gap-1 flex-wrap">
                      {Object.entries(PROVIDER_PRESETS).map(([key, preset]) => (
                        <button key={key} onClick={() => updateProvider(i, { name: preset.name, url: '' })}
                          className={`px-2 py-0.5 rounded text-xs transition-colors ${
                            provider.name === preset.name 
                              ? 'bg-accent/30 text-accent' 
                              : 'bg-surface hover:bg-surface-hover text-muted'
                          }`}>
                          {preset.name}
                        </button>
                      ))}
                    </div>
                  </div>
                  <button onClick={() => removeProvider(i)}
                    disabled={config.providers.length <= 1}
                    className="p-2 text-muted hover:text-red-400 disabled:opacity-20 transition-colors"
                    title="Remove provider">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
              <button onClick={addProvider}
                className="w-full py-2 border border-dashed border-white/10 rounded-lg text-sm text-muted hover:text-white hover:border-white/20 transition-colors flex items-center justify-center gap-2">
                <Plus className="w-4 h-4" /> Add Provider
              </button>
            </div>
          </section>

          {/* Quality & Language */}
          <section className="bg-surface rounded-xl p-6">
            <h2 className="text-xl font-semibold mb-1 flex items-center gap-2">
              <Monitor className="w-5 h-5 text-accent" /> Quality & Language
            </h2>
            <p className="text-muted text-sm mb-4">Select your preferred qualities and languages. Higher priority = higher score.</p>
            
            <div className="space-y-4">
              <div>
                <label className="text-sm text-muted block mb-2">Preferred Qualities</label>
                <div className="flex flex-wrap gap-2">
                  {['4K', '1080p', '720p', '480p'].map(q => (
                    <button key={q} onClick={() => toggleQuality(q)}
                      className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                        config.qualities.includes(q) 
                          ? 'bg-accent text-white' 
                          : 'bg-background border border-white/10 text-muted hover:border-accent/50'
                      }`}>
                      {q}
                    </button>
                  ))}
                </div>
                {config.qualities.length > 0 && (
                  <p className="text-xs text-muted mt-2">Priority: {config.qualities.join(' > ')}</p>
                )}
              </div>

              <div>
                <label className="text-sm text-muted block mb-2">Preferred Languages</label>
                <div className="flex flex-wrap gap-2">
                  {[
                    { code: 'en', label: 'English' }, { code: 'es', label: 'Spanish' },
                    { code: 'fr', label: 'French' }, { code: 'de', label: 'German' },
                    { code: 'it', label: 'Italian' }, { code: 'pt', label: 'Portuguese' },
                    { code: 'ja', label: 'Japanese' }, { code: 'ko', label: 'Korean' },
                    { code: 'zh', label: 'Chinese' }, { code: 'ru', label: 'Russian' },
                    { code: 'hi', label: 'Hindi' }, { code: 'multi', label: 'Multi-Audio' },
                  ].map(l => (
                    <button key={l.code} onClick={() => toggleLanguage(l.code)}
                      className={`px-3 py-1.5 rounded-lg text-sm transition-all ${
                        config.languages.includes(l.code) 
                          ? 'bg-accent text-white' 
                          : 'bg-background border border-white/10 text-muted hover:border-accent/50'
                      }`}>
                      {l.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-sm text-muted block mb-2">Exclude Sources</label>
                <div className="flex flex-wrap gap-2">
                  {['CAM', 'TS', 'HDCAM'].map(e => (
                    <button key={e} onClick={() => toggleExclude(e)}
                      className={`px-3 py-1.5 rounded-lg text-sm transition-all ${
                        config.exclude.includes(e) 
                          ? 'bg-red-500/30 text-red-300 border border-red-500/50' 
                          : 'bg-background border border-white/10 text-muted hover:border-red-500/30'
                      }`}>
                      {e} {config.exclude.includes(e) ? '🚫' : ''}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Debrid Cache Verification */}
          <section className="bg-surface rounded-xl p-6 border border-green-500/20">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Database className="w-5 h-5 text-green-400" />
                <h2 className="text-xl font-semibold">Debrid Cache Verification</h2>
              </div>
              {hasDebrid && <span className="text-xs text-green-400 bg-green-500/20 px-2 py-1 rounded">Active</span>}
            </div>
            <p className="text-muted text-sm mb-4">
              Actually check Real-Debrid and TorBox APIs to verify which streams are instantly cached. 
              Cached streams get a <strong className="text-green-400">+180 point bonus</strong> and are automatically 
              <strong className="text-accent"> resolved to direct playable URLs</strong> (+200 extra). 
              No torrenting — instant playback via debrid.
            </p>
            
            <button onClick={() => setShowApiKeys(!showApiKeys)}
              className="flex items-center gap-2 text-sm text-accent hover:text-accent-hover mb-3">
              <Key className="w-4 h-4" />
              {showApiKeys ? 'Hide API keys' : 'Configure API keys'}
            </button>

            {showApiKeys && (
              <div className="space-y-3 animate-in">
                <div>
                  <label className="text-sm text-muted block mb-1">Real-Debrid API Key</label>
                  <input
                    type="password"
                    value={config.debrid.realDebridApiKey}
                    onChange={e => setConfig(prev => ({
                      ...prev, debrid: { ...prev.debrid, realDebridApiKey: e.target.value }
                    }))}
                    placeholder="RD API key from real-debrid.com/apitoken"
                    className="w-full bg-background border border-white/10 rounded px-3 py-2 text-sm font-mono focus:border-green-400 outline-none"
                  />
                </div>
                <div>
                  <label className="text-sm text-muted block mb-1">TorBox API Key</label>
                  <input
                    type="password"
                    value={config.debrid.torboxApiKey}
                    onChange={e => setConfig(prev => ({
                      ...prev, debrid: { ...prev.debrid, torboxApiKey: e.target.value }
                    }))}
                    placeholder="TorBox API key from torbox.app/settings"
                    className="w-full bg-background border border-white/10 rounded px-3 py-2 text-sm font-mono focus:border-green-400 outline-none"
                  />
                </div>
              </div>
            )}
          </section>

          {/* AI / Smart Pick */}
          <section className="bg-surface rounded-xl p-6 border border-accent/20">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Brain className="w-5 h-5 text-accent" />
                <h2 className="text-xl font-semibold">AI Stream Selection</h2>
              </div>
              <div className="flex items-center gap-3">
                <button onClick={() => setConfig(prev => ({ ...prev, smartPick: !prev.smartPick }))}
                  className={`px-3 py-1 rounded-lg text-xs font-medium transition-all flex items-center gap-1 ${
                    config.smartPick 
                      ? 'bg-yellow-500/20 text-yellow-400 border border-yellow-500/30' 
                      : 'bg-background border border-white/10 text-muted'
                  }`}>
                  <Star className="w-3 h-3" /> Smart Pick {config.smartPick ? 'ON' : 'OFF'}
                </button>
                <button onClick={() => setConfig(prev => ({
                  ...prev, llm: { ...prev.llm, enabled: !prev.llm.enabled }
                }))}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                    config.llm.enabled ? 'bg-accent' : 'bg-white/10'
                  }`}>
                  <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    config.llm.enabled ? 'translate-x-6' : 'translate-x-1'
                  }`} />
                </button>
              </div>
            </div>
            <p className="text-muted text-sm mb-4">
              <strong>Smart Pick</strong> always works — with or without an AI key. Offline mode uses advanced heuristics. 
              Add an LLM key for AI-powered reranking with deep quality analysis.
            </p>
            <div className="grid grid-cols-2 gap-4 mb-4">
              <div className="bg-background rounded-lg p-3 border border-white/5">
                <div className="flex items-center gap-1 text-yellow-400 mb-1">
                  <span className="text-sm font-medium">Standard Rerank</span>
                  <span className="text-xs bg-accent/20 text-accent px-1.5 py-0.5 rounded">Needs AI key</span>
                </div>
                <p className="text-xs text-muted">LLM scores all candidates. You pick from the ranked list in Stremio. Best for browsing options.</p>
              </div>
              <div className={`bg-background rounded-lg p-3 border ${config.smartPick ? 'border-yellow-500/30' : 'border-white/5'}`}>
                <div className="flex items-center gap-1 text-yellow-400 mb-1">
                  <Star className="w-3 h-3" />
                  <span className="text-sm font-medium">Smart Pick</span>
                  <span className="text-xs bg-green-500/20 text-green-400 px-1.5 py-0.5 rounded">No key needed</span>
                </div>
                <p className="text-xs text-muted">Selects THE single best stream using quality, source, codec, seeds, size analysis. One-click, no decisions.</p>
              </div>
            </div>
            
            {config.llm.enabled && (
              <div className="space-y-3 animate-in">
                <div>
                  <label className="text-sm text-muted block mb-1">LLM Provider</label>
                  <select
                    value={config.llm.provider || 'gemini'}
                    onChange={e => setConfig(prev => ({ ...prev, llm: { ...prev.llm, provider: e.target.value as any, model: '' } }))}
                    className="w-full bg-background border border-white/10 rounded px-3 py-2 text-sm focus:border-accent outline-none"
                  >
                    <option value="gemini">Google Gemini (free tier)</option>
                    <option value="openrouter">OpenRouter (multi-model)</option>
                    <option value="openai">OpenAI (GPT-4o-mini)</option>
                    <option value="anthropic">Anthropic (Claude)</option>
                    <option value="opencode-go">OpenCode Go (your sub)</option>
                  </select>
                </div>
                <div>
                  <label className="text-sm text-muted block mb-1">API Key</label>
                  <input
                    type="password"
                    value={config.llm.apiKey}
                    onChange={e => setConfig(prev => ({ ...prev, llm: { ...prev.llm, apiKey: e.target.value } }))}
                    placeholder={config.llm.provider === 'gemini' ? 'AIza...' : config.llm.provider === 'openrouter' ? 'sk-or-...' : config.llm.provider === 'opencode-go' ? '(auto-loaded from env)' : 'sk-...'}
                    className="w-full bg-background border border-white/10 rounded px-3 py-2 text-sm font-mono focus:border-accent outline-none"
                  />
                  <p className="text-xs text-muted mt-1">
                    {config.llm.provider === 'gemini' && <>Free at <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer" className="text-accent hover:underline">aistudio.google.com</a></>}
                    {config.llm.provider === 'openrouter' && <><a href="https://openrouter.ai/keys" target="_blank" rel="noreferrer" className="text-accent hover:underline">openrouter.ai/keys</a> — use any model</>}
                    {config.llm.provider === 'openai' && <><a href="https://platform.openai.com/api-keys" target="_blank" rel="noreferrer" className="text-accent hover:underline">platform.openai.com</a></>}
                    {config.llm.provider === 'anthropic' && <><a href="https://console.anthropic.com/keys" target="_blank" rel="noreferrer" className="text-accent hover:underline">console.anthropic.com</a></>}
                    {config.llm.provider === 'opencode-go' && <>Uses your existing OpenCode Go subscription — no extra key needed.</>}
                  </p>
                </div>
                <div>
                  <label className="text-sm text-muted block mb-1">Model</label>
                  <input
                    type="text"
                    value={config.llm.model}
                    onChange={e => setConfig(prev => ({ ...prev, llm: { ...prev.llm, model: e.target.value } }))}
                    placeholder={
                      config.llm.provider === 'gemini' ? 'gemini-2.0-flash-lite' :
                      config.llm.provider === 'openrouter' ? 'google/gemini-2.0-flash-lite' :
                      config.llm.provider === 'openai' ? 'gpt-4o-mini' :
                      'claude-3-haiku-20240307'
                    }
                    className="w-full bg-background border border-white/10 rounded px-3 py-2 text-sm font-mono focus:border-accent outline-none"
                  />
                  <p className="text-xs text-muted mt-1">
                    {config.llm.provider === 'gemini' && 'Recommended: gemini-2.0-flash-lite (fast & free)'}
                    {config.llm.provider === 'openrouter' && 'e.g. google/gemini-2.0-flash-lite, openai/gpt-4o-mini, anthropic/claude-3-haiku'}
                    {config.llm.provider === 'openai' && 'Recommended: gpt-4o-mini (cheap & fast)'}
                    {config.llm.provider === 'anthropic' && 'Recommended: claude-3-haiku-20240307'}
                  </p>
                </div>
              </div>
            )}
          </section>

          {/* Advanced */}
          <section className="bg-surface rounded-xl p-6">
            <button onClick={() => setShowAdvanced(!showAdvanced)}
              className="flex items-center gap-2 text-muted hover:text-white transition-colors w-full text-left">
              <Settings className="w-5 h-5" />
              <span className="text-lg font-semibold">Advanced</span>
              <span className={`transform transition-transform ${showAdvanced ? 'rotate-90' : ''}`}>▶</span>
            </button>
            
            {showAdvanced && (
              <div className="mt-4 space-y-4 animate-in">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="text-sm">Max Results</label>
                    <p className="text-xs text-muted">Streams returned to Stremio</p>
                  </div>
                  <input type="number" value={config.maxResults}
                    onChange={e => setConfig(prev => ({ ...prev, maxResults: parseInt(e.target.value) || 30 }))}
                    min={5} max={100}
                    className="w-20 bg-background border border-white/10 rounded px-3 py-2 text-sm text-center focus:border-accent outline-none" />
                </div>
                
                <div className="flex items-center justify-between">
                  <div>
                    <label className="text-sm">Deduplicate</label>
                    <p className="text-xs text-muted">Remove duplicate streams</p>
                  </div>
                  <button onClick={() => setConfig(prev => ({ ...prev, deduplicate: !prev.deduplicate }))}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                      config.deduplicate ? 'bg-accent' : 'bg-white/10'
                    }`}>
                    <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      config.deduplicate ? 'translate-x-6' : 'translate-x-1'
                    }`} />
                  </button>
                </div>

                <div className="flex items-center justify-between">
                  <div>
                    <label className="text-sm">Prioritize Cached</label>
                    <p className="text-xs text-muted">Bonus for debrid-cached streams</p>
                  </div>
                  <button onClick={() => setConfig(prev => ({ ...prev, debrid: { ...prev.debrid, prioritizeCached: !prev.debrid.prioritizeCached } }))}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                      config.debrid.prioritizeCached ? 'bg-accent' : 'bg-white/10'
                    }`}>
                    <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      config.debrid.prioritizeCached ? 'translate-x-6' : 'translate-x-1'
                    }`} />
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Generate */}
          <div className="text-center">
            <button onClick={generateUrl}
              className="px-10 py-4 bg-accent hover:bg-accent-hover rounded-xl text-xl font-bold transition-colors flex items-center gap-3 mx-auto shadow-lg shadow-accent/25">
              <Zap className="w-6 h-6" /> Generate Install URL
            </button>
            <p className="text-xs text-muted mt-2">
              {activeProviders.length} provider{activeProviders.length !== 1 ? 's' : ''} configured · 
              {hasLLM ? ' AI enabled' : ' No AI'} · 
              {hasDebrid ? ' Cache verified' : ' No cache check'} · 
              {config.smartPick ? ' Smart Pick' : ' Ranked list'}
            </p>
          </div>

          {/* Install */}
          {installUrl && (
            <section className="bg-surface rounded-xl p-6 animate-in">
              <h2 className="text-xl font-semibold mb-4 flex items-center gap-2">
                <Link className="w-5 h-5 text-accent" /> Install in Stremio
              </h2>
              
              <div className="bg-background rounded-lg p-4 mb-4">
                <div className="flex items-center gap-2">
                  <code className="text-xs text-muted break-all flex-1 font-mono">{installUrl}</code>
                  <button onClick={copyToClipboard}
                    className="flex-shrink-0 p-2 bg-surface hover:bg-surface-hover rounded-lg transition-colors">
                    {copied ? <Check className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button onClick={openInStremio}
                  className="flex items-center justify-center gap-2 px-4 py-3 bg-accent hover:bg-accent-hover rounded-lg font-medium transition-colors">
                  <Monitor className="w-5 h-5" /> Add to Stremio Web
                </button>
                <button onClick={stremioProtocol}
                  className="flex items-center justify-center gap-2 px-4 py-3 bg-accent hover:bg-accent-hover rounded-lg font-medium transition-colors">
                  <Zap className="w-5 h-5" /> Open in Stremio App
                </button>
                <a href={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(`stremio://${installUrl.replace(/^https?:\/\//, '')}`)}`}
                  target="_blank" rel="noreferrer"
                  className="flex items-center justify-center gap-2 px-4 py-3 bg-surface hover:bg-surface-hover rounded-lg font-medium border border-white/10 transition-colors">
                  <QrCode className="w-5 h-5" /> Show QR Code
                </a>
              </div>

              <div className="mt-4 p-3 bg-background rounded-lg border border-accent/20">
                <p className="text-sm text-muted">
                  <strong className="text-accent">Pro tip:</strong> Install StreamSorter AFTER your source add-ons. 
                  Keep StreamSorter enabled and disable individual source add-ons in Stremio to only see sorted results.
                  {config.smartPick && ' In Smart Pick mode, look for the 👑 BEST stream at the top!'}
                </p>
              </div>
            </section>
          )}
        </div>

        {/* Footer */}
        <div className="mt-12 text-center text-xs text-muted space-y-1">
          <p>StreamSorter v2 — open source. No data collected. Config stored in your browser only.</p>
          <p>Works with Torrentio, TorBox, Debridio, Comet, MediaFusion, AIOStreams, and any Stremio stream add-on.</p>
          <p className="text-accent/60">Real-Debrid · TorBox · Gemini AI · Smart Pick</p>
        </div>
      </div>
    </div>
  );
}
