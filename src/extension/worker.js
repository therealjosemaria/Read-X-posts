'use strict';
// The popup can close as soon as Play is pressed. Keep the worker, audio and
// current post in one offscreen document across popup and service worker lifetimes.
async function dispatch(command) {
  if (command.type==='subtitles' && command.value===false) {
    try {await chrome.permissions.remove({permissions:['activeTab','scripting']});} catch {}
  }
  const contexts=await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT']});
  if (!contexts.length) {
    if (command.type!=='play' && !(command.type==='subtitles' && command.value)) return {mode:'idle'};
    await chrome.offscreen.createDocument({
      url:'player.html', reasons:['WORKERS','BLOBS','AUDIO_PLAYBACK'],
      justification:'Run the local Kokoro worker, assemble an in-memory audio file and play it after the popup closes.'
    });
  }
  return chrome.runtime.sendMessage({target:'player',command});
}
// Chrome only has room for a few characters. Keep the full estimate on hover.
function badgeFor({mode,remaining}) {
  if (mode==='loading') return ['…','Read X posts · Loading post…'];
  if (mode!=='buffering') return ['','Read X posts'];
  if (remaining==null) return ['…','Read X posts · Estimating time…'];
  if (remaining<=0) return ['…','Read X posts · Finishing audio…'];
  const clock=Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0');
  const text=remaining<60 ? remaining+'s' : remaining<600 ? clock :
    remaining<=999*60 ? Math.ceil(remaining/60)+'m' : Math.ceil(remaining/3600)+'h';
  return [text,'Read X posts · About '+clock+' left'];
}

let pending=Promise.resolve(),timer,lastTitle;
function updateBadge(state) {
  const [text,title]=badgeFor(state);
  clearTimeout(timer);
  // The popup polls independently. When closed, sample the same player clock
  // once a second, and stop polling as soon as preparation ends.
  if (text) timer=setTimeout(()=>enqueue({type:'state'}),1000);
  if (title===lastTitle) return;
  lastTitle=title;
  Promise.all([
    chrome.action.setBadgeText({text}),
    chrome.action.setTitle({title})
  ]).catch(()=>{lastTitle=undefined;});
}

function enqueue(command,reply) {
  // Serialize timer reads with Play and Cancel so a late response cannot
  // restore a previous post's countdown.
  pending=pending.then(()=>dispatch(command)).catch(()=>null).then(result=>{
    const state=result || {mode:'error',error:'Could not connect to the player. Reopen Read X posts and try again.'};
    updateBadge(state);
    reply?.(state);
  });
}
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
  if (message.target!=='readx' || sender.id!==chrome.runtime.id) return;
  enqueue(message.command,reply);
  return true;
});

chrome.action.setBadgeBackgroundColor({color:'#0879bd'});
chrome.action.setBadgeTextColor({color:'#ffffff'});
// Reconnect after a service worker restart without creating a new player.
enqueue({type:'state'});
