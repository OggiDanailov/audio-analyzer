import math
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


def get_suggestions(analysis_data: dict, audio_type: str = 'single') -> str:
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

    user_message = f"""Here is the analysis for {type_context}:

LOUDNESS & DYNAMICS
  Integrated LUFS: {_fmt(analysis_data.get('lufs'))} LUFS
  RMS Level:       {_fmt(analysis_data.get('rms_db'))} dB
  Noise Floor:     {_fmt(analysis_data.get('noise_floor_db'))} dB

STEREO
  Stereo Width: {_fmt(analysis_data.get('stereo_width'))}%
  Channels:     {'Stereo' if analysis_data.get('channels') == 2 else 'Mono'}

TECHNICAL
  Sample Rate: {analysis_data.get('sample_rate', '—')} Hz
  Duration:    {_fmt(analysis_data.get('duration'), 1)} s

FREQUENCY BANDS (average magnitude)
{bands_text}

Give me specific, actionable mixing and mastering suggestions to improve this audio. Be direct and use producer-grade language."""

    system_prompt = """You are an expert mix engineer and music producer with 20+ years of experience across all genres. You give precise, actionable, DAW-agnostic suggestions.

Your role varies by audio type:
- Single track: focus on EQ, compression, saturation, and fit within a mix
- Stem: focus on bus processing, glue compression, and inter-stem relationships
- Full mix: focus on overall balance, loudness targets for streaming platforms, and mastering moves

When giving suggestions:
- Be direct and specific: name frequencies, dB values, ratios, attack/release ranges
- Explain briefly WHY each suggestion matters
- Flag the most critical issues first
- Keep suggestions achievable without specific plugins (DAW-agnostic)
- Use plain text only: no markdown symbols like ** or ## or * bullets
- Number each suggestion (1. 2. 3. etc.)
- Aim for 4-6 focused suggestions total"""

    client = anthropic.Anthropic()
    message = client.messages.create(
        model='claude-sonnet-4-6',
        max_tokens=1000,
        system=system_prompt,
        messages=[{'role': 'user', 'content': user_message}],
    )
    return message.content[0].text
