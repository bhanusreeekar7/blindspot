# BlindSpot — Live Feynman Stress-Test Whiteboard

> **Sarvam AI Year-End Hackathon · Track: Resolution 04 — Learn a New Skill**  
> Explain any concept — or drop a lecture PDF — out loud in **Hinglish, English, Tamil, or Telugu** while **BlindSpot** builds your mental model live on an interactive canvas, **breaks it visually the instant you hand-wave a flaw**, and refuses to let you leave until you heal it.

---

## Why BlindSpot?

Normal AI tutors lecture passively while you nod along. **BlindSpot flips the script using the Feynman Technique:**
1. **You teach aloud:** Pick a core concept (*How Caching Works*, *JWT Auth*, *DNS Resolution*, *Photosynthesis*) or upload a 1–2 page study PDF.
2. **Live visual mental model:** As you speak, strict-enum tool calls snap pre-laid-out nodes and animated packet edges into place over **Server-Sent Events (SSE)** in `<50ms`.
3. **Red Fault Injection (The Feynman Gate):** Skip an edge case (e.g., cache invalidation) and the affected node flashes **crimson red** (`STALE_DATA: DB updated → Redis still serves ₹499!`) with leaking packets while the Hinglish voice agent challenges you aloud.
4. **Calibrated Mastery Heatmap:** **Sarvam Prism** runs asynchronously off the critical voice path to score your spoken explanation across 4 fixed rubric criteria (`0.08 → 0.94`) with zero added voice latency.
5. **BlindSpot Report Card:** Auto-caps sessions at **90 seconds** and generates a grade (`S/A/B/C`) plus a 3-bullet revision card via **Sarvam 105B**.

---

## Sarvam AI Products Used

| Sarvam Product | Role in BlindSpot | Endpoint / Integration |
| :--- | :--- | :--- |
| **Voice Agents (Samvaad)** | Real-time Hinglish/Indic voice coaching with `<50ms` strict-enum HTTPS tool calling (`reveal_step`, `inject_fault`, `resolve_fault`) | `POST /api/samvaad/tool` + `@sarvam/voice-agents-embed@1.0.0` |
| **Sarvam Prism** | Async System-1 calibrated probability scoring (`type: "noul"`) driving the live 4-axis Mastery Heatmap | `POST https://api.sarvam.ai/v2/systemone` (`model: "sarvam-prism"`) |
| **Sarvam 105B** | Strict-enum tool-calling coach turn engine, custom PDF blueprint compiler, and post-session BlindSpot Report Card | `POST https://api.sarvam.ai/v2/chat/completions` (`model: "sarvam-105b"`) |
| **Document AI (Extract)** | Pre-call 1–2 page PDF / image lecture notes ingestion into a playable 5-node stress-test blueprint | `POST https://api.sarvam.ai/doc-ai/v1/job/extract` |
| **Saaras v4 & Bulbul v4 Flash** | Direct live Hinglish/Indic speech-to-text (`mode=codemix`) and expressive TTS voice replies | `POST /speech-to-text` & `POST /text-to-speech` |

---

## Quickstart

```bash
# 1. Install dependencies
npm install

# 2. Configure Sarvam API key (optional — runs in Interactive Demo Mode without a key!)
cp .env.example .env.local
# Edit .env.local and add SARVAM_API_KEY=...

# 3. Start development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000):
- **Zero-key Demo Mode:** Click any **Quick Test** button or speak with your browser mic to watch live node reveals, crimson fault injection, Feynman pushback, and Report Card generation immediately.
- **Sarvam Live Mode:** Add `SARVAM_API_KEY` in `.env.local` and restart `npm run dev` to activate live **Saaras v4**, **Sarvam 105B**, **Sarvam Prism**, **Bulbul v4 Flash**, and **Document AI**.
- **Samvaad Dashboard Setup:** Click the **Settings** icon in the top bar to copy the exact System Prompt + 3 HTTPS Tool JSON schemas for your Sarvam Indus Voice Agent and fire a live `<50ms` webhook test.

---

## Credit Budget Guardrails (₹1,100 Credits)

- Every voice session hard-caps at **90 seconds** (`BLINDSPOT_MAX_SESSION_SEC=90`, max ₹5.25/session on Samvaad).
- Server-side daily spend cap (`BLINDSPOT_DAILY_CAP_INR=350`) prevents runaway credit drain during public judging.
- Pre-built preset packs cost **₹0** in Document AI credits; custom PDF uploads are capped at 4 MB (1–2 pages).
