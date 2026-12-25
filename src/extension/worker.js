'use strict';
// The popup can close as soon as Play is pressed. Keep the worker, audio and
// current post in one offscreen document across popup and service worker lifetimes.
const clipboardActions=new Set(['pastePlay','pasteOnly','enableAutoFill']);
const captionAccess={permissions:['scripting']};
// Capture the tab at the user's action, before a permission dialog or a long
// preparation can change the active tab. Only the numeric ID goes to the player.
async function captionTab() {
  try {
    const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
    return tab?.id;
  } catch {return undefined;}
}
async function allowCaptions(command) {
  const tab=command.prepareCaptions ? null : captionTab();
  try {
    // Opening a toolbar popup does not authorize a new permission prompt.
    const granted=command.fromClipboard ? await chrome.permissions.contains(captionAccess) :
      await chrome.permissions.request(captionAccess);
    if (granted) return await tab;
  } catch {} // Inline captions and audio still work without scripting.
}
async function insertOverlay(tabId) {
  try {
    await chrome.scripting.executeScript({target:{tabId},files:['overlay.js']});
    return true;
  } catch {return false;} // Restricted, closed or no longer authorized.
}
async function dispatch(command) {
  if (command.type==='toolbar') {
    // A toolbar click can reuse grants, never request new ones. Do this
    // inside the same queue as Stop, Play and previous toolbar clicks.
    if (pendingFill || pasteJob || !await chrome.permissions.contains({permissions:['clipboardRead']})) {
      return {showPlayer:true};
    }
    if (!await chrome.permissions.contains(captionAccess)) delete command.captionTabId;
  }
  if (command.type==='subtitles' && command.value===false) {
    try {await chrome.permissions.remove(captionAccess);} catch {}
  }
  const contexts=await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT']});
  if (!contexts.length) {
    if (command.type!=='play' && command.type!=='toolbar' && !clipboardActions.has(command.type) && !(command.type==='subtitles' && command.value)) return {mode:'idle'};
    await chrome.offscreen.createDocument({
      url:'player.html', reasons:['WORKERS','BLOBS','AUDIO_PLAYBACK','CLIPBOARD','LOCAL_STORAGE'],
      justification:'Read a copied link once on an approved toolbar click or paste. Save the preference, generate speech locally and play in the background.'
    });
  }
  if (clipboardActions.has(command.type) && pasteJob?.cancelled) return {pasteError:'Paste cancelled.'};
  return chrome.runtime.sendMessage({target:'player',command});
}
const amber={background:'#ffb400',foreground:'#181204'};
const blue={background:'#086bb5',foreground:'#ffffff'};
const red={background:'#b91c36',foreground:'#ffffff'};
const clearBadge={text:'',title:'Read X posts'};

// Keep the badge within four characters. Hover shows the full time and phase.
function countdown(seconds,phase,colors) {
  const clock=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
  const text=seconds<60 ? seconds+'s' : seconds<600 ? clock :
    seconds<=999*60 ? Math.ceil(seconds/60)+'m' : Math.ceil(seconds/3600)+'h';
  return {text,title:'Read X posts · '+phase+' · '+clock+' left',colors};
}
function badgeFor({mode,remaining,duration,position,rate=1,id}) {
  if (mode==='error' && id && directToolbar) {
    return {text:'!',title:'Read X posts · Could not read post · Right-click to show player',colors:red};
  }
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
  const {text,colors}=badge;
  const title=directToolbar && colors!==red ? badge.title+' · Right-click for controls' : badge.title;
  clearTimeout(timer);
  // The popup polls independently. A paused badge stays put without polling.
  if (text && state.mode!=='paused' && state.mode!=='error') timer=setTimeout(()=>enqueue({type:'state'}),1000);
  if (title===lastBadge?.title) return;
  const changes=[];
  if (colors && colors!==lastBadge?.colors) {
    changes.push(chrome.action.setBadgeBackgroundColor({color:colors.background}),
      chrome.action.setBadgeTextColor({color:colors.foreground}));
  }
  if (text!==lastBadge?.text) changes.push(chrome.action.setBadgeText({text}));
  changes.push(chrome.action.setTitle({title}));
  const shown=lastBadge={...badge,title};
  Promise.all(changes).catch(()=>{if (lastBadge===shown) lastBadge=undefined;});
}

function enqueue(command,reply,tab) {
  // Serialize timer reads with Play and Cancel so a late response cannot
  // restore a previous post's countdown.
  pending=pending.then(async()=>{
    if (tab) command.captionTabId=await tab;
    return dispatch(command);
  }).catch(()=>null).then(result=>{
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
  const captions=command.type!=='pasteOnly' && command.float;
  const tab=command.type==='pastePlay' && captions ? captionTab() : null;
  // A failed paste must not leave a new grant behind or revoke one already
  // in use by a previous post. Start both calls within the original gesture.
  const alreadyAllowed=captions && chrome.permissions.contains(captionAccess).catch(()=>true);
  let granted=false,keepAccess=command.autoFill===true,keepCaptions=false;
  try {
    granted=await chrome.permissions.request(captions ? {permissions:['clipboardRead','scripting']} : access);
    if (!granted) return {pasteError:'Clipboard access denied. Paste a link manually.'};
    if (job.cancelled) return {pasteError:'Paste cancelled.'};
    const result=await new Promise(resolve=>enqueue(command,resolve,tab));
    keepCaptions=!!(result.autoFill || (result.id && result.subtitles));
    if (command.type==='enableAutoFill' || command.enableOnOpen) keepAccess=result.autoFill===true;
    return result;
  } catch {
    return {pasteError:'Clipboard unavailable. Paste a link manually.'};
  } finally {
    if (granted && !keepAccess) {
      try {await chrome.permissions.remove(access);} catch {}
    }
    if (granted && captions && !keepCaptions && !(await alreadyAllowed)) {
      try {await chrome.permissions.remove(captionAccess);} catch {}
    }
    pasteJob=null;
  }
}

// Chrome 116–126 cannot reliably open a popup on demand for ordinary
// installs. Leave the manifest popup in place there.
const directToolbar=!!chrome.action.openPopup &&
  Number(/Chrome\/(\d+)/.exec(globalThis.navigator?.userAgent)?.[1])>=127;
let openingPlayer;
function showPlayer(windowId) {
  if (openingPlayer) return openingPlayer;
  openingPlayer=(async()=>{
    if (directToolbar) await chrome.action.setPopup({popup:'reader.html'});
    try {
      await chrome.action.openPopup(Number.isInteger(windowId)?{windowId}:{});
    } finally {
      if (directToolbar) await chrome.action.setPopup({popup:''});
    }
  })().finally(()=>{openingPlayer=null;});
  return openingPlayer;
}
if (directToolbar) {
  // An assigned popup suppresses action.onClicked. Only assign it for a
  // deliberate controls request, first use or a manual-paste fallback.
  const enableClicks=()=>chrome.action.setPopup({popup:''});
  // Chrome restores the manifest's popup when it starts a new session.
  chrome.runtime.onStartup.addListener(enableClicks);
  chrome.action.onClicked.addListener(({id,windowId})=>{
    enqueue({type:'toolbar',captionTabId:id},result=>{
      if (result.showPlayer || result.mode==='error') showPlayer(windowId).catch(()=>{});
    });
  });
  chrome.runtime.onInstalled.addListener(()=>{
    enableClicks();
    // Request a text triangle so it follows the system menu color in both themes.
    chrome.contextMenus.create({id:'show-player',title:'▶\uFE0E\u2002Show player',contexts:['action']});
  });
  chrome.contextMenus.onClicked.addListener(({menuItemId},tab)=>{
    if (menuItemId==='show-player') showPlayer(tab?.windowId).catch(()=>{});
  });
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
  try {await showPlayer();} catch {}
}
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
  if (message.target!=='readx' || sender.id!==chrome.runtime.id) return;
  const {type}=message.command;
  // Only a browser action click can initiate a background clipboard check.
  if (type==='toolbar') return;
  if (type==='overlay') {
    const {tabId}=message.command;
    if (sender.url!==chrome.runtime.getURL('player.html') || !Number.isInteger(tabId) || tabId<0) return;
    insertOverlay(tabId).then(reply);
    return true;
  }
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
  if (type==='state' && message.command.opening && sender.url===chrome.runtime.getURL('reader.html')) {
    const pasteId=pendingFill?.id;
    pendingFill=null;
    enqueue(message.command,state=>reply({...state,pasteId,controlsOnly:directToolbar}));
    return true;
  }
  if (['play','stop','cancelPaste'].includes(type)) {
    pendingFill=null;
    if (pasteJob) pasteJob.cancelled=true;
  }
  if (type==='cancelPaste') {reply({});return;}
  const captions=(message.command.float || message.command.prepareCaptions) && sender.url===chrome.runtime.getURL('reader.html') &&
    (type==='play' || type==='resume' || (type==='subtitles' && message.command.value===true));
  enqueue(message.command,reply,captions ? allowCaptions(message.command) : null);
  return true;
});

// Reconnect after a service worker restart without creating a new player.
enqueue({type:'state'});
