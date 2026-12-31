'use strict';
globalThis.readxLabels={
  idle:'Ouvir post',loading:'Preparando · clique para cancelar',buffering:'Preparando · clique para cancelar',
  playing:'Pausar leitura',paused:'Retomar leitura',ready:'Ouvir post',done:'Ouvir novamente',
  error:'Abra o leitor para ver o erro ou clique para tentar de novo'
};
(()=>{
  const within='article,[role="article"],[data-readx-detail],[data-testid="tweet"],[data-testid="post"],[data-testid="quoteTweet"],[role="link"],[role="group"],[role="toolbar"],[data-testid="User-Name"],[data-testid="card.wrapper"],[aria-hidden="true"],[hidden],[inert]';
  const own=(post,node)=>node.parentElement.closest(within)===post &&
    !node.matches('[hidden],[inert],[aria-hidden="true"],[role="link"],[data-testid="quoteTweet"]');
  const first=(post,selector)=>[...post.querySelectorAll(selector)].find(node=>own(post,node));

  globalThis.readxBody=post=>{
    const standard=first(post,'[data-testid="tweetText"]');
    if (standard) return standard;
    // In the sprite layout the detail timestamp can be below the text.
    const stamp=first(post,'a[data-base-ui-tooltip-trigger][href*="/status/"]') ||
      first(post,'a[href*="/status/"]');
    const detail=globalThis.readxStatusId(location.href);
    const candidate=node=>own(post,node) &&
      !node.closest('a,button,[role="button"],[role="link"],time,[data-testid="socialContext"]') &&
      (detail || !stamp || Boolean(stamp.compareDocumentPosition(node)&Node.DOCUMENT_POSITION_FOLLOWING)) &&
      !node.querySelector('[role="group"],article,[role="link"]:not(a),time,a[data-base-ui-tooltip-trigger]') &&
      !node.querySelector('a[href^="/"]:not([href*="/status/"]) > [dir]');
    const language=[...post.querySelectorAll('div[lang],p[lang],span[lang]')].find(candidate);
    if (language) return language;
    if (!detail && !stamp) return;
    const directed=[...post.querySelectorAll('div[dir],p[dir],span[dir]')].find(node=>
      candidate(node) &&
      !node.querySelector('a[href^="/"]:not([href*="/status/"])') &&
      !node.closest('[data-testid="User-Name"]'));
    if (directed) return directed;
    // The new plain-text layout preserves line breaks via CSS instead of dir/lang.
    return [...post.querySelectorAll('div,p,span')].find(node=>candidate(node) &&
      !node.querySelector('button,svg') && /^(pre-wrap|break-spaces|pre-line)$/.test(getComputedStyle(node).whiteSpace));
  };
  globalThis.readxCapture=post=>{
    const body=globalThis.readxBody(post);
    if (!body || !body.getClientRects().length) return {};
    let visible=body.innerText;
    for(const a of body.querySelectorAll('a[href]')){
      if(a.origin!==location.origin && !/^[@#]/.test(a.innerText)) visible=visible.replace(a.innerText,' ');
    }
    const text=visible.replace(/https?:\/\/\S+/g,' ').trim();
    const expand=first(post,'[data-testid="tweet-text-show-more-link"],[data-testid="showMore"],[aria-expanded="false"][role="button"][data-testid*="show-more"]');
    if(expand || /(?:…|\.{3})\s*(?:show more|mostrar mais|ver mais)?$/i.test(text) ||
       body.scrollHeight>body.clientHeight+2 && getComputedStyle(body).overflowY==='hidden') return {truncated:true};
    return {text,alreadyPortuguese:/^pt(-|$)/i.test(body.lang)};
  };
})();
