'use strict';
// Isolated world, top frame only. The player accepts only its selected document.
function readxSpeedKeys() {
  if (window!==window.top) return;
  const port=chrome.runtime.connect({name:'readx-speed'});
  const scope=new AbortController();
  const {signal}=scope;
  const fields='input,textarea,select,[contenteditable]:not([contenteditable="false" i]),'+
    '[role~="textbox" i],[role~="searchbox" i],[role~="combobox" i],'+
    'audio,video,[role="slider"],[role="spinbutton"],[role="listbox"],[role="menu"]';
  const activation='button,a[href],summary,[role="button"],[role="link"],[role="switch"],'+
    '[role="checkbox"],[role="radio"],[role="tab"],[role="menuitem"]';
  let enabled=false,seekable=false;

  function adjust(event) {
    if (!event.isTrusted || event.defaultPrevented || event.repeat ||
        event.ctrlKey || event.metaKey || event.altKey || event.getModifierState('AltGraph') ||
        event.isComposing || event.keyCode===229) return;
    let action;
    if (event.shiftKey) {
      if (event.key==='>' || (event.key==='.' && event.code==='Period')) action=1;
      else if (event.key==='<' || (event.key===',' && event.code==='Comma')) action=-1;
      else return;
    } else if (event.key==='c' || event.key==='C') action='toggleSubtitles';
    else if (seekable && event.key===' ') action='togglePlayback';
    else if (seekable && event.key==='ArrowLeft') action='backward';
    else if (seekable && event.key==='ArrowRight') action='forward';
    else return;
    // A focused speaker already gets one native click from Space. Keep that
    // activation and other page controls intact instead of toggling twice.
    if (document.designMode==='on' || event.composedPath().some(node=>
      node.isContentEditable || node.matches?.(fields) ||
      (action==='togglePlayback' && node.matches?.(activation)))) return;
    try {
      if (!chrome.runtime?.id) return scope.abort();
      port.postMessage(action);
    } catch {return scope.abort();} // The extension was reloaded or removed.
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  port.onMessage.addListener(message=>{
    if (message==='enable' && !enabled) {
      enabled=true;
      window.addEventListener('keydown',adjust,{capture:true,signal});
    } else if (message==='seekable' && enabled) seekable=true;
  });
  port.onDisconnect.addListener(()=>scope.abort());
  window.addEventListener('pagehide',()=>{
    scope.abort();
    try {port.disconnect();} catch {}
  },{once:true,signal});
}
if (globalThis.readxControls) globalThis.readxControls.speedKeys=readxSpeedKeys;
