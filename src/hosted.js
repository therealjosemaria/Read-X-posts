'use strict';
// Only the loopback reader accepts links. The extension never loads this file.
window.readxHosted=({send,message,current,speed})=>{
  const el=id=>document.getElementById(id);
  document.querySelector('header').insertAdjacentHTML('afterend',`
  <div class="entry">
    <input id="link" type="search" aria-label="X post link" inputmode="url" placeholder="Paste an X post link" maxlength="8192" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false">
    <div id="playActions">
      <button id="lookup">Play</button>
      <button id="pasteOptions" title="Paste options" aria-label="Paste options" aria-expanded="false" aria-controls="pasteActions" hidden>
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>
      </button>
      <div id="pasteActions" role="group" aria-label="Clipboard actions" hidden>
        <button id="pasteOnly">Paste</button>
        <button id="pastePlay">Paste &amp; Play</button>
      </div>
    </div>
  </div>
`);
  const field=el('link'),button=el('lookup');
  const actions=el('playActions'),options=el('pasteOptions'),choices=el('pasteActions');
  let version=0;

  function menu(open) {
    choices.hidden=!open;
    options.setAttribute('aria-expanded',String(open));
  }
  options.onclick=()=>menu(choices.hidden);
  actions.addEventListener('focusout',event=>{
    if (!actions.contains(event.relatedTarget)) menu(false);
  });
  document.addEventListener('pointerdown',event=>{
    if (!actions.contains(event.target)) menu(false);
  });
  actions.addEventListener('keydown',event=>{
    if (event.key==='Escape' && !choices.hidden) {
      event.preventDefault();
      menu(false);
      options.focus();
    } else if (event.key==='ArrowDown' && event.target===options) {
      event.preventDefault();
      menu(true);
      el('pasteOnly').focus();
    }
  });

  const link=id=>'https://x.com/i/status/'+id;
  function update() {
    actions.hidden=!['idle','error'].includes(current().mode);
    options.hidden=actions.hidden;
    if (actions.hidden) menu(false);
    button.textContent=field.value.trim() ? 'Play' : 'Paste & Play';
  }
  function invalid(text) {
    message(text,true);
    field.setAttribute('aria-describedby','status');
    field.focus();
  }
  async function paste(start) {
    const request=++version;
    menu(false);
    let id;
    try {id=PostLink.id(await navigator.clipboard.readText());}
    catch {
      if (request===version) invalid('Clipboard unavailable. Paste a link manually.');
      return;
    }
    if (request!==version) return;
    if (!id) return invalid('Copy a public X post link first.');
    field.value=link(id);
    if (start) return play();
    field.dispatchEvent(new Event('input',{bubbles:true}));
    button.focus();
  }
  function play() {
    if (!field.value.trim()) return paste(true);
    version++;
    const id=PostLink.id(field.value);
    if (!id) return invalid('Paste a public X post link.');
    field.value=link(id);
    field.blur();
    return send('play',id,{speed:speed(),autoplay:el('autoplay').checked});
  }
  button.onclick=play;
  el('pasteOnly').onclick=()=>paste(false);
  el('pastePlay').onclick=()=>paste(true);
  field.onpaste=event=>{
    event.preventDefault();
    version++;
    const id=PostLink.id(event.clipboardData?.getData('text/plain'));
    if (!id) return invalid('Paste a public X post link.');
    field.value=link(id);
    field.dispatchEvent(new Event('input',{bubbles:true}));
  };
  field.oninput=()=>{
    version++;
    field.removeAttribute('aria-describedby');
    if (current().mode!=='idle') send('stop');
    else message('');
    update();
  };
  field.onkeydown=event=>{
    if (event.key==='Enter' && !event.isComposing && !event.repeat) {
      event.preventDefault();
      if (actions.hidden) el('listen').click();
      else play();
    }
  };
  window.addEventListener('pagehide',()=>version++);
  field.focus();
  return {update,clear(){version++;field.value='';}};
};
