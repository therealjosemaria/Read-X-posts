import {hardwareAdapter,createSession,validWaveform} from './acceleration.mjs';
import {phonemize} from './phonemizer.js';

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
  const [model,voice,tokenizer]=await Promise.all(
    ['model_quantized.onnx','am_michael.bin','tokenizer.json'].map(read));
  const session=await createSession(ort,model,adapter,failed,read);
  return {ort,session,gpu:!!adapter,styles:new Float32Array(voice),vocab:tokenizer.model.vocab};
}

async function tokenize(text, vocab) {
  // Keep punctuation that the phonemizer would otherwise discard.
  const pieces = text.split(/([,;:.!?…—]+(?=\s|$))/u);
  let phones = '';
  for (const [index,piece] of pieces.entries()) {
    if (index%2) phones += piece+' ';
    else if (piece.trim()) phones += (await phonemize(piece.trim(),'en-us')).join(' ');
  }
  phones = phones.trim().replace(/ʲ/g,'j').replace(/r/g,'ɹ').replace(/x/g,'k').replace(/ɬ/g,'l');
  const ids = Array.from(phones,ch=>vocab[ch]).filter(Number.isInteger);
  return ids;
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

self.onmessage = async ({data:{passages,cpuOnly,resumeAt}}) => {
  try {
    const adapter=cpuOnly ? null : await hardwareAdapter(navigator.gpu);
    if (adapter) self.postMessage({startingGPU:true});
    const model=await load(adapter);
    const batches=[];
    let total=0;
    for (const [index,passage] of passages.entries()) {
      const ids=await tokenize(passage,model.vocab);
      total+=ids.length;
      while (ids.length) {
        let n=Math.min(510,ids.length);
        if (ids.length>n) n=ids.lastIndexOf(model.vocab[' '],n-1)+1 || n;
        const tokens=ids.splice(0,n);
        batches.push({tokens,passageEnd:ids.length ? null : index});
      }
    }
    if (!total) throw Error('No speech tokens');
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
