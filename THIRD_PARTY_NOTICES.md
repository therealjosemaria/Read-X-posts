# Read X posts licensing and third-party notices

The MIT license in LICENSE covers original Read X posts code and documentation. Each third-party work retains its own terms. A complete installable extension includes additional licensed components.

| Component | Origin and terms |
| --- | --- |
| Kokoro-82M v1.0, tokenizer and Michael voice | [Pinned ONNX conversion by onnx-community](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/tree/1939ad2a8e416c0acfeecc08a694d14ef25f2231) of [Kokoro by hexgrad](https://huggingface.co/hexgrad/Kokoro-82M). Apache License 2.0. The model, tokenizer and voice are copied unchanged. Read X posts also derives five inference graphs and a reference check locally. See SOURCES.txt. |
| ONNX Runtime Web 1.22.0 | [Microsoft](https://github.com/microsoft/onnxruntime/tree/v1.22.0). MIT and upstream third-party notices in ORT-LICENSE.txt and ORT-NOTICES.txt. |
| Phonemizer.js 1.2.1 | [Xenova's wrapper](https://github.com/xenova/phonemizer.js/tree/6835144b7ee9043129222549c1ed2f6a27216278). Apache License 2.0. The browser bundle includes an eSpeak NG engine. |
| eSpeak NG | [Upstream engine and data](https://github.com/espeak-ng/espeak-ng). GNU General Public License, version 3 or later. See ESPEAK-COPYING.txt and the upstream file-specific notices. |

The notice files, including Apache-2.0.txt, are in the models directory of the source tree and at the root of the built extension. SOURCES.txt identifies the exact Michael voice file and lists the generated graphs. Each derived graph carries a modification notice in its ONNX model description. The source tree excludes the speech binaries and installed dependencies.

## Redistributing a build

Review the [GNU General Public License, especially sections 5 and 6](https://www.gnu.org/licenses/gpl-3.0.html) before distributing a build. The upstream project links above describe provenance. They do not establish a complete corresponding-source offer for the embedded engine. Identify the matching editable sources, data and build scripts, preserve all notices and provide corresponding source for the covered work under compatible terms. Review the combined work's licensing before distributing it. Do not label the complete download MIT-only.
