"""Wake phrase by sound, not by words.

Speech-to-text cannot spell an invented name ("Lysifi" came back as "Helicopa",
"Hey Lizzie", "It's a nice fight"), so the student records the phrase a few
times and live audio is compared against those recordings: MFCC features and
subsequence dynamic time warping. Runs on the server's CPU, no network call.
"""
import numpy as np

RATE = 16000
WIN, HOP, NFFT, MELS, CEPS = 400, 160, 512, 26, 13
BUFFER_S = 2.6          # audio searched for the phrase
CHECK_FRAMES = 4        # browser frames (40 ms each) between searches


def _mel_bank() -> np.ndarray:
    def mel(f):
        return 2595 * np.log10(1 + f / 700)
    points = 700 * (10 ** (np.linspace(mel(80), mel(7600), MELS + 2) / 2595) - 1)
    bins = np.floor((NFFT + 1) * points / RATE).astype(int)
    bank = np.zeros((MELS, NFFT // 2 + 1))
    for m in range(1, MELS + 1):
        lo, mid, hi = bins[m - 1], bins[m], bins[m + 1]
        bank[m - 1, lo:mid] = (np.arange(lo, mid) - lo) / max(1, mid - lo)
        bank[m - 1, mid:hi] = (hi - np.arange(mid, hi)) / max(1, hi - mid)
    return bank


_BANK = _mel_bank()
_DCT = np.cos(np.pi / MELS * (np.arange(MELS) + 0.5)[None, :] * np.arange(CEPS)[:, None])
_WINDOW = np.hamming(WIN)


def samples(pcm: bytes) -> np.ndarray:
    return np.frombuffer(pcm[: len(pcm) - len(pcm) % 2], dtype=np.int16).astype(np.float32) / 32768


FLOOR = 0.02            # spectral floor: hiss below it looks the same as silence


def features(x: np.ndarray) -> np.ndarray:
    """(frames, 12) cepstra, normalized over the voiced frames only and scaled to unit length,
    so a quiet room, a loud room and the student's recordings all line up."""
    if len(x) < WIN:
        return np.zeros((0, CEPS - 1))
    x = np.append(x[0], x[1:] - 0.97 * x[:-1])
    n = 1 + (len(x) - WIN) // HOP
    frames = np.lib.stride_tricks.as_strided(x, (n, WIN), (x.strides[0] * HOP, x.strides[0])) * _WINDOW
    mel = np.abs(np.fft.rfft(frames, NFFT)) ** 2 @ _BANK.T
    noise = np.percentile(mel, 15, axis=0)                 # steady background, per band
    mel = np.maximum(mel - 1.5 * noise, 0)
    ceps = (np.log(mel + FLOOR + 2 * noise) @ _DCT.T)[:, 1:]  # background flattens out
    loud = mel.sum(1)
    voiced = loud > max(loud.max() * 0.02, FLOOR * MELS * 4)
    ref = ceps[voiced] if voiced.sum() > 5 else ceps
    ceps = ceps - ref.mean(0)
    return ceps / (np.linalg.norm(ceps, axis=1, keepdims=True) + 1e-6)


def frame_energy(x: np.ndarray) -> np.ndarray:
    n = max(0, 1 + (len(x) - WIN) // HOP)
    return np.array([np.sqrt(np.mean(x[i * HOP:i * HOP + WIN] ** 2)) for i in range(n)])


def trim(x: np.ndarray) -> np.ndarray | None:
    """The longest stretch of speech in a recording (gaps under 0.3 s merged)."""
    e = frame_energy(x)
    if not len(e) or e.max() < 0.01:
        return None
    voiced = e > max(0.006, e.max() * 0.12)
    runs, start, gap = [], None, 0
    for i, v in enumerate(voiced):
        if v:
            start, gap = (i if start is None else start), 0
        elif start is not None:
            gap += 1
            if gap > 30:
                runs.append((start, i - gap))
                start, gap = None, 0
    if start is not None:
        runs.append((start, len(voiced) - 1 - gap))
    s, t = max(runs, key=lambda r: r[1] - r[0])
    if (t - s) * HOP / RATE < 0.35:
        return None
    return x[max(0, s - 5) * HOP:(t + 8) * HOP + WIN]


def match(template: np.ndarray, stream: np.ndarray) -> float:
    """Best average frame distance of the template against any stretch of the stream."""
    if len(stream) < len(template) // 2:
        return np.inf
    cost = np.sqrt(((template[:, None, :] - stream[None, :, :]) ** 2).sum(-1))
    stall = 0.5 * float(np.median(cost))
    d = cost[0].copy()
    for i in range(1, len(template)):
        best = d + stall                              # template moves, stream waits
        best[1:] = np.minimum(best[1:], d[:-1])       # both move
        best[2:] = np.minimum(best[2:], d[:-2])       # stream moves faster
        d = cost[i] + best
    return float(d.min() / len(template))


def enroll(recordings: list[bytes]) -> dict:
    clips = [trim(samples(r)) for r in recordings]
    if sum(c is not None for c in clips) < 3:
        raise ValueError("I couldn't hear the phrase clearly. Record it again, a little louder.")
    clean = [c for c in clips if c is not None]
    rng = np.random.default_rng(0)
    pad = int(0.8 * RATE)

    def framed(clip: np.ndarray, noise_std: float) -> np.ndarray:
        """Features of the clip as it would sit in live audio: surrounded by its own background."""
        x = np.concatenate([np.zeros(pad, np.float32), clip, np.zeros(pad, np.float32)])
        x = x + rng.normal(0, noise_std, len(x)).astype(np.float32) if noise_std else x
        f = features(x)
        lead = pad // HOP
        return f[lead:lead + (len(clip) - WIN) // HOP + 1]

    templates = [framed(c, 0.0) for c in clean]
    # Noisy copies, so the phrase is still recognized in a noisy room (multi-condition templates).
    noisy = [framed(c, float(np.sqrt(np.mean(c ** 2))) * 10 ** (-snr / 20)) for c in clean for snr in (18, 10)]
    scores = [match(a, np.vstack([np.zeros((20, a.shape[1])), b, np.zeros((20, a.shape[1]))]))
              for i, a in enumerate(templates) for j, b in enumerate(templates) if i != j]
    threshold = float(np.clip(max(scores) * 1.35, 0.6, 0.66))
    return {"templates": [t.round(4).tolist() for t in templates + noisy], "threshold": threshold, "spread": max(scores)}


class Detector:
    def __init__(self, profile: dict):
        self.templates = [np.array(t) for t in profile["templates"]]
        self.threshold = float(profile["threshold"])
        self.buffer = np.zeros(0, dtype=np.float32)
        self.count = 0
        self.last_score = np.inf

    def reset(self):
        self.buffer = np.zeros(0, dtype=np.float32)
        self.count = 0

    def feed(self, frame: bytes) -> bool:
        self.buffer = np.append(self.buffer, samples(frame))[-int(BUFFER_S * RATE):]
        self.count += 1
        if self.count % CHECK_FRAMES or len(self.buffer) < RATE * 0.5:
            return False
        energy = frame_energy(self.buffer[-RATE:])
        if not len(energy) or (energy > 0.01).sum() < 15:  # needs ~0.15 s of speech
            return False
        stream = features(self.buffer)
        self.last_score = min(match(t, stream) for t in self.templates)
        if self.last_score < self.threshold:
            self.reset()
            return True
        return False
