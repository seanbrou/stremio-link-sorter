'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { 
  Zap, Sparkles, Trash2, Plus, Copy, Link, QrCode, 
  ArrowUp, ArrowDown, Settings, Check, Globe, Monitor
} from 'lucide-react';
import { SorterConfig, DEFAULT_CONFIG, ProviderConfig } from '@/lib/types';
import { encodeConfig, mergeConfig } from '@/lib/token';

const DRAFT_KEY = 'streamsorter-config-draft';

export default function ConfigureForm() {
  const [config, setConfig] = useState<SorterConfig>(DEFAULT_CONFIG);
  const [saved, setSaved] = useState(false);
  const [installUrl, setInstallUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Restore draft from localStorage
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const draft = JSON.parse(raw);
        setConfig(mergeConfig(draft));
      }
    } catch {}
  }, []);

  // Auto-save draft
  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(config));
    } catch {}
  }, [config]);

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

  return (
    <div className="min-h-screen bg-background text-white">
      <div className="max-w-3xl mx-auto px-4 py-12">
        {/* Header */}
        <div className="text-center mb-12">
          <div className="inline-flex items-center gap-2 mb-4">
            <Zap className="w-8 h-8 text-accent" />
            <h1 className="text-3xl font-bold">StreamSorter</h1>
          </div>
          <p className="text-muted text-lg max-w-xl mx-auto">
            The intelligent Stremio stream sorter. Merges Torrentio, TorBox, and Debridio 
            into one ranked list — sorted by quality, language, codec, seeds, and more.
            {config.llm.enabled && ' Powered by Gemini AI for fake stream detection.'}
          </p>
        </div>

        <div className="space-y-8">
          {/* Stream Providers */}
          <section className="bg-surface rounded-xl p-6">
            <h2 className="text-xl font-semibold mb-1 flex items-center gap-2">
              <Settings className="w-5 h-5 text-accent" /> Stream Providers
            </h2>
            <p className="text-muted text-sm mb-4">Add your Torrentio, TorBox, and Debridio manifest URLs. Higher priority = preferred when all else is equal.</p>
            
            <div className="space-y-3">
              {config.providers.map((provider, i) => (
                <div key={i} className="flex items-center gap-3 bg-background rounded-lg p-3 border border-white/5">
                  <div className="flex flex-col gap-1">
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
              ))}
            </div>
          </section>

          {/* Quality & Language */}
          <section className="bg-surface rounded-xl p-6">
            <h2 className="text-xl font-semibold mb-1 flex items-center gap-2">
              <Monitor className="w-5 h-5 text-accent" /> Quality & Language
            </h2>
            <p className="text-muted text-sm mb-4">Select your preferred qualities and languages. Order matters — 4K first means 4K streams score highest.</p>
            
            <div className="space-y-4">
              <div>
                <label className="text-sm text-muted block mb-2">Preferred Qualities (drag to reorder via priority)</label>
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
                  <p className="text-xs text-muted mt-2">
                    Priority: {config.qualities.join(' > ')}
                  </p>
                )}
              </div>

              <div>
                <label className="text-sm text-muted block mb-2">Preferred Languages</label>
                <div className="flex flex-wrap gap-2">
                  {[
                    { code: 'en', label: 'English' },
                    { code: 'es', label: 'Spanish' },
                    { code: 'fr', label: 'French' },
                    { code: 'de', label: 'German' },
                    { code: 'it', label: 'Italian' },
                    { code: 'pt', label: 'Portuguese' },
                    { code: 'ja', label: 'Japanese' },
                    { code: 'ko', label: 'Korean' },
                    { code: 'zh', label: 'Chinese' },
                    { code: 'ru', label: 'Russian' },
                    { code: 'hi', label: 'Hindi' },
                    { code: 'multi', label: 'Multi-Audio' },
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

          {/* LLM / AI Settings */}
          <section className="bg-surface rounded-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-accent" />
                <h2 className="text-xl font-semibold">AI Stream Verification</h2>
              </div>
              <button onClick={() => setConfig(prev => ({
                ...prev,
                llm: { ...prev.llm, enabled: !prev.llm.enabled }
              }))}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                  config.llm.enabled ? 'bg-accent' : 'bg-white/10'
                }`}>
                <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                  config.llm.enabled ? 'translate-x-6' : 'translate-x-1'
                }`} />
              </button>
            </div>
            <p className="text-muted text-sm mb-4">
              Uses Google Gemini to detect fake/mislabeled streams, dead torrents, 
              and language mismatches. Adds ~1-2 seconds per request. 
              <br /><strong>Requires a free Gemini API key.</strong>
            </p>
            
            {config.llm.enabled && (
              <div className="space-y-3 animate-in">
                <div>
                  <label className="text-sm text-muted block mb-1">Gemini API Key</label>
                  <input
                    type="password"
                    value={config.llm.apiKey}
                    onChange={e => setConfig(prev => ({ ...prev, llm: { ...prev.llm, apiKey: e.target.value } }))}
                    placeholder="AIza..."
                    className="w-full bg-background border border-white/10 rounded px-3 py-2 text-sm font-mono focus:border-accent outline-none"
                  />
                  <p className="text-xs text-muted mt-1">
                    Get a free key at{' '}
                    <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer" 
                      className="text-accent hover:underline">aistudio.google.com</a>
                  </p>
                </div>
                <div>
                  <label className="text-sm text-muted block mb-1">Model</label>
                  <select 
                    value={config.llm.model}
                    onChange={e => setConfig(prev => ({ ...prev, llm: { ...prev.llm, model: e.target.value } }))}
                    className="w-full bg-background border border-white/10 rounded px-3 py-2 text-sm focus:border-accent outline-none"
                  >
                    <option value="gemini-2.0-flash-lite">Gemini 2.0 Flash Lite (fastest/cheapest)</option>
                    <option value="gemini-2.0-flash">Gemini 2.0 Flash (balanced)</option>
                    <option value="gemini-2.5-flash-lite">Gemini 2.5 Flash Lite</option>
                  </select>
                </div>
              </div>
            )}
          </section>

          {/* Advanced Settings */}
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
                    <p className="text-xs text-muted">Maximum streams returned to Stremio</p>
                  </div>
                  <input
                    type="number"
                    value={config.maxResults}
                    onChange={e => setConfig(prev => ({ ...prev, maxResults: parseInt(e.target.value) || 30 }))}
                    min={5} max={100}
                    className="w-20 bg-background border border-white/10 rounded px-3 py-2 text-sm text-center focus:border-accent outline-none"
                  />
                </div>
                
                <div className="flex items-center justify-between">
                  <div>
                    <label className="text-sm">Deduplicate Streams</label>
                    <p className="text-xs text-muted">Remove duplicate streams by infoHash/URL</p>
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
                    <label className="text-sm">Prioritize Cached (Debrid)</label>
                    <p className="text-xs text-muted">Give bonus to RD+/TB+ cached streams</p>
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

                <div className="flex items-center justify-between">
                  <div>
                    <label className="text-sm">Preferred Codecs</label>
                    <p className="text-xs text-muted">HEVC first means HEVC streams score highest</p>
                  </div>
                  <div className="flex gap-1">
                    {config.codecs.map((c, i) => (
                      <span key={c} className="px-2 py-1 bg-background rounded text-xs">
                        {i + 1}. {c}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Generate Button */}
          <div className="text-center">
            <button onClick={generateUrl}
              className="px-8 py-4 bg-accent hover:bg-accent-hover rounded-xl text-lg font-bold transition-colors flex items-center gap-2 mx-auto">
              <Zap className="w-5 h-5" /> Generate Install URL
            </button>
          </div>

          {/* Install Section */}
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
                  <strong className="text-accent">Pro tip:</strong> Install StreamSorter AFTER your source add-ons 
                  (Torrentio, TorBox, Debridio). StreamSorter merges and sorts their streams. 
                  You can disable individual source add-ons in Stremio to only see sorted results.
                </p>
              </div>
            </section>
          )}
        </div>

        {/* Footer */}
        <div className="mt-12 text-center text-xs text-muted">
          <p>StreamSorter — open source. No data collected. Config stored in your browser only.</p>
          <p className="mt-1">Works with Torrentio, TorBox, Debridio, and any Stremio stream add-on.</p>
        </div>
      </div>
    </div>
  );
}
