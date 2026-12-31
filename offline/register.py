"""Install the offline reader outside macOS protected Documents."""
import base64
import hashlib
import json
import shlex
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory

from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SUPPORT = Path.home() / "Library/Application Support"
APP = SUPPORT / "ReadXLocal"
key = json.loads((ROOT / "offline/manifest.json").read_text())["key"]
extension = "".join(chr(97 + int(i, 16)) for i in hashlib.sha256(base64.b64decode(key)).hexdigest()[:32])
base = "https://huggingface.co/rhasspy/piper-voices/resolve/b35e8d70c72a6e090b48d2886a80bce91d8a9593/pt/pt_BR/faber/medium/pt_BR-faber-medium."


lj = "https://huggingface.co/rhasspy/piper-voices/resolve/b35e8d70c72a6e090b48d2886a80bce91d8a9593/en/en_US/ljspeech/medium/en_US-ljspeech-medium."
kokoro = "https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/1939ad2a8e416c0acfeecc08a694d14ef25f2231/"
mt = "https://huggingface.co/gabrielsmash/opus-mt-tc-big-en-pt-ct2-int8/resolve/a5c120fb8f4be9de1305ada4196e99a914aa6b5e/"


def install():
    if sys.platform != "darwin":
        raise RuntimeError("Instalação disponível apenas para macOS.")
    if not (ROOT / "dist/Leitor-local/manifest.json").is_file():
        raise RuntimeError("Execute npm run build:local antes de instalar.")
    launcher = APP / "readx"
    directory = SUPPORT / "Google/Chrome/NativeMessagingHosts"
    file = directory / "br.readx.local.json"
    manifest = dict(name="br.readx.local", description="Read X offline", path=str(launcher),
                    type="stdio", allowed_origins=[f"chrome-extension://{extension}/"])
    if file.exists() and json.loads(file.read_text()) != manifest:
        raise RuntimeError(f"Registro existente preservado: {file}")
    if APP.exists() and not (APP / ".readx-local").exists():
        raise RuntimeError(f"Pasta existente preservada: {APP}")
    APP.mkdir(mode=0o700, exist_ok=True)
    (APP / ".readx-local").touch()
    python = APP / ".venv/bin/python"
    if not python.exists():
        subprocess.run(["uv", "venv", "--python", "3.11", APP / ".venv"], check=True)
    subprocess.run(["uv", "pip", "install", "--python", python, "-r", ROOT / "offline/requirements.txt"],check=True)
    data = APP / ".local"
    data.mkdir(exist_ok=True)
    for name, url, sha in [
        ("pob/config.json", mt+"config.json", "8f6496adfc930cbfecbe8281112197705c488fab47d34b4829b06d7f478909af"),
        ("pob/model.bin", mt+"model.bin", "5c2b607d9f0c00e935a00a497aa4c523225288697fbca57ddb7f9ee96fe80006"),
        ("pob/shared_vocabulary.json", mt+"shared_vocabulary.json", "9dcef92228c074bd608459f25472da586e2d15ca1ff1af0956d17573d35b9d1b"),
        ("pob/source.spm", mt+"source.spm", "7a7fcf812cf03a5785daa35d4932bbbe69e7e605c0fe56fce5a3f731d6c355aa"),
        ("pob/target.spm", mt+"target.spm", "b3cf20ccd4e48a89882cfdba157c05fa1cd71a6b69517dfc80e3a34d387ea91f"),
        ("lj.onnx", lj+"onnx", "6f52a751e2349abe7a76735eb09dc1875298c77ea2342ffd2fef79ff81b87f22"),
        ("lj.onnx.json", lj+"onnx.json", "141d612cc0a95ed7efc1ca936b845c2364967f2e9217c5dbfcf69fc4d6c65860"),
        ("model_quantized.onnx", kokoro+"onnx/model_quantized.onnx", "fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478"),
        ("tokenizer.json", kokoro+"tokenizer.json", "77a02c8e164413299b4b4c403b14f8e0e1c1b727db4d46a09d6327b861060a34"),
        ("am_michael.bin", kokoro+"voices/am_michael.bin", "1d1f21dd8da39c30705cd4c75d039d265e9bc4a2a93ed09bc9e1b1225eb95ba1"),
        ("pf_dora.bin", kokoro+"voices/pf_dora.bin", "3da7b5b2d91847ebf5646f57631af6ececae3c29a89cd300f06edf9aa6cfe9ee"),
        ("faber.onnx", base+"onnx", "75e913eb463db0b6ac7ddf68d3e4c9ac19ace36dc3b710a81039b448352b8ffc"),
        ("faber.onnx.json", base+"onnx.json", "6b6801319e5a70aa4d75c63343515f55d1cd671ecd1ac511586bc16216812261")
    ]:
        path = data / name
        path.parent.mkdir(exist_ok=True)
        cache = ROOT / ".local" / name
        if not cache.exists():
            cache = ROOT / "models" / name
        if not path.exists():
            with TemporaryDirectory(dir=data) as temp:
                candidate = Path(temp) / "download"
                if cache.is_file():
                    shutil.copyfile(cache, candidate)
                else:
                    subprocess.run(["curl", "-q", "--proto", "=https", "-fLsS", "--retry", "3",
                                    url, "-o", candidate], check=True)
                if hashlib.sha256(candidate.read_bytes()).hexdigest() != sha:
                    raise RuntimeError(f"SHA-256 inválido: {name}")
                candidate.replace(path)
        elif hashlib.sha256(path.read_bytes()).hexdigest() != sha:
            raise RuntimeError(f"SHA-256 inválido: {path}")
    host = APP / "offline/host.py"
    host.parent.mkdir(exist_ok=True)
    shutil.copyfile(ROOT / "offline/speech.py", host.parent / "speech.py")
    shutil.copyfile(ROOT / "models/Apache-2.0.txt", APP / "Kokoro-Apache-2.0.txt")
    shutil.copyfile(ROOT / "offline/host.py", host)
    launcher.write_text("#!/bin/sh\nexec " + shlex.join([str(python), "-I", str(host)]) + "\n")
    launcher.chmod(0o700)
    directory.mkdir(parents=True, exist_ok=True)
    file.write_text(json.dumps(manifest, indent=2))
    shutil.copytree(ROOT / "dist/Leitor-local", APP / "Leitor-local", dirs_exist_ok=True)
    print(file, extension, APP / "Leitor-local")


if __name__ == "__main__":
    install()
