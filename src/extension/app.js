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
  const autoFill=el('autoFill'),autoHint=el('autoHint');
  const clipboardAccess={permissions:['clipboardRead']};
  let clipboardMode='manual';
  if (extension) {
    el('autoFillRow').hidden=false;
    try {
      const saved=localStorage.getItem('readx.clipboardMode');
      // The old 'auto' setting only filled a field. It never authorized a lookup.
      if (saved==null || saved==='auto') clipboardMode='offer';
      if (saved==='onOpen') clipboardMode='onOpen';
    } catch {}
    autoFill.checked=clipboardMode==='onOpen';
  }
  function useManualPaste() {
    autoFill.checked=false;
    clipboardMode='manual';
    try {localStorage.setItem('readx.clipboardMode','manual');} catch {}
  }
  function showAction() {
    const empty=!field.value.trim() && ['idle','error','ready','done','paused'].includes(state.mode);
    autoHint.hidden=!(empty && state.mode==='idle' && clipboardMode==='offer' && !waitingForPaste);
    if (autoHint.hidden) button.removeAttribute('aria-describedby');
    else button.setAttribute('aria-describedby','autoHint');
    button.textContent=!empty ? labels[state.mode] : autoHint.hidden ? 'Paste & Play' : 'Enable & Play';
  }
  // Disabling a focused checkbox would blur it and close the settings menu.
  autoFill.onclick=event=>{
    if (autoFill.hasAttribute('aria-busy') || waitingForPaste) event.preventDefault();
  };
  autoFill.onchange=async()=>{
    edited=true;
    autoFill.setAttribute('aria-busy','true');
    if (autoFill.checked) {
      // Save in the player, which survives Chrome closing this permission prompt.
      let result;
      try {
        result=await chrome.runtime.sendMessage({target:'readx',command:{type:'enableAutoFill',float:subtitles}});
      } catch {}
      if (result?.autoFill) clipboardMode='onOpen';
      else {
        useManualPaste();
        showHelp(false);
        message('Clipboard access unavailable. Paste a link manually.',true);
      }
    } else {
      useManualPaste();
      try {await chrome.permissions.remove(clipboardAccess);} catch {}
    }
    showAction();
    autoFill.removeAttribute('aria-busy');
  };
  try {autoplay.checked=localStorage.getItem('readx.autoplay')!=='false';} catch {}
  autoplay.onchange=()=>{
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
    edited=true;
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
  async function paste(start,enableOnOpen=false) {
    if (waitingForPaste) return;
    edited=true;
    const version=++pasteVersion;
    showPasteOptions(false);
    if (extension) {
      waitingForPaste=true;
      button.disabled=true;
      options.hidden=true;
      message('Checking clipboard…');
      // If permission is declined after the popup closes, stay in manual mode.
      if (enableOnOpen) useManualPaste();
      showAction();
      return send(start?'pastePlay':'pasteOnly',undefined,{enableOnOpen});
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
  // Stop can shrink the popup and move Help under a stationary pointer.
  // Only open on an actual hover, keyboard focus or click.
  help.onpointermove=event=>{
    if (panel.hidden && (event.movementX || event.movementY)) showHelp(true);
  };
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
    if (event.key==='Escape' && !panel.hidden) {
      event.preventDefault();
      if (panel.contains(document.activeElement)) help.focus();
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
  const subtitleButton=el('subtitles');
  let popupPort,subtitles=!extension;
  try {
    const saved=localStorage.getItem('readx.subtitles');
    if (saved!=null) subtitles=saved==='true';
  } catch {}
  function showSubtitles(next) {
    subtitles=next.subtitles;
    const line=el('caption');
    subtitleButton.disabled=false;
    subtitleButton.setAttribute('aria-pressed',String(subtitles));
    line.hidden=!subtitles || !next.caption;
    if (line.textContent!==(next.caption || '')) line.textContent=next.caption || '';
    if (['idle','error'].includes(next.mode)) {
      popupPort?.disconnect();
      popupPort=null;
    }
  }
  subtitleButton.onclick=()=>{
    subtitles=!subtitles;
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
    showAction();
    if (state.rate) selectRate(state.rate);
    const preparing=mode==='loading' || mode==='buffering';
    if (preparing && typeof state.autoplay==='boolean' && autoplay.checked!==state.autoplay) {
      autoplay.checked=state.autoplay;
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
    if (extension && subtitles && (['play','pastePlay','resume'].includes(type) ||
        (type==='subtitles' && value && state.id && state.mode!=='error'))) command.float=true;
    if (pasting) command.autoFill=clipboardMode==='onOpen';
    if (type==='subtitles' && value && !state.id && clipboardMode==='onOpen') command.prepareCaptions=true;
    if (type==='play' || type==='pastePlay') command.autoplay=autoplay.checked;
    if (type==='play' || type==='pastePlay' || type==='speed' || type==='subtitles') command.speed=rate;
    try {
      const result=extension ? await chrome.runtime.sendMessage({target:'readx',command}) : readxPlayer(command);
      if (key!==serial) return;
      // An edit can beat the first state reply after Paste & Play closed the popup.
      if (command.opening && edited && result.mode==='error') return send('stop');
      if (pasting) {
        waitingForPaste=false;
        if (result.autoFill) {
          clipboardMode='onOpen';
          autoFill.checked=true;
        }
        if (result.pasteError) {
          paint(state);
          message(result.pasteError,true);
          field.focus();
          return;
        }
        if (result.pasteId) return fillOnly(result.pasteId);
        if (result.id) field.value=link(result.id);
      }
      if (command.fromClipboard) field.value=result.id ? link(result.id) : '';
      paint(result);
      // A live popup port keeps captions inside the player until this view closes.
      if (extension && state.id && state.mode!=='error' && !popupPort) {
        popupPort=chrome.runtime.connect({name:'readx-popup'});
        popupPort.onMessage.addListener(message=>{
          if (message==='refresh' && ['paused','ready','done'].includes(state.mode)) send('state');
        });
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
  function play(enableOnOpen=false) {
    showPasteOptions(false);
    if (!field.value.trim()) return paste(true,enableOnOpen);
    pasteVersion++;
    edited=true;
    const number=PostLink.id(field.value);
    if (number) field.value=link(number);
    if (number && document.activeElement===field) button.focus();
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
  button.onclick=()=>play(!autoHint.hidden);
  el('stop').onclick=()=>{edited=true;pasteVersion++;field.value='';send('stop');};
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
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    if (!e.shiftKey && (e.key==='c' || e.key==='C')) {
      if (e.target===field || e.target.isContentEditable || e.keyCode===229 ||
          e.getModifierState('AltGraph') || waitingForPaste || subtitleButton.disabled) return;
      e.preventDefault();
      if (!e.repeat) subtitleButton.click();
      return;
    }
    // A range input would otherwise seek by a tiny native step on Up or Down.
    if (e.target===bar && (e.key==='ArrowUp' || e.key==='ArrowDown')) {
      e.preventDefault();
      return;
    }
    if (!e.shiftKey && (e.key==='ArrowLeft' || e.key==='ArrowRight')) {
      if (bar.disabled || dragging || waitingForPaste || e.target===field || e.target.name==='theme') return;
      e.preventDefault();
      if (!e.repeat) send('skip',e.key==='ArrowLeft'?'backward':'forward',{previousId:state.id});
      return;
    }
    if (!e.shiftKey && (e.key===' ' || e.code==='Space')) {
      if (e.target.name==='theme' || e.target===autoplay || e.target===autoFill || e.target===options || choices.contains(document.activeElement)) return;
      // Suppress scrolling and the focused control's native Space click.
      e.preventDefault();
      if (!e.repeat && !button.disabled && !['loading','buffering'].includes(state.mode)) play(e.target===button && !autoHint.hidden);
      return;
    }
    if (!e.shiftKey) return;
    const step=['>','.'].includes(e.key)?1:['<',','].includes(e.key)?-1:0;
    if (!step) return;
    e.preventDefault();
    if (!e.repeat) changeSpeed(speeds[speeds.findIndex(item=>+item.value===rate)+step]);
  });
  async function loadCopiedLink() {
    if (!extension || clipboardMode!=='onOpen' || edited) return;
    // Only older Chrome versions use the popup for the toolbar check. The
    // controls opened from the context menu must never touch the clipboard.
    const previousId=state.id || '';
    const version=serial;
    let granted=false;
    try {granted=await chrome.permissions.contains(clipboardAccess);} catch {}
    if (edited || version!==serial || clipboardMode!=='onOpen') return;
    if (!granted) {
      useManualPaste();
      showAction();
      return;
    }
    if (state.controlsOnly) return;
    const copied=await copiedPost();
    if (copied===undefined || edited || version!==serial || clipboardMode!=='onOpen') return;
    if (!copied || copied===previousId) {
      const options={fromClipboard:true,previousId};
      if (state.mode==='playing') return send('pause',undefined,options);
      if (state.mode==='paused' || state.mode==='ready' || (copied && state.mode==='done')) {
        return send('resume',undefined,options);
      }
      return;
    }
    field.value=link(copied);
    selectRate(1);
    paint({mode:'loading',id:copied,subtitles:state.subtitles});
    await send('play',copied,{fromClipboard:true,previousId});
  }
  // Installing or reloading an extension leaves already-open tabs without
  // the new content script. Never reload the page or discard a draft for them.
  async function checkHome(tabId) {
    const hint=el('homeHint');
    try {
      const result=await chrome.tabs.sendMessage(tabId,{target:'readx-home'},{frameId:0});
      if (result===true) return;
      if (result==='no-speakers') {
        hint.textContent='Connected to X Home. No supported posts detected yet. You can still paste a public post link.';
      }
    } catch {} // No receiver until the user refreshes or allows site access.
    hint.hidden=false;
  }
  async function start() {
    field.focus();
    await send('state',undefined,{opening:true});
    if (extension && Number.isInteger(state.homeTabId)) checkHome(state.homeTabId);
    if (edited) return;
    if (state.pasteId) return fillOnly(state.pasteId);
    if (state.id) {
      field.value=link(state.id);
      showAction();
      // Give an existing track keyboard controls immediately. Clicking the
      // link field still lets the user navigate and edit it normally.
      if (state.mode!=='error' && document.activeElement===field) button.focus();
    }
    await loadCopiedLink();
  }
  start();
})();
