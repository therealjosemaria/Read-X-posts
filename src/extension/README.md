# Read X posts 0.16.6

Open chrome://extensions, enable Developer mode and choose Load unpacked. Select this folder containing manifest.json. To update an existing copy, replace its files and click Reload on the **Read X posts** card.

**Copy a public X link and click the toolbar icon.** The first time, choose **Enable & Play** and allow clipboard access if Chrome asks. The reader loads that post even if Chrome closes the popup for permission. From then on, opening the idle reader checks the clipboard once, fetches a supported post and prepares its audio. Reading starts when the audio is ready.

**? → Load copied X links on open** controls automatic lookup. Switch it off for manual paste. **? → Play when ready** independently controls whether prepared audio starts immediately. You can load a post automatically and wait to press Play.

Opening the popup preserves a post that is loading, playing, paused or ready. After playback finishes or fails, only a different post starts automatically. The reader ignores unrelated clipboard text and never monitors copying in the background. If you used the older Auto-fill setting, choose **Enable & Play** once to allow automatic lookup.

**Manual paste** works without clipboard access. Paste into the field with **⌘V** on Mac or **Ctrl+V** on Windows or Linux and press **Play**. The arrow menu also offers **Paste** and **Paste & Play** for one-time use. Neither turns on automatic lookup.

When you start a new post, FxTwitter receives the post number and sees your IP address. The extension strips handles and tracking parameters from pasted links. Speech runs locally. **Stop** clears the link and current audio. See the [privacy policy](PRIVACY.md).

**Posts in other languages.** If the post is in another language, the reader checks for an English translation and uses it for both speech and subtitles. If none is available, a red message appears below the link. Edit, replace or clear the link to dismiss it. You can also retry the same post.

FxTwitter can use X’s translation or another translation service, so wording may differ from **Show translation** on X. Very short or mixed-language posts can be hard to identify. A translated caption cannot stand in for an entire attached article. The reader can still read English articles.

**Why does Chrome say “read and change your data”?** When you open the extension, Chrome grants temporary access to the current tab through `activeTab`. Read X posts uses that access only to add, update and remove floating subtitles while subtitles are on. It doesn’t read the page’s text, change your form entries or edit your X account. The post comes from the link you provide.

The other required permission, `offscreen`, lets audio continue with the popup closed. The extension uses ordinary cross-origin requests allowed by FxTwitter, without persistent host permissions. If the service changes its browser access policy, lookup may stop working. The extension has no history, identity or geolocation permission.

The bar shows preparation progress, then audio position. Click or drag it to seek. Open the question mark in the lower-right corner for keyboard shortcuts, theme and automatic playback. Auto follows the system appearance. Light and Dark override it. The theme and automatic playback preference are saved locally.

Pin **Read X posts** to see the countdown even with the popup closed. Amber shows estimated preparation time. Blue shows listening time left at your current speed. It pauses with the audio, updates when you seek or change speed, and clears when you stop or finish. Hover over the icon for the full time when the badge shows rounded minutes.

Open **?** to find the **Play when ready** switch. It starts on (**I**). Switch it off (**O**) before pressing Play or during preparation to wait for **Audio ready**. Press **Play** or **Space** to listen without preparing the post again. The extension remembers this setting on your device.

## Local voice

The extension includes Kokoro-82M v1.0 by hexgrad and Michael (`am_michael`), an American English voice. The model and voice come from onnx-community's conversion under the Apache License 2.0. The build keeps the original files intact and creates five additional graphs for local processing. The extension folder includes the license in `Apache-2.0.txt`, the sources and modifications in `SOURCES.txt`, and additional terms in `THIRD_PARTY_NOTICES.md`.

Misaki.js prepares US English pronunciations and ONNX Runtime Web generates speech locally. Names and words with multiple meanings can sound different from earlier versions. All voice files ship with the extension. See the `misaki/` folder for its licenses and notices.

**Checking GPU…** appears when Chrome offers a hardware graphics processor. The extension runs two small calculations locally and compares them with results produced on the CPU during the build. **Preparing on GPU + CPU** means the graphics processor handles the heavy voice synthesis layers while the CPU handles text, timing, upsampling and final audio reconstruction. Actual preparation time varies by device and post length.

**Preparing on CPU** means the original local CPU version is running. The player uses it if WebGPU is unavailable, the check fails, the GPU stalls or the audio signal shows severe clipping or invalid values. If this happens partway through, the player keeps completed passages and retries the unfinished work on CPU. Reloading the extension allows another GPU check. All modes use the same bundled Michael voice and prepare the full post before playback.

## Privacy

Chrome manages clipboard permission. In manual mode, the extension requests removal after each paste action. With automatic lookup enabled, it keeps the permission until you switch the feature off or revoke access in Chrome.

Subtitles start on. While the popup is open, the current phrase appears below the link. Close the popup and the phrase floats in the upper right of the same tab, even if you closed it while audio was preparing. Reopen the popup to bring the text back inside. Click the floating text or use **Subtitles** to turn both views off. The extension remembers your choice.

Chrome may ask for optional scripting access when you play or resume a post with subtitles on or turn them on for a current post. With subtitles on, **Enable & Play**, **Paste & Play** and the copied-link switch can request scripting and clipboard access together. If Chrome blocks the overlay, captions still work in the popup. Turning subtitles off asks Chrome to release scripting access.
