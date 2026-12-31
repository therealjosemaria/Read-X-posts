# Offline reader

Use this optional Manifest V3 build to read English posts aloud or hear a Brazilian Portuguese translation. It runs in a Chromium browser with extension support, offscreen documents and WebAssembly SIMD. The standard Chrome builds have separate controls and data handling.

## Build and install

Use Node.js 22 or later and npm. From the repository root, run

```sh
npm ci --ignore-scripts
npm run models:local
npm run build:local
```

The models command installs the offline build's isolated pronunciation dependency. Setup contacts npm and Hugging Face. Model revisions are pinned and every downloaded model asset is checked against SHA-256. Allow about 600 MB for the unpacked extension, plus the model cache and dependencies. Keep the unpacked directory in place while using the extension.

1. Open the extensions page in Brave or Chrome and turn on Developer mode.
2. Disable other copies of Read X posts to avoid duplicate controls.
3. Choose **Load unpacked** and select `dist/Read-X-offline`.
4. Pin **Read X posts · Offline** and refresh existing X tabs.

For updates, repeat the build commands and reload the extension on the extensions page. Loading a different directory can create a separate extension with fresh settings. To switch back, disable the offline copy, enable the standard one and refresh X. Remove the offline copy from the extensions page before deleting its build directory.

## Listen

Click the speaker next to a visible post on Home, a status page, a reply, a repost, History (`/i/history`) or Likes in History (`/i/history/likes`). Each supported post gets its own control. The reader skips identifiable quotes, link previews, repost headers and protected accounts.

| Language | Default | Alternative |
| --- | --- | --- |
| Brazilian Portuguese | Piper · Faber | Kokoro · Dora |
| Original · English | Kokoro · Michael | Piper · LJ Speech |

Choose **Language** and **Model and voice** in the popup. Each language remembers its own selection. Changing either stops playback. Click the post again to use the new voice. Piper is generally faster. Kokoro can take several seconds to start, especially on slower CPUs. The first click loads packaged assets. Hovering can preload them.

- Click again to pause, resume or cancel preparation. Choosing another post stops the previous one.
- Use Space to play or pause, arrow keys to skip 15 seconds, Shift with comma or period for speed and C for subtitles. Help contains theme and automatic playback settings.
- Duration grows as passages become available. Seeking is limited to generated audio. The reader releases its models and audio after 90 seconds of inactivity. Click again to restart.

The reader uses visible text only, up to 12,000 characters. Expand truncated posts before listening. Trailing ellipses can also trigger a warning. There is no OCR or media transcription. X layout changes may affect detection. The translation model expects English. Text labeled Portuguese by X bypasses translation. Check names, numbers and context against the original.

## Privacy and permissions

Only the X content script runs on pages. It reads the post body on a trusted click. The post identifier stays in the extension for playback controls. A dedicated worker uses bundled models and WebAssembly. Extension network connections are limited to its own files. X itself still needs network access.

The extension uses `storage` for preferences and `offscreen` for playback while the popup is closed. Audio and captions stay in memory. The reader has no browsing history permission and stores no reading history.

## Test

Run `npm test` for the Node suite. For optional end-to-end checks, install Playwright for Python in a test environment and set `BROWSER_PATH` to a Chromium browser executable. With no override, install the Playwright Chromium browser with `python -m playwright install chromium`. Build the extension first.

```sh
python -m pip install playwright==1.66.1
python offline/check_audio.py
python offline/check.py
python offline/check_status.py
python offline/check_repost.py
python offline/check_voices.py
```

These checks use disposable profiles with muted audio. Synthetic X pages are intercepted locally. The tests exercise speech, translation, waveform levels, long posts, cancellation, navigation, model switching and persistence across restarts. To save the four synthetic WAV samples, set `READX_SAMPLES` to an existing output directory before running `check_audio.py`.

## Model credits

- [Helsinki-NLP OPUS-MT English to Portuguese](https://huggingface.co/Helsinki-NLP/opus-mt-tc-big-en-pt), Tiedemann and Thottingal, 2020. [Quantized ONNX conversion by client-onnx-hub](https://huggingface.co/client-onnx-hub/opus-mt-tc-big-en-pt/tree/9fd5fde23074f8b5d44e6525753db67c35792785), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The reader uses the Brazilian target tag `>>pob<<` and greedy decoding.
- [Piper Faber medium](https://huggingface.co/rhasspy/piper-voices/blob/b35e8d70c72a6e090b48d2886a80bce91d8a9593/pt/pt_BR/faber/medium/MODEL_CARD) and [LJ Speech medium](https://huggingface.co/rhasspy/piper-voices/blob/b35e8d70c72a6e090b48d2886a80bce91d8a9593/en/en_US/ljspeech/medium/MODEL_CARD), 22,050 Hz. Their model cards describe CC0 and public-domain recordings respectively.
- [Kokoro 82M ONNX](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/tree/1939ad2a8e416c0acfeecc08a694d14ef25f2231), Apache 2.0. [Dora and Michael](https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md) produce 24,000 Hz speech.
- [espeak-phonemizer](https://www.npmjs.com/package/espeak-phonemizer/v/0.2.0) provides local phonemes for both engines. The Kokoro adapter follows the [Misaki eSpeak mapping](https://github.com/hexgrad/misaki/blob/main/misaki/espeak.py). See [third-party notices](THIRD_PARTY_NOTICES.md) before redistributing any build.
