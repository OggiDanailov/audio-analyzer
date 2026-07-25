import os
import numpy as np
import librosa
import pyloudnorm as pyln
from scipy.interpolate import interp1d


ALLOWED_EXTENSIONS = {".mp3", ".wav", ".aiff", ".aif", ".flac", ".ogg"}

_INSTRUMENT_CATEGORIES = ['piano', 'guitar', 'bass', 'drums', 'vocals', 'synth', 'strings', 'other']


def _detect_instrument(y_mono, sr):
    """Rule-based instrument detection using spectral + temporal features."""
    if np.sqrt(np.mean(y_mono ** 2)) < 1e-6:
        return 'other', 0.0

    centroid  = float(np.mean(librosa.feature.spectral_centroid(y=y_mono, sr=sr)))
    rolloff   = float(np.mean(librosa.feature.spectral_rolloff(y=y_mono, sr=sr, roll_percent=0.85)))
    zcr       = float(np.mean(librosa.feature.zero_crossing_rate(y_mono)))
    bandwidth = float(np.mean(librosa.feature.spectral_bandwidth(y=y_mono, sr=sr)))

    mfccs     = librosa.feature.mfcc(y=y_mono, sr=sr, n_mfcc=13)
    mfcc_mean = np.mean(mfccs, axis=1)

    duration   = float(librosa.get_duration(y=y_mono, sr=sr))
    onsets     = librosa.onset.onset_detect(y=y_mono, sr=sr, units='time')
    onset_rate = len(onsets) / max(duration, 1.0)

    print(
        f"[instrument] centroid={centroid:.0f}Hz  rolloff={rolloff:.0f}Hz  "
        f"zcr={zcr:.4f}  onset_rate={onset_rate:.2f}/s  "
        f"mfcc[1]={mfcc_mean[1]:.1f}  bandwidth={bandwidth:.0f}Hz",
        flush=True,
    )

    scores = {c: 0.0 for c in _INSTRUMENT_CATEGORIES}

    # Bass: dominant low centroid + low rolloff
    if centroid < 350:
        scores['bass'] += 5.0
    elif centroid < 600:
        scores['bass'] += 2.5
    if rolloff < 1200:
        scores['bass'] += 2.0
    elif rolloff < 2000:
        scores['bass'] += 0.5
    if zcr < 0.04:
        scores['bass'] += 1.0

    # Drums: transient-rich — fast onsets, elevated ZCR, wide rolloff.
    # Thresholds are intentionally lower than "obvious" to catch mixed kits.
    if zcr > 0.15:
        scores['drums'] += 5.0
    elif zcr > 0.10:
        scores['drums'] += 3.5
    elif zcr > 0.08:
        scores['drums'] += 2.0
    if onset_rate > 3.0:
        scores['drums'] += 4.0
    elif onset_rate > 1.5 and zcr > 0.05:
        scores['drums'] += 2.0
    if rolloff > 5000:
        scores['drums'] += 2.5
    elif rolloff > 3000:
        scores['drums'] += 1.0

    # Synth: very low ZCR (pure/sustained waveform) + non-bass centroid.
    # onset_rate guard: note attacks at ≥1.5/s suggest piano, not a synth pad.
    if zcr < 0.025 and centroid > 500 and onset_rate < 1.5:
        scores['synth'] += 4.0
    elif zcr < 0.04 and centroid > 800 and onset_rate < 2.0:
        scores['synth'] += 2.0

    # Strings: low ZCR + medium centroid + sparse onsets
    if zcr < 0.05 and 300 < centroid < 3000 and onset_rate < 1.5:
        scores['strings'] += 3.0
    if onset_rate < 0.5 and zcr < 0.04:
        scores['strings'] += 1.5

    # Vocals: medium ZCR + formant-range centroid
    if 0.04 < zcr < 0.14 and 250 < centroid < 2800:
        scores['vocals'] += 2.5
    if mfcc_mean[1] < -30:
        scores['vocals'] += 1.0

    # Piano: tightened ZCR upper bound (0.085) so drum ZCR range (>0.08) doesn't
    # trigger this; onset bonus capped below 3/s so fast drum patterns don't apply.
    if 700 < centroid < 3500 and 0.05 < zcr < 0.085 and bandwidth > 2000:
        scores['piano'] += 2.5
    if 1.0 < onset_rate < 3.0 and 700 < centroid < 3500:
        scores['piano'] += 0.5
    # Piano fallback: dark, smooth, sustained passages (soft dynamics / low register)
    # that fall below the main ZCR floor but aren't synth-flat.
    if 700 < centroid < 1200 and rolloff < 2000 and 0.015 < zcr < 0.05:
        scores['piano'] += 2.0

    # Guitar: medium centroid + ZCR, narrower bandwidth than piano
    if 500 < centroid < 2800 and 0.04 < zcr < 0.12 and bandwidth < 2200:
        scores['guitar'] += 1.5
    if 600 < bandwidth < 2200 and 0.05 < zcr < 0.11:
        scores['guitar'] += 0.5

    best         = max(scores, key=scores.get)
    total        = sum(scores.values())
    sorted_vals  = sorted(scores.values(), reverse=True)
    second       = sorted_vals[1] if len(sorted_vals) > 1 else 0.0

    by_score = dict(sorted(scores.items(), key=lambda kv: -kv[1]))
    print(f"[instrument] scores={by_score}", flush=True)

    if total < 1.0 or scores[best] < 1.5:
        print("[instrument] → other (total/best too low)", flush=True)
        return 'other', 0.3

    # Reject ambiguous calls: winner must be ≥1.5× the runner-up
    if second > 0 and scores[best] / second < 1.5:
        print(
            f"[instrument] → other (not dominant: "
            f"{best}={scores[best]:.1f} vs second={second:.1f})",
            flush=True,
        )
        return 'other', 0.3

    confidence = min(scores[best] / total, 0.92)
    print(f"[instrument] → {best} ({confidence:.0%})", flush=True)
    return best, round(confidence, 2)


def compute_delta(user_analysis: dict, ref_analysis: dict) -> dict:
    """Return per-field deltas: ref − user (positive means reference is higher)."""
    def _safe(a, b):
        try:
            fa, fb = float(a), float(b)
            if np.isfinite(fa) and np.isfinite(fb):
                return round(fb - fa, 2)
        except (TypeError, ValueError):
            pass
        return None

    user_map = {p['frequency']: p['magnitude_db'] for p in user_analysis.get('frequency_spectrum', [])}
    ref_map  = {p['frequency']: p['magnitude_db'] for p in ref_analysis.get('frequency_spectrum',  [])}
    freq_delta = [
        {'frequency': f, 'delta_db': round(ref_map[f] - u_db, 2)}
        for f, u_db in sorted(user_map.items()) if f in ref_map
    ]

    return {
        'lufs_delta':               _safe(user_analysis.get('lufs'),         ref_analysis.get('lufs')),
        'rms_delta':                _safe(user_analysis.get('rms_db'),       ref_analysis.get('rms_db')),
        'stereo_width_delta':       _safe(user_analysis.get('stereo_width'), ref_analysis.get('stereo_width')),
        'frequency_spectrum_delta': freq_delta,
    }


def analyze_audio(file_path: str) -> dict:
    ext = os.path.splitext(file_path)[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise ValueError(f"Unsupported format: {ext}")

    # Load stereo — shape (channels, samples) or (samples,) for mono
    y_stereo, sr = librosa.load(file_path, sr=None, mono=False)

    if y_stereo.ndim == 1:
        y_mono = y_stereo
        channels = 1
        stereo_width = 0.0
        lufs_input = y_mono  # (samples,) — pyloudnorm treats as mono
    else:
        channels = int(y_stereo.shape[0])
        y_mono = librosa.to_mono(y_stereo)

        # Mid/side energy ratio → stereo width 0–100
        mid = (y_stereo[0] + y_stereo[1]) / 2.0
        side = (y_stereo[0] - y_stereo[1]) / 2.0
        mid_rms = np.sqrt(np.mean(mid ** 2))
        side_rms = np.sqrt(np.mean(side ** 2))
        stereo_width = min((side_rms / (mid_rms + 1e-10)) * 100.0, 100.0)

        lufs_input = y_stereo.T  # pyloudnorm expects (samples, channels)

    duration = float(librosa.get_duration(y=y_mono, sr=sr))

    # RMS
    rms = float(np.sqrt(np.mean(y_mono ** 2)))
    rms_db = 20.0 * np.log10(rms + 1e-10)

    # LUFS (ITU-R BS.1770-4 via pyloudnorm)
    meter = pyln.Meter(sr)
    lufs = float(meter.integrated_loudness(lufs_input))

    # Frequency spectrum — STFT averaged over time, resampled to 100 log-spaced points
    D = np.abs(librosa.stft(y_mono, n_fft=4096))
    mean_mag = np.mean(D, axis=1)
    mean_mag_db = librosa.amplitude_to_db(mean_mag, ref=np.max)

    freqs = librosa.fft_frequencies(sr=sr, n_fft=4096)
    valid = (freqs >= 20) & (freqs <= 20000)
    freqs_v = freqs[valid]
    mag_v = mean_mag_db[valid]

    target_freqs = np.logspace(np.log10(20), np.log10(20000), 100)
    interpolator = interp1d(freqs_v, mag_v, kind="linear", bounds_error=False, fill_value="extrapolate")
    spectrum_db = interpolator(target_freqs)

    frequency_spectrum = [
        {"frequency": round(float(f), 1), "magnitude_db": round(float(m), 2)}
        for f, m in zip(target_freqs, spectrum_db)
    ]

    # Noise floor — 10th percentile of the full spectrum magnitude
    noise_floor_db = float(np.percentile(mean_mag_db, 10))

    detected_instrument, detection_confidence = _detect_instrument(y_mono, sr)

    return {
        "filename": os.path.basename(file_path),
        "duration": round(duration, 3),
        "sample_rate": int(sr),
        "channels": channels,
        "rms_db": round(rms_db, 2),
        "lufs": round(lufs, 2),
        "stereo_width": round(float(stereo_width), 2),
        "frequency_spectrum": frequency_spectrum,
        "noise_floor_db": round(noise_floor_db, 2),
        "detected_instrument": detected_instrument,
        "detection_confidence": detection_confidence,
    }
