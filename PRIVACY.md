# Read X posts privacy policy

This policy covers Read X posts 0.16.0. [Version 0.15.1 has its own policy](https://github.com/therealjosemaria/Read-X-posts/blob/14ae3a69e95a4ea4cc37f2e4b0138b55d410f4ea/PRIVACY.md).

Read X posts retrieves the public X post you choose and reads it aloud. **When you start a new post, FxTwitter receives the post number and sees your IP address.** Speech generation and playback run on your device. The developer does not operate a server that receives your requests.

## Links and clipboard

You can paste a link into the field using the system paste command without granting the extension permission to read the clipboard. The extension validates pasted text locally. It keeps a link built from the post number and discards the account handle, tracking parameters and any Markdown label. It ignores unrelated pasted text. If you type a link, the field can display the original until you start it or close the popup.

**Paste** and **Paste & Play** request optional clipboard access when used. With an empty field, the play shortcut also invokes Paste & Play. The browser can provide the entire clipboard text, including personal information, before the extension can determine whether it is a supported link. The extension checks that text locally and does not transmit the raw clipboard. In manual mode it requests removal of clipboard access after a read.

**Auto-fill** is off by default. Enabling it under **? → Clipboard & privacy** allows a clipboard check when you enable it and once per popup opening when idle, after playback finishes or after an error. It keeps clipboard access for future openings until you select **Paste manually** or revoke access. It never monitors clipboard changes in the background. Finding a link does not start a lookup.

## Public post lookup

The extension makes an HTTPS request to [FxTwitter, also called FxEmbed](https://docs.fxembed.com/api/introduction/), at api.fxtwitter.com. It may retry on a second path at the same host. The post number identifies the public content you chose. The service also receives ordinary network metadata, including the IP address used for the connection and browser request headers. The extension excludes cookies and the referring page. It does not request device location, look up your IP address, infer your location or access Chrome's browsing history.

The response can include public author details and other post metadata. The extension checks the requested post and uses the available post or article text for speech and captions. Public text may itself contain names or other personal information. The extension does not create profiles, fetch the author's account separately or send text or audio to a speech provider.

FxTwitter is independent. Its [privacy FAQ](https://docs.fxembed.com/guide/faq/) describes anonymous service statistics and error diagnostics that can include URLs, headers or post IDs. Its own retention practices apply. Stopping playback cannot undo a request already sent.

## Playback and subtitles

The extension uses an offscreen document for local speech generation and background playback. It holds the selected post ID, text needed for speech and captions, and audio in memory for the current session, including replay. **Stop** clears the link in the popup and releases current playback data. Starting another post replaces the current session.

Enabling **Subtitles** requests optional temporary tab access and permission to insert a packaged caption script. Chrome may expose tab details such as a title and URL. The extension uses the tab ID to place the captions and does not save or transmit tab details or read page content. Anyone looking at your screen can see the captions. Turning subtitles off or clicking the floating text requests removal of these permissions.

## Storage and limited use

The extension saves only the clipboard mode, theme and automatic playback preference locally. Chrome manages permission grants separately. The extension keeps no reading history. Removing the extension clears its local preferences.

Read X posts uses and transfers user data only to retrieve and read the post you choose, including associated playback controls and captions. Our use and transfer of user data, including information received through Google APIs, adheres to the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/limited-use), including its Limited Use requirements. The extension has no advertising or analytics, does not sell user data, and does not use it for credit or lending decisions.

For general privacy questions, [open a GitHub issue](https://github.com/therealjosemaria/Read-X-posts/issues). Issues are public. Please leave out personal information, private links, clipboard contents and screenshots of other tabs.
