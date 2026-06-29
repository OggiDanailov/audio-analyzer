# SIGNAL — Audio Analyzer
> *"Know what to do. You decide how."*

**Version:** 0.1 (Vanilla JS + Python)  
**Author:** Lieutenant Schmidt  
**Status:** Active development

---

## What is SIGNAL?

SIGNAL is a web-based audio analysis tool for music producers, mix engineers, and musicians. It analyzes your audio files and tells you **exactly what to do** to improve your sound — without touching your audio or being tied to any specific DAW or plugin.

SIGNAL never processes your audio. It reads it, understands it, and gives you **actionable suggestions** so you can apply them yourself in whatever environment you work in — Reason, Pro Tools, Logic, Ableton, or anything else.

---

## Core Philosophy

- **Non-destructive** — SIGNAL never modifies your audio
- **DAW-agnostic** — suggestions work in any software
- **Educational** — explains *why*, not just *what*
- **Producer-grade language** — talks like an experienced engineer, not a tech manual

---

## Analysis Modes

### 🎤 Single Track
One instrument — vocals, bass, guitar, synth, drums, etc.

- Frequency balance (mud, harshness, thin areas)
- Dynamic range (over-compressed or too dynamic)
- Stereo width
- Noise floor / bleed detection
- Instrument type detection (auto-detected from audio features)
- **Output:** Visual EQ curve with suggested moves + compression settings

### 🎛️ Stem
A group of instruments — drum bus, synth group, backing vocals, etc.

- All single track analysis, plus:
- Inter-stem frequency clashing (e.g. bass vs. kick)
- Glue compression suggestions
- **Output:** Visual EQ + bus compression display

### 🎚️ Full Mix
The complete song — all instruments combined.

- Loudness measurement (LUFS)
- Platform targets (Spotify, Apple Music, YouTube)
- Frequency spectrum analysis
- Dynamic range score (DR)
- Stereo field analysis
- **Output:** Mastering chain suggestions with visual display

---

## Key Features

### Visual EQ Display
Claude's EQ suggestions are rendered directly on top of the frequency spectrum chart as visual markers — not just text. Shows:
- Frequency (Hz)
- Gain direction (boost ↑ or cut ↓)
- Bandwidth (Q)
- Color-coded by severity (🟢 subtle / 🟡 moderate / 🔴 significant)
- Reason for each move on hover

### Generic Compressor Display
A visual compressor interface showing Claude's recommended settings:
- Ratio
- Threshold
- Attack / Release
- Makeup gain
- DAW-agnostic — recreate in any plugin

### Plain Language Summary
Every suggestion accompanied by a plain-language explanation of why it matters, in producer-grade language.

### Instrument Auto-Detection
Python backend automatically detects the instrument type from audio features (MFCCs, spectral centroid, zero crossing rate) using librosa/essentia — even if the filename gives no information. Accuracy:
- Common instruments (piano, guitar, drums, bass, vocals): 80–90%
- Synthesized/unusual sounds: 50–70%
- Stems/mixed content: genre detection

Detected instrument type is passed to Claude for more targeted suggestions.

### Severity Indicators
Each suggestion is flagged as:
- 🟢 Subtle — minor refinement
- 🟡 Moderate — noticeable improvement
- 🔴 Significant — priority fix

### Reference Track Mode *(Phase 5)*
Drop a reference track alongside your own. SIGNAL compares:
- Frequency spectrum delta
- Loudness difference
- Stereo width
- Dynamic profile

**Output:** *"To sound like this reference, here's what to adjust..."*

### Platform Loudness Targets
Full mix mode shows how far you are from:
- Spotify: −14 LUFS
- Apple Music: −16 LUFS
- YouTube: −14 LUFS
- CD / Download: −9 LUFS

---

## Tech Stack

### Current (Phase 1 & 2)
| Layer | Technology |
|---|---|
| Frontend | Vanilla JavaScript, HTML5, CSS3 |
| Audio Analysis | Python (librosa, numpy, scipy, essentia) |
| API | Flask |
| Audio Engine | Web Audio API |

### Future (Phase 6+)
| Layer | Technology |
|---|---|
| Frontend | React |
| Backend | Ruby on Rails |
| Audio Analysis | Python microservice (unchanged) |
| Database | PostgreSQL |
| Auth | Devise (Rails gem) |

---

## AI Strategy

SIGNAL uses a two-phase AI approach — starting simple and evolving as the product grows.

### Phase 1 — Claude API *(current)*
The Python analyzer extracts raw audio data and sends it to the **Claude API**, which returns **structured JSON** containing specific EQ moves, compression settings, severity indicators, and plain-language explanations. The frontend renders this data visually — not as text.

Claude is the right choice for early SIGNAL because:
- Best out-of-box music production and audio engineering knowledge
- No training data required — works immediately
- Returns structured JSON for visual rendering
- Mode-aware prompting (single track vs stem vs full mix)
- Instrument-aware prompting (auto-detected instrument type passed as context)

### Structured JSON Output Format
Claude returns machine-readable suggestions that drive the visual UI:

```json
{
  "eq_moves": [
    { "frequency": 350, "gain_db": -3.0, "q": 1.5, "type": "bell", "severity": "moderate", "reason": "reduce boxiness in low-mids" },
    { "frequency": 2000, "gain_db": 6.0, "q": 0.7, "type": "shelf", "severity": "significant", "reason": "restore presence lost in recording" },
    { "frequency": 40, "gain_db": 0, "q": 0.7, "type": "highpass", "severity": "subtle", "reason": "remove sub-rumble" }
  ],
  "compression": {
    "ratio": "4:1",
    "attack_ms": 15,
    "release_ms": 100,
    "threshold_db": -18,
    "makeup_gain_db": 4,
    "severity": "moderate",
    "reason": "control dynamics while preserving natural feel"
  },
  "summary": "Bass-heavy profile with mid scoop. Priority: restore high-mid presence and tighten low end."
}
```

### Phase 2 — Mistral Fine-tuning *(future)*
Once SIGNAL has real users and real data, fine-tune a Mistral model specifically on audio analysis input/output pairs:

- **Input:** librosa analysis JSON (FFT, LUFS, RMS, stereo width, instrument type, noise floor)
- **Output:** structured JSON with EQ moves, compression settings, severity, explanations

Why Mistral for this phase:
- Supports fine-tuning via Mistral Studio (Claude does not currently offer this)
- Cheaper to run at scale once trained
- A specialist fine-tuned model will outperform a general model for this specific task
- Every user interaction becomes potential training data

### User Feedback as Training Data
Every "helpful / not helpful" rating on a suggestion is a future training signal. The freemium model naturally generates labeled data at scale — every analysis is a potential training pair.

### AI Comparison
| | Claude API | Mistral Fine-tuned |
|---|---|---|
| Phase | Early (1–6) | Later (7+) |
| Setup effort | Minimal | Significant |
| Audio knowledge | Excellent out of box | Excellent after training |
| Cost at scale | Higher | Lower |
| Fine-tuning | Not available | ✅ Mistral Studio |
| Structured JSON output | ✅ | ✅ |
| Quality before training | Best | Good |
| Quality after training | — | Potentially best for this task |

---

## Project Structure

```
signal/
├── frontend/               # Vanilla JS frontend
│   ├── audio-analyzer.html
│   ├── styles.css
│   └── app.js
├── backend/                # Python analysis API
│   ├── app.py              # Flask entry point
│   ├── analyzer.py         # librosa analysis + instrument detection
│   ├── suggestions.py      # Claude API integration (structured JSON)
│   ├── requirements.txt
│   └── .env                # ANTHROPIC_API_KEY (never commit)
└── README.md
```

---

## Development Roadmap

### ✅ Phase 1 — Foundation *(complete)*
- File upload UI
- Drag and drop support
- Audio type toggle (Single / Stem / Mix)
- File validation (MP3, WAV, AIFF, FLAC, OGG)
- Duplicate detection
- File list management

### ✅ Phase 2 — Analysis Engine *(complete)*
- Python backend (Flask)
- librosa integration
- Feature extraction: frequency spectrum (FFT), RMS, LUFS, stereo width, noise floor
- Frontend → Flask API communication
- Frequency spectrum SVG visualization (log scale)

### ✅ Phase 3 — Suggestions UI *(complete)*
- Stat cards with tooltips (LUFS, RMS, Stereo Width, Duration, Sample Rate, Channels)
- Plain language tooltips explaining each metric
- Ideal RMS target ranges per instrument type
- Loading states and analysis progress

### ✅ Phase 4 — Claude API Integration *(complete)*
- Flask calls Claude API after analysis
- Producer-grade Engineer Notes displayed below spectrum
- Mode-aware prompting (single / stem / mix)
- Filename passed as context
- .env for API key management

### 🔄 Phase 4.5 — Enhanced AI Output *(current)*
- Instrument auto-detection (librosa MFCCs + spectral features)
- Claude returns structured JSON instead of plain text
- EQ moves rendered as visual markers on spectrum chart
- Generic compressor display with Claude's compression settings
- Severity indicators (🟢 🟡 🔴) on each suggestion
- Summary text below visual displays

### 📋 Phase 5 — Reference Track
- Drop reference track alongside your own
- Delta comparison engine
- Frequency, loudness, stereo, dynamics comparison
- "Emulate this sound" output with visual diff overlay

### 📋 Phase 6 — React Migration
- Convert frontend to React
- Component architecture (SpectrumChart, EQOverlay, CompressorDisplay, StatCards)
- State management
- Improved loading/error states

### 📋 Phase 7 — Full Stack & Launch
- Ruby on Rails backend
- PostgreSQL database
- User authentication (Devise)
- Save and retrieve past analyses
- Export suggestions as PDF
- User dashboard
- Freemium model (limited free analyses/day, unlimited on paid plan)
- User feedback collection (helpful / not helpful) → future Mistral training data

### 📋 Phase 8 — Mistral Fine-tuning
- Collect and label analysis input/output pairs from real user data
- Fine-tune Mistral model via Mistral Studio
- Replace Claude API with fine-tuned Mistral model
- Reduce per-analysis cost at scale

---

## Accepted Audio Formats
`MP3` · `WAV` · `AIFF` · `FLAC` · `OGG`

---

## Why Python for Audio Analysis?
Python has the most mature and battle-tested audio analysis ecosystem:
- **librosa** — industry standard for music and audio analysis, MFCCs, spectral features
- **numpy / scipy** — FFT, signal processing
- **essentia** — advanced music descriptors, instrument classification
- **pyloudnorm** — broadcast-standard LUFS measurement (ITU-R BS.1770-4)

---

## Notes
- SIGNAL suggestions are generic and DAW-agnostic by design
- All EQ suggestions show frequency, gain, and Q — applicable in any EQ plugin
- Reference track feature compares spectral profiles, not waveforms
- Claude returns structured JSON — the frontend renders it visually, not as raw text
- Instrument detection runs automatically — users do not need to name files correctly
- Auth will use Devise (Ruby on Rails gem) — simpler and faster than Spring Security/JWT
- Fine-tuning strategy depends on accumulating sufficient labeled user data first
- Never commit .env — ANTHROPIC_API_KEY stays local only