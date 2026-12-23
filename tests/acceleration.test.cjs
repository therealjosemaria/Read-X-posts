const test=require('node:test');
const assert=require('node:assert/strict');
const acceleration=import('../src/extension/acceleration.mjs');

test('a missing, denied, stalled or software WebGPU adapter selects CPU',async()=>{
  const {hardwareAdapter}=await acceleration;
  assert.equal(await hardwareAdapter(undefined),null);
  for (const requestAdapter of [
    async()=>null, async()=>{throw Error('blocked');}, ()=>new Promise(()=>{}),
    async()=>({isFallbackAdapter:true}), async()=>({info:{isFallbackAdapter:true}}),
    async()=>({info:{architecture:'software'}})
  ]) assert.equal(await hardwareAdapter({requestAdapter},5),null);
});

function fakeRuntime() {
  let lose;
  const device=new EventTarget();
  device.lost=new Promise(resolve=>{lose=resolve;});
  const providers=[];
  const ort={
    env:{webgpu:{}},
    Tensor:class Tensor {constructor(type,data,dims){Object.assign(this,{type,data,dims});}},
    InferenceSession:{async create(file,options){
      providers.push(options.executionProviders[0]);
      if (options.executionProviders[0]==='webgpu') ort.env.webgpu.device=device;
      const i=providers.length;
      return {inputNames:['input'+i],outputNames:['input'+(i+1)],
        async run(feeds){
          const value=feeds['input'+i];
          return {['input'+(i+1)]:value instanceof ort.Tensor ? {data:Float32Array.of(i)} : value+1};
        }
      };
    }}
  };
  return {ort,providers,device,lose};
}
const read=name=>name==='gpu-check.bin'?Float32Array.of(2,4).buffer:name;

test('the hybrid path runs the two checked stages on GPU and forwards device errors',async()=>{
  const {hardwareAdapter,createSession}=await acceleration;
  const adapter={info:{isFallbackAdapter:false}};
  const chosen=await hardwareAdapter({async requestAdapter(options){
    assert.equal(options.powerPreference,'high-performance');
    return adapter;
  }});
  const {ort,providers,device,lose}=fakeRuntime();
  let errors=0;
  const session=await createSession(ort,new ArrayBuffer(4),chosen,()=>errors++,read);
  assert.equal(ort.env.webgpu.adapter,adapter);
  assert.deepEqual(providers,['wasm','webgpu','wasm','webgpu','wasm']);
  assert.deepEqual(await session.run({input1:5}),{input6:10});
  device.dispatchEvent(new Event('uncapturederror'));
  assert.equal(errors,1);
  lose();
  await Promise.resolve();
  assert.equal(errors,2);
});

test('GPU output must match both CPU references before accepting any speech',async()=>{
  const {createSession,matchesReference}=await acceleration;
  assert.ok(matchesReference([1.001,2],[1,2]));
  for(const invalid of [[],[1],[0,0],[1,2.5],[NaN,2],[1,Infinity]]) {
    assert.equal(matchesReference(invalid,[1,2]),false);
  }
  for(const values of [[3,4],[2,0],[2,4,6],[]]) {
    const {ort}=fakeRuntime();
    await assert.rejects(createSession(ort,new ArrayBuffer(4),{},()=>{},
      file=>file==='gpu-check.bin'?Float32Array.from(values).buffer:file),/GPU check/);
  }
});

test('CPU mode needs only the original model, and GPU initialization requires a device',async()=>{
  const {createSession}=await acceleration;
  const model=new ArrayBuffer(8);
  const ort={env:{},InferenceSession:{async create(file,options){return options.executionProviders;}}};
  assert.deepEqual(await createSession(ort,model,null),['wasm']);
  ort.env.webgpu={};
  await assert.rejects(createSession(ort,model,{},()=>{},read),/did not initialize/);
});

test('GPU signal validation rejects silence, invalid samples, spikes and sustained clipping',async()=>{
  const {validWaveform}=await acceleration;
  assert.equal(validWaveform([0,-0.4,0.3,0.2,0]),true);
  for(const invalid of [[],[0,0],[NaN],[Infinity],[0,0.01,1e5],[-1.2,0.5],[0.8,-0.8]]) {
    assert.equal(validWaveform(invalid),false);
  }
});
