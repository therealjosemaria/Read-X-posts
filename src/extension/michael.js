'use strict';
// Shared by the extension's offscreen document and the private hosted reader.
const readxPlayer=(()=>{
  const sampleRate=24000;
  const rates=[1,1.25,1.5,2];
  const skipSeconds=15;
  let autoplay=true,trackDuration=0;
  let mode='idle',id='',rate=1,error='',request,worker,media;
  let total=0,completed=0,due=0,backend='',gpuFailed=false,watchdog;
  const msPerToken={wasm:0,webgpu:0};
  let feedSource,warmWorker,warmTimer;

  // A deliberate speaker hover can load the bundled pronunciation files.
  // Never look up a post, run inference or interrupt playback on hover.
  function takeWarmWorker() {
    const job=warmWorker;
    warmWorker=undefined;
    clearTimeout(warmTimer);
    return job;
  }
  function warmVoice() {
    if (warmWorker || request || worker) return;
    try {
      const job=warmWorker=new Worker('synthesis.js',{type:'module'});
      const discard=()=>{if (warmWorker===job) takeWarmWorker().terminate();};
      job.onerror=discard;
      warmTimer=setTimeout(discard,20000);
      job.postMessage({warm:true});
    } catch {takeWarmWorker()?.terminate();}
  }

  let subtitles=location.protocol!=='chrome-extension:', cues=[], overlay, lastCaption, captionTab, overlayRequested=false;
  try {
    const saved=localStorage.getItem('readx.subtitles');
    if (saved!=null) subtitles=saved==='true';
  } catch {}
  const popups=new Set();
  let speedPort,speedTab;
  function requestControls(type,tabId) {
    const command={type,tabId};
    // A full navigation can replace the page while speech is being prepared.
    if (feedSource?.tabId===tabId) command.documentId=feedSource.documentId;
    chrome.runtime.sendMessage({target:'readx',command}).catch(()=>{});
  }
  function releaseSpeedKeys() {
    speedTab=undefined;
    speedPort?.disconnect();
    speedPort=null;
  }
  function enableSpeedKeys(tabId) {
    if (!Number.isInteger(tabId) || tabId<0 || location.protocol!=='chrome-extension:' ||
        (speedTab===tabId && speedPort)) return;
    releaseSpeedKeys();
    speedTab=tabId;
    requestControls('speedKeys',tabId);
  }
  function enableSeeking() {
    // The page can connect before synthesis finishes or after a resume.
    if (media && mode!=='done') {
      try {speedPort?.postMessage('seekable');} catch {}
    }
  }

  // Anchor every passage to its actual sample offset. Within a long passage,
  // distribute short phrases over its duration using their character counts.
  function addPassage(text,start,end) {
    const phrases=[];
    for (const word of text.split(/\s+/)) {
      const last=phrases.at(-1);
      if (!last || last.length+word.length+1>64 || (last.length>28 && /[,;:—]$/.test(last))) {
        phrases.push(word);
      } else phrases[phrases.length-1]+=' '+word;
    }
    const size=phrases.reduce((sum,phrase)=>sum+phrase.length,0);
    let offset=0;
    for (const phrase of phrases) {
      cues.push({time:(start+(end-start)*offset/size)/sampleRate,text:phrase});
      offset+=phrase.length;
    }
  }
  function caption() {
    if (!subtitles || !media || !['playing','paused'].includes(mode)) return '';
    let low=0,high=cues.length;
    while(low<high) {
      const mid=(low+high)>>>1;
      if (cues[mid].time<=media.currentTime) low=mid+1;
      else high=mid;
    }
    return cues[low-1]?.text || '';
  }
  function updateOverlay() {
    const text=popups.size ? '' : caption();
    if (!overlay) {
      // Only inject once the popup has closed and there is something to show.
      // A restricted page or navigation must not cause retries on every tick.
      if (text && Number.isInteger(captionTab) && !overlayRequested) {
        overlayRequested=true;
        requestControls('overlay',captionTab);
      }
      return;
    }
    if (text===lastCaption) return;
    lastCaption=text;
    try { overlay.postMessage(text); } catch { overlay=null; }
  }
  function closeOverlay() {
    overlay?.disconnect();
    overlay=null;
    lastCaption=undefined;
    captionTab=undefined;
    overlayRequested=false;
  }
  function setPageSubtitles(enabled) {
    // Handle both C and a click on the floating text here. A delayed message
    // via the worker could otherwise undo the next key press.
    dispatch({type:'subtitles',value:enabled,captionTabId:speedTab});
    try {localStorage.setItem('readx.subtitles',String(enabled));} catch {}
    refreshPopup();
  }
  if (location.protocol==='chrome-extension:') {
    chrome.runtime.onConnect.addListener(port=>{
      if (port.sender.id!==chrome.runtime.id) return port.disconnect();
      if (port.name==='readx-popup') {
        if (port.sender.url!==chrome.runtime.getURL('reader.html')) return port.disconnect();
        popups.add(port);
        port.onDisconnect.addListener(()=>{popups.delete(port);updateOverlay();});
      } else if (port.name==='readx-speed') {
        if (speedPort || speedTab===undefined || port.sender.tab?.id!==speedTab ||
            port.sender.frameId!==0) return port.disconnect();
        speedPort=port;
        port.onMessage.addListener(action=>{
          if (port!==speedPort) return;
          if (action==='toggleSubtitles') return setPageSubtitles(!subtitles);
          if (action==='backward' || action==='forward') {
            if (!media) return;
            dispatch({type:'skip',value:action});
          } else {
            if (action!==1 && action!==-1) return;
            const next=rates[rates.indexOf(rate)+action];
            if (!next) return;
            dispatch({type:'speed',speed:next});
          }
          refreshBadge();
        });
        port.onDisconnect.addListener(()=>{if (speedPort===port) speedPort=null;});
        port.postMessage('enable');
        enableSeeking();
      } else if (port.name==='readx-caption') {
        if (!subtitles || !overlayRequested || port.sender.tab?.id!==captionTab || overlay) return port.disconnect();
        overlay=port;
        port.onMessage.addListener(action=>{
          if (overlay===port && action==='dismiss') setPageSubtitles(false);
        });
        port.onDisconnect.addListener(()=>{if (overlay===port) overlay=null;});
      }
      updateOverlay();
    });
  }

  // One contiguous, seekable 16-bit mono WAV. Keep the individual chunks
  // as Blob parts to avoid a second full-size array for long articles.
  function wav(chunks) {
    const bytes=chunks.reduce((n,chunk)=>n+chunk.byteLength,0);
    if (!bytes || bytes>0xffffffff-36) throw Error('Invalid audio size');
    const header=new DataView(new ArrayBuffer(44));
    header.setUint32(0,0x52494646); // RIFF
    header.setUint32(4,36+bytes,true);
    header.setUint32(8,0x57415645); // WAVE
    header.setUint32(12,0x666d7420); // fmt
    header.setUint32(16,16,true);
    header.setUint16(20,1,true);
    header.setUint16(22,1,true);
    header.setUint32(24,sampleRate,true);
    header.setUint32(28,sampleRate*2,true);
    header.setUint16(32,2,true);
    header.setUint16(34,16,true);
    header.setUint32(36,0x64617461); // data
    header.setUint32(40,bytes,true);
    return new Blob([header,...chunks],{type:'audio/wav'});
  }
  function clear() {
    request?.abort();
    clearTimeout(watchdog);
    worker?.terminate();
    if (media) {
      media.onplaying=media.onpause=media.onended=media.onerror=media.ontimeupdate=media.onseeked=null;
      media.pause();
      URL.revokeObjectURL(media.src);
    }
    request=worker=media=null;
    total=completed=due=trackDuration=0;
    backend='';
    mode='idle';
    cues=[];
    releaseSpeedKeys();
    closeOverlay();
    id=error='';
  }
  function fail(message) {
    const failedId=id;
    clear();
    id=failedId;
    mode='error';
    error=message;
    refreshBadge();
  }
  // Catch transitions between one-second samples, especially for short posts.
  // Ask for a fresh state so a late event cannot restore a previous countdown.
  function refreshBadge() {
    if (location.protocol==='chrome-extension:') {
      chrome.runtime.sendMessage({target:'readx',command:{type:'state'}}).catch(()=>{});
    }
  }
  // Paused and ready players are not polling for changes from outside the popup.
  function refreshPopup() {
    for (const port of popups) {
      try {port.postMessage('refresh');} catch {}
    }
  }
  function resume() {
    const audio=media;
    if (mode==='done') audio.currentTime=0;
    mode='playing';
    error='';
    audio.playbackRate=rate;
    audio.play().catch(()=>{
      if (media===audio && mode==='playing' && audio.paused) {
        mode='paused';
        error='Audio ready. Press Resume to listen.';
        refreshBadge();
      }
    });
  }
  function prepare(passages) {
    const chunks=[];
    let samples=0,passageStart=0;
    function run() {
      const job=worker=takeWarmWorker() || new Worker('synthesis.js',{type:'module'});
      const resumeAt=completed;
      let started,tryingGPU=false;
      function failed() {
        if (worker!==job) return;
        if (!tryingGPU || gpuFailed) return fail('Could not prepare audio. Please retry.');
        // Start a clean CPU runtime, keeping audio, captions and the original post.
        clearTimeout(watchdog);
        job.terminate();
        gpuFailed=true;
        backend='';
        due=0;
        run();
      }
      job.onerror=failed;
      job.onmessage=({data})=>{
        if (worker!==job) return;
        if (data.error) return failed();
        if (data.startingGPU) {
          tryingGPU=true;
          backend='checking';
        }
        if (tryingGPU) {
          // Limit a stalled GPU operation, never the total length of an article.
          clearTimeout(watchdog);
          watchdog=setTimeout(failed,45000);
        }
        if (data.startingGPU) return;
        const now=performance.now();
        if (data.total) {
          total=data.total;
          backend=data.backend;
          started=now;
          due=msPerToken[backend] ? now+(total-resumeAt)*msPerToken[backend] : 0;
          return;
        }
        msPerToken[backend]=(now-started)/(data.completed-resumeAt);
        due=now+(total-data.completed)*msPerToken[backend];
        append(data);
      };
      job.postMessage({passages,cpuOnly:gpuFailed,resumeAt});
    }
    function append(data) {
      completed=data.completed;
      chunks.push(data.pcm);
      samples+=data.pcm.length;
      if (Number.isInteger(data.passageEnd)) {
        addPassage(passages[data.passageEnd],passageStart,samples);
        passageStart=samples;
      }
      if (completed<total) return;
      try {
        const blob=wav(chunks);
        chunks.length=0;
        clearTimeout(watchdog);
        worker.terminate();
        worker=null;
        const audio=media=new Audio();
        trackDuration=samples/sampleRate;
        audio.preload='auto';
        audio.preservesPitch=true;
        audio.defaultPlaybackRate=rate;
        audio.ontimeupdate=audio.onseeked=updateOverlay;
        // Chrome can control the element directly through the OS media keys.
        audio.onplaying=()=>{
          if (media!==audio || audio.paused) return;
          const external=mode!=='playing';
          mode='playing';
          error='';
          updateOverlay();
          refreshBadge();
          if (external) refreshPopup();
        };
        audio.onpause=()=>{
          if (media!==audio || !audio.paused || audio.ended || mode!=='playing') return;
          mode='paused';
          updateOverlay();
          refreshBadge();
        };
        audio.onended=()=>{if (media===audio) {mode='done';releaseSpeedKeys();updateOverlay();refreshBadge();}};
        audio.onerror=()=>{if (media===audio) fail('Chrome could not play the prepared audio.');};
        audio.src=URL.createObjectURL(blob);
        if (autoplay) resume();
        else {mode='ready';refreshBadge();}
        enableSeeking();
        updateOverlay();
      } catch {
        fail('Could not assemble the audio. Please retry.');
      }
    }
    run();
  }
  function detectLanguage(text) {
    // The offscreen document only has access to chrome.runtime.
    if (location.protocol==='chrome-extension:') {
      return chrome.runtime.sendMessage({target:'readx',command:{type:'language',text}});
    }
  }
  async function start(number) {
    clear();
    id=number;
    mode='loading';
    const lookup=request=new AbortController();
    try {
      const post=await PostLink.load('https://x.com/i/status/'+number,lookup.signal,undefined,detectLanguage);
      if (request!==lookup) return;
      mode='buffering';
      prepare(StillRead.chunks(post.text,'en').map(line=>line.trim()).filter(Boolean));
    } catch (e) {
      if (request===lookup) fail(e.code ? e.message : 'Could not prepare this post.');
    } finally {
      if (request===lookup) request=null;
    }
  }
  function dispatch({type,value,speed,autoplay:automatic,captionTabId,speedTabId,enableOnOpen,fromClipboard,previousId,manual,source}) {
    if (type==='warm') {
      warmVoice();
      return {};
    }
    if (type==='feed') {
      if (!value || PostLink.id('https://x.com/i/status/'+value)!==value) return {mode:'error'};
      feedSource=source;
      if (value!==id || mode==='error') {
        try {automatic=localStorage.getItem('readx.autoplay')!=='false';} catch {}
        speed=1;
        type='play';
      } else if (mode==='playing') type='pause';
      else if (['ready','paused','done'].includes(mode)) type='resume';
      else type='state'; // Repeated clicks leave the current lookup or synthesis intact.
    }
    if (type==='toolbar') {
      // The worker checks the Chrome grant. Check the saved preference here,
      // where the paste, comparison and player handoff can be synchronous.
      let copied,playWhenReady,enabled=false;
      try {
        if (enableOnOpen && localStorage.getItem('readx.clipboardMode')==null) {
          localStorage.setItem('readx.clipboardMode','onOpen');
        }
        enabled=!manual && localStorage.getItem('readx.clipboardMode')==='onOpen';
        playWhenReady=localStorage.getItem('readx.autoplay')!=='false';
        if (enabled) copied=pasteCopiedId();
      } catch {} // The transport still works when the clipboard is unavailable.
      if (!copied || copied===id) {
        if (mode==='playing') return dispatch({type:'pause'});
        if (mode==='paused' || mode==='ready' || (mode==='done' && copied===id)) {
          return dispatch({type:'resume',speedTabId,captionTabId});
        }
        return {showPlayer:!enableOnOpen && ['idle','error','done'].includes(mode)};
      }
      const result=dispatch({type:'play',value:copied,previousId:id,fromClipboard:true,
        speed:1,autoplay:playWhenReady,speedTabId,captionTabId:subtitles?captionTabId:undefined});
      return {...result,showPlayer:!enableOnOpen && !playWhenReady};
    }
    if (type==='enableAutoFill' || (type==='pastePlay' && enableOnOpen)) {
      // Chrome may have closed the popup to ask for permission. Save the
      // decision here, even if the clipboard contains no supported link.
      try {localStorage.setItem('readx.clipboardMode','onOpen');}
      catch {return {pasteError:'Could not save the setting. Paste a link manually.'};}
      if (type==='enableAutoFill') return {autoFill:true};
      const result=mode==='idle' ? dispatch({type,speed,autoplay:automatic,captionTabId,speedTabId}) : dispatch({type:'state'});
      return {...result,autoFill:true};
    }
    if (fromClipboard) {
      // Only replace the post that was current when this click began. A
      // delayed read must not undo Stop or displace a newer selection.
      let allowed=false;
      try {allowed=localStorage.getItem('readx.clipboardMode')==='onOpen';} catch {}
      const stale=previousId===undefined ? !['idle','done','error'].includes(mode) : previousId!==id;
      if (!allowed || stale) return dispatch({type:'state'});
      // Chrome 116–126 performs its toolbar clipboard check in the popup.
      // Apply its action only to the same post in the expected playback state.
      if (type==='pause' && previousId && mode==='playing') return dispatch({type});
      if (type==='resume' && previousId && ['paused','ready','done'].includes(mode)) {
        return dispatch({type,speedTabId,captionTabId});
      }
      if (type!=='play' || value===id || !value ||
          PostLink.id('https://x.com/i/status/'+value)!==value) return dispatch({type:'state'});
    }
    if (type==='pastePlay' || type==='pasteOnly') {
      try {value=pasteCopiedId();}
      catch {return {pasteError:'Clipboard unavailable. Paste a link manually.'};}
      if (!value) return {pasteError:'Copy a public X post link first.'};
      if (type==='pasteOnly') return {pasteId:value};
      if (value!==id || mode==='error') type='play';
      else type=['paused','ready','done'].includes(mode) ? 'resume' : 'state';
    }
    if (rates.includes(speed)) {
      rate=speed;
      if (media) media.playbackRate=rate;
    }
    if (type==='subtitles') {
      subtitles=value===true;
      if (!subtitles) closeOverlay();
    }
    if (type==='stop') {
      feedSource=undefined;
      takeWarmWorker()?.terminate();
      clear();
    }
    if (type==='play' && PostLink.id('https://x.com/i/status/'+value)===value) {
      feedSource=source;
      autoplay=automatic!==false;
      start(value);
    }
    if ((type==='play' || type==='resume' || source) && id && mode!=='error') enableSpeedKeys(speedTabId);
    if (subtitles && id && mode!=='error' && Number.isInteger(captionTabId) &&
        (captionTabId!==captionTab || !overlay)) {
      closeOverlay();
      captionTab=captionTabId;
    }
    if (type==='autoplay' && (mode==='loading' || mode==='buffering')) autoplay=value===true;
    const duration=media?.duration || trackDuration;
    if (media) {
      if (type==='pause') {media.pause();mode='paused';}
      if (type==='resume') resume();
      // Read the media clock for every press so consecutive jumps accumulate
      // even when the popup hasn't repainted since the previous press.
      let target;
      if (type==='seek' && Number.isFinite(value)) target=duration*value;
      if (type==='skip' && (previousId===undefined || previousId===id)) {
        if (value==='backward') target=media.currentTime-skipSeconds;
        if (value==='forward') target=media.currentTime+skipSeconds;
      }
      if (Number.isFinite(target) && duration>0) {
        media.currentTime=Math.max(0,Math.min(duration,target));
        if (target>=duration) {media.pause();mode='done';releaseSpeedKeys();}
        else if (mode==='done') mode='paused';
      }
    }
    updateOverlay();
    return {mode,id,feedSource,rate,error,duration,backend,autoplay,subtitles,caption:subtitles ? caption() : '',position:media?.currentTime || 0,
      prepared:total ? Math.floor(100*completed/total) : 0,
      remaining:due ? Math.max(0,Math.ceil((due-performance.now())/1000)) : null};
  }
  return dispatch;
})();
if (location.protocol==='chrome-extension:') {
  chrome.runtime.onMessage.addListener((message,sender,reply)=>{
    if (message.target==='player' && sender.id===chrome.runtime.id && !sender.tab) reply(readxPlayer(message.command));
  });
}
