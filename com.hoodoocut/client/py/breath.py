"""HooDoo Cut nefes tespiti, yardimci surec: Respiro-en ONNX + onnxruntime (CPU, tum cekirdekler).

Panelin WASM yoluyla (analyzer.respiroFeatures / detectBreaths) ayni tanim: 16 kHz mono, n_fft 400,
hop 160, Hann, ortali kareler, 128 Slaney mel, dB (ref = parcanin en buyugu, top_db 80), kanal 1 =
karedeki mel varyansi, kanal 2 = sifir gecis orani; 25 sn parca + iki yanda 2.5 sn baglam, tamamen
sessiz parca atlanir; esik 0.064, en az 21 kare.
Ortam: %LOCALAPPDATA%\\HooDooCut\\ml\\venv (tools/setup-ml.ps1: torch CPU, julius, soundfile, onnxruntime).
Kullanim: python -I breath.py <wav> <respiro-en.onnx>
Cikti: stdout JSON [[bas, son], ...] (sn); ilerleme stderr'e "%NN".
"""
import json
import sys

import julius
import numpy as np
import onnxruntime as ort
import soundfile as sf
import torch

SR, NFFT, HOP, NM, STEP, OV = 16000, 400, 160, 128, 25.0, 2.5


def mel_filters():
    """librosa.filters.mel(sr=16000, n_fft=400, n_mels=128), Slaney olcegi ve normu."""
    def hz2mel(f):
        f = np.asanyarray(f, dtype=np.float64)
        return np.where(f >= 1000, 15 + np.log(np.maximum(f, 1e-10) / 1000) / (np.log(6.4) / 27), f / (200.0 / 3))

    def mel2hz(m):
        m = np.asanyarray(m, dtype=np.float64)
        return np.where(m >= 15, 1000 * np.exp((np.log(6.4) / 27) * (m - 15)), m * 200.0 / 3)

    fft_f = np.linspace(0, SR / 2, 1 + NFFT // 2)
    mel_f = mel2hz(np.linspace(hz2mel(0), hz2mel(SR / 2), NM + 2))
    fdiff = np.diff(mel_f)
    ramps = mel_f[:, None] - fft_f[None, :]
    w = np.maximum(0, np.minimum(-ramps[:-2] / fdiff[:-1, None], ramps[2:] / fdiff[1:, None]))
    w *= (2.0 / (mel_f[2:NM + 2] - mel_f[:NM]))[:, None]
    return torch.tensor(w, dtype=torch.float32)


FB = mel_filters()
WIN = torch.hann_window(NFFT, periodic=True)


def features(seg):
    """seg: 16 kHz float32 tensor -> [1, 3, 128, T]."""
    spec = torch.stft(seg, NFFT, HOP, NFFT, WIN, center=True, pad_mode='constant', return_complex=True).abs() ** 2
    mel = FB @ spec
    db = 10 * torch.log10(torch.clamp(mel, min=1e-10)) - 10 * torch.log10(torch.clamp(mel.max(), min=1e-10))
    db = torch.maximum(db, db.max() - 80)
    frames = torch.nn.functional.pad(seg, (200, 200)).unfold(0, 400, 160)[:db.shape[1]]
    zcr = (torch.sign(frames[:, 1:]) - torch.sign(frames[:, :-1])).abs().sum(1) * 0.5 / 400
    var = db.var(0, unbiased=True)
    return torch.stack((db, var.expand(NM, -1), zcr.expand(NM, -1)), 0).unsqueeze(0).contiguous().numpy()


def segments(prob, thr=0.064):
    out, i = [], 0
    while i < len(prob):
        if not prob[i] > thr:
            i += 1
            continue
        s = i
        while i < len(prob) and prob[i] > thr:
            i += 1
        if i - s > 20:
            out.append([round(s / 100, 2), round((i - 1) / 100, 2)])
    return out


def main(wav, model):
    info = sf.info(wav)
    sr, dur = info.samplerate, info.frames / info.samplerate
    sess = ort.InferenceSession(model, providers=['CPUExecutionProvider'])
    prob = np.zeros(1 + int(dur * 100), dtype=np.float32)
    pos = 0.0
    while pos < dur:
        a, b = max(0.0, pos - OV), min(dur, pos + STEP + OV)
        data, _ = sf.read(wav, start=int(a * sr), stop=int(round(b * sr)), dtype='float32', always_2d=True)
        x = torch.from_numpy(data.mean(1))
        if sr != SR:
            x = julius.resample_frac(x, sr, SR)
        here, pos = pos, pos + STEP
        if x.numel() and x.abs().max() >= 1e-4:
            p = sess.run(None, {'feat': features(x)})[0][0]
            f0, k0 = round(a * 100), round((here - a) * 100)
            k1 = min(len(p), k0 + int(STEP * 100), len(prob) - f0)
            prob[f0 + k0:f0 + k1] = p[k0:k1]
        sys.stderr.write('%%%d\n' % min(100, round(pos / dur * 100)))
        sys.stderr.flush()
    sys.stdout.write(json.dumps(segments(prob)))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
