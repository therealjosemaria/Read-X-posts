'use strict';
// Isolated world, top frame only. The player accepts one port for its chosen tab.
(()=>{
  if (window!==window.top) return;
  const port=chrome.runtime.connect({name:'readx-speed'});
  const scope=new AbortController();
  const {signal}=scope;
  const fields='input,textarea,select,[contenteditable]:not([contenteditable="false" i]),'+
    '[role~="textbox" i],[role~="searchbox" i],[role~="combobox" i]';

  function adjust(event) {
    if (!event.isTrusted || event.defaultPrevented || event.repeat || !event.shiftKey ||
        event.ctrlKey || event.metaKey || event.altKey || event.getModifierState('AltGraph') ||
        event.isComposing || event.keyCode===229) return;
    let step;
    if (event.key==='>' || (event.key==='.' && event.code==='Period')) step=1;
    else if (event.key==='<' || (event.key===',' && event.code==='Comma')) step=-1;
    else return;
    if (document.designMode==='on' ||
        event.composedPath().some(node=>node.isContentEditable || node.matches?.(fields))) return;
    try {
      if (!chrome.runtime?.id) return scope.abort();
      port.postMessage(step);
    } catch {return scope.abort();} // The extension was reloaded or removed.
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  port.onMessage.addListener(message=>{
    if (message==='enable') window.addEventListener('keydown',adjust,{capture:true,signal});
  });
  port.onDisconnect.addListener(()=>scope.abort());
  window.addEventListener('pagehide',()=>{
    scope.abort();
    try {port.disconnect();} catch {}
  },{once:true,signal});
})();
