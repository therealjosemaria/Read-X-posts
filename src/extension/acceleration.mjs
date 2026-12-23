// WebGPU can be exposed even when Chrome has no usable hardware adapter.
export async function hardwareAdapter(gpu, timeoutMs=3000) {
  if (!gpu?.requestAdapter) return null;
  let timer;
  try {
    const adapter=await Promise.race([
      gpu.requestAdapter({powerPreference:'high-performance'}),
      new Promise(resolve=>{timer=setTimeout(()=>resolve(null),timeoutMs);})
    ]);
    if (!adapter || adapter.isFallbackAdapter || adapter.info?.isFallbackAdapter ||
        adapter.info?.architecture==='software') return null;
    return adapter;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// This order follows Kokoro's data flow. The two residual stacks contain the
// heavy convolutions. Upsampling and final audio reconstruction stay on CPU.
export const stages=['features','residuals-1','upsample','residuals-2','waveform'];
export const gpuStages=new Set(['residuals-1','residuals-2']);

// Run both actual GPU graphs on small, deterministic inputs before handing
// them any post data. At build time this same probe runs on CPU for reference.
export async function probe(ort,session,name) {
  const first=name==='residuals-1';
  const channels=first?256:128,frames=first?80:481;
  const inputs={};
  let seed=123;
  for (const [i,key] of session.inputNames.entries()) {
    const shape=i<2 ? [1,channels,frames] : [1,2*channels];
    const data=new Float32Array(shape[1]*(shape[2] || 1));
    for (let j=0;j<data.length;j++) {
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      data[j]=seed/2147483648-1;
    }
    inputs[key]=new ort.Tensor('float32',data,shape);
  }
  const results=await session.run(inputs);
  return results[session.outputNames[0]].data;
}

export function matchesReference(actual,reference) {
  if (!actual.length || actual.length!==reference.length) return false;
  let error=0,energy=0;
  for (let i=0;i<actual.length;i++) {
    error+=(actual[i]-reference[i])**2;
    energy+=reference[i]**2;
  }
  // Allow normal floating-point variation, up to 1% relative RMS error.
  return energy>0 && Number.isFinite(error) && error<=energy*0.0001;
}

export async function createSession(ort,model,adapter,onFailure,read) {
  if (!adapter) return ort.InferenceSession.create(model,{executionProviders:['wasm']});
  ort.env.webgpu.adapter=adapter;
  const externalData=[{path:'model_quantized.onnx',data:new Uint8Array(model)}];
  const [checks,...graphs]=await Promise.all(['gpu-check.bin',...stages.map(s=>s+'.onnx')].map(read));
  const reference=new Float32Array(checks);
  const sessions=[];
  let offset=0,device;
  // ONNX Runtime mounts the shared weights for one session at a time.
  for (const [i,name] of stages.entries()) {
    const gpu=gpuStages.has(name);
    const session=await ort.InferenceSession.create(graphs[i],{
      executionProviders:[gpu?'webgpu':'wasm'],externalData
    });
    sessions.push(session);
    if (!gpu) continue;
    if (!device) {
      device=ort.env.webgpu.device;
      if (!device) throw Error('WebGPU did not initialize');
      device.lost.then(onFailure);
      device.addEventListener('uncapturederror',onFailure);
    }
    const actual=await probe(ort,session,name);
    if (!matchesReference(actual,reference.subarray(offset,offset+actual.length))) {
      throw Error('GPU check failed');
    }
    offset+=actual.length;
  }
  if (offset!==reference.length) throw Error('Incomplete GPU check');

  return {
    outputNames:sessions.at(-1).outputNames,
    async run(inputs) {
      const values={...inputs};
      for (const session of sessions) {
        const feeds={};
        for (const name of session.inputNames) {
          feeds[name]=values[name];
          delete values[name]; // Each intermediate has one consumer.
        }
        Object.assign(values,await session.run(feeds));
      }
      return values;
    }
  };
}

// Check the unscaled signal before converting to 16-bit samples. Clipping
// first would hide the very large spikes produced by a faulty GPU kernel.
export function validWaveform(samples) {
  if (!samples.length) return false;
  let power=0,clipped=0;
  for (const sample of samples) {
    if (!Number.isFinite(sample) || Math.abs(sample)>4) return false;
    if (Math.abs(sample)>1) clipped++;
    power+=sample*sample;
  }
  return power>0 && power/samples.length<0.25 && clipped/samples.length<0.01;
}
