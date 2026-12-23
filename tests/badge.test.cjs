'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../src/extension/worker.js'),'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));

async function setup(initial) {
  let listener,state=initial,callback,created=0;
  const badge=[],titles=[],commands=[];
  const chrome={
    action:{
      async setBadgeText({text}){badge.push(text);},
      async setTitle({title}){titles.push(title);},
      async setBadgeBackgroundColor(){},async setBadgeTextColor(){}
    },
    runtime:{
      id:'readx',
      onMessage:{addListener(fn){listener=fn;}},
      async getContexts(){return state?[{}]:[];},
      async sendMessage({target,command}){
        assert.equal(target,'player');
        commands.push(command.type);
        if (command.type==='play') state={mode:'loading'};
        if (command.type==='stop') state={mode:'idle'};
        if (state instanceof Error) throw state;
        return state;
      }
    },
    offscreen:{async createDocument(){created++;state={mode:'idle'};}}
  };
  vm.runInNewContext(source,{
    chrome,clearTimeout:()=>{callback=null;},
    setTimeout(fn,ms){assert.equal(ms,1000);callback=fn;return 1;}
  });
  await tick();
  return {
    badge,titles,commands,created:()=>created,polling:()=>!!callback,
    send:type=>new Promise(resolve=>listener({target:'readx',command:{type}},{id:'readx'},resolve)),
    async poll(next){state=next;assert.ok(callback);callback();await tick();}
  };
}

test('toolbar follows the player estimate without a popup and clears when ready',async()=>{
  const r=await setup();
  assert.equal(r.created(),0);
  assert.equal(r.polling(),false);
  assert.equal((await r.send('play')).mode,'loading');
  assert.equal(r.created(),1);
  assert.equal(r.badge.at(-1),'…');
  for(const [remaining,text] of [[null,'…'],[720,'12m'],[600,'10m'],[599,'9:59'],
    [76,'1:16'],[75,'1:15'],[60,'1:00'],[59,'59s'],[1,'1s'],[0,'…'],[4,'4s']]){
    await r.poll({mode:'buffering',remaining,id:'123456789',caption:'Private content'});
    assert.equal(r.badge.at(-1),text);
    if (remaining===76) assert.equal(r.titles.at(-1),'Read X posts · About 1:16 left');
  }
  assert.doesNotMatch(r.titles.join(' '),/123456789|Private content/);
  await r.poll({mode:'ready',remaining:0});
  assert.equal(r.badge.at(-1),'');
  assert.equal(r.titles.at(-1),'Read X posts');
  assert.equal(r.polling(),false);
  assert.equal(r.commands.filter(c=>c==='play').length,1);
});

test('worker restart restores the badge and cancellation stops all timer reads',async()=>{
  const r=await setup({mode:'buffering',remaining:27});
  assert.equal(r.badge.at(-1),'27s');
  assert.equal((await r.send('stop')).mode,'idle');
  assert.equal(r.badge.at(-1),'');
  assert.equal(r.polling(),false);
  assert.equal(r.created(),0);
});

test('playback, errors and a closed player each clear the badge without creating a player',async()=>{
  for (const next of [{mode:'playing'},{mode:'error'},undefined,Error('No receiver')]) {
    const r=await setup({mode:'buffering',remaining:55});
    await r.poll(next);
    assert.equal(r.badge.at(-1),'');
    assert.equal(r.titles.at(-1),'Read X posts');
    assert.equal(r.polling(),false);
    assert.equal(r.created(),0);
  }
});
