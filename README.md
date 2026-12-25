# Read X posts

Listen to a public X post in Chrome. After setup, copy a link and click the toolbar icon to listen in the background. The extension generates speech on your device with Kokoro-82M and its American English Michael voice. No account or subscription is required.

<p>
  <img src="docs/popup.png" width="49%" alt="Light theme with a public post link ready to play">
  <img src="docs/playback.png" width="49%" alt="Dark theme with playback in progress at 1.5 times normal speed">
</p>

**Version 0.16.7** · [Build the extension](#build-from-source) to try it in Chrome. The build includes the model, voice and US English pronunciation data. [Third-party notices](THIRD_PARTY_NOTICES.md) cover the packaged components.

**Copy a public X post link and left-click the icon.** The first time, choose **Enable & Play** and allow clipboard access. After setup, the next new link loads in the background at 1×. The amber countdown shows preparation time and the blue countdown shows time left to listen.

**To switch posts**, copy a different post link and click the icon again. This immediately replaces the previous post, even during preparation or playback. The same post number, a different sharing suffix or unrelated clipboard text leaves playback alone. A video link selects the post’s text. The reader does not transcribe or play the video.

[**Right-click the icon → ▶︎ Show player**](docs/show-player.png) for pause, speed, seeking, subtitles, manual paste and settings. Opening these controls never checks the clipboard or changes posts. Click outside to dismiss them. A red **!** on the icon means the post could not be read. Open the player for the explanation and retry.

**? → Load copied X links on click** controls automatic lookup. Turn it off for manual paste. **? → Play when ready** starts on. Turn it off to prepare the post and open the controls for manual playback. Both preferences are saved locally. The reader checks the clipboard only on request and never watches for changes in the background.

The background shortcut and **Show player** work in Chrome 127 and later. Chrome 116–126 uses the toolbar popup for both loading and controls. People who already enabled automatic loading in 0.16.6 can keep using it. An older fill-only setting still requires **Enable & Play**.

**Manual paste** works without clipboard access. Paste into the field with **⌘V** on Mac or **Ctrl+V** on Windows or Linux and press **Play**. The arrow menu also offers **Paste** and **Paste & Play** for one-time use. Neither turns on automatic lookup.

When you start a new post, FxTwitter receives the post number and sees your IP address. The extension strips handles and tracking parameters from pasted links. Speech runs locally. **Stop** clears the link and current audio. See the [privacy policy](PRIVACY.md).

**Posts in other languages.** If the post is in another language, the reader checks for an English translation and uses it for both speech and subtitles. If none is available, a red message appears below the link. Edit, replace or clear the link to dismiss it. You can also retry the same post.

FxTwitter can use X’s translation or another translation service, so wording may differ from **Show translation** on X. Very short or mixed-language posts can be hard to identify. A translated caption cannot stand in for an entire attached article. The reader can still read English articles.

**Why does Chrome say “read and change your data”?** When you invoke the extension, Chrome grants temporary access to the current tab through `activeTab`. Read X posts uses that access only to add, update and remove floating subtitles while subtitles are on. It doesn’t read the page’s text, change your form entries or edit your X account. The post comes from the link you provide.

The `offscreen` permission lets the reader complete an approved paste, prepare speech and play with the popup closed. The `contextMenus` permission adds **Show player** only to the toolbar icon’s menu. The extension uses ordinary cross-origin requests allowed by FxTwitter, without persistent host permissions. If the service changes its browser access policy, lookup may stop working. The extension has no history, identity or geolocation permission.

## Listen

- **Paste & Play** starts a copied link. **Play** uses the link already in the field.
- Pin **Read X posts** to see the estimated preparation time, then the listening time left at your chosen speed. The countdown pauses with the audio and updates when you seek using the progress bar.
- Use **Space** to play or pause. **Shift + >** speeds up and **Shift + <** slows down, one step at a time from 1× through 1.25× and 1.5× to 2×.
- Subtitles start off unless you previously switched them on. Select **Subtitles** to enable them. While the popup is open, the current phrase appears below the link. Close the popup and the phrase floats in the upper right of the same tab, even if you closed it while audio was preparing. Reopen the popup to bring the text back inside. Click the floating text or use **Subtitles** to turn both views off. The extension remembers your choice.
- Chrome may ask for optional scripting access when you start playback with subtitles on. If you decline or Chrome restricts the page, subtitles still work inside the popup. Turning them off asks Chrome to release scripting access.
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
