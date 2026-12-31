'use strict';
const lifetime=chrome.runtime.connect({name:'lifetime'});
let session,worker,releaseTimer,serial=0;
// A silent model load can outlast the browser's audio-only grace period.
// Explicitly discard idle workers and buffered media after playback stops.
function scheduleRelease(mode){
  clearTimeout(releaseTimer);
  if(['playing','loading','buffering'].includes(mode)) return;
  releaseTimer=setTimeout(()=>{
    stop();
    clearTimeout(releaseTimer);
    worker?.terminate();
    worker=null;
  },90000);
}
let subtitles=localStorage.getItem('readx.subtitles')==='true';
const autoplay=()=>localStorage.getItem('readx.autoplay')!=='false';
function status(rate){
  const s=session;
  if(!s) return {mode:'idle',rate,subtitles};
  const item=s.items[s.index];
  return {mode:s.mode,id:s.id,engine:s.engine,lang:s.lang,error:s.error,rate:s.speed,subtitles,autoplay:autoplay(),
    caption:item?.caption,duration:s.duration,position:item?item.start+(s.audio?.currentTime||0):s.duration};
}
function show(s,mode,error){
  if(s!==session) return;
  scheduleRelease(mode);
  s.mode=mode;
  s.error=error;
  const caption=subtitles?s.items[s.index]?.caption:'';
  chrome.runtime.sendMessage({target:'reflect',tab:s.tab,doc:s.doc,id:s.id,mode,caption}).catch(()=>{});
}
function silence(s){
  if(!s.audio) return;
  s.audio.pause();
  s.audio.removeAttribute('src');
  s.audio.load();
  s.audio=null;
}
function stop(){
  if(!session) return;
  const old=session;
  show(old,'idle');
  session=null;
  silence(old);
  for(const item of old.items) URL.revokeObjectURL(item.url);
  if(!old.done && worker) worker.postMessage({id:++serial,cancel:true});
}
function fail(s){
  if(s!==session) return;
  if(s) silence(s);
  worker?.terminate();
  worker=null;
  if(s) show(s,'error','Offline speech failed. Check the packaged models and try again.');
}
function play(s){
  const audio=s.audio;
  audio.play().catch(()=>{if(s.audio===audio && s.mode!=='paused') fail(s)});
}
function select(s,index,offset=0,mode='playing'){
  if(session!==s) return;
  silence(s);
  s.index=index;
  const item=s.items[index];
  if(!item) return show(s,s.done?'done':'buffering');
  const audio=s.audio=new Audio(item.url);
  audio.playbackRate=s.speed;
  audio.currentTime=offset;
  audio.onplaying=()=>{if(s.audio===audio && !audio.paused) show(s,'playing')};
  audio.onended=()=>{if(s.audio===audio) select(s,index+1)};
  audio.onerror=()=>{if(s.audio===audio) fail(s)};
  if(mode==='playing') play(s);
  else show(s,mode);
}
function connect(){
  const local=new Worker('inference.mjs',{type:'module'});
  local.onerror=()=>{if(local===worker) fail(session)};
  local.onmessage=({data})=>{
    if(local!==worker || data.id!==serial) return;
    if(data.error) return fail(session);
    const s=session;
    if(!s) return;
    if(data.bytes){
      const url=URL.createObjectURL(new Blob([data.bytes],{type:'audio/wav'}));
      s.items.push({url,caption:data.caption,start:s.duration});
      s.duration+=data.duration;
      if(!s.audio) select(s,s.index,0,s.index===0 && !autoplay()?'ready':'playing');
    }
    if(data.done){
      s.done=true;
      if(!s.audio) show(s,s.items.length?'done':'error');
    }
  };
  return local;
}
function toggle(s){
  if(s.mode==='playing'){
    s.audio.pause();
    show(s,'paused');
  }else if(['ready','paused'].includes(s.mode)) play(s);
  else if(s.mode==='done') select(s,0);
  else if(['loading','buffering'].includes(s.mode)) stop();
}
function seek(s,time){
  if(!s.items.length || !s.audio && s.mode!=='done') return;
  time=Math.max(0,Math.min(time,s.duration-.01));
  const index=s.items.findLastIndex(item=>item.start<=time);
  select(s,index,time-s.items[index].start,s.mode==='playing'?'playing':'paused');
}
function changeRate(s,speed){
  s.speed=speed;
  if(s.audio) s.audio.playbackRate=speed;
  show(s,s.mode);
}
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
  if(sender.id!==chrome.runtime.id || m.target!=='audio') return;
  const {command:c,tab,doc,lang,engine,speed}=m;
  const key=c.type==='key'?c.value:null;
  if(c.type==='stop') stop();
  if(c.type==='subtitles' || ['dismiss','toggleSubtitles'].includes(key)){
    subtitles=c.type==='subtitles'?c.value:key!=='dismiss' && !subtitles;
    localStorage.setItem('readx.subtitles',subtitles);
    if(session) show(session,session.mode,session.error);
  }
  if(session){
    const s=session;
    if(['pause','resume'].includes(c.type) || key==='togglePlayback') toggle(s);
    if(c.type==='speed') changeRate(s,speed);
    if(key===1 || key===-1){
      const rates=[1,1.2,1.5,2];
      const next=rates[rates.indexOf(s.speed)+key];
      if(next){
        changeRate(s,next);
        chrome.runtime.sendMessage({target:'saveRate',speed:next});
      }
    }
    if(c.type==='seek') seek(s,s.duration*c.value);
    const skip=c.type==='skip'?c.value:key;
    if(['backward','forward'].includes(skip)) seek(s,status().position+(skip==='forward'?15:-15));
  }
  if(c.type==='warm' && !worker && !session){
    scheduleRelease();
    worker=connect();
    worker.postMessage({id:++serial,warm:true,lang,engine});
  }
  if(c.type==='feed'){
    const id=c.value;
    if(session?.id===id && session.doc===doc && session.lang===lang && session.engine===engine &&
        !['done','error'].includes(session.mode)) toggle(session);
    else {
      stop();
      const s=session={id,tab,doc,lang,engine,speed,items:[],index:0,duration:0};
      if(c.truncated) show(s,'error','Incomplete post. Open the full post to listen.');
      else if(!c.text || c.text.length>12000) show(s,'error','No visible text or more than 12,000 characters.');
      else {
        show(s,'loading');
        try {
          worker ??= connect();
          worker.postMessage({id:++serial,text:c.text,alreadyPortuguese:c.alreadyPortuguese,lang,engine});
        }catch{fail(s)}
      }
    }
  }
  reply(status(speed));
});
