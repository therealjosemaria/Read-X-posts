"""Package only the extension files, including the offline speech runtime."""
import json
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

dist = Path(__file__).resolve().parents[1] / "dist"
files = """README.md manifest.json worker.js player.html reader.html reader.css reader-core.js post-link.js
app.js clipboard.js overlay.js michael.js synthesis.js model_quantized.onnx am_michael.bin
features.onnx residuals-1.onnx upsample.onnx residuals-2.onnx waveform.onnx gpu-check.bin
acceleration.mjs ort.webgpu.bundle.min.mjs ort-wasm-simd-threaded.jsep.mjs ort-wasm-simd-threaded.jsep.wasm
tokenizer.json ort.wasm.bundle.min.mjs ort-wasm-simd-threaded.mjs
ort-wasm-simd-threaded.wasm phonemizer.js Apache-2.0.txt SOURCES.txt
ORT-LICENSE.txt ORT-NOTICES.txt ESPEAK-COPYING.txt""".split()
manifest = json.loads((dist / "Read-X-posts/manifest.json").read_text())
files += sorted(set(manifest["icons"].values()) | set(manifest["action"]["default_icon"].values()))
files += ["LICENSE", "PRIVACY.md", "THIRD_PARTY_NOTICES.md"]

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
