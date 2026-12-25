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

function rateIcon(rate) {
  const icons=chrome.runtime.getManifest().action.default_icon;
  if (!rate) return icons;
  return Object.fromEntries(Object.keys(icons).map(size=>[size,'icons/'+rate+'x-'+size+'.png']));
}

// Decode only packaged assets, once per speed. Never fetch on each tick.
const artwork=new Map();
async function loadArtwork(rate) {
  if (artwork.has(rate)) return artwork.get(rate);
  const images=await Promise.all(Object.entries(rateIcon(rate)).map(async ([size,path])=>{
    const file=await fetch(chrome.runtime.getURL(path));
    return [Number(size),await createImageBitmap(await file.blob())];
  }));
  const bySize=Object.fromEntries(images);
  artwork.set(rate,bySize);
  return bySize;
}

function renderFace(images,draw) {
  const imageData={};
  for (const key of Object.keys(rateIcon())) {
    const size=Number(key);
    const ctx=new OffscreenCanvas(size,size).getContext('2d');
    if (images) ctx.drawImage(images[size],0,0);
    ctx.scale(size/16,size/16);
    draw?.(ctx,size);
    imageData[size]=ctx.getImageData(0,0,size,size);
  }
  return imageData;
}

// At standard density, bitmap digits avoid fractional strokes. Give
// short labels wider digits and keep a narrower set for minute clocks.
const clockDigits={
  0:[7,5,5,5,5,5,7],1:[2,6,2,2,2,2,7],2:[7,1,1,7,4,4,7],3:[7,1,1,7,1,1,7],4:[5,5,5,7,1,1,1],
  5:[7,4,4,7,1,1,7],6:[7,4,4,7,5,5,7],7:[7,1,1,2,2,4,4],8:[7,5,5,7,5,5,7],9:[7,5,5,7,1,1,7],
  ':':[0,1,0,0,1,0,0],m:[0,0,7,7,5,5,5],h:[4,4,7,5,5,5,5]
};
const wideDigits={
  0:[6,9,9,9,9,9,6],1:[2,6,2,2,2,2,7],2:[6,9,1,2,4,8,15],3:[14,1,1,6,1,1,14],4:[2,6,10,10,15,2,2],
  5:[15,8,8,14,1,1,14],6:[7,8,8,14,9,9,6],7:[15,1,2,2,4,4,4],8:[6,9,9,6,9,9,6],9:[6,9,9,7,1,1,14],
  s:[0,0,7,8,6,1,14],m:[0,0,15,13,13,9,9],h:[8,8,14,9,9,9,9]
};
function drawClock(ctx,size,{text,colors}) {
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
  const preparing=colors===amber;
  ctx.fillStyle=colors.background;
  ctx.fillRect(0,preparing?0:7,16,preparing?16:9);
  ctx.fillStyle=colors.foreground;
  if (preparing || size!==16) {
    // Limit the width independently of the height so seconds and longer
    // minute labels stay inside the same square without shrinking short times.
    const estimateHeight=text.length<=2 ? 14 : text.length===3 ? 13 : 11;
    const height=preparing ? estimateHeight : 11.2;
    ctx.font='bold '+height+'px Arial, sans-serif';
    ctx.textAlign='center';
    ctx.fillText(text,8,preparing?8+height*.345:15.5,15.35);
    return;
  }
  const wide=text.length<=3;
  const digits=wide?wideDigits:clockDigits;
  const cols=wide?4:3;
  const width=text.length*(cols+1)-1-(text.includes(':')?cols-1:0);
  let x=Math.floor((16-width)/2);
  for (const ch of text) {
    const columns=ch===':'?1:cols;
    digits[ch].forEach((bits,y)=>{
      for (let i=0;i<columns;i++) if (bits & (1<<i)) ctx.fillRect(x+columns-1-i,8+y,1,1);
    });
    x+=columns+1;
  }
}

const ringFrames=[];
function ringFrame(index) {
  return ringFrames[index] ??= renderFace(null,ctx=>{
    const start=index*Math.PI/6;
    ctx.fillStyle=monochrome.background;
    ctx.fillRect(0,0,16,16);
    ctx.lineWidth=2.6;
    ctx.strokeStyle='#1d9bf0';
    ctx.lineCap='round';
    ctx.beginPath();
    ctx.arc(8,8,5.9,start,start+Math.PI*1.55);
    ctx.stroke();
  });
}

const directions={ring:'down',estimate:'right',playback:'left',idle:'up'};
let face,motion,spinner;
function stopEffects() {
  clearInterval(motion);
  clearInterval(spinner);
  motion=spinner=undefined;
}
function displayFace() {
  return chrome.action.setIcon(face.kind==='idle' ? {path:rateIcon()} : {imageData:face.pixels});
}

async function showFace(kind,rate,badge) {
  const previous=face;
  const changing=previous?.kind!==kind;
  if (changing) stopEffects();
  const rotate=previous && changing && badge.colors!==red;
  const pixels=kind==='ring' ? ringFrame(0) :
    kind==='idle' ? null : renderFace(rate ? await loadArtwork(rate) : null,
      (ctx,size)=>drawClock(ctx,size,badge));
  if (rotate && previous.kind==='idle') previous.pixels=renderFace(await loadArtwork());
  face={kind,pixels};
  if (rotate && kind==='idle') face.pixels=renderFace(await loadArtwork());
  if (kind==='ring' && changing) {
    let index=0;
    const interval=spinner=setInterval(()=>{
      if (spinner!==interval) return;
      face.pixels=ringFrame(index=(index+1)%12);
      if (!motion) displayFace().catch(()=>{});
    },80);
  }
  // Never hold up the player's command queue for a turn. Read the live
  // destination each frame so a speed change or tick cannot get lost.
  if (!rotate) {
    if (!motion) await displayFace();
    return;
  }
  const started=performance.now();
  const interval=motion=setInterval(()=>{
    if (motion!==interval) return;
    const progress=(performance.now()-started)/320;
    if (progress>=1) {
      clearInterval(interval);
      motion=undefined;
      displayFace().catch(()=>{});
      return;
    }
    const imageData=ToolbarCube.turn(previous.pixels,face.pixels,directions[kind],progress);
    chrome.action.setIcon({imageData}).catch(()=>{});
  },32);
}

let pending=Promise.resolve(),timer,lastBadge;
async function updateBadge(state) {
  const badge=badgeFor(state);
  const {colors,spin}=badge;
  const rate=colors===monochrome ?
    (rates.includes(state.rate) ? state.rate : 1) : undefined;
  const title=badge.title+(rate ? ' · '+rate+'×' : '');
  clearTimeout(timer);
  if ((spin || badge.text) && state.mode!=='paused' && state.mode!=='error') {
    timer=setTimeout(()=>enqueue({type:'state'}),1000);
  }
  if (title===lastBadge?.title) return;
  const kind=spin?'ring':colors===amber?'estimate':(rate || state.mode==='ready')?'playback':'idle';
  let nativeText=colors===red ? '!' : '';
  try {
    if (kind!==face?.kind || rate!==lastBadge?.rate || badge.text!==lastBadge?.text) {
      await showFace(kind,rate,badge);
    }
  } catch {
    // Keep controls and the native clock available if canvas or decoding fails.
    stopEffects();
    face=undefined;
    nativeText=badge.text;
    await chrome.action.setIcon({path:rateIcon(rate)}).catch(()=>{});
  }
  const changes=[chrome.action.setTitle({title})];
  if (nativeText && (colors!==lastBadge?.colors || !lastBadge?.nativeText)) {
    changes.push(chrome.action.setBadgeBackgroundColor({color:colors.background}),
      chrome.action.setBadgeTextColor({color:colors.foreground}));
  }
  if (nativeText!==lastBadge?.nativeText) changes.push(chrome.action.setBadgeText({text:nativeText}));
  const shown=lastBadge={...badge,title,rate,nativeText};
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
