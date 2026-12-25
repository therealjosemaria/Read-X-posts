# Contributing to Read X posts

Open an issue describing the behavior you want to change, or fork the repository and send a focused pull request. Contributions to original Read X posts files use the project's MIT license. For third-party material, identify the source, license and any modifications.

## Where to work

- `src/extension/` contains the X Home speaker buttons, popup, local speech worker, player, toolbar badge and subtitles.
- `src/post-link.js` validates public links and restricts the requests used to retrieve a post.
- `src/reader-core.js` splits long text into passages.
- `scripts/` verifies the voice assets, generates the local inference graphs and packages Chrome builds.
- `tests/` contains offline fixtures and regression tests.

## Before opening a pull request

1. Follow the [build instructions](README.md#build-from-source), run the tests and build both archives.
2. Use synthetic fixtures. Keep account details, private links, clipboard data, credentials and screenshots of unrelated tabs out of reports and commits.
3. Keep speech local and request a post only after an explicit playback action or a user-approved clipboard check on a toolbar click. Explain any permission, network, storage or dependency changes and update the privacy policy where relevant.
4. Test the speaker on a synthetic Home timeline with new, recycled, quoted and protected posts. Check single-page navigation to and from Home, both Home paths, alternate headers and narrow action rows. Load Home before installing, verify the Show player refresh hint, then reload the tab and check the buttons. Scrolling and hovering must cause no post lookups. One speaker click must work without clipboard access. Check pause, resume, replacement, retry and the saved automatic playback setting.
5. Check first-click approval and denial, manual paste, automatic lookup, same-link and unrelated-text pause/resume, post replacement, right-click controls and playback with the popup closed. Check the player and active page for speed limits, 15-second skips in both directions, both ends of the timeline and no vertical arrow playback action. Test C with inline and floating subtitles, the saved caption preference, typing, copy shortcuts, ordinary Space behavior, media controls, progress dragging, stop and theme. Note the browser and operating system used and distinguish an audible listening test from a simulation.
6. Submit source changes and tests. Exclude local settings, downloaded assets, installed dependencies and build output.

## Maintainer release checklist

For every release, run the tests and verify the packaged extension. Include the version and main feature in the commit title. In the commit body, describe what changes for users, how the feature works, any changes to permissions or data handling, and what was tested.

Push the release commit to GitHub’s `main` branch and verify that the remote commit and manifest version match the release. Use that commit for the source archive and verification notes, then refresh the release checksums. Chrome Web Store submission is a separate step.
