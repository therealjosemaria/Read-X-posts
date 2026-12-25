# Read X posts 0.17.2

Open chrome://extensions, enable Developer mode and choose Load unpacked. Select this folder containing manifest.json. To update an existing copy, replace its files and click Reload on the **Read X posts** card.

**On X Home, click the speaker beside Share.** The selected post starts preparing in the background. Click the same control to pause, resume or replay. Choose a different post to switch immediately. If **Play when ready** is off, click the play triangle when preparation finishes. A red retry icon means the lookup or playback failed.

The speaker works without clipboard access. Hovering over it briefly loads local pronunciation files. Only clicking starts a post lookup. The reader skips embedded quotes and posts with recognized protected-account markers. The speaker also works on the newer Home layout with compact timestamps and grouped icons. If the row is too narrow, look beside the author. Rows without a clear post link are skipped.

**Missing speakers after installing or updating?** Refresh the X tab with **⌘R** on Mac or **Ctrl+R** on Windows or Linux. Switching views within X can leave the old page loaded. In Chrome 127 or later, right-click the extension icon and choose **Show player** on Home to recheck the buttons. The player distinguishes a missing page script from a connected timeline with no supported posts. In **chrome://extensions → Read X posts → Details**, check that the active copy is 0.17.2 and has access to **x.com**. Reload Home after changing access. The toolbar also works with a copied public link.

**Or copy a public X post link and left-click the toolbar icon.** On a fresh install in Chrome 127 or later, allow Chrome’s clipboard request to start listening without opening the player. If you decline, you can still paste manually. The amber countdown shows preparation time and the blue countdown shows listening time left.

**Click the toolbar icon again to pause or resume.** This works with the same post number, an empty clipboard or unrelated text. It keeps your position and speed. During preparation, another click leaves the same post loading. Click with a different public X link to replace the current post immediately, even while preparing. The new post starts at 1×. A video link selects the accompanying post text. The reader does not play or transcribe the video.

**Press ← to go back 15 seconds or → to skip ahead 15 seconds.** Two presses move 30 seconds, even at 2×. Each press moves along the audio timeline and keeps a paused post paused. Rewinding stops at the beginning. Skipping to the end finishes the post. Up and Down have no playback action.

**Press C to turn subtitles on or off.** The current phrase appears in the open player or floats on the listening page when the player is closed. Press C again to hide it. The reader remembers your choice.

**Press Shift + > to speed up or Shift + < to slow down.** Each press moves one step through 1×, 1.25×, 1.5× and 2×. The speed, skip and subtitle shortcuts work in the player and on the regular webpage where you start or resume a post. Keep that page focused. Typing fields, other tabs and browser pages such as chrome://extensions keep their own keys. Space controls playback inside the player. On the page, Enter and Space activate a focused speaker like any other button. Your computer’s media key can control playback when Chrome routes it to the reader.

**Right-click the icon → ▶︎ Show player** for pause, speed, seeking, subtitles, manual paste and settings. Opening these controls never checks the clipboard or changes posts. Click outside to dismiss them. A red **!** on the icon means the post could not be read. Open the player for the explanation and retry.

**? → Load copied X links on click** controls automatic lookup. Turn it off for manual paste. **? → Play when ready** starts on. Turn it off to prepare the post and open the controls for manual playback. Both preferences are saved locally. The reader checks the clipboard only on request and never watches for changes in the background.

Background clicks and **Show player** work in Chrome 127 and later. Chrome 116–126 opens the player on a toolbar click. Updates preserve your previous clipboard choice. If automatic loading is off, use **? → Load copied X links on click** or **Enable & Play** to turn it on.

**Manual paste** works without clipboard access. Paste into the field with **⌘V** on Mac or **Ctrl+V** on Windows or Linux and press **Play**. The arrow menu also offers **Paste** and **Paste & Play** for one-time use. Neither turns on automatic lookup.

When you start a new post, FxTwitter receives the post number and sees your IP address. The extension strips handles and tracking parameters from pasted links. Speech runs locally. **Stop** clears the link and current audio. See the [privacy policy](PRIVACY.md).

**Posts in other languages.** If the post is in another language, the reader checks for an English translation and uses it for both speech and subtitles. If none is available, a red message appears below the link. Edit, replace or clear the link to dismiss it. You can also retry the same post.

FxTwitter can use X’s translation or another translation service, so wording may differ from **Show translation** on X. Very short or mixed-language posts can be hard to identify. A translated caption cannot stand in for an entire attached article. The reader can still read English articles.

**Why does Chrome say “read and change your data”?** The extension adds a button to post action rows on X Home. Its page script is limited to `https://x.com/*` so the buttons also appear when you navigate to Home without reloading. Only on Home does it watch for new rows and check their timestamp or author links, action buttons and protected-account markers. It does not extract timeline text, change your posts or edit your account. After updating, approve X site access if Chrome asks and refresh any open X tabs.

Toolbar actions still grant temporary access to the current tab through `activeTab`. On other sites, optional `scripting` allows speed, skip and subtitle shortcuts and floating captions. On X the bundled page script can provide the same controls. The shortcuts disconnect when you stop or finish a post, replace it or leave the page. The player controls work even when Chrome blocks scripts on the page.

The `storage` permission lets Chrome remember a pending first click after installation or upgrade. The reader clears this setup marker after use. It contains no links, clipboard contents or listening history.

The `offscreen` permission lets the reader complete an approved paste, prepare speech and play with the popup closed. The `contextMenus` permission adds **Show player** only to the toolbar icon’s menu. The extension uses ordinary cross-origin requests allowed by FxTwitter, without a host permission for the lookup service. If the service changes its browser access policy, lookup may stop working. The extension has no history, identity or geolocation permission.

The bar shows preparation progress, then audio position. Click or drag it to seek. Open the question mark in the lower-right corner for keyboard shortcuts, theme and automatic playback. Auto follows the system appearance. Light and Dark override it. The theme and automatic playback preference are saved locally.

Pin **Read X posts** to see the countdown even with the popup closed. Amber shows estimated preparation time. Blue shows listening time left at your current speed. It pauses with the audio, updates when you seek or change speed, and clears when you stop or finish. Hover over the icon for the full time when the badge shows rounded minutes.

Open **?** to find the **Play when ready** switch. It starts on (**I**). Switch it off (**O**) before pressing Play or during preparation to wait for **Audio ready**. Inside the player, press **Play** or **Space** to listen without preparing the post again. The extension remembers this setting on your device.

## Local voice

The extension includes Kokoro-82M v1.0 by hexgrad and Michael (`am_michael`), an American English voice. The model and voice come from onnx-community's conversion under the Apache License 2.0. The build keeps the original files intact and creates five additional graphs for local processing. The extension folder includes the license in `Apache-2.0.txt`, the sources and modifications in `SOURCES.txt`, and additional terms in `THIRD_PARTY_NOTICES.md`.

Misaki.js prepares US English pronunciations and ONNX Runtime Web generates speech locally. Names and words with multiple meanings can sound different from earlier versions. All voice files ship with the extension. See the `misaki/` folder for its licenses and notices.

**Checking GPU…** appears when Chrome offers a hardware graphics processor. The extension runs two small calculations locally and compares them with results produced on the CPU during the build. **Preparing on GPU + CPU** means the graphics processor handles the heavy voice synthesis layers while the CPU handles text, timing, upsampling and final audio reconstruction. Actual preparation time varies by device and post length.

**Preparing on CPU** means the original local CPU version is running. The player uses it if WebGPU is unavailable, the check fails, the GPU stalls or the audio signal shows severe clipping or invalid values. If this happens partway through, the player keeps completed passages and retries the unfinished work on CPU. Reloading the extension allows another GPU check. All modes use the same bundled Michael voice and prepare the full post before playback.

## Privacy

Chrome manages clipboard permission. In manual mode, the extension requests removal after each paste action. With automatic lookup enabled, it keeps the permission until you switch the feature off or revoke access in Chrome.

Subtitles start off unless you previously switched them on. Press **C** or select **Subtitles** to enable them. While the popup is open, the current phrase appears below the link. Close the popup and the phrase floats in the upper right of the same tab, even if you closed it while audio was preparing. Reopen the popup to bring the text back inside. Click the floating text or use **Subtitles** to turn both views off. The extension remembers your choice.
