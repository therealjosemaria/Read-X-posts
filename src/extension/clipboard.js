'use strict';
// At most one automatic read per popup. Explicit paste actions read again. Do not read on focus changes,
// background playback, or when the bundled page is opened as a normal tab.
async function copiedPost() {
  if (!chrome.extension.getViews({type:'popup'}).includes(window)) return;
  const events=new AbortController();
  let edited=false;
  for (const name of ['input','keydown','pointerdown','pagehide']) {
    window.addEventListener(name,()=>{edited=true;},{signal:events.signal});
  }
  try {
    if (!document.hasFocus()) await new Promise(resolve=>setTimeout(resolve,80));
    if (edited) return;
    const id=PostLink.id(await navigator.clipboard.readText());
    if (!edited && id) return id;
  } catch {
    // Clipboard permission is optional for manual paste.
  } finally {
    events.abort();
  }
}
