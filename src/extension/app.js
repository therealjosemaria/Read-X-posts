'use strict';
(()=>{
  const extension=location.protocol==='chrome-extension:';
  const el=id=>document.getElementById(id);
  const button=el('listen'),stop=el('stop'),status=el('status'),bar=el('progress');
  const speeds=[...el('speedChoices').children];
  const locale=globalThis.readxLocale;
  const labels=locale?.labels || {ready:'Play',playing:'Pause',paused:'Resume',done:'Replay'};
  const clock=s=>Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0');
  let state={mode:'idle'},rate=1,dragging=false,serial=0,poll,popupPort;
  const help=el('help'), panel=el('shortcuts'), area=help.parentElement;
  const theme=el('theme'),autoplay=el('autoplay'),subtitleButton=el('subtitles');
  const hosted=extension ? null : window.readxHosted({send,message,current:()=>state,speed:()=>rate});
  if (extension) help.setAttribute('aria-describedby','homeHint shortcutList');
  else el('homeHint').hidden=true;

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

  let pinned=false;
  function showHelp(open) {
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
  }
  let subtitles=!extension;
  try {
    const saved=localStorage.getItem('readx.subtitles');
    if (saved!=null) subtitles=saved==='true';
  } catch {}
  function showSubtitles(next) {
    subtitles=next.subtitles ?? subtitles;
    const line=el('caption');
    subtitleButton.disabled=false;
    subtitleButton.setAttribute('aria-pressed',String(subtitles));
    line.hidden=!subtitles || !next.caption;
    if (line.textContent!==(next.caption || '')) line.textContent=next.caption || '';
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
    state=next;
    const {mode,error,duration,position=0,remaining}=state;
    showSubtitles(next);
    hosted?.update();
    if (state.rate) selectRate(state.rate);
    const preparing=mode==='loading' || mode==='buffering';
    if (preparing && typeof state.autoplay==='boolean') autoplay.checked=state.autoplay;
    const playable=Object.hasOwn(labels,mode);
    const ready=playable && duration>0;
    button.hidden=!playable;
    if (playable && button.title!==labels[mode]) {
      button.title=labels[mode];
      button.setAttribute('aria-label',button.title);
      button.querySelector('path').setAttribute('d',mode==='playing' ?
        'M6 4H10V20H6ZM14 4H18V20H14Z' : 'M7 4.5 19 12 7 19.5Z');
    }
    stop.hidden=!preparing && !playable && !(mode==='error' && state.id);
    stop.textContent=preparing ? (locale?.cancel || 'Cancel') : mode==='error' ? (locale?.clear || 'Clear') : (locale?.stop || 'Stop');
    const buffer=el('buffer');
    bar.hidden=preparing;
    bar.disabled=!ready;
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
      const wait=remaining==null ? (locale?.estimate || 'Estimating time…') :
        remaining>0 ? 'About '+clock(remaining)+' left' : 'Finishing audio…';
      const processor=state.backend==='webgpu' ? 'GPU + CPU' : state.backend==='wasm' ? 'CPU' : '';
      if (state.backend==='checking') message('Checking GPU…');
      else message((processor ? 'Preparing on '+processor : (locale?.preparing || 'Preparing full post'))+' · '+wait);
    } else if (mode==='loading') message((locale?.loading || 'Loading post…'));
    else if (mode==='ready') message((locale?.ready || 'Audio ready · Press Play to listen'));
    else message(error || '',mode==='error');
  }
  function closePort() {
    try {popupPort?.disconnect();} catch {} // Chrome may have unloaded the extension.
    popupPort=null;
  }
  window.addEventListener('pagehide',()=>{
    serial++;
    clearTimeout(poll);
    closePort();
  });
  async function send(type,value,options={}) {
    const key=++serial;
    clearTimeout(poll);
    const command={type,value,...options};
    try {
      const result=extension ? await chrome.runtime.sendMessage({target:'readx',command}) : readxPlayer(command);
      if (key!==serial) return;
      paint(result);
      // Keep subtitles in the open player and pick up changes from the page.
      if (extension && (globalThis.readxVoices || (state.id && state.mode!=='error'))) {
        if (!popupPort) {
          popupPort=chrome.runtime.connect({name:'readx-popup'});
          popupPort.onMessage.addListener(message=>{
            if (message==='refresh') send('state');
          });
        }
      } else closePort();
      if (['loading','buffering','playing'].includes(state.mode)) {
        poll=setTimeout(()=>send('state'),state.mode==='playing'?200:500);
      }
    } catch {
      if (key===serial) {
        closePort();
        paint({mode:'error',error:'Reopen Read X posts to reconnect to the player.'});
      }
    }
  }
  button.onclick=()=>{
    if (!button.hidden) return send(state.mode==='playing'?'pause':'resume');
  };
  stop.onclick=()=>{
    hosted?.clear();
    return send('stop');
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
    send('speed',undefined,{speed:rate});
  }
  speeds.forEach(item=>item.onclick=()=>changeSpeed(item));
  window.addEventListener('keydown',e=>{
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing ||
        e.keyCode===229 || e.getModifierState('AltGraph') || e.target.isContentEditable ||
        e.target.matches?.('input[type=search],textarea,[role=textbox]')) return;
    if (!e.shiftKey && (e.key==='c' || e.key==='C')) {
      if (subtitleButton.disabled) return;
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
      if (bar.disabled || dragging || e.target.name==='theme') return;
      e.preventDefault();
      if (!e.repeat) send('skip',e.key==='ArrowLeft'?'backward':'forward',{previousId:state.id});
      return;
    }
    if (!e.shiftKey && (e.key===' ' || e.code==='Space')) {
      if (e.target.name==='theme' || e.target===autoplay || e.target===help || e.target.closest?.('.entry')) return;
      if (button.hidden) return;
      e.preventDefault();
      if (!e.repeat) button.click();
      return;
    }
    if (!e.shiftKey) return;
    const step=['>','.'].includes(e.key)?1:['<',','].includes(e.key)?-1:0;
    if (!step) return;
    e.preventDefault();
    if (!e.repeat) changeSpeed(speeds[speeds.findIndex(item=>+item.value===rate)+step]);
  });

  // A tab open before installation may need a refresh. Only suggest one
  // when Chrome explicitly identifies the tab as X Home.
  async function checkHome() {
    // A slow tab response must not replace a newer player status.
    const key=serial;
    let home=false;
    try {
      const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
      if (!Number.isInteger(tab?.id)) return;
      home=/^https:\/\/x\.com\/(?:home\/?)?(?:[?#]|$)/.test(tab.url);
      home ||= Boolean(globalThis.readxStatusId?.(tab.url) || globalThis.readxHistory?.(tab.url));
      if (tab.url && !home) return;
      const result=await chrome.tabs.sendMessage(tab.id,{target:'readx-home'},{frameId:0});
      if (key===serial && result==='no-speakers') message((locale?.empty || 'No supported posts found yet. Scroll to another post on X Home.'));
    } catch {
      if (key===serial && home) message((locale?.refresh || 'Refresh X Home to load the speaker buttons. If they’re still missing, check site access for x.com in Chrome.'));
    }
  }
  async function start() {
    await send('state');
    if (!extension) return;
    if (state.mode==='idle') checkHome();
    if (!button.hidden && document.activeElement===document.body) button.focus();
  }
  start();
})();
