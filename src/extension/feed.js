'use strict';
(()=>{
  // The other bundled scripts register their installers in this isolated world.
  if (globalThis.readxControls) return;
  const controls=globalThis.readxControls=Object.create(null);
  if (window!==window.top || location.origin!=='https://x.com') return;
  const tweet='article[data-testid="tweet"]';
  const excluded='dialog,[role="dialog"],[aria-modal="true"],[data-testid="quoteTweet"],[data-testid="tweetText"],[role="link"]:not(a)';
  const author='[data-testid="User-Name"]';
  const locked='[data-testid="icon-lock"],[aria-label="Protected account" i]';
  const actions='[data-testid="reply"],[data-testid="retweet"],[data-testid="unretweet"],[data-testid="like"],[data-testid="unlike"]';
  const posts=new Map();
  let home=false,selected='',mode='idle',revision=0,hover,lastWarm=-Infinity;
  const onHome=()=>location.pathname==='/home' || location.pathname==='/home/';
  const valid=id=>typeof id==='string' && /^[1-9][0-9]{1,19}$/.test(id) && BigInt(id)<=18446744073709551615n;

  // Only the outer post's timestamp supplies an ID. Ignore embedded posts,
  // quoted cards, links in the post body, and unrelated groups of controls.
  function locate(post) {
    if (!post.isConnected || !post.matches(tweet) || post.parentElement?.closest(tweet+','+excluded)) return;
    const own=node=>node.closest(tweet+','+excluded)===post;
    for (const name of post.querySelectorAll(author)) {
      if (own(name) && (name.matches(locked) || Array.from(name.querySelectorAll(locked)).some(own))) return;
    }
    const time=Array.from(post.querySelectorAll('a[href] time')).find(own);
    const href=time?.closest('a[href]')?.getAttribute('href');
    const id=/^(?:https:\/\/x\.com)?\/(?:[a-z0-9_]{1,15}|i\/web)\/status\/([0-9]{2,20})\/?(?:[?#][^\s]*)?$/i.exec(href)?.[1];
    if (!valid(id)) return;
    for (const action of post.querySelectorAll(actions)) {
      const group=action.closest('[role="group"]');
      if (group && post.contains(group) && own(action)) return {group,id};
    }
  }

  const skin=new CSSStyleSheet();
  skin.replaceSync([
    'button[data-readx-listen]{all:unset;display:inline-flex;align-items:center;justify-content:center;flex:none;width:34px;height:34px;margin-block:-7px;margin-inline:2px -7px;border-radius:50%;cursor:pointer;color:#657786;transition:background-color .15s,color .15s}',
    'button[data-readx-listen]:is(:hover,:focus-visible){background:rgba(29,155,240,.1);color:#1d9bf0}',
    'button[data-readx-listen]:focus-visible{outline:2px solid #1d9bf0;outline-offset:1px}',
    'button[data-readx-listen]:is([aria-busy], [data-readx-listen=playing]){color:#1d9bf0}',
    'button[data-readx-listen=error]{color:#f4212e}',
    'button[data-readx-listen] svg{pointer-events:none;width:19px;height:19px}',
    '@keyframes readx-spin{to{transform:rotate(360deg)}}',
    '@media(prefers-reduced-motion:no-preference){button[data-readx-listen][aria-busy] svg{animation:readx-spin .8s linear infinite}}'
  ].join(''));
  const speaker='M3 9h4l5-4v14l-5-4H3z M16 8.5a5 5 0 0 1 0 7 M19 5.5a9 9 0 0 1 0 13';
  const play='M7 4.5 19 12 7 19.5z';
  const busy=['Preparing audio','M20.5 12a8.5 8.5 0 1 1-8.5-8.5'];
  const states={
    idle:['Listen to post',speaker],loading:busy,buffering:busy,
    playing:['Pause reading','M8 5v14M16 5v14'],paused:['Resume reading',play],
    ready:['Play post',play],done:['Replay post',speaker],
    error:['Retry reading post','M3.5 10a8.5 8.5 0 1 1 1.5 7M3.5 4v6h6']
  };
  function draw({button,id,path}) {
    const state=id===selected ? mode : 'idle';
    if (button.dataset.readxListen===state) return;
    const [label,icon]=states[state];
    button.dataset.readxListen=state;
    button.title=label;
    button.setAttribute('aria-label',label);
    if (states[state]===busy) button.setAttribute('aria-busy','true');
    else button.removeAttribute('aria-busy');
    path.setAttribute('d',icon);
    path.setAttribute('stroke-width',state==='playing'?'3.5':'1.8');
  }
  function reflect(id,next) {
    if (!Object.hasOwn(states,next) || (next!=='idle' && !valid(id))) return;
    if (next==='idle' && id && id!==selected) return;
    revision++;
    selected=next==='idle' ? '' : id;
    mode=next;
    for (const entry of posts.values()) draw(entry);
  }
  chrome.runtime.onMessage.addListener((message,sender,reply)=>{
    if (sender.id!==chrome.runtime.id) return;
    if (message.target==='readx-controls' && ['speedKeys','overlay'].includes(message.type) &&
        typeof controls[message.type]==='function') {
      controls[message.type]();
      reply(true);
      return;
    }
    if (message.target==='readx-feed') reflect(message.id,message.mode);
  });

  function cancelHover() {
    clearTimeout(hover);
    hover=undefined;
  }
  function makeButton(post,id,group) {
    const button=document.createElement('button');
    button.type='button';
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    const path=document.createElementNS(svg.namespaceURI,'path');
    svg.setAttribute('aria-hidden','true');
    svg.setAttribute('viewBox','0 0 24 24');
    path.setAttribute('fill','none');
    path.setAttribute('stroke','currentColor');
    path.setAttribute('stroke-linejoin','round');
    path.setAttribute('stroke-linecap','round');
    svg.append(path);
    button.append(svg);
    // A recycled article can change between the event and the observer callback.
    function current() {
      if (!onHome() || !button.isConnected || button.parentElement!==group) return false;
      const live=locate(post);
      return live?.id===id && live.group===group;
    }
    button.addEventListener('mouseenter',event=>{
      if (!event.isTrusted || performance.now()-lastWarm<30000) return;
      cancelHover();
      hover=setTimeout(()=>{
        if (!current() || button.dataset.readxListen!=='idle') return;
        lastWarm=performance.now();
        chrome.runtime.sendMessage({target:'readx',command:{type:'warm'}}).catch(()=>{});
      },400);
    });
    button.addEventListener('mouseleave',cancelHover);
    button.addEventListener('click',async event=>{
      event.preventDefault();
      event.stopPropagation();
      if (!event.isTrusted || !current()) return;
      cancelHover();
      const request=++revision;
      try {
        const result=await chrome.runtime.sendMessage({target:'readx',command:{type:'feed',value:id}});
        if (revision===request) reflect(id,result?.mode || 'error');
      } catch {if (revision===request) reflect(id,'error');}
    });
    // Keep native Enter/Space activation inside the button, away from X's post shortcuts.
    for (const key of ['keydown','keyup']) button.addEventListener(key,event=>{
      if (event.key==='Enter' || event.key===' ') event.stopPropagation();
    });
    const entry={id,button,path};
    posts.set(post,entry);
    draw(entry);
    group.append(button);
  }
  function reconcile(post) {
    const prior=posts.get(post);
    const place=locate(post);
    // A cloned row can contain a copy of the icon without its listeners.
    if (place) {
      for (const button of place.group.querySelectorAll(':scope > button[data-readx-listen]')) {
        if (button!==prior?.button) button.remove();
      }
    }
    if (place && prior?.id===place.id && prior.button.parentElement===place.group) return;
    prior?.button.remove();
    posts.delete(post);
    if (place) makeButton(post,place.id,place.group);
  }
  function route() {
    if (home===onHome()) return false;
    home=!home;
    if (home) {
      document.adoptedStyleSheets.push(skin);
      document.querySelectorAll(tweet).forEach(reconcile);
      observer.observe(document,{childList:true,subtree:true,attributeFilter:['href','role','data-testid','aria-modal','aria-label']});
    } else {
      observer.disconnect();
      cancelHover();
      document.adoptedStyleSheets=document.adoptedStyleSheets.filter(sheet=>sheet!==skin);
      for (const {button} of posts.values()) button.remove();
      posts.clear();
    }
    return true;
  }
  // X reuses article nodes while scrolling. Revisit just the affected posts.
  const observer=new MutationObserver(changes=>{
    if (route() || !home) return;
    const dirty=new Set();
    function collect(node) {
      if (node.nodeType!==1) return;
      if (node.matches(tweet)) dirty.add(node);
      node.querySelectorAll(tweet).forEach(post=>dirty.add(post));
    }
    for (const change of changes) {
      const target=change.target;
      if (change.attributeName==='aria-label' && !target.closest(author)) continue;
      const post=target.closest?.(tweet);
      if (post) dirty.add(post);
      if (['role','data-testid','aria-modal'].includes(change.attributeName)) collect(target);
      for (const node of change.addedNodes) collect(node);
    }
    for (const post of posts.keys()) if (!post.isConnected || !post.matches(tweet)) dirty.add(post);
    dirty.forEach(reconcile);
  });
  window.navigation?.addEventListener('currententrychange',route);
  window.addEventListener('popstate',route);
  window.addEventListener('pageshow',route);
  route();
})();
