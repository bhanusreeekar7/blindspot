# BlindSpot

**The mirror that speaks before your form breaks.**

BlindSpot is a live camera workout form coach, front-or-back Indian food label scanner, and daily gym consistency tracker powered by **Sarvam AI** and on-device **MediaPipe Pose**.

It speaks real-time corrections, food verdicts, and hands-free set logs in **English**, **Telugu**, **Hindi**, **Kannada**, and **Tamil**.

---

## What BlindSpot Does

### 1. Live 30 FPS Camera Workout Form Coach
- Runs **MediaPipe Pose Landmarker (33 body landmarks)** locally in WebAssembly right in the browser — video frames never leave your device.
- Computes real joint angles every frame for **Bodyweight Squat**, **Push-Up**, **Bicep Curl**, **Overhead Press**, and **Forearm Plank**.
- Counts only valid full-depth reps, highlights faulty joints in crimson with a live degree readout (e.g. shallow squat at `118°`, sagging hips on push-up, swinging elbows on curls), and plays throttled live voice cues mid-set so you do not have to look at the screen.
- Includes a hands-free **voice set logger** between sets, automatic **90-second rest timer**, **joint-strain risk check**, and push/pull/legs session blind spots.

### 2. Front-or-Back Packaged Food Scanner
- **Front-of-pack photos:** Identifies packaged Indian foods via **Sarvam Document AI Parse** (plus optional free **OpenRouter Vision**) and pulls verified nutrition & ingredients from **Open Food Facts**.
- **Back nutrition labels:** Extracts printed macros, sugar grams, and FSSAI **INS / E-codes** (`INS 150d`, `INS 471`, `INS 621/627/631`, `INS 319`, palm oil, maltodextrin, liquid glucose).
- **Direct search:** Type any Indian product (e.g. *Kwality Walls Cornetto*, *Maggi*) to inspect its real sugar load, WHO daily % limit, and cleaner Indian swaps.
- **Strict honesty:** If a label photo does not contain readable sugar numbers, BlindSpot explicitly says so instead of ever defaulting to zero sugar.

### 3. Daily Gym & Clean-Eating Streak
- Tracks your rolling 7-day consistency, current/best streak, recovery rest days, total sugar dodged, volume lifted, and muscle-group split.

---

## Sarvam AI Stack

| Product | Role in BlindSpot |
| :--- | :--- |
| **Bulbul (`bulbul:v4-flash`)** | Real-time mid-rep workout coaching cues, food verdicts, and follow-up voice answers in `en-IN`, `te-IN`, `hi-IN`, `kn-IN`, and `ta-IN`. |
| **Saaras (`saaras:v4`)** | Hands-free voice set logging and spoken food Q&A with code-mixed Indian speech support. |
| **Sarvam 105B (`sarvam-105b` & `sarvam-105b-conversations`)** | Tool-calling workout logger, concise spoken coaching cues, structured label normalization, and Indian food swap recommendations. |
| **Sarvam Prism (`sarvam-prism`)** | Calibrated food risk signals (misleading claim, blood-sugar spike, ultra-processed) and training strain/fatigue checks. |
| **Document AI (`/doc-ai/v1/job/parse`)** | Layout-aware OCR for real Indian food packets and nutrition tables. |
| **Voice Agents (Samvaad)** | Sub-50ms HTTPS webhook (`/api/samvaad/tool`) broadcasting live set logs and goal switches to the UI over Server-Sent Events (`/api/stream`). |

---

## Local Setup

```bash
npm install
cp .env.example .env.local
```

Add your Sarvam key to `.env.local`:

```env
SARVAM_API_KEY=your_sarvam_key_here
# Optional: free OpenRouter vision model for front-of-pack logo recognition
OPENROUTER_API_KEY=
OPENROUTER_VISION_MODEL=google/gemini-2.0-flash-exp:free
```

Start the dev server:

```bash
npm run dev
```

Open `http://localhost:3000`.

---

## Verification

```bash
npm run lint
npx tsc --noEmit
npm run build
```
