# Read X posts 0.16.5

Open chrome://extensions, enable Developer mode and choose Load unpacked. Select this folder containing manifest.json. To update an existing copy, replace its files and click Reload on the **Read X posts** card.

Paste into the link field with **⌘V** on Mac or **Ctrl+V** on Windows or Linux, then press **Play**. This works without clipboard permission. **Paste & Play** asks Chrome for optional clipboard access when needed. Choose **Allow** once for that request. Even if Chrome closes the popup, the player checks the clipboard for a supported link and starts preparing the post. By default, playback starts when ready. If the same post is already prepared, the player reuses its audio. For automatic detection on opening the idle popup, choose **? → Clipboard & privacy → Auto-fill**. Auto-fill is off by default.

When you start a new post, FxTwitter receives the post number and sees your IP address. The extension strips handles and tracking parameters from pasted links. Speech runs locally. **Stop** clears the link and current audio. See the [privacy policy](PRIVACY.md).

**Posts in other languages.** Press **Play** as usual. If the post is in another language, the reader checks for an English translation and uses it for both speech and subtitles. If none is available, a red message appears below the link. Edit, replace or clear the link to dismiss it. You can also retry the same post.

FxTwitter can use X’s translation or another translation service, so wording may differ from **Show translation** on X. Very short or mixed-language posts can be hard to identify. A translated caption cannot stand in for an entire attached article. The reader can still read English articles.

**Why does Chrome say “read and change your data”?** When you open the extension, Chrome grants temporary access to the current tab through `activeTab`. Read X posts uses that access only to add, update and remove floating subtitles while subtitles are on. It doesn’t read the page’s text, change your form entries or edit your X account. The post comes from the link you provide.

The other required permission, `offscreen`, lets audio continue with the popup closed. The extension uses ordinary cross-origin requests allowed by FxTwitter, without persistent host permissions. If the service changes its browser access policy, lookup may stop working. The extension has no history, identity or geolocation permission.

With an empty field, **Paste & Play** reads the current clipboard and starts a valid post. With a link already in the field, **Play** uses that link. Open the arrow beside the button to choose **Paste** (fill only) or **Paste & Play** (replace and start). Invalid clipboard text leaves the field unchanged.

The bar shows preparation progress, then audio position. Click or drag it to seek. Open the question mark in the lower-right corner for keyboard shortcuts, theme and automatic playback. Auto follows the system appearance. Light and Dark override it. The theme and automatic playback preference are saved locally.

Pin **Read X posts** to see the countdown even with the popup closed. Amber shows estimated preparation time. Blue shows listening time left at your current speed. It pauses with the audio, updates when you seek or change speed, and clears when you stop or finish. Hover over the icon for the full time when the badge shows rounded minutes.

Open **?** to find the **Reading will begin automatically** switch. It starts on (**I**). Switch it off (**O**) before pressing Play or during preparation to wait for **Audio ready**. Press **Play** or **Space** to listen without preparing the post again. The extension remembers this setting on your device.

## Local voice

The extension includes Kokoro-82M v1.0 by hexgrad and Michael (`am_michael`), an American English voice. The model and voice come from onnx-community's conversion under the Apache License 2.0. The build keeps the original files intact and creates five additional graphs for local processing. The extension folder includes the license in `Apache-2.0.txt`, the sources and modifications in `SOURCES.txt`, and additional terms in `THIRD_PARTY_NOTICES.md`.

Misaki.js prepares US English pronunciations and ONNX Runtime Web generates speech locally. Names and words with multiple meanings can sound different from earlier versions. All voice files ship with the extension. See the `misaki/` folder for its licenses and notices.

**Checking GPU…** appears when Chrome offers a hardware graphics processor. The extension runs two small calculations locally and compares them with results produced on the CPU during the build. **Preparing on GPU + CPU** means the graphics processor handles the heavy voice synthesis layers while the CPU handles text, timing, upsampling and final audio reconstruction. Actual preparation time varies by device and post length.

**Preparing on CPU** means the original local CPU version is running. The player uses it if WebGPU is unavailable, the check fails, the GPU stalls or the audio signal shows severe clipping or invalid values. If this happens partway through, the player keeps completed passages and retries the unfinished work on CPU. Reloading the extension allows another GPU check. All modes use the same bundled Michael voice and prepare the full post before playback.

## Privacy

The extension requests clipboard access only for its paste buttons, the corresponding keyboard action or Auto-fill. In manual mode it releases that access after reading.

Subtitles start on. While the popup is open, the current phrase appears below the link. Close the popup and the phrase floats in the upper right of the same tab, even if you closed it while audio was preparing. Reopen the popup to bring the text back inside. Click the floating text or use **Subtitles** to turn both views off. The extension remembers your choice.

Chrome may ask for optional scripting access when you play or resume a post with subtitles on or turn them on for a current post. With **Paste & Play**, Chrome can combine this with the clipboard request. If Chrome blocks the overlay, captions still work in the popup. Turning subtitles off asks Chrome to release scripting access.
