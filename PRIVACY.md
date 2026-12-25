# Read X posts privacy policy

This policy covers Read X posts 0.16.2 through 0.17.0. Version 0.17.0 adds speaker buttons to X Home. Version 0.16.10 adds a subtitle shortcut on the selected page. Version 0.16.9 adds 15-second skips with the left and right arrow keys. Version 0.16.8 adds direct first-click setup, pause and resume on click, and speed shortcuts on the selected page. Version 0.16.7 adds background loading on a toolbar click and a separate menu for the player. The English translation feature starts in 0.16.4. Previous versions have separate policies for [0.16.1](https://github.com/therealjosemaria/Read-X-posts/blob/87958501c5d50cf2d4091ce298d658573d3f2536/PRIVACY.md), [0.16.0](https://github.com/therealjosemaria/Read-X-posts/blob/31e6a9936e536768d5e66e993e3b03d66db83855/PRIVACY.md) and [0.15.1](https://github.com/therealjosemaria/Read-X-posts/blob/14ae3a69e95a4ea4cc37f2e4b0138b55d410f4ea/PRIVACY.md).

Read X posts retrieves one public X post you choose and reads it aloud. **When you start a new post, FxTwitter receives its post number and sees your IP address.** Your device generates and plays the speech. The developer does not operate a server that receives these requests.

## What the extension handles

| Data | How it is used |
| --- | --- |
| Website content | The extension checks post links and controls on X Home or validates a link you provide. It receives public post or attached article text for reading aloud and displaying captions. |
| Personally identifiable information | Links can contain usernames. The public response can include the author's name, handle and account ID. Clipboard text and posts may also contain personal details. You do not need to give the extension your name, email address or X login. |
| Location | FxTwitter sees the network IP address used for the lookup and uses IP addresses for rate limits. The extension does not request GPS access, look up your IP address or infer where you are. |
| Web history | The extension checks the X page route locally. The requested post number identifies the resource you selected. Chrome may also supply the current tab's URL and title when enabling playback shortcuts or floating captions. The extension does not read your Chrome history or keep a list of visits, titles, times or posts. |

## Speaker buttons on X Home from 0.17.0

Chrome loads bundled scripts in the top frame of `https://x.com/*`. X can switch to Home without reloading the page. The extension checks the current path and watches for changes to post rows only on Home. It looks at the structure of those rows, links on timestamps and known protected-account markers to place a speaker beside Share. It keeps a post number with each rendered button in page memory and removes the controls when you leave Home. It does not extract the text of your timeline, read private messages, save a feed or change your account.

Hovering over a speaker for 400 milliseconds can warm up the local pronunciation engine. The warmup message has no post number, text or link. Chrome supplies the sender’s page and tab information locally. Unused pronunciation workers are released after 20 seconds. Scrolling and hovering never trigger a post lookup.

When you activate a speaker, the page script checks the post link again and sends only the decimal post number to the local player through the extension. It uses the originating tab and document identifiers in memory to direct playback controls and status updates. The selected post is retrieved as described below. A repeated click can pause, resume or replay existing audio without a new lookup. A retry after a failure can request the same post again. This path does not read the clipboard or require optional scripting access.

## Links and clipboard

You can paste a link into the field using the system paste command without granting clipboard access. The extension checks the text on your device. It rebuilds supported links from the post number, discarding the account handle, tracking parameters and any Markdown label. It ignores unrelated pasted text. If you type a link, the field can display the original until you start it or close the popup.

**Paste**, **Paste & Play** and **Enable & Play** request optional clipboard access when used. With an empty field, the play shortcut also invokes Paste & Play. Chrome can provide the entire clipboard text before the extension can tell whether it is a supported link. This can include sensitive or unrelated text. The extension does not save or transmit the raw clipboard. In manual mode it asks Chrome to remove clipboard access after each read.

If the permission prompt closes the popup, the extension completes the requested action in its offscreen document after you approve. It checks the clipboard once at that point. **Paste & Play** starts loading a valid post or reuses the current audio for that post. **Paste** only fills the link field. To restore the field after a prompt, the extension may hold the validated post number in memory until the popup opens or for up to 15 seconds. Denying access or providing unrelated text starts no lookup.

**Automatic lookup in 0.16.8 through 0.17.0.** On a fresh install in Chrome 127 or later, the first toolbar click can ask Chrome for clipboard and scripting access directly. Approving starts automatic lookup. The extension immediately checks for a public X link and repeats that check once each time you left-click the icon. It never watches the clipboard between clicks. Denying the request starts no lookup. You can always paste a link directly in **Show player**. Turn off **? → Load copied X links on click** to return to manual paste and request removal of clipboard access. An update keeps your previous clipboard choice.

The same post number, an empty clipboard or unrelated text lets the toolbar button pause or resume the current audio without a network request. During preparation the same click leaves the post loading. If clipboard access is disabled, the button can still pause or resume a post started manually. Selecting a different supported post with automatic lookup on replaces the current one. A video link selects the post text.

**Automatic lookup in 0.16.7.** Choose **Enable & Play** to check the clipboard now and once on each subsequent left-click of the toolbar icon. You can also enable **? → Load copied X links on click** for future clicks. This uses the automatic loading preference from 0.16.6. The earlier fill-only setting does not authorize automatic lookup. Turn the switch off to return to manual paste and ask Chrome to release clipboard access.

In 0.16.7 through 0.17.0, on each approved toolbar clipboard check, the extension validates the clipboard text locally. A different supported post number replaces the current post, even during playback or preparation. It starts a lookup through FxTwitter, including when **Play when ready** is off. Unrelated text and the current post number do not trigger a lookup. The reader keeps the current post number in memory until you stop, clear or replace the post or the session ends. It never monitors clipboard changes in the background.

In Chrome 127 and later, the offscreen document can complete this check and start playback without displaying the player. Right-clicking the icon and selecting **Show player** opens controls without reading the clipboard. The `contextMenus` permission adds this command only to the toolbar icon. In Chrome 116–126, the left-click check takes place inside the toolbar popup.

**Automatic lookup in 0.16.6.** Choose **Enable & Play** to check the clipboard now and each time you open an idle toolbar popup. You can also turn on **? → Load copied X links on open** for future opens. Both require your approval. An older Auto-fill setting alone does not authorize automatic lookup. The reader keeps the clipboard grant while automatic lookup is enabled. Turning the switch off asks Chrome to remove that grant. If permission is missing, you can paste directly.

Each eligible opening checks the clipboard once on your device. A supported X link starts a lookup through FxTwitter using the post number, even when **Play when ready** is off. That second setting controls only whether prepared audio starts automatically. The reader skips clipboard checks while a post is loading, playing, paused or ready. After playback finishes or fails, it can load a different copied link. It keeps the current post number in memory for replay or retry until you stop, replace or clear the post or the session ends. It ignores unrelated text and never monitors clipboard changes in the background.

**Earlier versions through 0.16.5.** Auto-fill is off by default. Enabling it under **? → Clipboard & privacy** saves the preference after approval, even if the popup closes. It allows a local clipboard check if the popup stays open and once when you open an idle popup, including after playback finishes or after an error. It keeps clipboard access until you select **Paste manually** or revoke access. The extension never monitors clipboard changes in the background. Finding a link does not start a lookup.

## Public post lookup

When you start a new post, the extension makes an HTTPS request to [FxTwitter, also called FxEmbed](https://docs.fxembed.com/api/introduction/), at api.fxtwitter.com. It may retry on a second path at the same host. The only value from your link included in the request is the decimal post number. The service also receives ordinary network metadata, including the connection IP address and browser request headers. The extension excludes cookies and the referring page.

The [public response](https://docs.fxembed.com/api/twitter/operations/2statusid/) can include author and other post metadata. The extension checks the post number and extracts the available post or article text for speech and captions. It does not fetch the author's account separately, build profiles or send text or audio to a speech provider.

FxTwitter is independent. Its [API documentation](https://docs.fxembed.com/api/introduction/) describes per-IP rate limits. Its [privacy FAQ](https://docs.fxembed.com/guide/faq/) describes anonymous service statistics and error diagnostics that can include request URLs, headers or post numbers. Its own retention practices apply. Stopping playback cannot undo a request already sent.

## English translations from 0.16.4 onward

The extension checks the post’s language and can use [Chrome’s local language detector](https://developer.chrome.com/docs/extensions/reference/api/i18n#method-detectLanguage) on a short sample of public text when the language is unclear. It uses an English translation included with the selected post when needed. Otherwise, for a post identified as non-English, it can request the same post number from FxTwitter again with a fixed English language option.

[FxTwitter](https://docs.fxembed.com/api/twitter/operations/2statusid/) can use X’s translation or [pass public content to a translation provider](https://github.com/FxEmbed/FxEmbed/blob/main/packages/atmosphere/src/providers/twitter/processor.ts). Those services have their own data practices. The extension sends no post text, page contents or clipboard text to a translation provider. It uses the returned English text for local speech and optional subtitles.

If a translation is unavailable, the player keeps the post number and error in memory so you can edit the link or retry after the popup closes. Editing, clearing or replacing the link dismisses the message and clears the failed request.

## Playback and subtitles

An offscreen document handles the optional pronunciation warmup, local speech generation and background playback. It holds the selected post number, text needed for speech and captions, and generated audio in memory for the current session, including replay. **Stop** clears the link in the popup and releases current playback data. Starting another post replaces the current session. The toolbar countdown and its tooltip show timing and playback status without displaying the link or post text.

When you open the extension from the toolbar, Chrome grants [temporary access to the current tab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab), even with subtitles off. Chrome ends that access when the tab closes or goes to another origin. It can continue across pages on the same origin.

**Playback shortcuts from 0.16.8 onward.** Starting or resuming a post from the toolbar or player can request optional scripting access even with captions off. The extension can request it alongside clipboard access during setup or Paste & Play. An upgrade from a version before 0.16.8 can request scripting once on a toolbar click for people with clipboard access. The extension uses the numeric tab ID in memory to target the page where you start or resume playback. The toolbar path ignores any tab URL or title returned by the active tab query. The speaker path checks that the message came from X and uses the existing page scripts.

A bundled script checks for Shift + > and Shift + < in the top frame of that page while a post is active, including while paused. From 0.16.9 onward, once the audio is ready, the same script recognizes Left and Right Arrow for 15-second skips. From 0.16.10 onward, pressing C toggles subtitles and saves the same local preference as the Subtitles button. The script checks whether the target is an editing field so you can type normally. It sends only the requested speed change, skip direction or subtitle toggle to the local player. It does not read field contents, record keystrokes or send keyboard or tab data off your device. The listener disconnects when you stop, replace or finish the post, leave the page or move playback to another tab. The reader never follows you across tabs.

Through version 0.16.7 only floating subtitles use temporary tab access. **In 0.16.7 through 0.17.0, subtitles start off unless you previously enabled them.** Versions 0.16.5 and 0.16.6 start with subtitles on unless you disabled them. When enabled, subtitles automatically move between the popup and the page. While the popup is open, the phrase appears inside it. If you close it during preparation, the first phrase appears on the page when reading starts. Reopening the popup hides the floating text. Anyone looking at your screen can see the phrase, including while playback is paused.

In 0.16.5 through 0.16.7, pressing Play, Paste & Play or Resume with subtitles on can request optional scripting permission. So can turning subtitles on for an active post. Paste & Play requests this together with clipboard access. From 0.16.6 onward, enabling automatic lookup with subtitles on can request both permissions together. Turning subtitles back on with automatic lookup enabled may also request scripting. Later automatic lookups use existing grants and never request new permissions on their own. If you decline the combined request, you can still paste a link manually. Chrome supplies the active tab with a toolbar click. For actions inside the player, the extension can query the active tab before a permission prompt completes. When needed for captions, it keeps only the numeric tab ID in memory for the current post. Chrome can also return the tab’s title, URL and icon. The extension ignores those details. It does not send tab information off the device or follow you between tabs.

In 0.16.4, the popup shows subtitles by default and a separate button requests floating captions. In 0.16.2 and 0.16.3, the Subtitles button also requests floating captions.

The extension uses its bundled caption script on X or inserts it on the selected tab with scripting access. From 0.16.5 onward, it waits until the popup is closed and there is a phrase to show. The script displays only the current phrase. It does not read page text, change form entries or edit your X account. Turning subtitles off or clicking the floating text dismisses it. Through 0.16.7 this also requests removal of scripting permission. From 0.16.8 onward the playback controls can still use scripting after captions are dismissed. If scripting is declined or restricted, captions remain available in the popup.

## Storage and limited use

From 0.16.8 onward the `storage` permission lets the extension keep a temporary setup marker in Chrome’s local storage. It identifies a fresh install or an upgrade and is cleared after setup. It contains no clipboard text, post number or tab details.

The extension saves your clipboard mode, theme and automatic playback preferences locally. From version 0.16.4 onward, the extension also remembers whether you want subtitles. Chrome manages permission grants separately. Removing the extension clears its local preferences. The extension does not log clicks, keystrokes, scrolling or browsing activity. It does not access private messages or ask for passwords, health records or payment details. The clipboard and public text can incidentally contain sensitive material. The extension does not extract or classify such details.

Read X posts uses and transfers user data only to retrieve and read the post you choose, including English translations when needed, playback controls and captions. Our use and transfer of user data, including information received through Google APIs, adheres to the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/limited-use), including its Limited Use requirements. The extension has no advertising or analytics, does not sell user data, and does not use or transfer it for creditworthiness or lending decisions.

For general privacy questions, [open a GitHub issue](https://github.com/therealjosemaria/Read-X-posts/issues). Issues are public. Please leave out personal information, private links, clipboard contents and screenshots of other tabs.
