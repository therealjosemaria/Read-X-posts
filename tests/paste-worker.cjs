'use strict';
const fs=require('node:fs');
const vm=require('node:vm');
const src=file=>fs.readFileSync(require.resolve('../src/extension/'+file),'utf8');

// Run both extension contexts independently of the popup, with a synthetic
// clipboard and a lookup that stays pending so no network or audio is needed.
module.exports=function pasteWorker(permissions,clipboard,{localStorage,popupOpen=()=>true,openPopup=()=>{},documentId,createError=false,tabs,scripting}={}) {
  let workerListener,playerListener;
  const lookups=[],documents=[],badges=[],timers=[],commands=[];
  const runtime={id:'test',getURL:file=>'chrome-extension://test/'+file};
  function createPlayer(options) {
    if (createError) throw Error('Could not create offscreen document');
    documents.push(options);
    const document=new EventTarget();
    document.execCommand=command=>{
      if (command!=='paste') throw Error(command);
      const text=clipboard();
      const event=new Event('paste',{cancelable:true});
      event.clipboardData={getData:type=>type==='text/plain'?text:''};
      if (document.dispatchEvent(event)) throw Error('Paste was not intercepted');
      return true;
    };
    vm.runInNewContext(src('clipboard.js')+'\n'+src('michael.js'),{
      document,localStorage,location:{protocol:'chrome-extension:'},AbortController,clearTimeout,
      chrome:{runtime:{...runtime,onConnect:{addListener(){}},onMessage:{addListener(fn){playerListener=fn;}}}},
      PostLink:{
        id:require('../src/post-link.js').id,
        load(url){lookups.push(url);return new Promise(()=>{});}
      }
    });
  }
  vm.runInNewContext(src('worker.js'),{
    setTimeout(fn,ms){timers.push({fn,ms});},clearTimeout(){},
    chrome:{
      permissions,tabs,scripting,
      offscreen:{createDocument:createPlayer},
      action:{
        openPopup,
        async setBadgeText({text}){badges.push(text);},
        async setTitle(){},setBadgeBackgroundColor(){},setBadgeTextColor(){}
      },
      runtime:{
        ...runtime,
        onMessage:{addListener(fn){workerListener=fn;}},
        async getContexts({documentIds,contextTypes,documentUrls}){
          if (documentIds?.[0] || (contextTypes?.[0]==='POPUP' && documentUrls?.[0]===runtime.getURL('reader.html'))) {
            return popupOpen()?[{}]:[];
          }
          return playerListener?[{}]:[];
        },
        sendMessage(message){
          commands.push(structuredClone(message.command));
          return new Promise(reply=>playerListener(message,{id:runtime.id},reply));
        }
      }
    }
  });
  function send(command,from='reader.html') {
    return new Promise(reply=>{
      const sender={id:runtime.id,url:runtime.getURL(from),documentId};
      if (!workerListener({target:'readx',command},sender,reply)) reply(undefined);
    });
  }
  return {send,lookups,documents,badges,timers,commands};
};
