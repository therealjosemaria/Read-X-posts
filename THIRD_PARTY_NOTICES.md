# Read X posts licensing and third-party notices

The MIT license in LICENSE covers original Read X posts code and documentation. Each third-party work retains its own terms. A complete installable extension includes additional licensed components.

| Component | Origin and terms |
| --- | --- |
| Kokoro-82M v1.0, tokenizer and Michael voice | [Pinned ONNX conversion by onnx-community](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/tree/1939ad2a8e416c0acfeecc08a694d14ef25f2231) of [Kokoro by hexgrad](https://huggingface.co/hexgrad/Kokoro-82M). Apache License 2.0. The model, tokenizer and voice are copied unchanged. Read X posts also derives five inference graphs and a reference check locally. See SOURCES.txt. |
| Inter (Latin variable font) | Copyright 2016 The Inter Project Authors. [Inter](https://github.com/rsms/inter) is distributed under the SIL Open Font License 1.1. The extension includes the unmodified Latin upright WOFF2 from [Fontsource](https://www.npmjs.com/package/@fontsource-variable/inter/v/5.3.2), with its license in `Inter-OFL.txt`. |
| ONNX Runtime Web 1.22.0 | [Microsoft](https://github.com/microsoft/onnxruntime/tree/v1.22.0). MIT and upstream third-party notices in ORT-LICENSE.txt and ORT-NOTICES.txt. |
| misaki-js 0.2.0 | [Crealika's JavaScript port](https://github.com/CrealikaCom/misaki-js/tree/77b3faf88db8938089e4860adf46f9dad413541c), US English modules and part-of-speech tagger. Apache License 2.0. The build includes the upstream license and notices unchanged. |
| US pronunciation data | [Misaki by hexgrad](https://github.com/hexgrad/misaki) supplies the lexicons. [Peter Reid's US English model](https://huggingface.co/PeterReid/graphemes_to_phonemes_en_us) predicts pronunciations for unknown words. Both use Apache License 2.0. The [spaCy](https://github.com/explosion/spaCy) tokenizer rules use the MIT license. |

The source tree keeps the model and runtime notices in `models/`. The extension includes them at its root. `SOURCES.txt` identifies the exact Michael voice file and lists the generated graphs. Each derived graph carries a modification notice in its ONNX model description.

## Redistributing a build

Keep the root notices, `LICENSE`, `Inter-OFL.txt`, `Apache-2.0.txt`, `ORT-LICENSE.txt`, `ORT-NOTICES.txt`, and the complete `misaki/` directory with the build. The latter includes `LICENSE`, `NOTICE`, `THIRD_PARTY_NOTICES.md` and the upstream license texts under `licenses/`. The upstream notices describe the full library. This extension includes only the US English modules and data specified in `scripts/misaki-files.json`. No Spanish or British English models are packaged.

Read X posts has used Misaki.js since version 0.15.0. Earlier archives include Phonemizer.js and eSpeak NG and require a separate license review before redistribution.

## Optional offline browser build

The standard archives exclude these additional assets. The offline build includes the following components for local use. See [model credits and links](OFFLINE.md#model-credits) and [pinned revisions and checksums](scripts/offline-models.cjs).

- Helsinki-NLP OPUS-MT English to Portuguese, INT8 ONNX conversion by client-onnx-hub (CC BY 4.0). The reader selects Brazilian Portuguese without modifying weights.
- Kokoro 82M ONNX with Michael and Dora (Apache 2.0). Local phoneme handling follows the Misaki eSpeak mapping.
- Piper Faber and LJ Speech voice models. The voice cards identify CC0 and public-domain recordings respectively. Check voice and dataset terms separately before redistribution.
- espeak-phonemizer 0.2.0 and eSpeak NG (GPL-3.0-only) provide phonemes in WebAssembly. The build copies the package's license, third-party notices and build notes and omits the optional Russian dictionary. Review GPL obligations, including corresponding source, before distributing a compiled build. This repository does not ship a compiled offline archive.
