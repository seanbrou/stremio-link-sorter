# StreamSorter

**The intelligent Stremio stream sorter.** Merges streams from Torrentio, TorBox, Debridio (and any Stremio stream add-on) into one ranked list — sorted by quality, language, codec, seeds, and more.

## Features

- 🔀 **Multi-provider merge** — combine Torrentio, TorBox, Debridio into one ranked feed
- 🧠 **Deterministic scoring** — quality (4K > 1080p > 720p), source (REMUX > BluRay > WEB-DL), codec, HDR, seeds, language match
- 🤖 **AI verification (optional)** — Gemini-powered fake stream detection, dead torrent flagging, language mismatch detection
- ⚡ **Debrid-aware** — prioritizes RD+/TB+ cached streams automatically
- 🎯 **Deduplication** — removes duplicates by infoHash/URL
- 🔧 **Full web config** — pick providers, qualities, languages, exclusions
- 📱 **One-click install** — QR code, Stremio Web, and app deep links

## How It Works

1. Configure your providers (Torrentio, TorBox, Debridio manifest URLs)
2. Set your preferences (quality, language, codec order)
3. Optionally add a Gemini API key for AI stream verification
4. Copy the generated install URL → add to Stremio
5. StreamSorter merges, scores, and sorts all streams every time you select content

## Scoring

Streams are scored on a 0-600+ point scale:
- **Quality match**: 4K=300, 1080p=200, 720p=120
- **Source**: REMUX+100, BluRay+90, WEB-DL+70, CAM-200
- **Codec**: AV1+80, HEVC+60, x264+35
- **Language**: exact match+80, multi-audio+100, wrong-100
- **Seeds**: 100++40, 0 seeds-50
- **Cached (debrid)**: +150
- **Provider priority** (your order matters)

Optional Gemini LLM adds another layer of intelligence to catch mislabeled/fake streams.

## Development

```bash
npm install --legacy-peer-deps
npm run dev     # starts on :3001
npm run build   # production build
npm start       # production server
```

## Deploy

Deploy to Vercel with one click. Add `NEXT_PUBLIC_APP_URL` env var to your production domain.
