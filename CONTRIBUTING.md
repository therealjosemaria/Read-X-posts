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
3. Keep speech local and request a post only after the user activates an X Home speaker. Explain any permission, network, storage or dependency changes and update the privacy policy where relevant.
4. Test new, recycled, quoted and protected posts on synthetic Home timelines, including both Home paths, the redesigned layout, narrow action rows and navigation within X. Scrolling and hovering must cause no lookup. Test switching, retry, replay, cancellation and manual or automatic playback.
5. Verify that a toolbar click opens controls without reading the clipboard, making a lookup or changing the post. Check the turns from the logo to the white ring, black-on-white estimate and playback clock at standard and Retina sizes. Check that the estimate fills the white face and that the ready triangle stands alone. The white playback clock should fill the face. Check the brief black-on-white speed display and return turn after a speed change, including quick reversals. Verify that decimal points, seconds and minute labels remain legible. Check that stopping mid-turn and finishing restore the full logo. A popup timeline change should turn to the new time. Check that consecutive turns use different directions. Ticks, arrow skips, repeated presses at a speed limit and pauses should update in place. Exercise Space, C, arrows, Shift with comma and period, both speed limits and media keys. Test popup and floating captions, seeking, typing, help, theme, remembered preferences and playback with the popup closed. Check the popup in both themes with the bundled font. Reload the extension during a speaker hover, check for stale handlers and refresh the tab to verify recovery. Keep manual links isolated to the private loopback reader. Note the browser and operating system and distinguish audible playback from simulation.
6. Submit source changes and tests. Exclude local settings, downloaded assets, installed dependencies and build output.

## Maintainer release checklist

For every release, run the tests and verify the packaged extension. Include the version and main feature in the commit title. In the commit body, describe what changes for users, how the feature works, any changes to permissions or data handling, and what was tested.

Push the release commit to GitHub’s `main` branch and verify that the remote commit and manifest version match the release. Use that commit for the source archive and verification notes, then refresh the release checksums. Chrome Web Store submission is a separate step.
