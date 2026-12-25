import {hardwareAdapter,createSession,validWaveform} from './acceleration.mjs';
import {fromUrl} from './misaki/src/index.js';
import {speechBatches} from './pronunciation.mjs';

// Load the packaged US lexicons, tagger and unknown-word model once per worker.
const loadEnglish=fromUrl(new URL('./misaki/data/',import.meta.url));

function failed() {
  self.postMessage({error:true});
}

async function read(file) {
  const response=await fetch(file);
  if (!response.ok) throw Error('Missing bundled file '+file);
  return file.endsWith('.json') ? response.json() : response.arrayBuffer();
}

async function load(adapter) {
  const ort=adapter ? await import('./ort.webgpu.bundle.min.mjs') : await import('./ort.wasm.bundle.min.mjs');
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(navigator.hardwareConcurrency || 1, 4) : 1;
  ort.env.wasm.wasmPaths = new URL('.', self.location.href).href;
  const [model,voice,tokenizer,phonemize]=await Promise.all([
    read('model_quantized.onnx'),read('am_michael.bin'),read('tokenizer.json'),loadEnglish('us')
  ]);
  const session=await createSession(ort,model,adapter,failed,read);
  return {ort,session,gpu:!!adapter,styles:new Float32Array(voice),vocab:tokenizer.model.vocab,phonemize};
}

async function generate(ids,{ort,session,styles,gpu}) {
  const start=Math.min(ids.length,509)*256;
  const tokens=[0,...ids,0];
  const output=await session.run({
    input_ids:new ort.Tensor('int64',BigInt64Array.from(tokens,BigInt),[1,tokens.length]),
    style:new ort.Tensor('float32',styles.slice(start,start+256),[1,256]),
    speed:new ort.Tensor('float32',Float32Array.of(1),[1])
  });
  const raw=output[session.outputNames[0]].data;
  if (gpu && !validWaveform(raw)) throw Error('Invalid GPU audio');
  const pcm=new Int16Array(raw.length);
  for (let i=0;i<raw.length;i++) {
    if (!Number.isFinite(raw[i])) throw Error('Invalid audio');
    pcm[i]=Math.round(Math.max(-1,Math.min(1,raw[i]))*32767);
  }
  return pcm;
}

self.onmessage = async ({data:{warm,passages,cpuOnly,resumeAt}}) => {
  // The loader reuses its promise on Play. A failed preload can be retried.
  if (warm) return loadEnglish('us').catch(()=>{});
  try {
    const adapter=cpuOnly ? null : await hardwareAdapter(navigator.gpu);
    if (adapter) self.postMessage({startingGPU:true});
    const model=await load(adapter);
    const {batches,total}=speechBatches(passages,model);
    self.postMessage({total,backend:adapter ? 'webgpu' : 'wasm'});
    let completed=0;
    for (const {tokens:batch,passageEnd} of batches) {
      // On device loss the player retains every fully generated batch.
      if (completed<resumeAt) {
        completed+=batch.length;
        if (completed>resumeAt) throw Error('Invalid resume position');
        continue;
      }
      const pcm=await generate(batch,model);
      if (!pcm.length) throw Error('Empty audio');
      completed+=batch.length;
      self.postMessage({pcm,completed,passageEnd},[pcm.buffer]);
    }
  } catch {
    failed();
  }
};
