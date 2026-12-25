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
const amber={background:'#ffb400',foreground:'#181204'};
const blue={background:'#086bb5',foreground:'#ffffff'};
const clearBadge={text:'',title:'Read X posts'};

// Keep the badge within four characters. Hover shows the full time and phase.
function countdown(seconds,phase,colors) {
  const clock=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
  const text=seconds<60 ? seconds+'s' : seconds<600 ? clock :
    seconds<=999*60 ? Math.ceil(seconds/60)+'m' : Math.ceil(seconds/3600)+'h';
  return {text,title:'Read X posts · '+phase+' · '+clock+' left',colors};
}
function badgeFor({mode,remaining,duration,position,rate=1}) {
  if (mode==='loading') return {text:'…',title:'Read X posts · Loading post…',colors:amber};
  if (mode==='buffering') {
    if (!Number.isFinite(remaining)) return {text:'…',title:'Read X posts · Estimating time…',colors:amber};
    if (remaining<=0) return {text:'…',title:'Read X posts · Finishing audio…',colors:amber};
    return countdown(Math.ceil(remaining),'Preparing',amber);
  }
  if (mode==='playing' || mode==='paused') {
    // The media clock is measured at 1×. Recalculate on every sample so a
    // seek, a speed change or a delayed timer cannot cause drift.
    const seconds=Math.ceil((duration-position)/rate);
    if (Number.isFinite(seconds) && seconds>0) {
      return countdown(seconds,mode==='paused'?'Paused':'Playing',blue);
    }
  }
  return clearBadge;
}

let pending=Promise.resolve(),timer,lastBadge;
function updateBadge(state) {
  const badge=badgeFor(state);
  const {text,title,colors}=badge;
  clearTimeout(timer);
  // The popup polls independently. A paused badge stays put without polling.
  if (text && state.mode!=='paused') timer=setTimeout(()=>enqueue({type:'state'}),1000);
  if (title===lastBadge?.title) return;
  const changes=[];
  if (colors && colors!==lastBadge?.colors) {
    changes.push(chrome.action.setBadgeBackgroundColor({color:colors.background}),
      chrome.action.setBadgeTextColor({color:colors.foreground}));
  }
  if (text!==lastBadge?.text) changes.push(chrome.action.setBadgeText({text}));
  changes.push(chrome.action.setTitle({title}));
  lastBadge=badge;
  Promise.all(changes).catch(()=>{if (lastBadge===badge) lastBadge=undefined;});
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
  if (type==='language') {
    if (sender.url!==chrome.runtime.getURL('player.html') || typeof message.command.text!=='string') return;
    // Chrome's local detector can return guesses for very short or mixed text.
    chrome.i18n.detectLanguage(message.command.text).then(({isReliable,languages})=>{
      const best=languages[0];
      reply(isReliable && best?.percentage>=70 ? best.language : '');
    }).catch(()=>reply(''));
    return true;
  }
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

// Reconnect after a service worker restart without creating a new player.
enqueue({type:'state'});
