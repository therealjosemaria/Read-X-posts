'use strict';
const fs=require('node:fs');
const vm=require('node:vm');
const src=file=>fs.readFileSync(require.resolve('../src/extension/'+file),'utf8');

// Run both extension contexts independently of the popup, with a synthetic
// clipboard and a lookup that stays pending so no network or audio is needed.
module.exports=function pasteWorker(permissions,clipboard,{localStorage,popupOpen=()=>true,openPopup=()=>{},documentId,createError=false,tabs,scripting,chromeVersion=116}={}) {
  let workerListener,playerListener,toolbarClick,menuClick,install,startup;
  const lookups=[],documents=[],badges=[],timers=[],commands=[],menus=[],popups=[];
  const flags={};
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
      chrome:{runtime:{...runtime,sendMessage:message=>send(message.command,'player.html'),
        onConnect:{addListener(){}},onMessage:{addListener(fn){playerListener=fn;}}}},
      PostLink:{
        id:require('../src/post-link.js').id,
        load(url){lookups.push(url);return new Promise(()=>{});}
      }
    });
  }
  vm.runInNewContext(src('worker.js'),{
    navigator:{userAgent:'Chrome/'+chromeVersion+'.0.0.0'},
    setTimeout(fn,ms){timers.push({fn,ms});},clearTimeout(){},
    chrome:{
      permissions:{async contains(){return false;},...permissions},tabs,scripting,
      storage:{local:{
        async set(values){Object.assign(flags,values);},
        get(key,callback){callback({[key]:flags[key]});},
        async remove(key){delete flags[key];}
      }},
      offscreen:{createDocument:createPlayer},
      contextMenus:{
        create(item){menus.push(structuredClone(item));},
        onClicked:{addListener(fn){menuClick=fn;}}
      },
      action:{
        openPopup,
        async setPopup({popup}){popups.push(popup);},
        onClicked:{addListener(fn){toolbarClick=fn;}},
        async setBadgeText({text}){badges.push(text);},
        async setTitle(){},setBadgeBackgroundColor(){},setBadgeTextColor(){}
      },
      runtime:{
        ...runtime,
        onStartup:{addListener(fn){startup=fn;}},
        onInstalled:{addListener(fn){install=fn;}},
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
      const sender=typeof from==='object' ? from : {id:runtime.id,url:runtime.getURL(from),documentId};
      if (!workerListener({target:'readx',command},sender,reply)) reply(undefined);
    });
  }
  return {send,lookups,documents,badges,timers,commands,menus,popups,toolbarClick,menuClick,install,startup,flags};
};
