'use strict';
// The popup can close as soon as Play is pressed. Keep the worker, audio and
// current post in one offscreen document across popup and service worker lifetimes.
const clipboardActions=new Set(['pastePlay','pasteOnly','enableAutoFill']);
async function dispatch(command) {
  if (command.type==='subtitles' && command.value===false) {
    try {await chrome.permissions.remove({permissions:['scripting']});} catch {}
  }
  const contexts=await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT']});
  if (!contexts.length) {
    if (command.type!=='play' && !clipboardActions.has(command.type) && !(command.type==='subtitles' && command.value)) return {mode:'idle'};
    await chrome.offscreen.createDocument({
      url:'player.html', reasons:['WORKERS','BLOBS','AUDIO_PLAYBACK','CLIPBOARD','LOCAL_STORAGE'],
      justification:'Complete an approved paste or save the Auto-fill preference after the popup closes. Generate speech locally and play it in the background.'
    });
  }
  if (clipboardActions.has(command.type) && pasteJob?.cancelled) return {pasteError:'Paste cancelled.'};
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
    if (state.mode) updateBadge(state);
    reply?.(state);
  });
}

// Ask immediately within the click's message event. The worker owns the
// request, so closing the action popup cannot discard the user's Play intent.
let pasteJob,pendingFill;
async function clipboardAction(command) {
  if (pasteJob) return {pasteError:'A clipboard request is already waiting.'};
  const job=pasteJob={cancelled:false};
  const access={permissions:['clipboardRead']};
  let granted=false,keepAccess=command.autoFill===true;
  try {
    granted=await chrome.permissions.request(access);
    if (!granted) return {pasteError:'Clipboard access denied. Paste a link manually.'};
    if (job.cancelled) return {pasteError:'Paste cancelled.'};
    const result=await new Promise(resolve=>enqueue(command,resolve));
    if (command.type==='enableAutoFill') keepAccess=result.autoFill===true;
    return result;
  } catch {
    return {pasteError:'Clipboard unavailable. Paste a link manually.'};
  } finally {
    if (granted && !keepAccess) {
      try {await chrome.permissions.remove(access);} catch {}
    }
    pasteJob=null;
  }
}

// Paste alone needs a field to fill. If Chrome closed that field to ask for
// permission, return just the validated ID to the next popup, briefly. No Play.
async function restoreField(sender,id) {
  // Chrome can omit documentId for messages originating in the toolbar popup.
  const filter=sender.documentId ? {documentIds:[sender.documentId]} :
    {contextTypes:['POPUP'],documentUrls:[sender.url]};
  let original;
  try {original=await chrome.runtime.getContexts(filter);} catch {}
  if (original?.length) return;
  const fill=pendingFill={id};
  setTimeout(()=>{if (pendingFill===fill) pendingFill=null;},15000);
  // Older Chrome versions need a manual toolbar click to show the field.
  try {await chrome.action.openPopup();} catch {}
}
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
  if (message.target!=='readx' || sender.id!==chrome.runtime.id) return;
  const {type}=message.command;
  if (clipboardActions.has(type)) {
    if (sender.url!==chrome.runtime.getURL('reader.html')) return;
    pendingFill=null;
    clipboardAction(message.command).then(result=>{
      if (result.pasteId) restoreField(sender,result.pasteId).catch(()=>{});
      reply(result);
    });
    return true;
  }
  if (type==='state' && message.command.opening && pendingFill && sender.url===chrome.runtime.getURL('reader.html')) {
    const pasteId=pendingFill.id;
    pendingFill=null;
    enqueue(message.command,state=>reply({...state,pasteId}));
    return true;
  }
  if (['play','stop','cancelPaste'].includes(type)) {
    pendingFill=null;
    if (pasteJob) pasteJob.cancelled=true;
  }
  if (type==='cancelPaste') {reply({});return;}
  enqueue(message.command,reply);
  return true;
});

chrome.action.setBadgeBackgroundColor({color:'#0879bd'});
chrome.action.setBadgeTextColor({color:'#ffffff'});
// Reconnect after a service worker restart without creating a new player.
enqueue({type:'state'});
