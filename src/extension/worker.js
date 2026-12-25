'use strict';
// The popup can close as soon as Play is pressed. Keep the worker, audio and
// current post in one offscreen document across popup and service worker lifetimes.
const clipboardActions=new Set(['pastePlay','pasteOnly','enableAutoFill']);
const tabAccess={permissions:['scripting']};
const clipboardAccess={permissions:['clipboardRead']};
// Capture the tab at the user's action, before a permission dialog or a long
// preparation can change the active tab. Only the numeric ID goes to the player.
async function playbackTab() {
  try {
    const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
    return tab?.id;
  } catch {return undefined;}
}
async function allowPlaybackTab(command) {
  const tab=command.prepareCaptions ? null : playbackTab();
  try {
    // Opening a toolbar popup does not authorize a new permission prompt.
    const granted=command.fromClipboard ? await chrome.permissions.contains(tabAccess) :
      await chrome.permissions.request(tabAccess);
    if (granted) return await tab;
  } catch {} // Inline captions and audio still work without scripting.
}
async function insertScript({tabId,type,documentId}) {
  // The X content script already has both installers. A click in Home does
  // not grant activeTab and should never require an extra permission prompt.
  try {
    const destination=documentId ? {documentId} : {frameId:0};
    if (await chrome.tabs.sendMessage(tabId,{target:'readx-controls',type},destination)) return true;
  } catch {} // A regular toolbar tab has no static listener.
  if (documentId) return false;
  try {
    const file=type==='speedKeys'?'speed-keys.js':'overlay.js';
    await chrome.scripting.executeScript({target:{tabId},files:[file]});
    return true;
  } catch {return false;} // Restricted, closed or no longer authorized.
}
async function dispatch(command) {
  if (command.type==='toolbar') {
    // A revoked grant never authorizes another paste. A manually started
    // track can still be paused or resumed by the button.
    if (pendingFill || pasteJob) return {showPlayer:true};
    command.manual=!await chrome.permissions.contains(clipboardAccess);
    if (await chrome.permissions.contains(tabAccess)) command.speedTabId=command.captionTabId;
    else delete command.captionTabId;
  }
  const contexts=await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT']});
  if (!contexts.length) {
    if (command.type==='toolbar' && command.manual) return {showPlayer:!command.enableOnOpen};
    if (!['play','toolbar','feed','warm'].includes(command.type) && !clipboardActions.has(command.type) && !(command.type==='subtitles' && command.value)) return {mode:'idle'};
    await chrome.offscreen.createDocument({
      url:'player.html', reasons:['WORKERS','BLOBS','AUDIO_PLAYBACK','CLIPBOARD','LOCAL_STORAGE'],
      justification:'Warm local pronunciation files, generate speech and play in the background. Complete approved clipboard actions and save preferences.'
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

// Only the document that selected this post needs its button updated.
// The offscreen player retains the destination across service worker restarts.
let lastFeed;
function updateFeed({feedSource,id,mode}) {
  function send({tabId,documentId,id},mode) {
    chrome.tabs.sendMessage(tabId,{target:'readx-feed',id,mode},{documentId}).catch(()=>{});
  }
  if (lastFeed && (lastFeed.documentId!==feedSource?.documentId || lastFeed.id!==id)) {
    send(lastFeed,'idle');
    lastFeed=undefined;
  }
  if (feedSource && id && lastFeed?.mode!==mode) {
    lastFeed={...feedSource,id,mode};
    send(lastFeed,mode);
  }
}

function enqueue(command,reply,tab) {
  // Serialize timer reads with Play and Cancel so a late response cannot
  // restore a previous post's countdown.
  pending=pending.then(async()=>{
    if (tab) {
      const tabId=await tab;
      if (command.float) command.captionTabId=tabId;
      if (['play','pastePlay','resume'].includes(command.type)) command.speedTabId=tabId;
    }
    return dispatch(command);
  }).catch(()=>null).then(result=>{
    if (command.type==='warm') return reply?.({});
    const {feedSource,...state}=result || {mode:'error',error:'Could not connect to the player. Reopen Read X posts and try again.'};
    if (state.mode) {
      updateFeed({feedSource,id:state.id,mode:state.mode});
      updateBadge(state);
    }
    reply?.(state);
  });
}

// Ask immediately within the click's message event. The worker owns the
// request, so closing the action popup cannot discard the user's Play intent.
let pasteJob,pendingFill;
async function clipboardAction(command) {
  if (pasteJob) return {pasteError:'A clipboard request is already waiting.'};
  const job=pasteJob={cancelled:false};
  const access=clipboardAccess;
  const useTab=command.type==='pastePlay' || command.type==='enableAutoFill';
  const tab=command.type==='pastePlay' ? playbackTab() : null;
  // A failed paste must not leave a new grant behind or revoke one already
  // in use by a previous post. Start both calls within the original gesture.
  const alreadyAllowed=useTab && chrome.permissions.contains(tabAccess).catch(()=>true);
  let granted=false,keepAccess=command.autoFill===true,keepTab=false;
  try {
    granted=await chrome.permissions.request(useTab ? {permissions:['clipboardRead','scripting']} : access);
    if (!granted) return {pasteError:'Clipboard access denied. Paste a link manually.'};
    if (job.cancelled) return {pasteError:'Paste cancelled.'};
    const result=await new Promise(resolve=>enqueue(command,resolve,tab));
    keepTab=!!(result.autoFill || result.id);
    if (command.type==='enableAutoFill' || command.enableOnOpen) keepAccess=result.autoFill===true;
    return result;
  } catch {
    return {pasteError:'Clipboard unavailable. Paste a link manually.'};
  } finally {
    if (granted && !keepAccess) {
      try {await chrome.permissions.remove(access);} catch {}
    }
    if (granted && useTab && !keepTab && !(await alreadyAllowed)) {
      try {await chrome.permissions.remove(tabAccess);} catch {}
    }
    pasteJob=null;
  }
}

// Chrome 116–126 cannot reliably open a popup on demand for ordinary
// installs. Leave the manifest popup in place there.
const directToolbar=!!chrome.action.openPopup &&
  Number(/Chrome\/(\d+)/.exec(globalThis.navigator?.userAgent)?.[1])>=127;
let openingPlayer,homeTab;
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
// A fresh install gets one native setup prompt. A Chrome API callback
// preserves the toolbar gesture here. An await or a round trip to the
// offscreen document before requesting permission would lose it.
let asking;
function toolbarClick({id,windowId}) {
  if (asking || pasteJob) return;
  const action=asking={cancelled:false};
  let setup,permissions;
  function proceed() {
    if (setup===undefined || !permissions) return;
    if (action.cancelled) {asking=null;return;}
    const first=setup==='install';
    const required=[];
    if (first && !permissions.includes('clipboardRead')) required.push('clipboardRead');
    const upgrade=setup==='upgrade' && permissions.includes('clipboardRead');
    if ((first || upgrade) && !permissions.includes('scripting')) required.push('scripting');
    const grant=required.length ? chrome.permissions.request({permissions:required}) : Promise.resolve(true);
    if (setup) chrome.storage.local.remove('firstToolbarClick').catch(()=>{});
    grant.catch(()=>false).then(allowed=>{
      asking=null;
      // A newer explicit selection or Stop takes priority over a late response.
      if (action.cancelled) {
        if (allowed && required.includes('clipboardRead') && !action.newPaste) {
          chrome.permissions.remove(clipboardAccess).catch(()=>{});
        }
        return;
      }
      if (first && !allowed) return;
      enqueue({type:'toolbar',captionTabId:id,enableOnOpen:first},result=>{
        if (result.showPlayer || result.mode==='error') showPlayer(windowId).catch(()=>{});
      });
    });
  }
  // Start both checks in the click event. Do not acquire scripting just
  // because someone who declined clipboard access wants the manual player.
  chrome.permissions.getAll(result=>{
    permissions=chrome.runtime.lastError ? [] : result.permissions;
    proceed();
  });
  chrome.storage.local.get('firstToolbarClick',prefs=>{
    setup=chrome.runtime.lastError ? null : (prefs?.firstToolbarClick || null);
    proceed();
  });
}
if (directToolbar) {
  // An assigned popup suppresses action.onClicked. Only assign it for a
  // deliberate controls request or a manual-paste fallback.
  const enableClicks=()=>chrome.action.setPopup({popup:''});
  // Chrome restores the manifest's popup when it starts a new session.
  chrome.runtime.onStartup.addListener(enableClicks);
  chrome.action.onClicked.addListener(toolbarClick);
  chrome.runtime.onInstalled.addListener(({reason,previousVersion})=>{
    if (reason==='install') chrome.storage.local.set({firstToolbarClick:'install'});
    else if (reason==='update' && previousVersion?.localeCompare('0.16.8','en',{numeric:true})<0) {
      // Earlier releases only used scripting for subtitles. Offer the new
      // speed controls once, without changing anyone's clipboard choice.
      chrome.storage.local.set({firstToolbarClick:'upgrade'});
    }
    enableClicks();
    // Request a text triangle so it follows the system menu color in both themes.
    chrome.contextMenus.create({id:'show-player',title:'▶\uFE0E\u2002Show player',contexts:['action']});
  });
  chrome.contextMenus.onClicked.addListener(({menuItemId},tab)=>{
    if (menuItemId!=='show-player') return;
    // Use the tab Chrome already supplied for this explicit menu action.
    // Only the numeric target survives until the popup connects.
    homeTab=undefined;
    if (Number.isInteger(tab?.id) && /^https:\/\/x\.com\/(?:home\/?)?(?:[?#]|$)/.test(tab.url)) {
      const current=homeTab={id:tab.id};
      setTimeout(()=>{if (homeTab===current) homeTab=undefined;},5000);
    }
    showPlayer(tab?.windowId).catch(()=>{});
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
  if (message.target!=='readx' || sender.id!==chrome.runtime.id || !message.command) return;
  const {type}=message.command;
  if (type==='feed' || type==='warm') {
    const tabId=sender.tab?.id;
    // Chrome can keep the document's original sender.url after X navigates
    // in place. The isolated button handler verifies the live Home route.
    if (!Number.isInteger(tabId) || tabId<0 || sender.frameId!==0 || !sender.documentId ||
        !/^https:\/\/x\.com\//.test(sender.url)) return;
    if (type==='warm') {
      enqueue({type},reply);
      return true;
    }
    const {value}=message.command;
    if (typeof value!=='string' || !/^[1-9][0-9]{1,19}$/.test(value) || BigInt(value)>18446744073709551615n) return;
    if (asking) asking.cancelled=true;
    if (pasteJob) pasteJob.cancelled=true;
    pendingFill=null;
    enqueue({type,value,source:{tabId,documentId:sender.documentId},speedTabId:tabId,captionTabId:tabId},
      state=>reply({mode:state.mode}));
    return true;
  }
  // The feed never has access to clipboard commands or full player state.
  if (sender.tab && sender.url!==chrome.runtime.getURL('reader.html')) return;
  // Only a browser action click can initiate a background clipboard check.
  if (type==='toolbar') return;
  if (asking && sender.url===chrome.runtime.getURL('reader.html') &&
      (clipboardActions.has(type) || ['play','stop','resume','pause','cancelPaste'].includes(type))) {
    asking.cancelled=true;
    if (clipboardActions.has(type)) asking.newPaste=true;
  }
  if (type==='overlay' || type==='speedKeys') {
    const {tabId}=message.command;
    if (sender.url!==chrome.runtime.getURL('player.html') || !Number.isInteger(tabId) || tabId<0) return;
    insertScript(message.command).then(reply);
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
    if (directToolbar) chrome.storage.local.remove('firstToolbarClick').catch(()=>{});
    pendingFill=null;
    clipboardAction(message.command).then(result=>{
      if (result.pasteId) restoreField(sender,result.pasteId).catch(()=>{});
      reply(result);
    });
    return true;
  }
  if (type==='state' && message.command.opening && sender.url===chrome.runtime.getURL('reader.html')) {
    const pasteId=pendingFill?.id;
    const homeTabId=homeTab?.id;
    homeTab=undefined;
    pendingFill=null;
    enqueue(message.command,state=>reply({...state,pasteId,homeTabId,controlsOnly:directToolbar}));
    return true;
  }
  if (['play','stop','cancelPaste'].includes(type)) {
    pendingFill=null;
    if (pasteJob) pasteJob.cancelled=true;
  }
  if (type==='cancelPaste') {reply({});return;}
  const useTab=sender.url===chrome.runtime.getURL('reader.html') &&
    (type==='play' || type==='resume' || (type==='subtitles' && message.command.value===true &&
      (message.command.float || message.command.prepareCaptions)));
  if (directToolbar && useTab && type==='play') chrome.storage.local.remove('firstToolbarClick').catch(()=>{});
  enqueue(message.command,reply,useTab ? allowPlaybackTab(message.command) : null);
  return true;
});

// Reconnect after a service worker restart without creating a new player.
enqueue({type:'state'});
