# Read X posts

> **Optional offline build for Brave on macOS** · [Setup and controls in Portuguese](LEITOR-LOCAL.md). To read visible English posts in Brazilian Portuguese or English with Piper or Kokoro, run `npm ci --ignore-scripts`, `npm run build:local` and `python3 offline/register.py` with Node 22+, Python 3.9+ and uv installed. Setup downloads models and installs a per-user native host. Load `~/Library/Application Support/ReadXLocal/Leitor-local` unpacked in Brave and disable the standard extension to avoid duplicate controls. Covers Home, status threads, `/i/history` and `/i/history/likes`. The standard builds described below remain separate.

Click the speaker on a public post in your **X Home** feed to hear it read aloud in English. Read X posts adds a speaker button to each supported post. You can keep scrolling while you listen.

This free extension includes the open Kokoro speech model and Michael, its American English voice. Your computer generates the audio locally using its CPU and, when supported, its GPU. [Read the Chrome Web Store description](docs/store-listing.txt) or [browse the screenshots](docs/store/).

<p>
  <img src="docs/popup.png" width="49%" alt="Player at 1.2 times normal speed with the current subtitle">
  <img src="docs/playback.png" width="49%" alt="Keyboard shortcuts, theme and automatic playback settings">
</p>

**Version 0.19.4** · [Build from source](#build-from-source) · [Privacy policy](PRIVACY.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)

## Listen on X Home

<img src="docs/store/01-Click-to-listen.png" width="640" alt="Sample post with a red circle around the speaker at the bottom right beside Share">

1. Open [X Home](https://x.com/home) in Chrome. You may need to sign in to X to see the timeline. Choose a public post with a speaker beside Share. On narrow rows, look beside the author.
2. Click the speaker. The post starts playing as soon as its audio is ready. Click it again to pause, resume or replay. Click another post’s speaker to switch. Each new post starts at 1×.
3. Click **Read X posts** in the toolbar to see the controls. Opening the player leaves the current post, speed and position alone. The extension no longer accepts pasted links or reads your clipboard.

The player lets you drag the progress bar, change speed, pause, resume, replay, cancel preparation or stop. Hover over or click **?** for the speaker hint, shortcuts, theme and **Play when ready**. Turn off automatic playback to wait for Play after preparation.

Pin the extension to follow playback. The [toolbar cube](docs/cube.gif) turns to a white loading ring on black. The preparation estimate appears in black on white. If automatic playback is off, a play symbol appears when the audio is ready.

During playback, the whole face shows the time left in white. Changing speed turns the cube to show the new speed in black on white for 0.4 seconds, then it turns back to the updated time. Clicking or dragging the progress bar turns the cube to the new time. The arrow keys change the time in place. Each turn picks a random direction different from the last. Pausing freezes it. Hover for the full time and current speed. Stopping or finishing restores the original logo.

<img src="docs/toolbar.png" width="648" alt="Enlarged toolbar icons and their appearance on light and dark toolbars, from idle and loading through preparation and playback">

## Keyboard shortcuts

<img src="docs/store/05-Keyboard-shortcuts.png" width="640" alt="Keyboard with arrows pointing to Shift, C, comma, period, Space and both horizontal arrows. The table below lists each shortcut.">

| Shortcut | Action |
| --- | --- |
| Space | Play or pause prepared audio |
| Shift + comma (`<`) or Shift + period (`>`) | Move one step slower or faster through 1×, 1.2×, 1.5× and 2× |
| ← or → | Move back or forward 15 seconds per press |
| C | Toggle subtitles |

Use the shortcuts in the player or the X tab that started the post. Editing fields keep their normal keys. Space still activates a focused page button. Up and Down have no playback action. Chrome can also route your keyboard’s media play/pause key to the reader.

## Subtitles and troubleshooting

**Subtitles** start off unless you enabled them previously. They appear in the player while it’s open and float in the upper right of the original X page when it’s closed. Click the floating text or press **C** to hide it.

**No speaker?** After installing or updating, refresh your X tab with **⌘R** on Mac or **Ctrl+R** on Windows or Linux. Check access to x.com in the extension’s Chrome settings. The reader skips quoted cards, recognized protected accounts and rows without an unambiguous post link. It reads one post or attached article at a time. It does not transcribe video or follow an entire thread.

**Red retry icon on X or a ! on the toolbar?** Open the toolbar player for the error. Some posts are unavailable, incomplete or lack an English translation. Click the speaker to retry or select another post. Translations through FxTwitter can differ from X’s own wording.

The popup uses Inter, a typeface bundled with the extension under the SIL Open Font License 1.1. No font download or installation is needed.

## Privacy and permissions

Chrome’s site access notice covers adding controls to X. A bundled script on `https://x.com/*` recognizes navigation to Home, watches for post rows there and inserts the buttons. It checks links and controls locally without extracting timeline text or editing your account. It also handles playback shortcuts and optional floating subtitles on the selected X document.

Only a speaker activation can request a new post. Hover can prepare local pronunciation files. FxTwitter receives the selected post number and sees your network IP address. It can provide public text and an English translation. Your device generates the audio. The extension uses Chrome’s `offscreen` permission for local processing and background playback. No clipboard, tab-wide scripting, setup prompt or separate voice download is needed. See [the privacy policy](PRIVACY.md) for details.

[Speaker on a sample timeline](docs/home.png) · [Toolbar player](docs/show-player.png)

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
