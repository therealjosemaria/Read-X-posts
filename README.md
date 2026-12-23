# Read X posts

Listen to a public X post in Chrome. Paste the link, press **Play**, then close the popup and keep listening. The extension generates speech on your device with Kokoro-82M and its American English Michael voice. No account or subscription is required.

<p>
  <img src="docs/popup.png" width="49%" alt="Light theme with a public post link ready to play">
  <img src="docs/playback.png" width="49%" alt="Dark theme with playback in progress at 1.5 times normal speed">
</p>

**Version 0.15.0** · [Build the extension](#build-from-source) to try it in Chrome. The build includes the model, voice and US English pronunciation data. [Third-party notices](THIRD_PARTY_NOTICES.md) cover the packaged components.

On first use, choose **Paste manually** or **Enable auto-fill**. With auto-fill, the extension checks your clipboard once when you open the idle popup. You can change this under **? → Clipboard & privacy**. Starting a post sends its numeric identifier to FxTwitter to retrieve the available text. Speech is generated on your device. Read the [privacy policy](PRIVACY.md) for details.

## Listen

- **Paste & Play** starts a copied link. **Play** uses the link already in the field.
- The progress bar shows preparation, then lets you seek anywhere in the audio. Pin **Read X posts** to see an estimated countdown in the toolbar.
- Use **Space** to play or pause. **Shift + >** speeds up and **Shift + <** slows down, one step at a time from 1× through 1.25× and 1.5× to 2×.
- Enable **Subtitles** to follow along. On supported pages, captions float when you close the popup. Click the floating text to hide it.
- Use the switch to start automatically after preparation or wait for Play. Choose a theme under **?**.

The text comes from an independent service. Some deleted, private or truncated posts and articles are unavailable. The extension reads one post at a time and skips replies and linked threads. English works best. Preparation time depends on post length and hardware. The extension checks supported graphics hardware and falls back to the processor when necessary.

## Build from source

Use Chrome 116 or later, Node.js 22 or later with npm, and Python 3. Run the commands from the repository root in order.

| Command | What it does |
| --- | --- |
| `npm ci --ignore-scripts --no-audit --no-fund` | The Node package manager (npm) performs a clean install (ci) from the lockfile, replacing installed dependencies. The flags skip package install scripts, the audit request and funding messages. |
| `npm run models` | npm runs the named models task. It downloads missing voice assets from a pinned Hugging Face revision and verifies all three SHA-256 checksums. This is a developer step only. |
| `npm test` | npm runs the local extension tests with synthetic inputs. Run the models task first. |
| `npm run package:extension` | npm runs the packaging task. It verifies the models, builds the extension and checks both archives. |

In Chrome, open `chrome://extensions`, switch on **Developer mode**, select **Load unpacked** and choose the generated `dist/Read-X-posts` directory containing `manifest.json`. To update an unpacked install, replace the files in the folder Chrome already loads and click **Reload** on its card. Keeping the same folder preserves the extension ID and local preferences.

The manual installation archive is `dist/Read-X-posts-Chrome.zip`. The Chrome Web Store archive is `dist/Read-X-posts-Store.zip`. Each includes the model, voice and runtime. GitHub's automatic source archive needs the build steps above. Review [third-party distribution requirements](THIRD_PARTY_NOTICES.md) before sharing any binary build.

## Voice credits

The extension uses **Michael** (`am_michael`), an American English voice from [Kokoro-82M by hexgrad](https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md). The model and [Michael voice file](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/blob/1939ad2a8e416c0acfeecc08a694d14ef25f2231/voices/am_michael.bin) come from onnx-community's conversion under the [Apache License 2.0](models/Apache-2.0.txt). The build preserves the original files and generates five additional graphs for local processing. See [model sources and modifications](models/SOURCES.txt).

[Misaki.js](https://github.com/CrealikaCom/misaki-js) converts text into Kokoro's pronunciation symbols on your device. It replaces the former eSpeak NG component in 0.15.0. The same Michael voice may pronounce names, abbreviations and words with multiple meanings differently. The extension loads all pronunciation files from its own package.

## Contribute

[Report an issue](https://github.com/therealjosemaria/Read-X-posts/issues) or see [CONTRIBUTING.md](CONTRIBUTING.md) for the project layout and testing checklist. Original Read X posts code is licensed under [MIT](LICENSE). Third-party software and model files have [separate licenses](THIRD_PARTY_NOTICES.md).

**Read X posts** is an independent project with no affiliation to X, Google or FxTwitter.
