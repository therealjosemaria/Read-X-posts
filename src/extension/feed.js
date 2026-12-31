'use strict';
(()=>{
  // The other bundled scripts register their installers in this isolated world.
  if (globalThis.readxControls) return;
  const controls=globalThis.readxControls=Object.create(null);
  if (window!==window.top || location.origin!=='https://x.com') return;
  const timelinePost='[data-testid="tweet"],[data-testid="post"],article[role="article"],article[role="none"]';
  let tweet=timelinePost;
  const detailPost=timelinePost+',article,[role="article"],[data-readx-detail]';
  const excluded='dialog,[role="dialog"],[aria-modal="true"],[data-testid="quoteTweet"],[data-testid="tweetText"],[data-testid="card.wrapper"]';
  const embedded=excluded+',article,[role="link"]:not(a)';
  const author='[data-testid="User-Name"]';
  const locked='[data-testid="icon-lock"],[aria-label="Protected account" i],use[href^="#icon-lock"],use[href="#icon-protected"]';
  const timestamp='a[data-base-ui-tooltip-trigger][href*="/status/"]';
  const actions=['reply','retweet','unretweet','like','unlike','bookmark','removeBookmark','share']
    .map(name=>'[data-testid="'+name+'"]').join(',');
  const posts=new Map();
  let page='',selected='',mode='idle',revision=0,hover,lastWarm=-Infinity;
  const currentPage=()=>['/','/home','/home/'].includes(location.pathname) || globalThis.readxHistory?.(location.href)
    ? 'home' : globalThis.readxStatusId?.(location.href) || '';
  // Detail views can omit permalinks. Never give every reply the URL's ID.
  const unlinked=new WeakMap();
  let nextLocal=0;
  function localId(post){
    if (!unlinked.has(post)) unlinked.set(post,++nextLocal);
    return 'local:'+page+':'+unlinked.get(post);
  }
  const valid=id=>typeof id==='string' && /^[1-9][0-9]{1,19}$/.test(id) && BigInt(id)<=18446744073709551615n;

  function permalink(link) {
    const href=link.getAttribute('href');
    const id=/^(?:https:\/\/(?:x|twitter)\.com)?\/(?:[a-z0-9_]{1,15}|i\/web)\/status\/([0-9]{2,20})\/?(?:[?#][^\s]*)?$/i.exec(href)?.[1];
    if (valid(id)) return id;
  }

  // The newer Home layout has no test IDs or <time>. Its timestamp and
  // profile links share an author block. Body links can also point to posts.
  function profileHeader(link,post,own) {
    const local=Boolean(globalThis.readxCapture);
    if (!link.matches(timestamp) && !local) return;
    if (link.closest('[data-testid="socialContext"],[data-testid="tweetText"],[data-testid="card.wrapper"]')) return;
    const profile=link.pathname.split('/status/')[0].toLowerCase();
    // Reposts may wrap the date separately. Require a matching profile
    // before it, and stop before crossing into body text or action controls.
    for(let header=link.closest('div');header && post.contains(header);header=header.parentElement){
      if (header===post && !local) break;
      for (const anchor of header.querySelectorAll('a[href]')) {
        if (anchor.origin!==location.origin || anchor.pathname.toLowerCase()!==profile || !own(anchor)) continue;
        if (local && !(anchor.compareDocumentPosition(link)&Node.DOCUMENT_POSITION_FOLLOWING)) continue;
        return header;
      }
      if (!local || header===post || header.matches('[lang],[dir="auto"]')) break;
    }
  }

  // Match two native controls in the same group without relying on the
  // language of the labels. The icons themselves are hidden from screen readers.
  function iconRow(post,own) {
    for (const icon of post.querySelectorAll('button use[href="#icon-reply"]')) {
      const reply=icon.closest('button');
      const group=reply.closest('[role="group"],[role="toolbar"]');
      if (!group || !post.contains(group) || !own(reply)) continue;
      for (const other of group.querySelectorAll('button use[href^="#icon-share"],button use[href^="#icon-repost"]')) {
        const button=other.closest('button');
        if (button!==reply && button.closest('[role="group"],[role="toolbar"]')===group && own(button)) return group;
      }
    }
  }

  // Use the outer post's controls, never a player toolbar or a quoted card.
  // X sometimes omits the group role. In that case two independent native
  // actions must share a container inside the post.
  function actionRow(post,own) {
    const buttons=Array.from(post.querySelectorAll(actions)).filter(own);
    for (const action of buttons) {
      const group=action.closest('[role="group"],[role="toolbar"]');
      if (group && group!==post && post.contains(group)) return group;
    }
    for (const action of buttons) {
      for (let row=action.parentElement;row && row!==post;row=row.parentElement) {
        if (row.querySelector(author+',time,[data-testid="tweetText"]')) break;
        if (buttons.some(other=>other.dataset.testid!==action.dataset.testid && row.contains(other))) return row;
      }
    }
  }

  // Both reposts and expanded statuses can use plain divs without test IDs.
  // Stop at the smallest container holding this action row and its author.
  const rowSelector='[role="group"],[role="toolbar"]';
  function detailRow(row) {
    if (row.querySelector('[data-testid="reply"],button use[href="#icon-reply"]') &&
        row.querySelector('[data-testid="like"],[data-testid="unlike"],button use[href^="#icon-share"],button use[href^="#icon-repost"]')) return true;
    return row.querySelectorAll('button').length>=4 &&
      row.querySelector('button[aria-label$="Reply" i],button[aria-label$="Responder" i]') &&
      row.querySelector('button[aria-label="Share" i],button[aria-label="Compartilhar" i]');
  }
  function discover(row) {
    if (row.closest(tweet+','+excluded+',[role="link"],aside') || !detailRow(row)) return;
    for(let root=row.parentElement; root && !root.matches('main,body,[role="main"],[role="feed"]'); root=root.parentElement){
      if (root.querySelector('article,[data-readx-detail],'+timelinePost)) return;
      const profile=[...root.querySelectorAll('a[href^="/"]')].find(a=>
        /^\/[a-z0-9_]{1,15}\/?$/i.test(a.pathname) && !a.closest('[role="link"]:not(a),[data-testid="quoteTweet"]'));
      if (!profile || !(profile.compareDocumentPosition(row)&Node.DOCUMENT_POSITION_FOLLOWING)) continue;
      if ([...root.querySelectorAll(rowSelector)].some(other=>other!==row && detailRow(other))) return;
      root.setAttribute('data-readx-detail','');
      return root;
    }
  }

  function locate(post) {
    // A generic article can wrap the entire conversation, including replies.
    // Only canonical nested posts and embedded cards are excluded.
    if (!post.isConnected || !post.matches(tweet) || post.parentElement?.closest(excluded)) return;
    const localHome=page==='home' && Boolean(globalThis.readxCapture);
    const outer=post.parentElement?.closest(timelinePost);
    if (outer && (!localHome || [...outer.querySelectorAll(rowSelector)].some(row=>
        !post.contains(row) && row.closest(timelinePost)===outer && detailRow(row)))) return;
    if (tweet===detailPost && post.parentElement?.closest('[role="link"]:not(a)')) return;
    const own=node=>node.closest(tweet+','+embedded)===post && !node.closest('[hidden],[inert],[aria-hidden="true"]');
    // Protection can be marked on a hidden or link-wrapped icon. Never
    // require the icon itself to be visible to suppress the speaker.
    for (const name of post.querySelectorAll(author)) {
      if (name.closest(tweet+','+embedded)===post && (name.matches(locked) || name.querySelector(locked))) return;
    }
    // A timestamp can be plain text instead of a time element. Accept that
    // only in the author header. Ignore unrelated dates and ambiguous IDs.
    let id,header,needsIcons=false;
    for (const link of post.querySelectorAll('a[href*="/status/"]')) {
      if (!own(link)) continue;
      const candidate=permalink(link);
      if (!candidate) continue;
      let name=link.closest(author);
      if (!name && !link.querySelector('time')) {
        name=profileHeader(link,post,own);
        if (!name) continue;
        if (name.matches(locked) || name.querySelector(locked)) return;
        needsIcons=true;
      }
      if (id && id!==candidate) return;
      id=candidate;
      if (name && post.contains(name)) header=name;
    }
    const detail=page && page!=='home';
    if (!id && !detail) return;
    const group=actionRow(post,own) || iconRow(post,own) ||
      ((detail || localHome) && [...post.querySelectorAll(rowSelector)].find(row=>own(row) && detailRow(row)));
    if (detail || localHome) {
      // The expanded post often has a separate author block and unlinked date.
      if (post.closest('[hidden],[inert],[aria-hidden="true"]')) return;
      if ([...post.querySelectorAll(locked)].some(node=>node.closest(tweet+','+embedded)===post)) return;
      header ||= [...post.querySelectorAll(author)].find(own);
      if (!id) {
        if (!group || !globalThis.readxBody?.(post)) return;
        id=localId(post);
      }
    }
    if (needsIcons && !group) return;
    if (header===post || header?.closest('a,button')) header=undefined;
    if (group || header) return {group:group || header,header,id};
  }

  // A fixed-width action row can clip its last control. Move our own button
  // to the header instead of resizing or hiding X's native controls.
  const sizes=globalThis.ResizeObserver && new ResizeObserver(changes=>{
    for (const {target} of changes) {
      const entry=posts.get(target.closest(tweet));
      if (entry?.group!==target || !entry.header?.isConnected) continue;
      const row=target.getBoundingClientRect();
      const icon=entry.path.getBoundingClientRect();
      if (row.width && (icon.left<row.left || icon.right>row.right)) {
        sizes.unobserve(target);
        entry.host=entry.header;
        entry.host.append(entry.button);
      }
    }
  });

  const skin=new CSSStyleSheet();
  skin.replaceSync([
    'button[data-readx-listen]{all:unset;display:inline-flex;align-items:center;justify-content:center;flex:none;width:34px;height:34px;margin-block:-7px;margin-inline:2px -7px;border-radius:50%;cursor:pointer;color:#657786;transition:background-color .15s,color .15s}',
    '[data-testid="User-Name"] > button[data-readx-listen]{vertical-align:middle;margin-inline:2px}',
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
    const [original,icon]=states[state];
    const label=globalThis.readxLabels?.[state] || original;
    button.dataset.readxListen=state;
    button.title=label;
    button.setAttribute('aria-label',label);
    if (states[state]===busy) button.setAttribute('aria-busy','true');
    else button.removeAttribute('aria-busy');
    path.setAttribute('d',icon);
    path.setAttribute('stroke-width',state==='playing'?'3.5':'1.8');
  }
  function reflect(id,next) {
    if (!Object.hasOwn(states,next) || (next!=='idle' && !valid(id) && ![...posts.values()].some(entry=>entry.id===id))) return;
    if (next==='idle' && id && id!==selected) return;
    revision++;
    selected=next==='idle' ? '' : id;
    mode=next;
    for (const entry of posts.values()) draw(entry);
  }
  chrome.runtime.onMessage.addListener((message,sender,reply)=>{
    if (sender.id!==chrome.runtime.id) return;
    if (message.target==='readx-home') {
      // Show player can repair a missed navigation or a detached action row.
      // Report only whether controls exist. No links, counts or post text.
      if (!route() && page) document.querySelectorAll(tweet).forEach(reconcile);
      reply(page && !posts.size ? 'no-speakers' : true);
      return;
    }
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
  // A tab can outlive the extension version that installed these controls.
  // In that case Chrome can throw synchronously, before returning a Promise.
  function connected() {
    try {if (chrome.runtime?.id) return true;} catch {}
    retire();
    return false;
  }
  function retire() {
    window.navigation?.removeEventListener('currententrychange',route);
    window.removeEventListener('popstate',route);
    window.removeEventListener('pageshow',route);
    leavePage();
  }
  async function send(command) {
    try {
      return await chrome.runtime.sendMessage({target:'readx',command});
    } catch (error) {
      if (error?.message?.includes('Extension context invalidated')) retire();
      // A failed warmup is optional. A failed selection shows Retry below.
    }
  }
  function makeButton(post,{id,group,header}) {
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
      if (!connected() || !page || page!==currentPage() || !button.isConnected || button.parentElement!==entry.host) return false;
      const live=locate(post);
      return live?.id===id && live.group===group && live.header===header;
    }
    button.addEventListener('mouseenter',event=>{
      if (!event.isTrusted || performance.now()-lastWarm<30000) return;
      cancelHover();
      hover=setTimeout(()=>{
        if (!current() || button.dataset.readxListen!=='idle') return;
        lastWarm=performance.now();
        send({type:'warm'});
      },globalThis.readxCapture?100:400);
    });
    button.addEventListener('mouseleave',cancelHover);
    button.addEventListener('click',async event=>{
      event.preventDefault();
      event.stopPropagation();
      if (!event.isTrusted || !current()) return;
      cancelHover();
      const request=++revision;
      const result=await send({type:'feed',value:id,...globalThis.readxCapture?.(post)});
      if (revision===request) reflect(id,result?.mode || 'error');
    });
    // Keep native Enter/Space activation inside the button, away from X's post shortcuts.
    for (const key of ['keydown','keyup']) button.addEventListener(key,event=>{
      if (event.key==='Enter' || event.key===' ') event.stopPropagation();
    });
    const entry={id,button,path,group,header,host:group};
    posts.set(post,entry);
    draw(entry);
    group.append(button);
    if (header && header!==group) sizes?.observe(group);
  }
  function reconcile(post) {
    const prior=posts.get(post);
    const place=locate(post);
    // A cloned row can contain a copy of the icon without its listeners.
    if (place) {
      for (const button of post.querySelectorAll('button[data-readx-listen]')) {
        if (button!==prior?.button && button.closest(tweet)===post) button.remove();
      }
    }
    if (place && prior?.id===place.id && prior.group===place.group && prior.header===place.header &&
        prior.button.parentElement===prior.host) return;
    if (prior) sizes?.unobserve(prior.group);
    prior?.button.remove();
    posts.delete(post);
    if (place) makeButton(post,place);
  }
  function leavePage() {
    page='';
    observer.disconnect();
    sizes?.disconnect();
    cancelHover();
    document.adoptedStyleSheets=document.adoptedStyleSheets.filter(sheet=>sheet!==skin);
    for (const {button} of posts.values()) button.remove();
    posts.clear();
    if (tweet===detailPost) document.querySelectorAll('[data-readx-detail]').forEach(node=>node.removeAttribute('data-readx-detail'));
    tweet=timelinePost;
  }
  function route() {
    if (!connected()) return false;
    const next=currentPage();
    if (page===next) return false;
    if (page) leavePage();
    if (next) {
      page=next;
      if (globalThis.readxCapture) {
        tweet=detailPost;
        document.querySelectorAll(rowSelector).forEach(discover);
      }
      document.adoptedStyleSheets.push(skin);
      document.querySelectorAll(tweet).forEach(reconcile);
      observer.observe(document,{childList:true,subtree:true,attributeFilter:['lang','dir','href','role','data-testid','data-base-ui-tooltip-trigger','aria-modal','aria-label','hidden','inert','aria-hidden']});
    }
    return true;
  }
  // X reuses article nodes while scrolling. Revisit just the affected posts.
  const observer=new MutationObserver(changes=>{
    if (route() || !page) return;
    const dirty=new Set();
    if (tweet===detailPost) {
      const rows=new Set();
      for (const change of changes) {
        const row=change.target.closest?.(rowSelector);
        if (row) rows.add(row);
        for (const node of change.addedNodes) {
          if (node.nodeType!==1) continue;
          if (node.matches(rowSelector)) rows.add(node);
          node.querySelectorAll(rowSelector).forEach(item=>rows.add(item));
        }
      }
      for (const row of rows) {
        const root=discover(row);
        if (root) dirty.add(root);
      }
    }
    function collect(node) {
      if (node.nodeType!==1) return;
      if (node.matches(tweet)) dirty.add(node);
      node.querySelectorAll(tweet).forEach(post=>dirty.add(post));
    }
    for (const change of changes) {
      const target=change.target;
      if (change.attributeName==='aria-label' && !target.closest(author) && !target.closest('div')?.querySelector(timestamp)) continue;
      const post=target.closest?.(tweet);
      if (post) dirty.add(post);
      if (change.type==='attributes' && !['href','aria-label'].includes(change.attributeName)) collect(target);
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
