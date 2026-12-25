"""Package only the extension files, including the offline speech runtime."""
import json
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

dist = Path(__file__).resolve().parents[1] / "dist"
files = """README.md manifest.json worker.js cube.js player.html reader.html reader.css reader-core.js post-link.js
app.js feed.js speed-keys.js overlay.js michael.js synthesis.js model_quantized.onnx am_michael.bin
features.onnx residuals-1.onnx upsample.onnx residuals-2.onnx waveform.onnx gpu-check.bin
acceleration.mjs ort.webgpu.bundle.min.mjs ort-wasm-simd-threaded.jsep.mjs ort-wasm-simd-threaded.jsep.wasm
tokenizer.json ort.wasm.bundle.min.mjs ort-wasm-simd-threaded.mjs
ort-wasm-simd-threaded.wasm pronunciation.mjs Apache-2.0.txt SOURCES.txt
ORT-LICENSE.txt ORT-NOTICES.txt""".split()
misaki = json.loads(Path(__file__).with_name("misaki-files.json").read_text())
for name in misaki:
    original = dist.parent / "node_modules/misaki-js" / name
    if original.read_bytes() != (dist / "Read-X-posts/misaki" / name).read_bytes():
        raise ValueError("Misaki file differs from installed package: " + name)
    files.append("misaki/" + name)
manifest = json.loads((dist / "Read-X-posts/manifest.json").read_text())
files += sorted(set(manifest["icons"].values()) | set(manifest["action"]["default_icon"].values()))
files += [f"icons/{rate}x-{size}.png" for rate in ("1", "1.2", "1.5", "2")
          for size in manifest["action"]["default_icon"]]
files += ["LICENSE", "PRIVACY.md", "THIRD_PARTY_NOTICES.md"]

# Keep the unpacked extension and both release archives on the same allowlist.
unpacked = dist / "Read-X-posts"
present = {p.relative_to(unpacked).as_posix() for p in unpacked.rglob("*")
           if p.is_file() and p.name != ".DS_Store" and "_metadata" not in p.parts}
if present != set(files):
    raise ValueError(f"Unexpected or missing build files: {sorted(present ^ set(files))}")
if {"phonemizer.js", "ESPEAK-COPYING.txt"} & present:
    raise ValueError("Legacy pronunciation files in release")

# A manual install extracts to one folder. Chrome's upload expects manifest.json at the root.
for filename, prefix in [("Read-X-posts-Chrome.zip", "Read-X-posts/"), ("Read-X-posts-Store.zip", "")]:
    target = dist / filename
    temporary = target.with_suffix(".zip.tmp")
    with ZipFile(temporary, "w", compression=ZIP_DEFLATED) as archive:
        for name in files:
            archive.write(dist / "Read-X-posts" / name, prefix + name)
    with ZipFile(temporary) as archive:
        if sorted(archive.namelist()) != sorted({prefix + n for n in files}):
            raise ValueError("Missing or duplicate files")
        for name in files:
            if archive.read(prefix + name) != (dist / "Read-X-posts" / name).read_bytes():
                raise ValueError("Package mismatch in " + name)
    temporary.replace(target)
    print(f"Verified {len(files)} files in {target.name} ({target.stat().st_size} bytes)")
