# Read X posts

Click the speaker beside Share on X Home to hear one public post. You can also listen from a copied link using the toolbar icon. The extension generates speech on your device with Kokoro-82M and its American English Michael voice. The reader is free. You can use a public link without signing in to X.

<p>
  <img src="docs/popup.png" width="49%" alt="Light theme with a public post link ready to play">
  <img src="docs/playback.png" width="49%" alt="Dark theme with playback in progress at 1.5 times normal speed">
</p>

**Version 0.17.2** · [Build the extension](#build-from-source) to try it in Chrome. The build includes the model, voice and US English pronunciation data. [Third-party notices](THIRD_PARTY_NOTICES.md) cover the packaged components.

**On X Home, click the speaker beside Share.** The selected post starts preparing in the background. Click the same control to pause, resume or replay. Choose a different post to switch immediately. If **Play when ready** is off, click the play triangle when preparation finishes. A red retry icon means the lookup or playback failed.

The speaker works without clipboard access. Hovering over it briefly loads local pronunciation files. Only clicking starts a post lookup. The reader skips embedded quotes and posts with recognized protected-account markers. The speaker also works on the newer Home layout with compact timestamps and grouped icons. If the row is too narrow, look beside the author. Rows without a clear post link are skipped.

**Missing speakers after installing or updating?** Refresh the X tab with **⌘R** on Mac or **Ctrl+R** on Windows or Linux. Switching views within X can leave the old page loaded. In Chrome 127 or later, right-click the extension icon and choose **Show player** on Home to recheck the buttons. The player distinguishes a missing page script from a connected timeline with no supported posts. In **chrome://extensions → Read X posts → Details**, check that the active copy is 0.17.2 and has access to **x.com**. Reload Home after changing access. The toolbar also works with a copied public link.

[See the speaker in a sample timeline](docs/home.png)

**Or copy a public X post link and left-click the toolbar icon.** On a fresh install in Chrome 127 or later, allow Chrome’s clipboard request to start listening without opening the player. If you decline, you can still paste manually. The amber countdown shows preparation time and the blue countdown shows listening time left.

**Click the toolbar icon again to pause or resume.** This works with the same post number, an empty clipboard or unrelated text. It keeps your position and speed. During preparation, another click leaves the same post loading. Click with a different public X link to replace the current post immediately, even while preparing. The new post starts at 1×. A video link selects the accompanying post text. The reader does not play or transcribe the video.

**Press ← to go back 15 seconds or → to skip ahead 15 seconds.** Two presses move 30 seconds, even at 2×. Each press moves along the audio timeline and keeps a paused post paused. Rewinding stops at the beginning. Skipping to the end finishes the post. Up and Down have no playback action.

**Press C to turn subtitles on or off.** The current phrase appears in the open player or floats on the listening page when the player is closed. Press C again to hide it. The reader remembers your choice.

**Press Shift + > to speed up or Shift + < to slow down.** Each press moves one step through 1×, 1.25×, 1.5× and 2×. The speed, skip and subtitle shortcuts work in the player and on the regular webpage where you start or resume a post. Keep that page focused. Typing fields, other tabs and browser pages such as chrome://extensions keep their own keys. Space controls playback inside the player. On the page, Enter and Space activate a focused speaker like any other button. Your computer’s media key can control playback when Chrome routes it to the reader.

[**Right-click the icon → ▶︎ Show player**](docs/show-player.png) for pause, speed, seeking, subtitles, manual paste and settings. Opening these controls never checks the clipboard or changes posts. Click outside to dismiss them. A red **!** on the icon means the post could not be read. Open the player for the explanation and retry.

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

## Listen

- **Paste & Play** starts a copied link. **Play** uses the link already in the field.
- Pin **Read X posts** to see the estimated preparation time, then the listening time left at your chosen speed. The countdown pauses with the audio and updates when you seek using the progress bar.
- Subtitles start off unless you previously switched them on. Press **C** or select **Subtitles** to enable them. While the popup is open, the current phrase appears below the link. Close the popup and the phrase floats in the upper right of the same tab, even if you closed it while audio was preparing. Reopen the popup to bring the text back inside. Click the floating text or use **Subtitles** to turn both views off. The extension remembers your choice.
- Open **?** for shortcuts, theme and **Play when ready**. This switch starts on. Turn it off before or during preparation to wait for Play.

The text comes from an independent service. Some deleted, private or truncated posts and articles are unavailable. The extension reads one post at a time and skips replies and linked threads. Preparation time depends on post length and hardware. The extension checks supported graphics hardware and falls back to the processor when necessary.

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
