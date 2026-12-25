'use strict';
(()=>{
  const extension=location.protocol==='chrome-extension:';
  const el=id=>document.getElementById(id);
  const field=el('link'),button=el('listen'),status=el('status'),bar=el('progress');
  const speeds=[...el('speedChoices').children];
  const labels={idle:'Play',error:'Play',loading:'Cancel',buffering:'Cancel',
    ready:'Play',playing:'Pause',paused:'Resume',done:'Replay'};
  const clock=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
  const link=id=>'https://x.com/i/status/'+id;
  let state={mode:'idle'},rate=1,dragging=false,serial=0,poll,edited=false;
  const help=el('help'), panel=el('shortcuts'), area=help.parentElement;
  const theme=el('theme');
  const autoplay=el('autoplay');
  const privacy=el('privacy'),settings=el('privacySettings');
  const clipboardAccess={permissions:['clipboardRead']};
  const captionAccess={permissions:['scripting']};
  async function requestAccess(access) {
    try {return await chrome.permissions.request(access);} catch {return false;}
  }
  async function hasAccess(access) {
    try {return await chrome.permissions.contains(access);} catch {return false;}
  }
  async function releaseClipboard() {
    if (extension && clipboardMode==='manual') {
      try {await chrome.permissions.remove(clipboardAccess);} catch {}
    }
  }
  let clipboardMode='manual',checkedClipboard=false;
  try {
    if (localStorage.getItem('readx.clipboardMode')==='auto') clipboardMode='auto';
  } catch {}
  function showPrivacy() {
    showHelp(false);
    showPasteOptions(false);
    privacy.hidden=false;
    el('manualPaste').setAttribute('aria-pressed',String(clipboardMode==='manual'));
    el('autoFill').setAttribute('aria-pressed',String(clipboardMode==='auto'));
    el(clipboardMode==='auto' ? 'autoFill' : 'manualPaste').focus();
  }
  async function chooseMode(mode) {
    let denied=false;
    if (mode==='auto') {
      try {
        const result=await chrome.runtime.sendMessage({target:'readx',command:{type:'enableAutoFill'}});
        denied=!result.autoFill;
      } catch {denied=true;}
    }
    if (denied) mode='manual';
    clipboardMode=mode;
    try {localStorage.setItem('readx.clipboardMode',mode);} catch {}
    privacy.hidden=true;
    field.focus();
    if (mode==='manual') {
      if (denied) message('Clipboard access unavailable. Paste a link manually.',true);
      await releaseClipboard();
    } else if (!button.disabled) fillCopiedLink(true);
  }
  el('manualPaste').onclick=()=>chooseMode('manual');
  el('autoFill').onclick=()=>chooseMode('auto');
  settings.hidden=!extension;
  settings.onclick=showPrivacy;
  function showAutoplay() {
    el('autoplayText').textContent=autoplay.checked ? 'Reading will begin automatically' : 'Press Play when audio is ready';
  }
  try {autoplay.checked=localStorage.getItem('readx.autoplay')!=='false';} catch {}
  showAutoplay();
  autoplay.onchange=()=>{
    showAutoplay();
    try {localStorage.setItem('readx.autoplay',String(autoplay.checked));} catch {}
    if (state.mode==='loading' || state.mode==='buffering') send('autoplay',autoplay.checked);
  };
  const systemDark=window.matchMedia?.('(prefers-color-scheme: dark)');
  function applyTheme() {
    const choice=theme.querySelector(':checked').value;
    document.documentElement.dataset.theme=choice==='auto' ? (systemDark?.matches?'dark':'light') : choice;
  }
  try {
    const saved=localStorage.getItem('readx.theme');
    if (['light','dark'].includes(saved)) theme.querySelector('input[value="'+saved+'"]').checked=true;
  } catch {}
  applyTheme();
  systemDark?.addEventListener('change',applyTheme);
  theme.onchange=event=>{
    applyTheme();
    try {localStorage.setItem('readx.theme',event.target.value);} catch {}
  };
  const actions=el('playActions'),options=el('pasteOptions'),choices=el('pasteActions');
  let pasteVersion=0,waitingForPaste=false;
  function showPasteOptions(open) {
    choices.hidden=!open;
    options.setAttribute('aria-expanded',String(open));
    if (open) showHelp(false);
  }
  options.onclick=()=>showPasteOptions(choices.hidden);
  actions.addEventListener('focusout',event=>{
    if (!actions.contains(event.relatedTarget)) showPasteOptions(false);
  });
  actions.addEventListener('keydown',event=>{
    if (event.key==='Escape' && !choices.hidden) {
      event.preventDefault();
      showPasteOptions(false);
      options.focus();
    } else if (event.key==='ArrowDown' && event.target===options) {
      event.preventDefault();
      showPasteOptions(true);
      el('pasteOnly').focus();
    }
  });
  // Ignore a late UI response on close, but let an explicit Paste & Play finish.
  window.addEventListener('pagehide',()=>{
    pasteVersion++;
    serial++;
    clearTimeout(poll);
    popupPort?.disconnect();
    popupPort=null;
  });
  function cancelPaste() {
    if (!waitingForPaste) return;
    waitingForPaste=false;
    serial++;
    chrome.runtime.sendMessage({target:'readx',command:{type:'cancelPaste'}}).catch(()=>{});
  }
  async function paste(start) {
    if (waitingForPaste) return;
    edited=true;
    const version=++pasteVersion;
    showPasteOptions(false);
    if (extension) {
      waitingForPaste=true;
      button.disabled=true;
      options.hidden=true;
      message('Checking clipboard…');
      return send(start?'pastePlay':'pasteOnly');
    }
    let number;
    try {
      number=PostLink.id(await navigator.clipboard.readText());
    } catch {
      if (version===pasteVersion) {
        message('Clipboard unavailable. Paste a link manually.',true);
        field.focus();
      }
      return;
    }
    if (version!==pasteVersion) return;
    if (!number) {
      message('Copy a public X post link first.',true);
      field.focus();
      return;
    }
    if (start) {field.value=link(number);play();}
    else fillOnly(number);
  }
  function fillOnly(number) {
    field.value=link(number);
    field.dispatchEvent(new Event('input',{bubbles:true}));
    button.focus();
  }
  el('pasteOnly').onclick=()=>paste(false);
  el('pastePlay').onclick=()=>paste(true);
  let pinned=false;
  function showHelp(open) {
    if (open) showPasteOptions(false);
    panel.hidden=!open;
    help.setAttribute('aria-expanded',String(open));
    if (!open) pinned=false;
  }
  area.onmouseenter=()=>showHelp(true);
  area.onmouseleave=()=>{if (!pinned && !area.querySelector(':focus-visible')) showHelp(false);};
  help.onfocus=()=>showHelp(true);
  area.addEventListener('focusout',event=>{
    if (!area.contains(event.relatedTarget)) showHelp(false);
  });
  help.onclick=()=>{
    pinned=!pinned;
    showHelp(pinned);
  };
  document.addEventListener('pointerdown',event=>{
    if (!area.contains(event.target)) showHelp(false);
    if (!actions.contains(event.target)) showPasteOptions(false);
  });
  window.addEventListener('keydown',event=>{
    if (event.key==='Escape' && !privacy.hidden) {
      event.preventDefault();
      privacy.hidden=true;
      field.focus();
    } else if (event.key==='Escape' && !panel.hidden) {
      event.preventDefault();
      if (theme.contains(document.activeElement)) help.focus();
      showHelp(false);
    }
  });
  function selectRate(value) {
    rate=value;
    for (const item of speeds) item.setAttribute('aria-pressed',String(+item.value===rate));
  }
  function message(text,failed=false) {
    if (status.textContent!==text) status.textContent=text;
    status.dataset.error=String(failed);
    if (failed) field.setAttribute('aria-describedby',status.id);
    else field.removeAttribute('aria-describedby');
  }
  let popupPort,subtitles=true;
  try {subtitles=localStorage.getItem('readx.subtitles')!=='false';} catch {}
  const floatButton=el('floatSubtitles'),subtitleNote=el('subtitleNote');
  async function attachOverlay(port,request=false) {
    try {
      const allowed=await (request ? requestAccess(captionAccess) : hasAccess(captionAccess));
      if (popupPort!==port) return;
      floatButton.hidden=allowed;
      if (!allowed) {
        subtitleNote.hidden=!request;
        return;
      }
      const [{id:tabId}]=await chrome.tabs.query({active:true,currentWindow:true});
      if (popupPort!==port) return;
      await chrome.scripting.executeScript({target:{tabId},files:['overlay.js']});
      if (popupPort===port) subtitleNote.hidden=true;
    } catch {
      if (popupPort===port) subtitleNote.hidden=false;
    }
  }
  floatButton.onclick=()=>attachOverlay(popupPort,true);
  function showSubtitles(next) {
    const enabled=next.subtitles;
    const toggle=el('subtitles'),line=el('caption');
    toggle.disabled=false;
    toggle.setAttribute('aria-pressed',String(enabled));
    el('captionRow').hidden=line.hidden=!enabled || !next.caption;
    if (line.textContent!==(next.caption || '')) line.textContent=next.caption || '';
    if (!enabled || ['idle','error'].includes(next.mode)) {
      subtitleNote.hidden=true;
      floatButton.hidden=true;
      popupPort?.disconnect();
      popupPort=null;
    }
  }
  el('subtitles').onclick=()=>{
    subtitles=!state.subtitles;
    try {localStorage.setItem('readx.subtitles',String(subtitles));} catch {}
    return send('subtitles',subtitles);
  };
  function showPosition(position,duration) {
    bar.style.setProperty('--played',bar.value/10+'%');
    el('position').textContent=clock(position);
    el('duration').textContent=duration ? clock(duration) : '–:––';
    bar.setAttribute('aria-valuetext',duration ? clock(position)+' of '+clock(duration) : 'Audio not ready');
  }
  function paint(next) {
    if (next.subtitles===undefined) next.subtitles=subtitles;
    showSubtitles(next);
    state=next;
    const {mode,error,duration,position,remaining}=state;
    button.disabled=waitingForPaste;
    const canPaste=['idle','error','ready','done','paused'].includes(mode);
    options.hidden=waitingForPaste || !canPaste;
    if (!canPaste) showPasteOptions(false);
    button.textContent=canPaste && !field.value.trim() ? 'Paste & Play' : labels[mode];
    if (state.rate) selectRate(state.rate);
    const preparing=mode==='loading' || mode==='buffering';
    // Avoid promising automatic playback for a post we couldn't read.
    el('autoplayRow').hidden=!(preparing || mode==='idle' || (mode==='error' && !state.id));
    if (preparing && typeof state.autoplay==='boolean' && autoplay.checked!==state.autoplay) {
      autoplay.checked=state.autoplay;
      showAutoplay();
    }
    const ready=['ready','playing','paused','done'].includes(mode) && duration>0;
    const buffer=el('buffer');
    bar.hidden=preparing;
    bar.disabled=!ready;
    el('stop').hidden=!ready;
    el('position').hidden=preparing;
    buffer.hidden=!preparing;
    if (!ready) dragging=false;
    if (preparing) {
      if (state.prepared) buffer.value=state.prepared;
      else buffer.removeAttribute('value');
      el('duration').textContent=(state.prepared || 0)+'%';
    } else if (!dragging) {
      bar.value=ready ? Math.round(1000*position/duration) : 0;
      showPosition(ready ? position : 0,ready ? duration : 0);
    }
    if (mode==='buffering') {
      const wait=remaining===null ? 'Estimating time…' :
        remaining>0 ? 'About '+clock(remaining)+' left' : 'Finishing audio…';
      const processor=state.backend==='webgpu' ? 'GPU + CPU' : state.backend==='wasm' ? 'CPU' : '';
      if (state.backend==='checking') message('Checking GPU…');
      else message((processor ? 'Preparing on '+processor : 'Preparing full post')+' · '+wait);
    } else if (mode==='loading') message('Loading post…');
    else if (mode==='ready') message('Audio ready · Press Play to listen');
    else message(error || '',mode==='error');
  }
  async function send(type,value,options={}) {
    const pasting=type==='pastePlay' || type==='pasteOnly';
    if (waitingForPaste && !pasting) {
      if (type==='stop' || type==='play') cancelPaste();
      else return;
    }
    const key=++serial;
    clearTimeout(poll);
    const command={type,value,...options};
    if (pasting) command.autoFill=clipboardMode==='auto';
    if (type==='play' || type==='pastePlay') command.autoplay=autoplay.checked;
    if (type==='play' || type==='pastePlay' || type==='speed' || type==='subtitles') command.speed=rate;
    try {
      const result=extension ? await chrome.runtime.sendMessage({target:'readx',command}) : readxPlayer(command);
      if (key!==serial) return;
      // An edit can beat the first state reply after Paste & Play closed the popup.
      if (command.opening && edited && result.mode==='error') return send('stop');
      if (pasting) {
        waitingForPaste=false;
        if (result.pasteError) {
          paint(state);
          message(result.pasteError,true);
          field.focus();
          return;
        }
        if (result.pasteId) return fillOnly(result.pasteId);
        if (result.id) field.value=link(result.id);
      }
      paint(result);
      // Connect only once a player exists. Default inline captions need no tab access.
      if (extension && state.subtitles && state.id && state.mode!=='error' && !popupPort) {
        popupPort=chrome.runtime.connect({name:'readx-popup'});
        attachOverlay(popupPort);
      }
      if (['loading','buffering','playing'].includes(state.mode)) {
        poll=setTimeout(()=>send('state'),state.mode==='playing'?200:500);
      }
    } catch {
      if (key===serial) {
        waitingForPaste=false;
        paint({mode:'error',error:'Reopen Read X posts to reconnect to the player.'});
      }
    }
  }
  function play() {
    showPasteOptions(false);
    if (!field.value.trim()) return paste(true);
    pasteVersion++;
    edited=true;
    const number=PostLink.id(field.value);
    if (number) field.value=link(number);
    if (number && number===state.id) {
      if (state.mode==='playing') return send('pause');
      if (state.mode==='loading'||state.mode==='buffering') return send('stop');
      if (['ready','paused','done'].includes(state.mode)) return send('resume');
    }
    if (!number) {
      message('Paste a public X post link.',true);
      field.focus();
      return;
    }
    paint({mode:'loading',id:number,subtitles:state.subtitles});
    send('play',number);
  }
  button.onclick=play;
  el('stop').onclick=()=>{pasteVersion++;field.value='';send('stop');};
  // Native paste needs no extension permission. Keep only a canonical link,
  // never the clipboard's raw text, account handle or tracking parameters.
  field.onpaste=event=>{
    event.preventDefault();
    pasteVersion++;
    edited=true;
    const number=PostLink.id(event.clipboardData?.getData('text/plain'));
    if (!number) return message('Paste a public X post link.',true);
    field.value=link(number);
    field.dispatchEvent(new Event('input',{bubbles:true}));
  };
  field.oninput=()=>{
    cancelPaste();
    pasteVersion++;
    edited=true;
    if (state.id || state.mode==='error') send('stop');
    paint({mode:'idle',subtitles:state.subtitles});
  };
  field.onkeydown=e=>{
    if (e.key==='Enter' && !e.isComposing && !e.repeat) {e.preventDefault();play();}
  };
  bar.oninput=()=>{
    dragging=true;
    showPosition(state.duration*bar.value/1000,state.duration);
  };
  bar.onchange=()=>{dragging=false;send('seek',bar.value/1000);};
  for (const event of ['blur','pointerup','pointercancel']) {
    bar.addEventListener(event,()=>{dragging=false;});
  }
  function changeSpeed(item) {
    if (!item || +item.value===rate) return;
    selectRate(+item.value);
    send('speed');
  }
  speeds.forEach(item=>item.onclick=()=>changeSpeed(item));
  window.addEventListener('keydown',e=>{
    if (!privacy.hidden || e.target===settings) return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    if (!e.shiftKey && (e.key===' ' || e.code==='Space')) {
      if (e.target.name==='theme' || e.target===autoplay || e.target===options || choices.contains(document.activeElement)) return;
      // Suppress scrolling and the focused control's native Space click.
      e.preventDefault();
      if (!e.repeat && !button.disabled && !['loading','buffering'].includes(state.mode)) play();
      return;
    }
    if (!e.shiftKey) return;
    const step=['>','.'].includes(e.key)?1:['<',','].includes(e.key)?-1:0;
    if (!step) return;
    e.preventDefault();
    if (!e.repeat) changeSpeed(speeds[speeds.findIndex(item=>+item.value===rate)+step]);
  });
  async function fillCopiedLink(justEnabled=false) {
    if (!extension || !privacy.hidden || clipboardMode!=='auto' || checkedClipboard || edited) return;
    if (!['idle','done','error'].includes(state.mode)) return;
    checkedClipboard=true;
    if (!await hasAccess(clipboardAccess) || edited || !privacy.hidden || clipboardMode!=='auto') return;
    const copied=await copiedPost(justEnabled);
    if (copied && !edited && privacy.hidden && clipboardMode==='auto' && copied!==state.id) {
      field.value=link(copied);
      if (state.id || state.mode==='error') send('stop');
      paint({mode:'idle',subtitles:state.subtitles});
      button.focus();
    }
  }
  async function start() {
    field.focus();
    await send('state',undefined,{opening:true});
    if (edited) return;
    if (state.pasteId) return fillOnly(state.pasteId);
    if (state.id) {field.value=link(state.id);button.textContent=labels[state.mode];}
    fillCopiedLink();
  }
  start();
})();
