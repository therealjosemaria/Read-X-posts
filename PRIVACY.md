# Read X posts privacy policy

This policy covers the Read X posts Chrome extension, version 0.15.1.

The extension retrieves one public X post over the internet and reads it aloud. Your browser prepares pronunciations and generates speech on your device using the dictionaries, models and voice files included with the extension.

## Your clipboard and links

Manual paste is the default. Opening the popup does not read your clipboard unless you have enabled **Auto-fill** under **? → Clipboard & privacy**. Updates keep your saved choice.

- In manual mode, paste into the link field yourself or choose a paste action.
- With auto-fill, opening the toolbar popup while idle, after a completed post or after an error can read the current clipboard text once. The extension checks it locally for a supported post link. It never monitors clipboard changes in the background.
- In either mode, **Paste** and **Paste & Play** read the current clipboard on request. When the field is empty, the main play action also works as Paste & Play, including its keyboard shortcut.

The extension ignores unrelated clipboard text. Finding a link does not start a network request. You choose when to start a post.

## What leaves your device

Starting a new post sends its numeric identifier over HTTPS to [FxTwitter, also called FxEmbed](https://docs.fxembed.com/api/introduction/), an independent service that returns the public post and any available article text. The request goes to api.fxtwitter.com and may be retried on a second path at that same host. An identifier can reveal which post you chose. Like other web services, FxTwitter receives your network address and ordinary request metadata. Its own handling and retention practices apply.

The extension excludes cookies, the referring page, the original link's tracking parameters and unrelated clipboard contents from the lookup. It does not send post text or generated audio to a speech provider. It has no analytics or advertising and does not sell user data. It does not require access to your X account, messages or browsing history.

## Playback and subtitles

The player temporarily holds the current post, captions and audio in memory so playback can continue after the popup closes. **Stop** releases the current playback data. The link can still appear in the input until you clear or close it. Starting another post replaces the current playback session.

Subtitles are optional. If you enable them, the extension can display caption text over the current eligible web page when the popup closes. The overlay displays plain text and does not read page content. Anyone looking at the screen can see it. Click the floating text or turn subtitles off to dismiss it.

## Preferences and contact

The extension saves your clipboard choice, theme and automatic playback setting in local extension storage. It does not keep a reading history. Removing the extension clears its local preferences. This does not remove data that an independent service may already have received.

For general privacy questions, [open a GitHub issue](https://github.com/therealjosemaria/Read-X-posts/issues). Issues are public. Please leave out personal information, private links, clipboard contents and screenshots of other tabs.
