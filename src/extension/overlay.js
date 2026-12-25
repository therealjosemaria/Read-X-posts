'use strict';
// Isolated world, top frame only. Never inspect the page or insert post HTML.
function readxOverlay() {
  const port=chrome.runtime.connect({name:'readx-caption'});
  const host=document.createElement('div');
  host.style.cssText='all:initial!important;position:fixed!important;top:20px!important;right:20px!important;z-index:2147483647!important;max-width:min(380px,calc(100vw - 40px))!important;';
  const root=host.attachShadow({mode:'closed'});
  const line=document.createElement('button');
  line.type='button';
  line.dir='auto';
  line.title='Hide Read X posts subtitles';
  line.style.cssText='all:initial;display:block;box-sizing:border-box;max-width:100%;padding:9px 14px;border-radius:10px;background:rgba(15,20,25,.93);color:white;font:500 18px/1.4 -apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,sans-serif;text-align:center;text-wrap:balance;overflow-wrap:anywhere;cursor:pointer;box-shadow:0 2px 12px #0002';
  root.append(line);
  line.onclick=event=>{
    if (!event.isTrusted) return;
    host.remove();
    port.postMessage('dismiss');
  };
  port.onMessage.addListener(text=>{
    line.textContent=text;
    if (!text) host.remove();
    else if (!host.isConnected) document.documentElement.append(host);
  });
  const leave=()=>{host.remove();port.disconnect();};
  window.addEventListener('pagehide',leave,{once:true});
  port.onDisconnect.addListener(()=>{
    window.removeEventListener('pagehide',leave);
    host.remove();
  });
}
// X registers these controls at document load. A toolbar injection on other
// sites runs the same installer directly in Chrome's isolated world.
if (globalThis.readxControls) globalThis.readxControls.overlay=readxOverlay;
else readxOverlay();
