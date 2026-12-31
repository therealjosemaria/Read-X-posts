'use strict';
importScripts('voices.js');
chrome.runtime.onInstalled.addListener(async()=>{
  const {ptEngine,enEngine}=await readxSettings();
  await chrome.storage.local.set({ptEngine,enEngine});
  await chrome.storage.local.remove('engine');
});
let opening,active;
const popups=new Set();
const controls=new Map();
const audioURL=chrome.runtime.getURL('audio.html');
async function ensureAudio(){
  if(opening) return opening;
  if(await chrome.offscreen.hasDocument()) return;
  opening ??= chrome.offscreen.createDocument({
    url:'audio.html',reasons:['AUDIO_PLAYBACK'],justification:'Reproduzir áudio local entre abas'
  }).finally(()=>{opening=null});
  await opening;
}
async function handle(command,sender={}){
  if(command.type==='speed' && [1,1.2,1.5,2].includes(command.speed))
    await chrome.storage.local.set({speed:command.speed});
  const settings=await readxSettings();
  const engine=settings[readxVoices[settings.lang].key];
  if(!['feed','warm'].includes(command.type) && !await chrome.offscreen.hasDocument())
    return {mode:'idle',rate:settings.speed};
  await ensureAudio();
  return chrome.runtime.sendMessage({target:'audio',command,tab:sender.tab?.id,doc:sender.documentId,engine,lang:settings.lang,speed:settings.speed});
}
function reflect(m){
  chrome.tabs.sendMessage(m.tab,{target:'readx-feed',id:m.id,mode:m.mode},{documentId:m.doc}).catch(()=>{});
  for(const popup of popups) popup.postMessage('refresh');
  active=['idle','error','done'].includes(m.mode)?null:m;
  for(const [name,port] of controls){
    if(port.sender.documentId!==active?.doc || (name==='readx-caption' && !active.caption)){
      port.disconnect();
      controls.delete(name);
    }else if(name==='readx-caption') port.postMessage(active.caption);
  }
  if(!active) return;
  for(const [name,type] of [['readx-speed','speedKeys'],['readx-caption','overlay']]){
    if(controls.has(name) || (type==='overlay' && !m.caption)) continue;
    chrome.tabs.sendMessage(m.tab,{target:'readx-controls',type},{documentId:m.doc}).catch(()=>{});
  }
}
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
  if(sender.id!==chrome.runtime.id) return;
  if(message.target==='saveRate' && sender.url===audioURL){
    chrome.storage.local.set({speed:message.speed});
    return;
  }
  if(message.target==='reflect' && sender.url===audioURL){
    reflect(message);
    return;
  }
  if(message.target!=='readx') return;
  if(sender.url!==chrome.runtime.getURL('popup.html') &&
     (!sender.url.startsWith('https://x.com/') || sender.frameId!==0 ||
      !['warm','feed'].includes(message.command.type))) return;
  handle(message.command,sender).then(reply,()=>reply({mode:'error',error:'Abra o leitor novamente.'}));
  return true;
});
chrome.runtime.onConnect.addListener(client=>{
  if(client.name==='readx-popup'){
    popups.add(client);
    client.onDisconnect.addListener(()=>popups.delete(client));
    return;
  }
  if(client.name==='speech' && client.sender.url===audioURL){
    const host=chrome.runtime.connectNative('br.readx.local');
    client.onMessage.addListener(request=>host.postMessage(request));
    host.onMessage.addListener(response=>client.postMessage(response));
    client.onDisconnect.addListener(()=>host.disconnect());
    host.onDisconnect.addListener(()=>{
      void chrome.runtime.lastError;
      client.disconnect();
    });
    return;
  }
  if(client.name==='lifetime' && client.sender.url===audioURL){
    client.onDisconnect.addListener(()=>{if(active) reflect({...active,mode:'idle'})});
    return;
  }
  if(!active || active.doc!==client.sender.documentId || controls.has(client.name)) return client.disconnect();
  controls.set(client.name,client);
  client.onDisconnect.addListener(()=>{if(controls.get(client.name)===client) controls.delete(client.name)});
  if(client.name==='readx-caption') client.postMessage(active.caption);
  else {
    client.postMessage('enable');
    client.postMessage('seekable');
  }
  client.onMessage.addListener(action=>{
    if(controls.get(client.name)!==client) return;
    handle({type:'key',value:action}).catch(()=>{});
  });
});
