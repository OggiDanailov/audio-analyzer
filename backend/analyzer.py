import os
import numpy as np
import librosa
import pyloudnorm as pyln
from scipy.interpolate import interp1d


ALLOWED_EXTENSIONS = {".mp3", ".wav", ".aiff", ".aif", ".flac", ".ogg"}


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
    }
