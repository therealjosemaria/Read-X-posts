'use strict';
// A click on the Chrome action opens reader.html via the manifest. Clear
// the popup override left by releases that handled clicks in the worker.
chrome.runtime.onInstalled.addListener(({reason})=>{
  if (reason==='update') chrome.action.setPopup({popup:'reader.html'});
});

async function dispatch(command) {
  const contexts=await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT']});
  if (!contexts.length) {
    // Opening the popup, checking state or changing preferences must never
    // start the model or look up a post.
    if (command.type!=='feed' && command.type!=='warm') return {mode:'idle'};
    await chrome.offscreen.createDocument({
      url:'player.html', reasons:['WORKERS','BLOBS','AUDIO_PLAYBACK','LOCAL_STORAGE'],
      justification:'Prepare local speech for the selected post, read playback preferences and play audio with the player closed.'
    });
  }
  return chrome.runtime.sendMessage({target:'player',command});
}

const amber={background:'#ffb400',foreground:'#181204'};
const blue={background:'#086bb5',foreground:'#ffffff'};
const red={background:'#b91c36',foreground:'#ffffff'};
const clearBadge={text:'',title:'Read X posts'};
const rates=[1,1.2,1.5,2];

// Keep the badge within four characters. The tooltip spells out the phase
// and shows the full clock, even when only whole minutes fit on the badge.
function countdown(seconds,phase,colors) {
  const clock=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
  const text=seconds<60 ? seconds+'s' : seconds<600 ? clock :
    seconds<=999*60 ? Math.ceil(seconds/60)+'m' : Math.ceil(seconds/3600)+'h';
  return {text,title:'Read X posts · '+phase+' · '+clock+' left',colors};
}
function badgeFor({mode,remaining,duration,position,rate=1,id}) {
  if (mode==='error' && id) return {text:'!',title:'Read X posts · Could not read post · Click for details',colors:red};
  if (mode==='loading' || mode==='buffering') {
    if (mode==='buffering' && Number.isFinite(remaining) && remaining>0) {
      return countdown(Math.ceil(remaining),'Preparing',amber);
    }
    const label=mode==='loading'?'Loading post':remaining===0?'Finishing audio':'Estimating time';
    return {spin:true,title:'Read X posts · '+label+'…',colors:amber};
  }
  if (mode==='ready') return {text:'',title:'Read X posts · Ready to play'};
  if (mode==='playing' || mode==='paused') {
    const seconds=Math.ceil((duration-position)/rate);
    if (Number.isFinite(seconds) && seconds>0) {
      return countdown(seconds,mode==='paused'?'Paused':'Playing',blue);
    }
  }
  return clearBadge;
}

// Chrome uses a single badge at the bottom of the icon. The compact speed
// label lives above it in a static icon that changes only with playback rate.
function rateIcon(rate) {
  const icons=chrome.runtime.getManifest().action.default_icon;
  if (!rate) return icons;
  return Object.fromEntries(Object.keys(icons).map(size=>[size,'icons/'+rate+'x-'+size+'.png']));
}
const frames=['◐','◓','◑','◒'];
let pending=Promise.resolve(),timer,spinner,lastBadge;
function updateBadge(state) {
  const badge=badgeFor(state);
  const rate=badge!==clearBadge && badge.colors!==red && state.mode!=='loading' ?
    (rates.includes(state.rate) ? state.rate : 1) : undefined;
  const title=badge.title+(rate ? ' · '+rate+'×' : '');
  const {colors,spin}=badge;
  clearTimeout(timer);
  if ((spin || badge.text) && state.mode!=='paused' && state.mode!=='error') {
    timer=setTimeout(()=>enqueue({type:'state'}),1000);
  }
  if (title===lastBadge?.title) return;
  const changes=[];
  // Rotate the badge while waiting for a real estimate. Do not poll the
  // audio engine, decode images or fetch anything for individual frames.
  if (spin && !spinner) {
    let index=0;
    spinner=setInterval(()=>{
      index=(index+1)%frames.length;
      chrome.action.setBadgeText({text:frames[index]}).catch(()=>{});
    },200);
  } else if (!spin && spinner) {
    clearInterval(spinner);
    spinner=undefined;
  }
  if (colors && colors!==lastBadge?.colors) {
    changes.push(chrome.action.setBadgeBackgroundColor({color:colors.background}),
      chrome.action.setBadgeTextColor({color:colors.foreground}));
  }
  if (!lastBadge || lastBadge.rate!==rate) changes.push(chrome.action.setIcon({path:rateIcon(rate)}));
  if (!lastBadge || !!spin!==!!lastBadge.spin || badge.text!==lastBadge.text) {
    changes.push(chrome.action.setBadgeText({text:spin?frames[0]:badge.text}));
  }
  changes.push(chrome.action.setTitle({title}));
  const shown=lastBadge={...badge,title,rate};
  return Promise.all(changes).catch(()=>{if (lastBadge===shown) lastBadge=undefined;});
}

// Only the document that selected this post receives its playback state.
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

function enqueue(command,reply) {
  // Serialize state reads, controls and icon changes so that a slow response
  // for one post cannot overwrite a more recent selection or Stop.
  pending=pending.then(()=>dispatch(command)).catch(()=>null).then(async result=>{
    if (command.type==='warm') return reply?.({});
    const {feedSource,...state}=result || {mode:'error',error:'Could not connect to the player. Reopen Read X posts and try again.'};
    if (state.mode) {
      updateFeed({feedSource,id:state.id,mode:state.mode});
      await updateBadge(state);
    }
    reply?.(state);
  });
}

chrome.runtime.onMessage.addListener((message,sender,reply)=>{
  if (message.target!=='readx' || sender.id!==chrome.runtime.id || !message.command) return;
  const {type,value}=message.command;
  if (type==='feed' || type==='warm') {
    const tabId=sender.tab?.id;
    // X changes routes in place. The isolated handler checks the current
    // Home path and the clicked link again before sending this message.
    if (!Number.isInteger(tabId) || tabId<0 || sender.frameId!==0 || !sender.documentId ||
        !/^https:\/\/x\.com\//.test(sender.url)) return;
    if (type==='warm') {
      enqueue({type},reply);
      return true;
    }
    if (typeof value!=='string' || !/^[1-9][0-9]{1,19}$/.test(value) || BigInt(value)>18446744073709551615n) return;
    enqueue({type,value,source:{tabId,documentId:sender.documentId}},state=>reply({mode:state.mode}));
    return true;
  }
  if (sender.url===chrome.runtime.getURL('player.html')) {
    if (type==='refresh') {
      enqueue({type:'state'},()=>reply(true));
      return true;
    }
    if (type==='overlay' || type==='speedKeys') {
      const {tabId,documentId}=message.command;
      if (!Number.isInteger(tabId) || tabId<0 || !documentId) return;
      chrome.tabs.sendMessage(tabId,{target:'readx-controls',type},{documentId}).then(reply,()=>reply(false));
      return true;
    }
    if (type==='language' && typeof message.command.text==='string') {
      chrome.i18n.detectLanguage(message.command.text).then(({isReliable,languages})=>{
        const best=languages[0];
        reply(isReliable && best?.percentage>=70 ? best.language : '');
      },()=>reply(''));
      return true;
    }
    return;
  }
  // A popup may control an existing selection, never supply a new post.
  if (sender.url!==chrome.runtime.getURL('reader.html')) return;
  const command={type};
  switch (type) {
    case 'state': case 'stop': case 'pause': case 'resume': break;
    case 'autoplay': case 'subtitles':
      if (typeof value!=='boolean') return;
      command.value=value;
      break;
    case 'speed':
      if (!rates.includes(message.command.speed)) return;
      command.speed=message.command.speed;
      break;
    case 'seek':
      if (!Number.isFinite(value) || value<0 || value>1) return;
      command.value=value;
      break;
    case 'skip':
      if (!['backward','forward'].includes(value)) return;
      command.value=value;
      command.previousId=message.command.previousId;
      break;
    default: return;
  }
  enqueue(command,reply);
  return true;
});

// Restore a live session after a worker restart without creating a player.
enqueue({type:'state'});
