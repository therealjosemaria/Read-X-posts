# Read X posts 0.19.4

For an unpacked installation, open chrome://extensions, enable Developer mode and choose **Load unpacked**. Select this folder containing manifest.json. To update an existing copy, replace its files and click **Reload** on the Read X posts card.

## Listen on X Home

1. Open [X Home](https://x.com/home) in Chrome. You may need to sign in to X to see the timeline. Choose a public post with a speaker beside Share. On narrow rows, look beside the author.
2. Click the speaker. The post starts playing as soon as its audio is ready. Click it again to pause, resume or replay. Click another post’s speaker to switch. Each new post starts at 1×.
3. Click **Read X posts** in the toolbar to see the controls. Opening the player leaves the current post, speed and position alone. The extension no longer accepts pasted links or reads your clipboard.

The player lets you drag the progress bar, change speed, pause, resume, replay, cancel preparation or stop. Hover over or click **?** for the speaker hint, shortcuts, theme and **Play when ready**. Turn off automatic playback to wait for Play after preparation.

Pin the extension to follow playback. The toolbar cube turns to a white loading ring on black. The preparation estimate appears in black on white. If automatic playback is off, a play symbol appears when the audio is ready.

During playback, the whole face shows the time left in white. Changing speed turns the cube to show the new speed in black on white for 0.4 seconds, then it turns back to the updated time. Clicking or dragging the progress bar turns the cube to the new time. The arrow keys change the time in place. Each turn picks a random direction different from the last. Pausing freezes it. Hover for the full time and current speed. Stopping or finishing restores the original logo.

| Shortcut | Action |
| --- | --- |
| Space | Play or pause prepared audio |
| Shift + > or Shift + < | Move one step faster or slower through 1×, 1.2×, 1.5× and 2× |
| ← or → | Move back or forward 15 seconds per press |
| C | Toggle subtitles |

Use the shortcuts in the player or the X tab that started the post. Editing fields keep their normal keys. Space still activates a focused page button. Up and Down have no playback action. Chrome can also route your keyboard’s media play/pause key to the reader.

**Subtitles** start off unless you enabled them previously. They appear in the player while it’s open and float in the upper right of the original X page when it’s closed. Click the floating text or press **C** to hide it.

**No speaker?** After installing or updating, refresh your X tab with **⌘R** on Mac or **Ctrl+R** on Windows or Linux. Check access to x.com in the extension’s Chrome settings. The reader skips quoted cards, recognized protected accounts and rows without an unambiguous post link. It reads one post or attached article at a time. It does not transcribe video or follow an entire thread.

**Red retry icon on X or a ! on the toolbar?** Open the toolbar player for the error. Some posts are unavailable, incomplete or lack an English translation. Click the speaker to retry or select another post. Translations through FxTwitter can differ from X’s own wording.

The popup uses Inter, a typeface bundled with the extension under the SIL Open Font License 1.1. No font download or installation is needed.

## Privacy and permissions

Chrome’s site access notice covers adding controls to X. A bundled script on `https://x.com/*` recognizes navigation to Home, watches for post rows there and inserts the buttons. It checks links and controls locally without extracting timeline text or editing your account. It also handles playback shortcuts and optional floating subtitles on the selected X document.

Only a speaker activation can request a new post. Hover can prepare local pronunciation files. FxTwitter receives the selected post number and sees your network IP address. It can provide public text and an English translation. Your device generates the audio. The extension uses Chrome’s `offscreen` permission for local processing and background playback. No clipboard, tab-wide scripting, setup prompt or separate voice download is needed. See [the privacy policy](PRIVACY.md) for details.

## Local voice

The extension includes Kokoro-82M v1.0 by hexgrad and Michael (`am_michael`), an American English voice. The model and voice come from onnx-community's conversion under the Apache License 2.0. The build keeps the original files intact and creates five additional graphs for local processing. The extension folder includes the license in `Apache-2.0.txt`, the sources and modifications in `SOURCES.txt`, and additional terms in `THIRD_PARTY_NOTICES.md`.

Misaki.js prepares US English pronunciations and ONNX Runtime Web generates speech locally. Names and words with multiple meanings can sound different from earlier versions. All voice files ship with the extension. See the `misaki/` folder for its licenses and notices.

**Checking GPU…** appears when Chrome offers a hardware graphics processor. The extension runs two small calculations locally and compares them with results produced on the CPU during the build. **Preparing on GPU + CPU** means the graphics processor handles the heavy voice synthesis layers while the CPU handles text, timing, upsampling and final audio reconstruction. Actual preparation time varies by device and post length.

**Preparing on CPU** means the original local CPU version is running. The player uses it if WebGPU is unavailable, the check fails, the GPU stalls or the audio signal shows severe clipping or invalid values. If this happens partway through, the player keeps completed passages and retries the unfinished work on CPU. Reloading the extension allows another GPU check. All modes use the same bundled Michael voice and prepare the full post before playback.
