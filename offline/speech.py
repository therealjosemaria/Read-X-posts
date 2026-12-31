"""Local speech synthesis. One model per language and engine, no system voices."""
import io
import re
import wave
from functools import lru_cache
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / ".local"
DEFAULT = {"pt-BR": "piper", "en": "kokoro"}
PIPER = {"pt-BR": "faber", "en": "lj"}
KOKORO = {"pt-BR": "pf_dora", "en": "am_michael"}


def selected_engine(lang, engine):
    if lang not in DEFAULT:
        raise ValueError("Unsupported language")
    return engine if engine in ("piper", "kokoro") else DEFAULT[lang]


@lru_cache(maxsize=1)
def piper_voice(lang):
    from piper_tts import PiperVoice
    return PiperVoice.load(DATA / (PIPER[lang] + ".onnx"))


@lru_cache(maxsize=1)
def kokoro_session():
    import json
    import onnxruntime as ort
    from piper_tts.phonemize_espeak import EspeakPhonemizer
    options = ort.SessionOptions()
    options.intra_op_num_threads = 4
    options.inter_op_num_threads = 1
    options.add_session_config_entry("session.intra_op.allow_spinning", "0")
    session = ort.InferenceSession(str(DATA / "model_quantized.onnx"), sess_options=options,
                                   providers=["CPUExecutionProvider"])
    vocab = json.loads((DATA / "tokenizer.json").read_text())["model"]["vocab"]
    return session, vocab, EspeakPhonemizer()


@lru_cache(maxsize=2)
def styles(lang):
    import numpy as np
    return np.fromfile(DATA / (KOKORO[lang]+".bin"), dtype="<f4").reshape(-1, 256)


def phonemes(phonemizer, text, lang):
    # eSpeak NG returns untied IPA. Collapse digraphs to Kokoro v1 symbols
    # following the Misaki eSpeak mapping. Preserve Portuguese nasal vowels.
    code = "pt-br" if lang == "pt-BR" else "en-us"
    ipa = " ".join("".join(line) for line in phonemizer.phonemize(code, text))
    pairs = {"aɪ":"I", "aʊ":"W", "dʒ":"ʤ", "eɪ":"A", "oʊ":"O", "tʃ":"ʧ", "ɔɪ":"Y"}
    if lang == "pt-BR":
        pairs.update({"dz":"ʣ", "ts":"ʦ", "əʊ":"Q"})
    else:
        pairs.update({"ɚ":"əɹ", "ɜːɹ":"ɜɹ", "ɜː":"ɜɹ", "ɾ":"T", "ʔ":"t", "ː":""})
    for source, token in pairs.items():
        ipa = ipa.replace(source, token)
    return ipa.strip()


def kokoro_pcm(text, lang):
    import numpy as np
    session, vocab, g2p = kokoro_session()
    ipa = phonemes(g2p, text, lang)
    voice = styles(lang)
    # Large numbers and initialisms can expand beyond the network's input limit.
    while ipa:
        cut = min(len(ipa), 509)
        if cut < len(ipa):
            boundary = ipa.rfind(" ", 1, cut)
            if boundary > 0:
                cut = boundary
        ids = [vocab[c] for c in ipa[:cut] if c in vocab and c != "$"]
        ipa = ipa[cut:].lstrip()
        if not ids:
            continue
        pcm = session.run(None, {
            "input_ids": np.asarray([[0, *ids, 0]], dtype=np.int64),
            "style": voice[len(ids):len(ids)+1],
            "speed": np.asarray([1.0], dtype=np.float32),
        })[0]
        yield pcm


# Fixed calibration on the same reference sentence, targeting -19.5 dBFS RMS.
# Never measure or adjust gain by chunk. Soft knee leaves ordinary samples intact.
GAIN_DB = {("pt-BR","piper"):-5.3, ("pt-BR","kokoro"):4.1,
           ("en","piper"):-1.9, ("en","kokoro"):4.7}


def pcm16(samples, lang, engine):
    import numpy as np
    if not np.isfinite(samples).all():
        raise ValueError("Invalid waveform")
    audio = samples * (10 ** (GAIN_DB[lang,engine] / 20))
    peaks = np.abs(audio) > 0.72
    high = audio[peaks]
    audio[peaks] = np.sign(high) * (0.72 + 0.16 * np.tanh((np.abs(high) - 0.72) / 0.16))
    return np.rint(audio * 32767).astype("<i2").tobytes()


def synthesize(text, lang, engine=None):
    engine = selected_engine(lang, engine)
    # Treat brackets as plain separators, never embedded phoneme commands.
    text = re.sub(r"[\[\]\x00]", " ", text)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wav:
        if engine == "kokoro":
            wav.setparams((1, 2, 24000, 0, "NONE", "not compressed"))
            for part in kokoro_pcm(text, lang):
                wav.writeframes(pcm16(part, lang, engine))
        else:
            voice = piper_voice(lang)
            wav.setparams((1, 2, voice.config.sample_rate, 0, "NONE", "not compressed"))
            for part in voice.synthesize(text):
                wav.writeframes(pcm16(part.audio_float_array, lang, engine))
    return buf.getvalue()
