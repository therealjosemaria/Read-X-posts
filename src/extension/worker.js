'use strict';
importScripts('cube.js');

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

const blue='#1d9bf0';
const amber={background:'#ffb400',foreground:'#181204'};
const monochrome={background:'#000000',foreground:'#ffffff'};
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
    return {spin:true,text:'',title:'Read X posts · '+label+'…'};
  }
  if (mode==='ready') return {text:'',title:'Read X posts · Ready to play'};
  if (mode==='playing' || mode==='paused') {
    const seconds=Math.ceil((duration-position)/rate);
    if (Number.isFinite(seconds) && seconds>0) {
      return countdown(seconds,mode==='paused'?'Paused':'Playing',monochrome);
    }
  }
  return clearBadge;
}

function logoPaths() {
  return chrome.runtime.getManifest().action.default_icon;
}

// Decode the original artwork only for turns to and from the idle logo.
let logoPixels;
async function loadLogo() {
  if (logoPixels) return logoPixels;
  const images=await Promise.all(Object.entries(logoPaths()).map(async ([size,path])=>{
    const file=await fetch(chrome.runtime.getURL(path));
    return [size,await createImageBitmap(await file.blob())];
  }));
  return logoPixels=renderFace(Object.fromEntries(images));
}

function renderFace(images,draw) {
  const imageData={};
  for (const key of Object.keys(logoPaths())) {
    const size=Number(key);
    const ctx=new OffscreenCanvas(size,size).getContext('2d');
    if (images) ctx.drawImage(images[size],0,0);
    ctx.scale(size/16,size/16);
    draw?.(ctx,size);
    imageData[size]=ctx.getImageData(0,0,size,size);
  }
  return imageData;
}

function drawLabel(ctx,{text,colors}) {
  if (!text) {
    ctx.fillStyle=monochrome.background;
    ctx.fillRect(0,0,16,16);
    ctx.fillStyle=monochrome.foreground;
    ctx.beginPath();
    ctx.moveTo(4.5,2.5);
    ctx.lineTo(13,8);
    ctx.lineTo(4.5,13.5);
    ctx.closePath();
    ctx.fill();
    return;
  }
  ctx.fillStyle=colors.background;
  ctx.fillRect(0,0,16,16);
  ctx.fillStyle=colors.foreground;
  // Speed and time use the same cap height. Fit longer labels horizontally.
  ctx.font='bold 13px Arial, sans-serif';
  ctx.textAlign='center';
  ctx.fillText(text,8,12.5,15.35);
}

const ringFrames=[];
function ringFrame(index) {
  return ringFrames[index] ??= renderFace(null,ctx=>{
    const start=index*Math.PI/6;
    ctx.fillStyle=monochrome.background;
    ctx.fillRect(0,0,16,16);
    ctx.lineWidth=2.6;
    ctx.strokeStyle=blue;
    ctx.lineCap='round';
    ctx.beginPath();
    ctx.arc(8,8,5.9,start,start+Math.PI*1.55);
    ctx.stroke();
  });
}

const directions=['left','right','up','down'];
let lastDirection;
function nextDirection() {
  const choices=directions.filter(direction=>direction!==lastDirection);
  lastDirection=choices[Math.floor(Math.random()*choices.length)];
  return lastDirection;
}

// The underlying face stays current even while a speed is visible.
let face,motion,spinner,reveal;
function stopEffects() {
  clearInterval(motion);
  clearInterval(spinner);
  if (reveal) clearTimeout(reveal.timeout);
  motion=spinner=reveal=undefined;
}
function visiblePixels() {
  return reveal?.pixels ?? face?.pixels;
}
function displayFace() {
  return chrome.action.setIcon(face.kind==='idle' ? {path:logoPaths()} : {imageData:visiblePixels()});
}

// Read the live destination every frame. Seeks and clock ticks never have
// to wait for a turn, nor can the last frame replace a newer countdown.
function turn(from,duration,complete) {
  const direction=nextDirection();
  const started=performance.now();
  const interval=motion=setInterval(()=>{
    if (motion!==interval) return;
    const progress=(performance.now()-started)/duration;
    if (progress>=1) {
      clearInterval(interval);
      motion=undefined;
      displayFace().catch(()=>{});
      complete?.();
      return;
    }
    const imageData=ToolbarCube.turn(from,visiblePixels(),direction,progress);
    chrome.action.setIcon({imageData}).catch(()=>{});
  },32);
}

function showSpeed(from,rate) {
  const label={text:rate+'x',colors:{background:monochrome.background,foreground:blue}};
  const pixels=renderFace(null,ctx=>drawLabel(ctx,label));
  const current=reveal={pixels};
  turn(from,224,()=>{
    current.timeout=setTimeout(()=>{
      if (reveal!==current) return;
      reveal=undefined;
      turn(pixels,224);
    },400);
  });
}

async function showFace(kind,rate,badge,samePost,seek) {
  const previous=face;
  const from=visiblePixels();
  const changing=previous?.kind!==kind;
  const speedChanged=previous && samePost && rate && lastBadge?.rate && rate!==lastBadge.rate;
  if (changing || speedChanged || seek || !samePost || (reveal && !rate)) stopEffects();
  const rotate=previous && changing && badge.colors!==red;
  const pixels=kind==='ring' ? ringFrame(0) :
    kind==='idle' ? null : renderFace(null,ctx=>drawLabel(ctx,badge));
  face={kind,pixels};
  if (seek && from) return turn(from,224);
  if (speedChanged) return showSpeed(from,rate);
  if (rotate && kind==='idle') face.pixels=await loadLogo();
  if (kind==='ring' && (changing || !samePost)) {
    let index=0;
    const interval=spinner=setInterval(()=>{
      if (spinner!==interval) return;
      face.pixels=ringFrame(index=(index+1)%12);
      if (!motion) displayFace().catch(()=>{});
    },80);
  }
  if (rotate) {
    turn(previous.kind==='idle' ? await loadLogo() : from,320);
  } else if (!motion && !reveal) {
    await displayFace();
  }
}

let pending=Promise.resolve(),timer,lastBadge;
async function updateBadge(state,speedChange,commandType) {
  const badge=badgeFor(state);
  const {colors,spin}=badge;
  const rate=colors===monochrome ?
    (rates.includes(state.rate) ? state.rate : 1) : undefined;
  const title=badge.title+(rate ? ' · '+rate+'×' : '');
  clearTimeout(timer);
  if ((spin || badge.text) && state.mode!=='paused' && state.mode!=='error') {
    timer=setTimeout(()=>enqueue({type:'state'}),1000);
  }
  const samePost=lastBadge?.id===state.id;
  // A committed popup range change gets one turn. Arrow keys send 'skip'
  // and keep the current face, just like ordinary playback ticks.
  const seek=commandType==='seek' && samePost && rate && lastBadge?.rate &&
    state.position!==lastBadge.position;
  if (!seek && samePost && title===lastBadge?.title) {
    lastBadge.position=state.position;
    // On a cold start, the initial read may race ahead of the shortcut's
    // refresh message. Only honor a real step matching the restored clock.
    if (lastBadge.restored && rate && face && speedChange?.to===rate &&
        rates.includes(speedChange.from) && speedChange.from!==rate) {
      lastBadge.restored=false;
      showSpeed(face.pixels,rate);
    }
    return;
  }
  const kind=spin?'ring':colors===amber?'estimate':(rate || state.mode==='ready')?'playback':'idle';
  let nativeText=colors===red ? '!' : '';
  try {
    if (seek || !samePost || kind!==face?.kind || rate!==lastBadge?.rate || badge.text!==lastBadge?.text) {
      await showFace(kind,rate,badge,samePost,seek);
    }
  } catch {
    // Keep controls and the native clock available if canvas or decoding fails.
    stopEffects();
    face=undefined;
    nativeText=badge.text;
    await chrome.action.setIcon({path:logoPaths()}).catch(()=>{});
  }
  const changes=[chrome.action.setTitle({title})];
  if (nativeText && (colors!==lastBadge?.colors || !lastBadge?.nativeText)) {
    changes.push(chrome.action.setBadgeBackgroundColor({color:colors.background}),
      chrome.action.setBadgeTextColor({color:colors.foreground}));
  }
  if (nativeText!==lastBadge?.nativeText) changes.push(chrome.action.setBadgeText({text:nativeText}));
  const shown=lastBadge={...badge,title,rate,nativeText,id:state.id,position:state.position,restored:!lastBadge};
  await Promise.all(changes).catch(()=>{if (lastBadge===shown) lastBadge=undefined;});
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

function enqueue(command,reply,speedChange) {
  // Serialize state reads, controls and icon changes so that a slow response
  // for one post cannot overwrite a more recent selection or Stop.
  pending=pending.then(()=>dispatch(command)).catch(()=>null).then(async result=>{
    if (command.type==='warm') return reply?.({});
    const {feedSource,...state}=result || {mode:'error',error:'Could not connect to the player. Reopen Read X posts and try again.'};
    if (state.mode) {
      updateFeed({feedSource,id:state.id,mode:state.mode});
      await updateBadge(state,speedChange,command.type);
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
      enqueue({type:'state'},()=>reply(true),message.command.speedChange);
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
