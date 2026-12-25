'use strict';
const fs=require('node:fs');
const vm=require('node:vm');
const src=file=>fs.readFileSync(require.resolve('../src/extension/'+file),'utf8');
const manifest=JSON.parse(src('manifest.json'));

// Separate the worker and audio contexts. Each lookup stays pending so the
// tests can open controls and switch posts without network or audio.
module.exports=function extensionWorker({localStorage,createError=false,tabs}={}) {
  let workerListener,playerListener,install;
  const lookups=[],documents=[],badges=[],commands=[],popups=[];
  const runtime={id:'test',getURL:file=>'chrome-extension://test/'+file};
  function createPlayer(options) {
    if (createError) throw Error('Could not create offscreen document');
    documents.push(options);
    vm.runInNewContext(src('michael.js'),{
      localStorage,location:{protocol:'chrome-extension:'},AbortController,clearTimeout,
      chrome:{runtime:{...runtime,sendMessage:message=>send(message.command,'player.html'),
        onConnect:{addListener(){}},onMessage:{addListener(fn){playerListener=fn;}}}},
      PostLink:{
        id:require('../src/post-link.js').id,
        load(url){lookups.push(url);return new Promise(()=>{});}
      }
    });
  }
  vm.runInNewContext(src('worker.js'),{
    ...require('./ring-canvas.cjs')(),
    performance:{now:()=>0},
    setTimeout(){return 1;},clearTimeout(){},setInterval(){return 2;},clearInterval(){},
    chrome:{
      tabs,offscreen:{createDocument:createPlayer},
      action:{
        async setPopup({popup}){popups.push(popup);},
        async setBadgeText({text}){badges.push(text);},
        async setIcon(){},async setTitle(){},async setBadgeBackgroundColor(){},async setBadgeTextColor(){}
      },
      runtime:{
        ...runtime,getManifest:()=>manifest,
        onInstalled:{addListener(fn){install=fn;}},
        onMessage:{addListener(fn){workerListener=fn;}},
        async getContexts(){return playerListener?[{}]:[];},
        sendMessage(message){
          commands.push(structuredClone(message.command));
          return new Promise(reply=>playerListener(message,{id:runtime.id},reply));
        }
      }
    }
  });
  function send(command,from='reader.html') {
    return new Promise(reply=>{
      const sender=typeof from==='object' ? from : {id:runtime.id,url:runtime.getURL(from)};
      if (!workerListener({target:'readx',command},sender,reply)) reply(undefined);
    });
  }
  return {send,lookups,documents,badges,commands,popups,install};
};
