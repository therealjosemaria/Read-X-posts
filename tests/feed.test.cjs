'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {JSDOM}=require('jsdom');
const source=fs.readFileSync(require.resolve('../src/extension/feed.js'),'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const selector='button[data-readx-listen]';
const id='18446744073709551615';
const second='987654321';
const link=number=>'/example/status/'+number;
const when=href=>'<a role="link" href="'+href+'"><time>1h</time></a>';
const actions='<div role="group"><div><button data-testid="reply"></button></div></div>';
const post=(number=id,extra='')=>'<article data-testid="tweet">'+when(link(number))+extra+actions+'</article>';

// The newer Home layout uses an SVG sprite, without test IDs or time elements.
const icon=name=>'<svg aria-hidden="true"><use href="#icon-'+name+'"></use></svg>';
const control=name=>'<button aria-label="'+name+'">'+icon(name)+'</button>';
const spriteActions='<div role="group">'+
  ['reply','repost','heart'].map(name=>'<div>'+control(name)+'</div>').join('')+
  '<div>'+control('views')+control('bookmark')+control('share-ios')+'</div></div>';
const tooltip=(href,key='t1')=>'<span><a data-base-ui-tooltip-trigger id="'+key+'" href="'+href+'">2h</a></span>';
const profile='<a href="/alice"></a><a href="/alice">Alice</a><a href="/alice">@alice</a>';
const header=contents=>'<div><div>'+profile+contents+'</div>'+control('more')+'</div>';
const timelineRow=(head,body='')=>'<article role="none">'+header(head)+body+spriteActions+'</article>';

function setup(t,body=post(),path='/home') {
  const dom=new JSDOM(body,{url:'https://x.com'+path,runScripts:'outside-only'});
  const w=dom.window,doc=w.document;
  t.after(()=>{route('/explore');w.close();});
  // jsdom has no Navigation API or constructable stylesheet support.
  w.navigation=new w.EventTarget();
  doc.adoptedStyleSheets=[];
  w.CSSStyleSheet.prototype.replaceSync=function(css){this.css=css;};
  const watched=new Set();
  let resize;
  w.ResizeObserver=class {
    constructor(fn){resize=fn;}
    observe(target){watched.add(target);}
    unobserve(target){watched.delete(target);}
    disconnect(){watched.clear();}
  };
  let now=0,receive,respond=()=>({mode:'loading'});
  const sent=[],timers=new Map(),handlers=new WeakMap();
  w.performance.now=()=>now;
  w.setTimeout=(fn,delay)=>{timers.set(fn,now+delay);return fn;};
  w.clearTimeout=fn=>timers.delete(fn);
  function advance(ms) {
    now+=ms;
    for (const [fn,due] of timers) if (due<=now) {timers.delete(fn);fn();}
  }
  w.chrome={runtime:{id:'test',onMessage:{addListener(fn){receive=fn;}},
    async sendMessage(message){sent.push(structuredClone(message));return respond(message.command);}}};
  // Real jsdom clicks are untrusted. Keep the handlers for separate simulations
  // of browser-initiated mouse and keyboard activation.
  const listen=w.HTMLButtonElement.prototype.addEventListener;
  w.HTMLButtonElement.prototype.addEventListener=function(type,fn,...args) {
    if (!handlers.has(this)) handlers.set(this,{});
    handlers.get(this)[type]=fn;
    listen.call(this,type,fn,...args);
  };
  function fire(button,type='click',options={}) {
    const event={isTrusted:true,preventDefault(){this.prevented=true;},
      stopPropagation(){this.stopped=true;},...options};
    const result=handlers.get(button)[type](event);
    if (type==='click') assert.ok(event.prevented && event.stopped);
    return result;
  }
  function message(data,sender='test') {
    let response;
    receive(data,{id:sender},value=>{response=value;});
    return response;
  }
  function route(path) {
    w.history.pushState({},'',path);
    w.navigation.dispatchEvent(new w.Event('currententrychange'));
  }
  w.eval(source);
  return {w,doc,sent,advance,fire,message,route,watched,resize,buttons:()=>[...doc.querySelectorAll(selector)],
    reply:fn=>{respond=fn;},status:(id,mode)=>message({target:'readx-feed',id,mode})};
}

test('only Home has a speaker and the isolated control installers remain available on other routes',async t=>{
  const r=setup(t,post(),'/explore');
  assert.equal(r.buttons().length,0);
  assert.equal(r.doc.adoptedStyleSheets.length,0);
  let installs=0;
  for (const type of ['speedKeys','overlay']) {
    r.w.readxControls[type]=()=>installs++;
    const message={target:'readx-controls',type};
    assert.equal(r.message(message,'other'),undefined);
    assert.equal(r.message(message),true);
  }
  assert.equal(installs,2);
  r.route('/home/?tab=following');
  assert.equal(r.buttons().length,1);
  assert.equal(r.doc.adoptedStyleSheets.length,1);
  r.route('/home/other');
  assert.equal(r.buttons().length,0);
  r.doc.body.insertAdjacentHTML('beforeend',post(second));
  await tick();
  assert.equal(r.buttons().length,0);
  r.route('/home');
  assert.equal(r.buttons().length,2);
  r.w.eval(source);
  assert.equal(r.buttons().length,2);
  assert.equal(r.doc.adoptedStyleSheets.length,1);
  assert.deepEqual(r.sent,[]);
});

test('the outer timestamp wins over quotes, dialog posts, unrelated actions, body links and invalid IDs',async t=>{
  const quote='<div role="link">'+when(link(second))+actions+'</div>';
  const body='<div data-testid="tweetText">Private sample'+when(link(second))+'</div>';
  const invalid=['https://other.invalid'+link(id),link('0'),link('01'),link('1'),link('18446744073709551616'),
    link('123/video/1'),link('123junk'),'/home'].map(href=>'<article data-testid="tweet">'+when(href)+actions+'</article>');
  const r=setup(t,post(id,quote+post(second)+body)+'<div role="dialog">'+post()+'</div>'+
    '<article data-testid="tweet">'+quote+body+actions+'</article>'+
    '<article data-testid="tweet">'+when(link(second))+'<div role="group"><button></button></div></article>'+invalid.join(''));
  const [button]=r.buttons();
  assert.equal(r.buttons().length,1);
  assert.equal(button.parentElement.getAttribute('role'),'group');
  assert.equal(button.type,'button');
  assert.equal(button.textContent,'');
  assert.ok(button.querySelector('svg[aria-hidden="true"]'));
  assert.match(button.getAttribute('aria-label'),/listen/i);
  button.click();
  assert.deepEqual(r.sent,[]);
  await r.fire(button);
  assert.deepEqual(r.sent,[{target:'readx',command:{type:'feed',value:id}}]);
});

test('only a lock in the outer author block suppresses listening, including late markers',async t=>{
  const name=icon=>'<div data-testid="User-Name">'+icon+'</div>';
  const lock='<svg data-testid="icon-lock"></svg>';
  const quote='<div role="link">'+name(lock)+'</div>';
  const r=setup(t,post(id,name(lock))+post(second,name('<span></span>')+quote+lock));
  const rows=r.doc.querySelectorAll('article');
  assert.equal(rows[0].querySelector(selector),null);
  const button=rows[1].querySelector(selector);
  assert.ok(button);
  const icon=rows[1].querySelector('span');
  icon.setAttribute('aria-label','Protected account');
  await r.fire(button);
  await tick();
  assert.equal(r.buttons().length,0);
  icon.removeAttribute('aria-label');
  await tick();
  assert.equal(r.buttons().length,1);
  icon.insertAdjacentHTML('beforeend',lock);
  await tick();
  assert.equal(r.buttons().length,0);
  assert.deepEqual(r.sent,[]);
});

test('recycled rows, cloned markup, new action bars and detached posts always use a single current control',async t=>{
  const r=setup(t,'');
  r.doc.body.insertAdjacentHTML('beforeend',post());
  await tick();
  const row=r.doc.querySelector('article'),[original]=r.buttons();
  row.querySelector('a').href='https://x.com/other/status/'+second+'?s=20#test';
  await r.fire(original);
  assert.deepEqual(r.sent,[]);
  await tick();
  assert.equal(original.isConnected,false);
  const [current]=r.buttons();
  await r.fire(current);
  assert.equal(r.sent[0].command.value,second);
  row.querySelector('[role="group"]').outerHTML=actions;
  r.doc.body.append(row.cloneNode(true));
  await tick();
  assert.equal(r.buttons().length,2);
  const first=r.buttons()[0];
  first.after(first.cloneNode(true));
  await tick();
  assert.equal(r.buttons().length,2);
  assert.equal(r.buttons()[0],first);
  row.remove();
  await tick();
  await r.fire(first);
  assert.equal(r.sent.length,1);
  assert.equal(r.buttons().length,1);
});

test('player notifications update the selected row and supersede delayed click replies',async t=>{
  const r=setup(t,post()+post(second));
  const [a,b]=r.buttons();
  const pending=Promise.withResolvers();
  r.reply(()=>pending.promise);
  const click=r.fire(a);
  r.status(id,'playing');
  pending.resolve({mode:'buffering'});
  await click;
  assert.match(a.title,/pause/i);
  assert.equal(b.dataset.readxListen,'idle');
  r.message({target:'readx-feed',id,mode:'error'},'other');
  assert.match(a.title,/pause/i);
  for (const mode of ['loading','buffering']) {
    r.status(id,mode);
    assert.equal(a.getAttribute('aria-busy'),'true');
  }
  for (const [mode,label] of [['paused','Resume'],['ready','Play'],['done','Replay'],['error','Retry']]) {
    r.status(id,mode);
    assert.ok(a.title.startsWith(label));
    assert.equal(a.hasAttribute('aria-busy'),false);
  }
  r.reply(()=>({mode:'playing'}));
  await r.fire(b);
  r.status(id,'idle');
  assert.equal(a.dataset.readxListen,'idle');
  assert.equal(b.dataset.readxListen,'playing');
  r.status(second,'idle');
  assert.equal(b.dataset.readxListen,'idle');
  assert.equal(r.sent.length,2);
});

test('warmup needs a sustained trusted hover, shares a cooldown and sends no ID or page text',async t=>{
  const r=setup(t,post()+post(second));
  const [a,b]=r.buttons();
  a.dispatchEvent(new r.w.MouseEvent('mouseenter'));
  r.advance(500);
  r.fire(a,'mouseenter');
  r.advance(399);
  r.fire(a,'mouseleave');
  r.advance(100);
  assert.deepEqual(r.sent,[]);
  r.fire(b,'mouseenter');
  r.advance(400);
  const warm={target:'readx',command:{type:'warm'}};
  assert.deepEqual(r.sent,[warm]);
  r.fire(a,'mouseenter');
  r.advance(30000);
  assert.deepEqual(r.sent,[warm]);
  r.fire(a,'mouseenter');
  await r.fire(a);
  r.advance(500);
  assert.deepEqual(r.sent,[warm,{target:'readx',command:{type:'feed',value:id}}]);
  r.fire(b,'mouseenter');
  r.route('/explore');
  r.advance(500);
  assert.equal(r.sent.length,2);
  r.route('/home');
  r.fire(r.buttons()[1],'mouseenter');
  r.advance(400);
  assert.deepEqual(r.sent.at(-1),warm);
});

test('a reload during hover retires the old speakers, timers, styles and observers',async t=>{
  const r=setup(t,post()+post(second));
  const [a,b]=r.buttons();
  r.fire(a,'mouseenter');
  r.advance(399);
  delete r.w.chrome.runtime.id;
  r.advance(1);
  assert.equal(r.buttons().length,0);
  assert.equal(r.doc.adoptedStyleSheets.length,0);
  await r.fire(b);
  r.doc.body.insertAdjacentHTML('beforeend',post());
  r.route('/explore');
  r.route('/home');
  await tick();
  assert.equal(r.buttons().length,0);
  assert.deepEqual(r.sent,[]);
});

test('invalidation while sending a warmup or selection can throw before returning a promise',async t=>{
  for (const type of ['mouseenter','click']) {
    const r=setup(t);
    r.w.chrome.runtime.sendMessage=()=>{throw Error('Extension context invalidated.');};
    await r.fire(r.buttons()[0],type);
    r.advance(400);
    await tick();
    assert.equal(r.buttons().length,0);
    assert.equal(r.doc.adoptedStyleSheets.length,0);
  }
});

test('ordinary messaging failures still allow retry without retiring the timeline',async t=>{
  const r=setup(t);
  const [speaker]=r.buttons();
  r.reply(()=>{throw Error('Player unavailable');});
  r.fire(speaker,'mouseenter');
  r.advance(400);
  await tick();
  assert.equal(speaker.dataset.readxListen,'idle');
  await r.fire(speaker);
  assert.equal(speaker.dataset.readxListen,'error');
  r.reply(()=>({mode:'loading'}));
  await r.fire(speaker);
  assert.equal(speaker.dataset.readxListen,'loading');
});

test('the root timeline and Home survive navigation with alternate post and permalink markup',async t=>{
  const markup='<div role="link"><div data-testid="tweet" role="article">'+
    when('/events/today')+'<div data-testid="User-Name"><a href="'+link(id)+'?s=20"><span>2h</span></a></div>'+
    '<div role="toolbar"><button data-testid="like"></button></div></div></div>';
  const r=setup(t,markup,'/?ref=timeline');
  assert.equal(r.buttons().length,1);
  const [speaker]=r.buttons();
  assert.equal(speaker.parentElement.getAttribute('role'),'toolbar');
  await r.fire(speaker);
  assert.equal(r.sent[0].command.value,id);
  r.route('/notifications');
  assert.equal(r.buttons().length,0);
  r.route('/home');
  assert.equal(r.buttons().length,1);
  r.route('/messages');
  assert.equal(r.buttons().length,0);
  assert.equal(r.sent.length,1);
});

test('skip unrelated dates and hidden toolbars, and recognize a row of distinct native actions',async t=>{
  const controls='<div class="toolbar"><div><button data-testid="reply"></button></div>'+
    '<div><button data-testid="like"></button></div></div>';
  const r=setup(t,'<article data-testid="tweet">'+when('/event/date')+when(link(id))+
    '<div hidden>'+actions+'</div>'+controls+'</article>');
  assert.equal(r.buttons().length,1);
  assert.equal(r.buttons()[0].parentElement.className,'toolbar');
  r.doc.querySelector('[hidden]').hidden=false;
  await tick();
  assert.equal(r.buttons().length,1);
  assert.equal(r.buttons()[0].parentElement.getAttribute('role'),'group');
  r.doc.querySelector('[role=group]').setAttribute('aria-hidden','true');
  await tick();
  assert.equal(r.buttons()[0].parentElement.className,'toolbar');
  assert.deepEqual(r.sent,[]);
});

test('the author header is a fallback only for a single canonical post link',async t=>{
  const header='<div data-testid="User-Name"><a href="https://twitter.com/author/status/'+id+'">2h</a></div>';
  const article=body=>'<article role="article">'+body+'</article>';
  const r=setup(t,article(header)+article(header+when(link(second)))+
    article('<div data-testid="tweetText">'+header+'</div>')+
    article('<div data-testid="quoteTweet">'+header+'</div>')+
    article('<div role="link">'+header+'</div>'));
  assert.equal(r.buttons().length,1);
  const [button]=r.buttons();
  assert.equal(button.parentElement.dataset.testid,'User-Name');
  await r.fire(button);
  assert.equal(r.sent[0].command.value,id);
  button.parentElement.insertAdjacentHTML('afterbegin','<div role="link"><svg aria-hidden="true" data-testid="icon-lock"></svg></div>');
  await r.fire(button);
  await tick();
  assert.equal(r.buttons().length,0);
  assert.equal(r.sent.length,1);
});

test('Show player rechecks Home locally and acknowledges without returning a post ID',async t=>{
  const r=setup(t,post());
  const [button]=r.buttons();
  button.remove();
  assert.equal(r.message({target:'readx-home'},'other'),undefined);
  assert.equal(r.buttons().length,0);
  assert.equal(r.message({target:'readx-home'}),true);
  assert.equal(r.buttons().length,1);
  await tick();
  assert.equal(r.buttons().length,1);
  r.doc.querySelector('article').remove();
  await tick();
  assert.equal(r.message({target:'readx-home'}),'no-speakers');
  assert.deepEqual(r.sent,[]);
});

test('a clipped speaker moves to the header and stays bound to the correct post',async t=>{
  const r=setup(t,'<article data-testid="tweet"><div data-testid="User-Name">'+when(link(id))+'</div>'+actions+'</article>');
  const [button]=r.buttons(),row=button.parentElement;
  assert.ok(r.watched.has(row));
  row.getBoundingClientRect=()=>({left:0,right:300,width:300});
  const icon=button.querySelector('path');
  icon.getBoundingClientRect=()=>({left:280,right:298});
  r.resize([{target:row}]);
  assert.equal(button.parentElement,row);
  icon.getBoundingClientRect=()=>({left:295,right:313});
  r.resize([{target:row}]);
  await tick();
  assert.equal(button.parentElement.dataset.testid,'User-Name');
  assert.equal(r.buttons().length,1);
  assert.equal(r.watched.size,0);
  await r.fire(button);
  assert.deepEqual(r.sent,[{target:'readx',command:{type:'feed',value:id}}]);
  r.route('/messages');
  assert.equal(r.buttons().length,0);
});

test('the Home speaker uses the outer author link and sprite actions, skipping video controls and quotes',async t=>{
  const video='<div role="group">'+control('play')+control('volume')+'</div>';
  const quote='<div><a href="/someone/status/222222">Quoted post</a></div>';
  const nested='<article><a href="/someone/status/333333">1h</a>'+spriteActions+'</article>';
  const r=setup(t,timelineRow(tooltip('/alice/status/111111'),video+quote+nested));
  const row=r.doc.querySelector('article');
  assert.equal(r.buttons().length,1);
  const [speaker]=r.buttons();
  assert.equal(speaker.closest('[role="group"]'),row.lastElementChild);
  assert.deepEqual(r.sent,[]);
  await r.fire(speaker);
  assert.deepEqual(r.sent,[{target:'readx',command:{type:'feed',value:'111111'}}]);
});

test('a mismatched author, a nested timestamp or an ad body link cannot supply the outer ID',t=>{
  const nested='<article>'+header(tooltip('/alice/status/222222','t2'))+spriteActions+'</article>';
  const ad='<div><a href="/alice/status/333333">Visit our post</a></div>';
  const r=setup(t,timelineRow(tooltip('/other/status/111111'))+
    timelineRow('',nested)+timelineRow('',ad));
  assert.equal(r.buttons().length,0);
  assert.deepEqual(r.sent,[]);
});

test('a hidden lock sprite in the author header blocks listening, even before a mutation is processed',async t=>{
  const r=setup(t,timelineRow(icon('lock')+tooltip('/alice/status/111111')));
  assert.equal(r.buttons().length,0);
  const marker=r.doc.querySelector('use[href="#icon-lock"]');
  marker.setAttribute('href','#icon-verified');
  await tick();
  assert.equal(r.buttons().length,1);
  const [speaker]=r.buttons();
  marker.setAttribute('href','#icon-lock');
  await r.fire(speaker);
  await tick();
  assert.equal(r.buttons().length,0);
  assert.deepEqual(r.sent,[]);
});

test('late Home headers and recycled sprite rows bind one speaker to the current ID',async t=>{
  const r=setup(t,'');
  r.doc.body.insertAdjacentHTML('beforeend','<article role="none"><article>'+spriteActions+'</article></article>');
  await tick();
  assert.equal(r.buttons().length,0);
  const row=r.doc.querySelector('article');
  row.insertAdjacentHTML('afterbegin',header(tooltip('/alice/status/111111')));
  await tick();
  assert.equal(r.buttons().length,0);
  row.insertAdjacentHTML('beforeend',spriteActions);
  await tick();
  assert.equal(r.buttons().length,1);
  const [old]=r.buttons();
  row.querySelector('#t1').href='/alice/status/444444';
  await r.fire(old);
  row.lastElementChild.outerHTML=spriteActions;
  await tick();
  assert.deepEqual(r.sent,[]);
  assert.equal(r.buttons().length,1);
  const [current]=r.buttons();
  assert.equal(current.closest('[role="group"]'),row.lastElementChild);
  await r.fire(current);
  assert.deepEqual(r.sent,[{target:'readx',command:{type:'feed',value:'444444'}}]);
});
