'use strict';
// Shared by the extension's offscreen document and the private hosted reader.
const readxPlayer=(()=>{
  const extension=location.protocol==='chrome-extension:';
  const sampleRate=24000;
  const rates=[1,1.2,1.5,2];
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

  let subtitles=!extension, cues=[], overlay, lastCaption, overlayRequested=false;
  try {
    const saved=localStorage.getItem('readx.subtitles');
    if (saved!=null) subtitles=saved==='true';
  } catch {}
  const popups=new Set();
  let speedPort;
  function requestControls(type) {
    // The tab can navigate while audio is being prepared. Address only the
    // original X document, even when resuming from a popup on a different tab.
    const {tabId,documentId}=feedSource;
    chrome.runtime.sendMessage({target:'readx',command:{type,tabId,documentId}}).catch(()=>{});
  }
  function selectedDocument(sender) {
    return feedSource && sender.frameId===0 && sender.tab?.id===feedSource.tabId &&
      sender.documentId===feedSource.documentId;
  }
  function releaseSpeedKeys() {
    speedPort?.disconnect();
    speedPort=null;
  }
  function enableSpeedKeys() {
    if (extension && feedSource && !speedPort) requestControls('speedKeys');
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
      if (text && extension && feedSource && !overlayRequested) {
        overlayRequested=true;
        requestControls('overlay');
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
    overlayRequested=false;
  }
  function setPageSubtitles(enabled) {
    // Handle both C and a click on the floating text here. A delayed message
    // via the worker could otherwise undo the next key press.
    dispatch({type:'subtitles',value:enabled});
    try {localStorage.setItem('readx.subtitles',String(enabled));} catch {}
    refreshPopup();
  }
  if (extension) {
    chrome.runtime.onConnect.addListener(port=>{
      if (port.sender.id!==chrome.runtime.id) return port.disconnect();
      if (port.name==='readx-popup') {
        if (port.sender.url!==chrome.runtime.getURL('reader.html')) return port.disconnect();
        popups.add(port);
        port.onDisconnect.addListener(()=>{popups.delete(port);updateOverlay();});
      } else if (port.name==='readx-speed') {
        if (speedPort || !selectedDocument(port.sender) ||
            ['idle','done','error'].includes(mode)) return port.disconnect();
        speedPort=port;
        port.onMessage.addListener(action=>{
          if (port!==speedPort) return;
          if (action==='toggleSubtitles') return setPageSubtitles(!subtitles);
          if (action==='togglePlayback') {
            if (!media || !['ready','paused','playing'].includes(mode)) return;
            dispatch({type:mode==='playing'?'pause':'resume'});
          } else if (action==='backward' || action==='forward') {
            if (!media) return;
            dispatch({type:'skip',value:action});
          } else {
            if (action!==1 && action!==-1) return;
            const next=rates[rates.indexOf(rate)+action];
            if (!next) return;
            const previous=rate;
            dispatch({type:'speed',speed:next});
            // A shortcut can wake the worker after a long pause. Its first
            // state read can already contain the new rate.
            return refreshControls({from:previous,to:next});
          }
          refreshControls();
        });
        port.onDisconnect.addListener(()=>{if (speedPort===port) speedPort=null;});
        port.postMessage('enable');
        enableSeeking();
      } else if (port.name==='readx-caption') {
        if (!subtitles || !overlayRequested || !selectedDocument(port.sender) || overlay) return port.disconnect();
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
    refreshControls();
  }
  // A paused or ready track may have no poller. Ask the worker and any open
  // popup to read current state, so delayed events cannot restore stale values.
  function refreshControls(speedChange) {
    const command={type:'refresh'};
    if (speedChange) command.speedChange=speedChange;
    if (extension) chrome.runtime.sendMessage({target:'readx',command}).catch(()=>{});
    refreshPopup();
  }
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
        refreshControls();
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
          if (due) refreshControls();
          return;
        }
        const firstEstimate=!due && data.completed<total;
        msPerToken[backend]=(now-started)/(data.completed-resumeAt);
        due=now+(total-data.completed)*msPerToken[backend];
        append(data);
        if (firstEstimate) refreshControls();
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
        audio.ontimeupdate=updateOverlay;
        audio.onseeked=()=>{
          if (media!==audio) return;
          updateOverlay();
          // The toolbar clock stops polling while paused. A native media
          // seek can still change the position without a popup command.
          if (mode==='paused' || mode==='ready') refreshControls();
        };
        // Chrome can control the element directly through the OS media keys.
        audio.onplaying=()=>{
          if (media!==audio || audio.paused) return;
          const replay=mode==='done';
          mode='playing';
          error='';
          updateOverlay();
          refreshControls();
          if (replay) enableSpeedKeys();
        };
        audio.onpause=()=>{
          if (media!==audio || !audio.paused || audio.ended || mode!=='playing') return;
          mode='paused';
          updateOverlay();
          refreshControls();
        };
        audio.onended=()=>{if (media===audio) {mode='done';releaseSpeedKeys();updateOverlay();refreshControls();}};
        audio.onerror=()=>{if (media===audio) fail('Chrome could not play the prepared audio.');};
        audio.src=URL.createObjectURL(blob);
        if (autoplay) resume();
        else mode='ready';
        enableSeeking();
        updateOverlay();
        refreshControls();
      } catch {
        fail('Could not assemble the audio. Please retry.');
      }
    }
    run();
  }
  function detectLanguage(text) {
    // The offscreen document only has access to chrome.runtime.
    if (extension) {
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
  function dispatch({type,value,speed,autoplay:automatic,previousId,source}) {
    if (type==='warm') {
      warmVoice();
      return {};
    }
    const selected=type==='feed';
    if (selected) {
      if (!value || PostLink.id('https://x.com/i/status/'+value)!==value ||
          !Number.isInteger(source?.tabId) || source.tabId<0 ||
          typeof source.documentId!=='string' || !source.documentId) return {mode:'error'};
      if (feedSource?.tabId!==source.tabId || feedSource.documentId!==source.documentId) {
        releaseSpeedKeys();
        closeOverlay();
      }
      feedSource=source;
      if (value!==id || mode==='error') {
        try {automatic=localStorage.getItem('readx.autoplay')!=='false';} catch {}
        speed=1;
        type='play';
      } else if (mode==='playing') type='pause';
      else if (['ready','paused','done'].includes(mode)) type='resume';
      else type='state'; // Repeated clicks leave the current lookup or synthesis intact.
    }
    // Only the private hosted reader accepts a manually supplied post ID.
    const startPost=type==='play' && (selected || !extension) &&
      PostLink.id('https://x.com/i/status/'+value)===value;
    if ((type==='speed' || startPost) && rates.includes(speed)) {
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
    if (startPost) {
      feedSource=source;
      autoplay=automatic!==false;
      start(value);
    }
    if ((selected || type==='resume') && id && mode!=='error') enableSpeedKeys();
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
        else if (mode==='done') {mode='paused';enableSpeedKeys();}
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
