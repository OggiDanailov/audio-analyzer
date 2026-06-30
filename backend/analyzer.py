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

    # Drums: high ZCR + high onset rate + high rolloff
    if zcr > 0.15:
        scores['drums'] += 4.0
    elif zcr > 0.10:
        scores['drums'] += 2.0
    if onset_rate > 4.0:
        scores['drums'] += 2.5
    elif onset_rate > 2.5:
        scores['drums'] += 1.0
    if rolloff > 7000:
        scores['drums'] += 1.5

    # Synth: very low ZCR (pure/sustained waveform) + non-bass centroid
    if zcr < 0.025 and centroid > 500:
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
    if mfcc_mean[1] < -30:  # strong low-frequency spectral tilt, typical of voice
        scores['vocals'] += 1.0

    # Piano: wide bandwidth + medium centroid + medium ZCR
    if 700 < centroid < 3500 and 0.035 < zcr < 0.10 and bandwidth > 2000:
        scores['piano'] += 2.5
    if onset_rate > 1.0 and 700 < centroid < 3500:
        scores['piano'] += 0.5

    # Guitar: medium centroid + ZCR, narrower bandwidth than piano
    if 500 < centroid < 2800 and 0.04 < zcr < 0.12 and bandwidth < 2200:
        scores['guitar'] += 1.5
    if 600 < bandwidth < 2200 and 0.05 < zcr < 0.11:
        scores['guitar'] += 0.5

    best  = max(scores, key=scores.get)
    total = sum(scores.values())

    if total < 1.0 or scores[best] < 1.5:
        return 'other', 0.3

    confidence = min(scores[best] / total, 0.92)
    return best, round(confidence, 2)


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
