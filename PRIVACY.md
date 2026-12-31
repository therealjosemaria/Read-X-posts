# Read X posts privacy policy

> **Optional macOS local build only** · Setup downloads dependencies and model files from package registries and Hugging Face. Its X content script reads visible post text on a speaker click. It sends text and speech settings through Native Messaging to a separately installed local process. Hover may warm models with fixed text. No post IDs or text go to external services. Audio and captions stay in memory. Only preferences persist in extension storage. Access to X History and its Likes view uses the same page script without browser history access. X itself still uses the network. The following policy covers the standard build.

**Versions 0.18.0 through 0.19.4** apply to the Chrome extension with speaker buttons on X Home and a toolbar player. For earlier releases, including versions with clipboard features, see the [previous privacy policy and version history](https://github.com/therealjosemaria/Read-X-posts/blob/d971651adf20b1e90ef4d44031969c36d3a0678f/PRIVACY.md).

Read X posts retrieves one public X post you select and reads it aloud. **When you start a new post, FxTwitter receives its post number and sees your IP address.** Your device generates the speech. The developer does not operate a server that receives these requests.

## What the extension handles

| Data | Use |
| --- | --- |
| Website content | The extension checks Home layout, author links and action buttons locally. It uses the selected public post or article and any available English translation for speech and optional captions. |
| Personally identifiable information | Profile links can contain usernames. A public response can include the author's name, handle and account ID. The extension does not request your name, email address or X credentials. |
| Location | FxTwitter sees the connection IP address and uses IP addresses for rate limits. The extension does not request GPS access or infer your location. |
| Web history | The extension checks the X route locally. One post number identifies the resource requested. It does not read Chrome history or keep a list of pages or posts. |

## Selecting a post

Chrome loads the extension’s bundled page scripts in the top frame of `https://x.com/*`. This allows X to switch to Home without a full reload. Only on Home does the extension watch for new rows, check author and timestamp links, native action buttons and protected-account markers, and insert speakers. It keeps the post number with the corresponding button in page memory. The buttons are removed when you leave Home. The extension does not extract timeline text, read messages, edit posts or change your account.

Hovering over a speaker for 400 milliseconds can warm up local pronunciation files. The warmup message contains no post number or text. Scrolling and hovering do not request any post. Activating a speaker checks the link again and passes only the decimal post number to the local player. Chrome supplies the originating tab and document identifiers, which the extension uses in memory to direct controls, playback status and captions. A repeat click can pause, resume or replay prepared audio. Retrying a failed post may request the same number again.

The toolbar icon opens the player. It cannot start a lookup or replace a post. When idle, the popup can ask the active tab’s extension script to recheck its buttons. It uses the tab ID and checks whether the address is X Home if Chrome supplies it. The check returns only whether controls are available. The extension has no clipboard permission or clipboard input. It ignores any saved clipboard setting from previous versions.

## Public post lookup

When you start a new post, the extension makes an HTTPS request to [FxTwitter, also called FxEmbed](https://docs.fxembed.com/api/introduction/), at api.fxtwitter.com. It may retry on a second path at the same host. The only value from the post link included in the request is the decimal post number. The service also receives ordinary network metadata, including the connection IP address and browser request headers. The extension excludes cookies and the referring page.

The [public response](https://docs.fxembed.com/api/twitter/operations/2statusid/) can include author and other post metadata. The extension checks the post number and extracts the available post or article text for speech and captions. It does not fetch the author's account separately, build profiles or send text or audio to a speech provider.

FxTwitter is independent. Its [API documentation](https://docs.fxembed.com/api/introduction/) describes per-IP rate limits. Its [privacy FAQ](https://docs.fxembed.com/guide/faq/) describes anonymous service statistics and error diagnostics that can include request URLs, headers or post numbers. Its own retention practices apply. Stopping playback cannot undo a request already sent.

## English translations

The extension checks the post’s language and can use [Chrome’s local language detector](https://developer.chrome.com/docs/extensions/reference/api/i18n#method-detectLanguage) on a short sample of public text when the language is unclear. It uses an English translation included with the selected post when needed. Otherwise, for a post identified as non-English, it can request the same post number from FxTwitter again with a fixed English language option.

[FxTwitter](https://docs.fxembed.com/api/twitter/operations/2statusid/) can use X’s translation or [pass public content to a translation provider](https://github.com/FxEmbed/FxEmbed/blob/main/packages/atmosphere/src/providers/twitter/processor.ts). Those services have their own data practices. The extension sends no post text, page contents or clipboard text to a translation provider. It uses the returned English text for local speech and optional subtitles.

If no English text is available, the player keeps the post number and error in memory for retry. Clearing the error or selecting a new post ends that failed session.

## Playback, shortcuts and subtitles

An offscreen document handles pronunciation warmup, speech generation and playback while the popup is closed. The current post number, text needed for speech and captions, and generated audio stay in memory for playback and replay. Stop, cancel or replace a post to release its playback data. The toolbar can show status, speed and time remaining. It never displays the post text or address.

The bundled script handles playback shortcuts on the X document that started the post. It sends the player only the chosen action, such as pause, a speed step, a 15-second skip or a subtitle toggle. It skips editing fields. It does not collect typed text, record keystrokes or transmit shortcuts or tab identifiers to a server. Page controls disconnect when playback stops or ends, another document takes over, or the page unloads.

Subtitles are off by default. When enabled, the current phrase appears in the open player. When the player closes, the phrase can float over the original X document. Anyone looking at the screen can see it, including while paused. Click the floating text, press C or use the Subtitles control to turn it off.

## Storage and limited use

Theme, automatic playback and subtitle preferences are saved locally on your device. Removing the extension clears its preferences. The extension keeps no listening history. It does not log clicks, hovering, scrolling or browsing activity. Public posts can incidentally contain personal or sensitive information. The reader does not classify that information or ask for passwords, medical records or payment details.

Read X posts uses and transfers user data only to retrieve and read the post you choose, including English translations when needed, playback controls and captions. Our use and transfer of user data, including information received through Google APIs, adheres to the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/limited-use), including its Limited Use requirements. The extension has no advertising or analytics, does not sell user data, and does not use or transfer it for creditworthiness or lending decisions.

For general privacy questions, [open a GitHub issue](https://github.com/therealjosemaria/Read-X-posts/issues). Issues are public. Please leave out personal information, private links, clipboard contents and screenshots of other tabs.
