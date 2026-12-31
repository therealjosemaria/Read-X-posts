"""Read X native messaging. No listener, networking or history."""
import base64
import io
import json
import re
import struct
import sys
import wave
from pathlib import Path

# Native launcher uses isolated Python (-I) and an explicit, private module directory.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from speech import DATA, selected_engine, synthesize

translator = tokenizer = None


def translate(text):
    global translator, tokenizer
    if translator is None:
        import ctranslate2
        import sentencepiece
        root = DATA / "pob"
        tokenizer = sentencepiece.SentencePieceProcessor(model_file=str(root / "source.spm"))
        translator = ctranslate2.Translator(str(root), intra_threads=4, compute_type="int8")
    tokens = [">>pob<<", *tokenizer.encode(text, out_type=str), "</s>"]
    pieces = translator.translate_batch([tokens], beam_size=2)[0].hypotheses[0]
    return "".join(pieces).replace("▁", " ").strip()


def chunks(text):
    for line in re.split(r"(?<=[.!?])\s+|\n+", text.strip()):
        while len(line) > 176:
            end = max(line.rfind(" ", 60, 176), line.rfind(", ", 45, 154) + 1) or 176
            line, rest = line[:end], line[end:].strip()
            yield line
            line = rest
        if line.strip():
            yield line.strip()


def respond(**message):
    data = json.dumps(message).encode()
    sys.stdout.buffer.write(struct.pack("<I", len(data)) + data)
    sys.stdout.buffer.flush()


def main():
    stream = sys.stdin.buffer
    while header := stream.read(4):
        size, = struct.unpack("<I", header)
        if size > 65536:
            break
        request = json.loads(stream.read(size))
        try:
            lang = request["lang"]
            engine = selected_engine(lang, request.get("engine"))
            if request.get("warm"):
                if lang == "pt-BR":
                    translate("Hello.")
                synthesize("Olá." if lang == "pt-BR" else "Hello.", lang, engine)
                continue
            text = request["text"]
            if not isinstance(text, str) or not text.strip() or len(text) > 12000:
                raise ValueError()
            for chunk in chunks(text):
                if lang == "pt-BR" and not request.get("alreadyPortuguese"):
                    chunk = translate(chunk)
                audio = synthesize(chunk, lang, engine)
                if len(audio) < 100:
                    raise ValueError()
                for i in range(0, len(audio), 480000):
                    respond(part=base64.b64encode(audio[i:i+480000]).decode())
                with wave.open(io.BytesIO(audio), "rb") as wav:
                    respond(play=True, engine=engine, caption=chunk, duration=wav.getnframes()/wav.getframerate())
            respond(done=True)
        except Exception:
            respond(error=True)


if __name__ == "__main__":
    main()
