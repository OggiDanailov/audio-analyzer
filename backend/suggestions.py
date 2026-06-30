import json
import math
import re
import os
from dotenv import load_dotenv
import anthropic

load_dotenv()


def _fmt(val, decimals=1):
    if val is None:
        return '—'
    try:
        f = float(val)
        if not math.isfinite(f):
            return '—'
        return f'{f:.{decimals}f}'
    except (TypeError, ValueError):
        return '—'


def _band_summary(spectrum):
    bands = [
        ('Sub-bass (20-60 Hz)',    20,    60),
        ('Bass (60-250 Hz)',       60,   250),
        ('Low-mids (250-500 Hz)', 250,   500),
        ('Mids (500-2k Hz)',      500,  2000),
        ('Upper-mids (2-6k Hz)', 2000,  6000),
        ('Presence (6-10k Hz)', 6000, 10000),
        ('Air (10-20k Hz)',    10000, 20000),
    ]
    result = {}
    for name, lo, hi in bands:
        pts = [p['magnitude_db'] for p in spectrum if lo <= p['frequency'] < hi]
        if pts:
            result[name] = round(sum(pts) / len(pts), 1)
    return result


def get_suggestions(analysis_data: dict, audio_type: str = 'single') -> dict:
    type_context = {
        'single': 'a single instrument or vocal track',
        'stem':   'a stem (group of instruments, e.g. drums bus, synth bus)',
        'mix':    'a full mix or master',
    }.get(audio_type, 'an audio track')

    spectrum = analysis_data.get('frequency_spectrum', [])
    freq_bands = _band_summary(spectrum) if spectrum else {}
    bands_text = (
        '\n'.join(f'  {k}: {v} dB' for k, v in freq_bands.items())
        or '  No spectrum data available'
    )

    instrument   = analysis_data.get('detected_instrument')
    confidence   = analysis_data.get('detection_confidence', 0)
    instrument_str = (
        f"{instrument} ({confidence:.0%} confidence)"
        if instrument and instrument != 'other'
        else '—'
    )

    user_message = f"""Here is the analysis for {type_context}:

LOUDNESS & DYNAMICS
  Integrated LUFS: {_fmt(analysis_data.get('lufs'))} LUFS
  RMS Level:       {_fmt(analysis_data.get('rms_db'))} dB
  Noise Floor:     {_fmt(analysis_data.get('noise_floor_db'))} dB

STEREO
  Stereo Width: {_fmt(analysis_data.get('stereo_width'))}%
  Channels:     {'Stereo' if analysis_data.get('channels') == 2 else 'Mono'}

TECHNICAL
  Sample Rate:         {analysis_data.get('sample_rate', '—')} Hz
  Duration:            {_fmt(analysis_data.get('duration'), 1)} s
  Detected Instrument: {instrument_str}

FREQUENCY BANDS (average magnitude)
{bands_text}"""

    system_prompt = """You are an expert mix engineer and music producer with 20+ years of experience. Analyze the audio measurements and return ONLY a valid JSON object. No preamble, no explanation, no markdown fences — just the JSON.

Required structure:
{
  "eq_moves": [
    {
      "frequency": <number Hz>,
      "gain_db": <number, negative=cut positive=boost>,
      "q": <number 0.5-4.0>,
      "type": "<bell|high_shelf|low_shelf|high_pass|low_pass>",
      "severity": "<subtle|moderate|significant>",
      "reason": "<one sentence explaining why>"
    }
  ],
  "compression": {
    "ratio": "<X:1 string>",
    "attack_ms": <number>,
    "release_ms": <number>,
    "threshold_db": <number, negative>,
    "makeup_gain_db": <number>,
    "severity": "<subtle|moderate|significant>",
    "reason": "<one sentence explaining why>"
  },
  "summary": "<2-3 sentences: overall assessment and top priority>"
}

Rules:
- Include 3-6 EQ moves based on the frequency band data provided
- severity: subtle = minor refinement, moderate = clearly audible issue, significant = critical problem that must be fixed
- All numbers must be JSON numbers (not strings), except ratio which is a string like "4:1"
- Tailor advice to the audio type (single track vs stem vs full mix)
- Return nothing but the JSON object"""

    client = anthropic.Anthropic()
    message = client.messages.create(
        model='claude-sonnet-4-6',
        max_tokens=1000,
        system=system_prompt,
        messages=[{'role': 'user', 'content': user_message}],
    )

    text = message.content[0].text.strip()
    text = re.sub(r'^```(?:json)?\s*\n?', '', text)
    text = re.sub(r'\n?```\s*$', '', text)
    return json.loads(text.strip())
