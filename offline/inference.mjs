import * as ort from './ort.wasm.bundle.min.mjs';
import {initialize,setVoice,getPhonemes} from './espeak/dist/espeak.mjs';
import {translator} from './translation.mjs';

ort.env.wasm.numThreads=self.crossOriginIsolated ? Math.min(navigator.hardwareConcurrency||1,4) : 1;
ort.env.wasm.wasmPaths=new URL('.',import.meta.url).href;
const {Tensor}=ort;
const asset=name=>new URL(name,import.meta.url).href;
async function read(name) {
  const response=await fetch(asset(name));
  if(!response.ok) throw Error('Missing model file: '+name);
  return response;
}
const json=async name=>(await read(name)).json();
const buffer=async name=>(await read(name)).arrayBuffer();
const session=async name=>ort.InferenceSession.create(await buffer(name),{executionProviders:['wasm']});
const ints=values=>new Tensor('int64',BigInt64Array.from(values,BigInt),[1,values.length]);
const floats=values=>new Tensor('float32',Float32Array.from(values),[values.length]);
const phonemizer=initialize({
  wasm:asset('espeak/dist/wasm/espeak-ng.wasm'),
  manifest:asset('espeak/dist/data/manifest.json'),
  data:asset('espeak/dist/data/data.data')
});
let translation,voice,active;
async function load({lang,engine}) {
  await phonemizer;
  if(voice?.lang===lang && voice.engine===engine) return voice;
  const pt=lang==='pt-BR';
  const file=engine==='piper' ? (pt?'faber':'lj') : 'model_quantized';
  const reuse=voice?.file===file;
  if(voice && !reuse) {
    await voice.model.release();
    voice=undefined;
  }
  const model=reuse?voice.model:await session(file+'.onnx');
  await setVoice(pt?'pt-br':'en-us');
  voice={model,lang,engine,file};
  if(engine==='piper') voice.config=await json(file+'.onnx.json');
  else {
    voice.vocab=(await json('tokenizer.json')).model.vocab;
    voice.style=new Float32Array(await buffer(pt?'pf_dora.bin':'am_michael.bin'));
  }
  return voice;
}
async function piper(ipa,{config,model}) {
  const map=config.phoneme_id_map;
  const ids=[...map['^'],...map['_']];
  for(const symbol of ipa.normalize('NFD')) {
    if(Object.hasOwn(map,symbol)) ids.push(...map[symbol],...map['_']);
  }
  if(ids.length===2) throw Error('No speech sounds');
  ids.push(...map['$']);
  const {noise_scale,length_scale,noise_w}=config.inference;
  const result=await model.run({
    input:ints(ids),input_lengths:new Tensor('int64',BigInt64Array.of(BigInt(ids.length)),[1]),
    scales:floats([noise_scale,length_scale,noise_w])
  });
  return result.output.data;
}
async function kokoro(ipa,{lang,model,vocab,style}) {
  // Adapt eSpeak IPA to Kokoro's symbol inventory, including nasal vowels.
  const substitutions={'aɪ':'I','aʊ':'W','dʒ':'ʤ','eɪ':'A','oʊ':'O','tʃ':'ʧ','ɔɪ':'Y',
    ...lang==='pt-BR'?{'dz':'ʣ','ts':'ʦ','əʊ':'Q'}:{'ɚ':'əɹ','ɜːɹ':'ɜɹ','ɜː':'ɜɹ','ɾ':'T','ʔ':'t','ː':''}};
  for(const [from,to] of Object.entries(substitutions)) ipa=ipa.replaceAll(from,to);
  const ids=Array.from(ipa,c=>vocab[c]).filter(id=>id>0);
  if(!ids.length || ids.length>509) throw Error('Invalid phoneme count');
  const start=ids.length*256;
  const output=await model.run({input_ids:ints([0,...ids,0]),
    style:new Tensor('float32',style.slice(start,start+256),[1,256]),speed:floats([1])});
  return output[model.outputNames[0]].data;
}

// Mono PCM, fixed per-voice gain and a soft knee to avoid clipped peaks.
function wave(samples,rate,gain) {
  const bytes=new ArrayBuffer(44+2*samples.length);
  const view=new DataView(bytes);
  const write=(offset,text)=>new Uint8Array(bytes,offset,text.length).set(new TextEncoder().encode(text));
  write(0,'RIFF');write(8,'WAVEfmt ');write(36,'data');
  for(const [offset,value] of [[4,bytes.byteLength-8],[16,16],[24,rate],[28,rate*2],[40,bytes.byteLength-44]])
    view.setUint32(offset,value,true);
  for(const [offset,value] of [[20,1],[22,1],[32,2],[34,16]]) view.setUint16(offset,value,true);
  const scale=10**(gain/20);
  for(let i=0;i<samples.length;i++) {
    let v=samples[i]*scale;
    if(!Number.isFinite(v)) throw Error('Invalid waveform');
    if(Math.abs(v)>.72) v=Math.sign(v)*(.72+.16*Math.tanh((Math.abs(v)-.72)/.16));
    view.setInt16(44+2*i,Math.round(v*32767),true);
  }
  return bytes;
}
function* chunks(text) {
  for(let line of text.trim().split(/(?<=[.!?])\s+|\n+/)) {
    while(line.length>160) {
      let end=line.lastIndexOf(' ',160);
      if(end<50) end=160;
      yield line.slice(0,end);
      line=line.slice(end).trimStart();
    }
    if(line.trim()) yield line.trim();
  }
}
async function speak(job) {
  const {id,lang,engine,text,alreadyPortuguese,warm}=job;
  const cancelled=()=>id!==active;
  const pt=lang==='pt-BR';
  if(pt && !alreadyPortuguese) translation??=await translator({session,json,ints,Tensor});
  if(cancelled()) return;
  const model=await load(job);
  if(warm || cancelled()) return;
  const rate=engine==='piper'?22050:24000;
  const gain=engine==='piper'?(pt?2.4:4.6):(pt?4.1:4.7);
  for(const part of chunks(text)) {
    if(cancelled()) return;
    const caption=pt && !alreadyPortuguese?await translation(part,cancelled):part;
    if(cancelled()) return;
    const ipa=getPhonemes(caption.replace(/[\[\]\x00]/g,' '))
      .map(x=>x.phonemes+(x.terminator||'')).join(' ').trim();
    const samples=await (engine==='piper'?piper:kokoro)(ipa,model);
    if(cancelled()) return;
    const bytes=wave(samples,rate,gain);
    postMessage({id,bytes,caption,duration:samples.length/rate},[bytes]);
  }
  postMessage({id,done:true});
}
// A superseded job yields after the current inference. Reuse loaded models.
let queue=Promise.resolve();
self.onmessage=({data})=>{
  active=data.id;
  if(data.cancel) return;
  queue=queue.then(()=>active===data.id && speak(data)).catch(error=>{
    console.error('Offline inference failed',error.name);
    postMessage({id:data.id,error:true});
  });
};
