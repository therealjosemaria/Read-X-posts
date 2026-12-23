'use strict';
// Split the pinned Kokoro graph at the two vocoder residual stacks. Keep the
// upsampling and waveform reconstruction on the original CPU implementation.
// All large tensors point into the *same* bundled model as the CPU fallback.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {onnx}=require('../node_modules/onnxruntime-web/lib/onnxjs/ort-schema/protobuf/onnx.js');

const {pathToFileURL}=require('node:url');
const modelFile='model_quantized.onnx';

function splitKokoro(bytes,graphNames) {
  const model=onnx.ModelProto.decode(bytes);
  const {node,initializer,input,output,valueInfo}=model.graph;
  const descriptors=new Map([...input,...output,...valueInfo].map(t=>[t.name,t]));
  const constants=new Map(initializer.map(t=>[t.name,t]));
  const producers=new Map();
  for (const n of node) for (const name of n.output) producers.set(name,n);

  // The dynamic 8-bit ConvInteger sequence is CPU-only in this runtime.
  // Unpack each filter in float32. The bundled WebGPU DequantizeLinear
  // subtracts unsigned bytes before casting, underflowing negative weights.
  // Cast *before* subtraction so the GPU sees signed float weights.
  const replacements=new Map();
  for (const conv of node) {
    if (conv.opType!=='ConvInteger' || !/\/generator\/(noise_res|resblocks)\./.test(conv.name)) continue;
    const [activation,weight,,zero]=conv.input;
    const quantizer=producers.get(activation);
    assert.equal(quantizer.opType,'DynamicQuantizeLinear');
    const scale=weight.replace(/_quantized$/,'_scale');
    const bias=conv.name.slice(1).replace(/\/Conv_quant$/,'').replaceAll('/','.')+'.bias';
    const result=conv.output[0].replace(/_output_quantized$/,'');
    assert.equal(producers.get(result).opType,'Mul');
    assert.ok(constants.has(scale) && constants.has(bias) && constants.has(zero));
    const filter=conv.name+'/float_weights';
    const cast=(key,suffix)=>({opType:'Cast',name:filter+suffix,input:[key],output:[filter+suffix],
      attribute:[{name:'to',type:onnx.AttributeProto.AttributeType.INT,i:onnx.TensorProto.DataType.FLOAT}]});
    replacements.set(result,[
      cast(weight,'/values'),cast(zero,'/zero'),
      {opType:'Sub',name:filter+'/signed',input:[filter+'/values',filter+'/zero'],output:[filter+'/signed']},
      {opType:'Mul',name:filter,input:[filter+'/signed',scale],output:[filter]},
      {opType:'Conv',name:conv.name+'/float',attribute:conv.attribute,
       input:[quantizer.input[0],filter,bias],output:[result]}
    ]);
  }
  assert.equal(replacements.size,48);

  const prefix='/decoder/decoder/generator/';
  function signal(layer,channels) {
    const name=prefix+layer+'_output_0';
    assert.ok(producers.has(name),name);
    descriptors.set(name,{name,type:{tensorType:{elemType:1,shape:{dim:[
      {dimValue:1},{dimValue:channels},{dimParam:'time_'+channels}
    ]}}}});
    return name;
  }
  const low=signal('ups.0/ConvTranspose',256);
  const lowNoise=signal('noise_convs.0/Conv',256);
  const middle=signal('LeakyRelu_1',256);
  const high=signal('reflection_pad/Pad',128);
  const highNoise=signal('noise_convs.1/Conv',128);
  const spectrum=signal('conv_post/Conv',22);
  // Keep style projection in the original CPU graph. Its outputs are tiny.
  const styles=[[],[]];
  for (const n of node) {
    const match=n.name.match(/\/generator\/(noise_res|resblocks)\.(\d+)\/adain.+\/fc\/Gemm_Add$/);
    if (!match) continue;
    const stage=match[1]==='noise_res'?Number(match[2]):Math.floor(Number(match[2])/3);
    styles[stage].push(n.output[0]);
  }
  assert.deepEqual(styles.map(s=>s.length),[24,24]);

  function describe(name) {
    assert.ok(descriptors.has(name),'Missing tensor shape for '+name);
    return descriptors.get(name);
  }
  function external(t) {
    if (t.rawData.length<1024) return t;
    assert.equal(t.rawData.buffer,bytes.buffer);
    const offset=t.rawData.byteOffset-bytes.byteOffset;
    return {name:t.name,dims:t.dims,dataType:t.dataType,dataLocation:1,externalData:[
      {key:'location',value:modelFile},{key:'offset',value:String(offset)},
      {key:'length',value:String(t.rawData.length)}
    ]};
  }
  function stage(name,inputs,outputs) {
    const nodes=[],tensors=[];
    const seen=new Set(inputs);
    function visit(key) {
      if (!key || seen.has(key)) return;
      seen.add(key);
      if (constants.has(key)) return tensors.push(external(constants.get(key)));
      const sequence=replacements.get(key) || [producers.get(key)];
      for (const op of sequence) {
        assert.ok(op,'Missing producer for '+key);
        for (const tensor of op.input) visit(tensor);
        for (const tensor of op.output) seen.add(tensor);
        nodes.push(op);
      }
    }
    outputs.forEach(visit);
    const graph={name,node:nodes,initializer:tensors,input:inputs.map(describe),output:outputs.map(describe)};
    if (name.startsWith('residuals')) {
      assert.equal(nodes.filter(n=>n.name.endsWith('/float_weights')).length,24);
      assert.ok(!nodes.some(n=>['ConvTranspose','ConvInteger','MatMulInteger'].includes(n.opType)));
    }
    const docString = 'Modified by Read X posts. This stage was split from the onnx-community conversion of ' +
      'Kokoro-82M v1.0 by hexgrad (Apache-2.0) and references the original weights. ' +
      (name.startsWith('residuals') ? 'Quantized convolutions were converted to floating point. ' : '') +
      'See SOURCES.txt and Apache-2.0.txt.';
    return onnx.ModelProto.encode({irVersion:model.irVersion,opsetImport:model.opsetImport,docString,graph}).finish();
  }
  return [
    stage(graphNames[0],input.map(i=>i.name),[low,lowNoise,highNoise,...styles.flat()]),
    stage(graphNames[1],[low,lowNoise,...styles[0]],[middle]),
    stage(graphNames[2],[middle],[high]),
    stage(graphNames[3],[high,highNoise,...styles[1]],[spectrum]),
    stage(graphNames[4],[spectrum],['waveform'])
  ];
}

async function writeGraphs(dir) {
  const {stages,gpuStages,probe}=await import('../src/extension/acceleration.mjs');
  const ort=await import(pathToFileURL(path.join(dir,'ort.wasm.bundle.min.mjs')));
  ort.env.wasm.numThreads=1;
  ort.env.wasm.wasmPaths=pathToFileURL(dir+path.sep).href;
  const data=fs.readFileSync(path.join(dir,modelFile));
  const graphs=splitKokoro(data,stages);
  const reference=[];
  for (const [i,name] of stages.entries()) {
    const graph=graphs[i];
    fs.writeFileSync(path.join(dir,name+'.onnx'),graph);
    if (!gpuStages.has(name)) continue;
    const session=await ort.InferenceSession.create(graph,{
      executionProviders:['wasm'],externalData:[{path:modelFile,data}]
    });
    try {
      const output=await probe(ort,session,name);
      assert.ok(output.every(Number.isFinite) && output.some(x=>x!==0));
      reference.push(Buffer.from(new Uint8Array(output.buffer,output.byteOffset,output.byteLength)));
    } finally {await session.release();}
  }
  fs.writeFileSync(path.join(dir,'gpu-check.bin'),Buffer.concat(reference));
}
module.exports={writeGraphs,splitKokoro};
