# ArogyaVani (ആരോഗ്യവാണി)

**Voice-First Malayalam-English ("Manglish") Doorstep NCD & Palliative Care Clinical Intake for Kerala ASHA Workers — Powered for Wispr Flow**

Built for **Round 2 of the Scaler × Wispr Flow *"India Runs on Voice"* Hackathon (Track 02: Healthcare)**.

---

## 1. Problem & Clinical Solution

Across Kerala's **Aardram / eHealth / Shaili** primary healthcare network, **26,000+ ASHA workers and palliative care volunteers** walk house-to-house in bright outdoor heat checking Blood Pressure, Blood Sugar (`RBS`/`FBS`), `SpO2`, medication stockouts, and red-flag symptoms for elderly NCD and bedridden patients.

Typing bilingual notes on a small phone screen under afternoon sunlight is slow and error-prone — yet generic speech-to-text fails in real field conditions because:
1. **Code-Switched "Manglish" Speech:** Workers naturally mix Malayalam, English, and brand names (*"BP 150 alla 128 by 82, Thelma 40 kazhikkunnilla moonu divasamaayi, thala karakkam undu"*).
2. **Spoken Mid-Sentence Self-Corrections:** Workers correct numbers mid-breath using Malayalam *"alla"* / *"venda"* (*"150 alla 128"*).
3. **Dangerous ASR Dropped Digits:** If speech-to-text hears *"random sugar 24"* instead of *"240"* or *"BP 16/90"* instead of *"160/90"*, silently saving that vital corrupts clinical triage.
4. **Intermittent Rural Connectivity:** Hillside ward pockets drop 4G mid-round.

### How ArogyaVani Solves It
- **Wispr Flow Live Dictation Surface:** Auto-focused, outdoor-sunlight-readable voice surface built for **Wispr Flow Desktop/Mobile Direct Dictation** (zero API keys needed) + optional **Wispr Flow 16kHz WAV Cloud REST API**.
- **Deterministic Offline Manglish + Malayalam Clinical Parser:** Extracts 6 structured clinical slots (BP, RBS/FBS Sugar, Pulse, SpO2, Kerala PHC Medications + adherence/days stopped, and Symptoms/Red Flags) with phonetic drug alias resolution (`"Thelma 40"` → `Telmisartan 40mg`) and negation awareness (`"nenju vedana illa"` does not trigger a false chest-pain alarm).
- **Self-Correction Preservation:** Resolves `"alla"`, `"venda"`, `"actually"`, and `"അല്ല"` while displaying `~~150~~ → 128` for clinical auditability.
- **Physiological Safety Guardrails (`block_save`):** Hard bounds (Systolic `60–260 mmHg` > Diastolic, Diastolic `40–160 mmHg`, Sugar `30–600 mg/dL`, SpO2 `50–100%`, Pulse `30–220 bpm`) lock saving on impossible ASR vitals (`"sugar 24"`), speak a bilingual Malayalam/English warning, and unlock via targeted voice patch (`"Correction: sugar 142"`).
- **WHO HEARTS / India NPCDCS Triage + Offline Ward Queue + Shaili Export:** Classifies visits into `urgent_phc_referral`, `high_risk_followup`, `refill_needed`, or `routine`, queues visits offline when rural 4G drops, and exports Kerala Shaili WhatsApp/JPHN summaries, UTF-8 CSV, and eHealth JSON.

---

## 2. One-Command Zero-Key Startup (Docker)

> **Zero `.env` / Zero API Keys Required:** ArogyaVani starts cleanly and renders the full interactive clinical app on `http://localhost:3000` with **no `.env` file and no secret keys**.

```bash
docker compose up --build
```

Then open **`http://localhost:3000`** in Chrome, Edge, or Safari.

### Optional Local Node.js Development & Test Suite

```bash
npm install
npm run test:engine   # Runs 6-scenario clinical parser, guardrail & command unit tests
npm run typecheck     # Next.js route typegen + strict TypeScript check
npm run lint          # ESLint check
npm run dev           # Starts dev server on http://localhost:3000
```

---

## 3. Deep Wispr Flow Integration (Dual-Mode Architecture)

### Mode A — Zero-Key Default (Works 100% Out of the Box)
1. **Wispr Flow App / Keyboard Direct Dictation (`wispr_flow_os`):**
   - Tab 2 auto-focuses the **Wispr Flow Live Dictation Surface** (*"Flow types wherever your cursor is"*).
   - Hold your Wispr Flow hotkey (`Ctrl + Win` on Windows, `Fn` on macOS, or the Wispr Flow iOS/Android keyboard mic) and dictate naturally in Malayalam + English.
   - On hotkey release, ArogyaVani detects Wispr Flow's burst paste/insertion, tags the visit `wispr_flow_os`, and extracts all 6 clinical slots in real time.
2. **Hands-Free Spoken Wispr Workflow Commands:**
   - ASHA workers never need to touch small buttons — speak directly via Wispr Flow or mic:
     - `"Read back"` / `"വായിക്കുക"` → Triggers Malayalam + English `speechSynthesis` audio readback
     - `"Correction: sugar 142"` / `"Change sugar to 142"` → Patches *only* Blood Sugar (`~~24~~ → 142`) while preserving BP, medications, and symptoms
     - `"Confirm and save"` / `"Save visit"` / `"സേവ് ചെയ്യുക"` → Saves visit to Ward 7 Register
     - `"Next house"` / `"House 112"` / `"വീട് 121 മറിയാമ്മ"` → Switches active household
3. **1-Click Wispr Flow Personal Dictionary Exporter:**
   - Click **"Wispr Flow: Ready"** in the top bar → **"Copy Kerala PHC & Manglish Vocabulary for Wispr Flow Dictionary"** to copy 50+ Kerala PHC drug brands (`Telmisartan`, `Telma`, `Amlodipine`, `Amlong`, `Metformin`, `Glycomet`, `Glimepiride`, `Amaryl`, `Losartan`, `Atorvastatin`, `Insulin`, `Dolo 650`), Manglish symptom phrases (`thala karakkam`, `kaalil neeru`, `nenju vedana`, `shwasam muttal`), and Ward 7 patient names straight into Wispr Flow's Personal Dictionary.

### Mode B — Optional Wispr Flow Cloud REST API (`WISPR_FLOW_API_KEY`)
- **Client 16kHz Mono PCM WAV Encoder (`src/lib/wispr/wav-encoder.ts`):** Captures microphone audio via `AudioContext`, downmixes to mono, resamples to **16,000 Hz 16-bit PCM WAV**, and Base64-encodes it.
- **Server Proxy (`POST /api/wispr-transcribe`):** Sends Base64 16kHz WAV + `language: ["ml", "en"]` + `dictionary_context` (`buildWisprDictionaryContext(WARD_HOUSEHOLDS)`) + `textbox_contents` to `https://platform-api.wisprflow.ai/api/v1/dash/api`.
- **Strict Non-Blocking Zero-Key Fallback:** When `WISPR_FLOW_API_KEY` is unset, `/api/health` and `/api/wispr-transcribe` return HTTP `200` with a clean `"WISPR_FLOW_API_KEY not set"` status and prompt the user to use Mode A (Wispr Flow App Hotkey, Browser Mic, or Quick-Test Scenarios) without errors.

To optionally enable Mode B with Docker:
```bash
WISPR_FLOW_API_KEY="your_wispr_key" docker compose up --build
```

---

## 4. 60-Second Judge Testing Walkthrough (No Microphone Needed!)

1. **Open `http://localhost:3000`** (lands directly on **Tab 2: Doorstep Voice Intake** for Ward 7).
2. **Test Wispr Flow Status & Dictionary (10s):**
   - Click **`Wispr Flow: Ready`** in the top-right header to inspect live `/api/health` dual-mode status and test **1-Click Copy Kerala PHC & Manglish Vocabulary**.
   - Click **`☁️ Wispr Cloud 16kHz WAV`** with no `.env` set to verify the clean non-blocking `"WISPR_FLOW_API_KEY not set — switch to Wispr Flow App Hotkey or Browser Mic"` banner.
3. **Run the 4 One-Tap "Judge Quick-Test Voice Scenarios" (30s):**
   - **Scenario 1 (Urgent Manglish):** Streams *"BP 184 by 112, random sugar 248... Thelma 40 kazhikkunnilla moonu divasamaayi, nenju vedana..."* → resolves phonetic `"Thelma 40"` to `Telmisartan 40mg (stopped 3d)`, flags `RED FLAG: Chest Pain (നെഞ്ചുവേദന)`, and triggers **Urgent PHC Referral Today**.
   - **Scenario 2 (`"alla"` Self-Correction):** Streams *"BP 150 alla 128 by 82, fasting sugar 148 venda 110..."* → renders **`~~150~~ → 128/82 mmHg`** and **`~~148~~ → 110 mg/dL (FBS)`**.
   - **Scenario 3 (Impossible Vital Safety Guardrail Trap):** Streams *"random sugar 24"* → immediately **locks Save in red** (`Blood Sugar 24 mg/dL outside 30–600 mg/dL`). Click **`🎙️ Speak/Stream "Correction: sugar 142" to Unlock`** right inside the red alert → watches `~~24~~ → 142 mg/dL` patch in place while keeping BP `138/86`, `Losartan 50mg`, and `Pedal Edema` intact, unlocking Save!
   - **Scenario 4 (Malayalam Script Palliative Visit):** Switches to **House #121 Mariamma (`76F Palliative Bedridden`)** and parses full Malayalam Unicode vitals, `Insulin 12U`, `SpO2 93%`, and `ശ്വാസംമുട്ടൽ` (`Shortness of Breath`).
4. **Test Audio Readback, Offline Rural Sync & Shaili Export (20s):**
   - Click **`🔊 TTS Audio Readback`** to hear/view the bilingual Malayalam + English summary.
   - Toggle **`Online 4G` → `Offline Rural Ward`** in the top bar, click **`💾 Confirm & Queue Visit Offline`**, then toggle back to **`Online 4G`** to watch queued visits auto-sync!
   - Open **Tab 3: Ward Register & Shaili Export** to filter Urgent Referrals, copy the **Kerala Shaili JPHN Summary**, or download **CSV / eHealth JSON**.

---

## 5. Project Structure

```text
src/
├── app/
│   ├── api/
│   │   ├── health/route.ts             # Runtime key check (zero-key safe)
│   │   └── wispr-transcribe/route.ts   # Wispr Flow 16kHz WAV + dictionary_context proxy
│   ├── globals.css                     # High-contrast outdoor-sunlight clinical palette
│   ├── layout.tsx                      # Root shell & metadata
│   └── page.tsx                        # 3-tab state orchestration & offline sync toast
├── components/
│   ├── top-bar.tsx                     # Header, 4G/Offline toggle & Wispr status badge
│   ├── wispr-integration-drawer.tsx    # Mode A/B status, hotkeys & 1-click dictionary copy
│   ├── ward-queue.tsx                  # Tab 1: Voice-searchable Ward 7 household queue
│   ├── doorstep-intake.tsx             # Tab 2: Wispr live surface, 3 mic modes, 4 scenarios & 6-slot card
│   ├── visits-dashboard.tsx            # Tab 3: KPIs, Urgent filter, Shaili preview & CSV/JSON export
│   └── speech-recognition-types.ts     # Strict Web Speech API TypeScript definitions
├── data/
│   └── ward-households.ts              # 6 realistic Kerala Ward 7 NCD & palliative households
├── lib/
│   ├── clinical/
│   │   ├── formulary.ts                # Kerala PHC drugs, symptom lexicon & Wispr dictionary builder
│   │   ├── parser.ts                   # Manglish/Malayalam NLP, "alla" corrections, patches & voice commands
│   │   ├── guardrails.ts               # Physiological bounds & WHO/NPCDCS triage engine
│   │   └── readback.ts                 # Malayalam + English speechSynthesis readback builder
│   ├── storage/
│   │   └── visit-store.ts              # Seeded localStorage store, rural offline queue & Shaili/CSV/JSON exporters
│   └── wispr/
│       ├── env.ts                      # Placeholder-aware API key validator
│       └── wav-encoder.ts              # Web Audio 16,000 Hz mono 16-bit Base64 WAV encoder
└── types/
    └── clinical.ts                     # Strict clinical domain & Wispr voice command types
scripts/
└── test-clinical-engine.mjs            # 6-scenario automated clinical engine test suite
```
