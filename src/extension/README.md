# Read X posts 0.15.0

Open chrome://extensions, enable Developer mode and choose Load unpacked. Select this folder containing manifest.json. To update an existing copy, replace its files and click Reload on the **Read X posts** card.

On first use, choose **Paste manually** or **Enable auto-fill**. Change your choice under **? → Clipboard & privacy**.

With an empty field, **Paste & Play** reads the current clipboard and starts a valid post. With a link already in the field, **Play** uses that link. Open the arrow beside the button to choose **Paste** (fill only) or **Paste & Play** (replace and start). Invalid clipboard text leaves the field unchanged.

Copy a public X post link, open **Read X posts** and press **Play**. You can also paste the link manually. The bar shows preparation progress, then audio position. Click or drag it to seek. Open the question mark in the lower-right corner for keyboard shortcuts and the theme setting. Auto follows the system appearance. Light and Dark override it. The theme and automatic playback preference are saved locally.

Pin **Read X posts** in Chrome to see the countdown on its toolbar icon even when the popup is closed. The badge shows **…** while estimating or finishing, **1:16** for a minute and 16 seconds, or **42s** for 42 seconds. Longer estimates use rounded minutes. Hover over the icon for the full estimate. The badge clears when preparation finishes, fails or is canceled.

The switch below the link controls automatic playback. It starts on (**I**). Switch it off (**O**) before pressing Play or during preparation to wait for **Audio ready**. Press **Play** or **Space** to listen without preparing the post again. The extension remembers this setting on your device.

## Local voice

The extension includes Kokoro-82M v1.0 by hexgrad and Michael (`am_michael`), an American English voice. The model and voice come from onnx-community's conversion under the Apache License 2.0. The build keeps the original files intact and creates five additional graphs for local processing. The extension folder includes the license in `Apache-2.0.txt`, the sources and modifications in `SOURCES.txt`, and additional terms in `THIRD_PARTY_NOTICES.md`.

Misaki.js prepares US English pronunciations and ONNX Runtime Web generates speech locally. Names and words with multiple meanings can sound different from earlier versions. All voice files ship with the extension. See the `misaki/` folder for its licenses and notices.

**Checking GPU…** appears when Chrome offers a hardware graphics processor. The extension runs two small calculations locally and compares them with results produced on the CPU during the build. **Preparing on GPU + CPU** means the graphics processor handles the heavy voice synthesis layers while the CPU handles text, timing, upsampling and final audio reconstruction. Actual preparation time varies by device and post length.

**Preparing on CPU** means the original local CPU version is running. The player uses it if WebGPU is unavailable, the check fails, the GPU stalls or the audio signal shows severe clipping or invalid values. If this happens partway through, the player keeps completed passages and retries the unfinished work on CPU. Reloading the extension allows another GPU check. All modes use the same bundled Michael voice and prepare the full post before playback.

## Privacy

With auto-fill enabled, the extension checks the clipboard once when opened and idle. Either mode supports explicit paste actions. Only the post number is sent to FxTwitter when you press Play or Paste & Play. Optional floating subtitles use temporary access to the current page. Stop clears the prepared audio. See PRIVACY.md and THIRD_PARTY_NOTICES.md in this folder.
