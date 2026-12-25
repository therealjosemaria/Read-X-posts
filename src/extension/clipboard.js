'use strict';
// Called only after Chrome grants clipboardRead. A permission dialog can leave
// a toolbar popup without focus, where the async clipboard API is unavailable.
async function readCopiedId() {
  if (document.hasFocus()) return PostLink.id(await navigator.clipboard.readText());
  if (!chrome.extension.getViews({type:'popup'}).includes(window)) throw Error('Popup closed');
  return pasteCopiedId();
}

// Offscreen documents have no focus. Intercept the single paste before any
// text enters the DOM and keep only the validated post number.
function pasteCopiedId() {
  let id;
  function capture(event) {
    event.preventDefault();
    event.stopImmediatePropagation();
    id=PostLink.id(event.clipboardData?.getData('text/plain'));
  }
  document.addEventListener('paste',capture,{capture:true,once:true});
  try {
    document.execCommand('paste');
    if (id===undefined) throw Error('Paste unavailable');
    return id;
  } finally {
    document.removeEventListener('paste',capture,{capture:true});
  }
}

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
    if (edited || !document.hasFocus()) return;
    const id=await readCopiedId();
    // null means a completed, unrelated paste. Canceled reads return undefined.
    if (!edited) return id;
  } catch {
    // Clipboard permission is optional for manual paste.
  } finally {
    events.abort();
  }
}
