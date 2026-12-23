'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {onnx}=require('../node_modules/onnxruntime-web/lib/onnxjs/ort-schema/protobuf/onnx.js');
const {splitKokoro}=require('../scripts/kokoro-graphs.cjs');

test('the bundled model splits into connected stages that reuse its original weight bytes',async()=>{
  const {stages,gpuStages}=await import('../src/extension/acceleration.mjs');
  const bytes=fs.readFileSync(path.join(__dirname,'../models/model_quantized.onnx'));
  const original=onnx.ModelProto.decode(bytes).graph;
  const weights=new Map(original.initializer.map(t=>[t.name,t]));
  const graphs=splitKokoro(bytes,stages);
  const available=new Set(original.input.map(i=>i.name));
  let gpuConvs=0;
  for (const [i,graph] of graphs.entries()) {
    const {graph:g,docString}=onnx.ModelProto.decode(graph);
    assert.match(docString,/Modified by Read X posts.*Kokoro-82M.*hexgrad.*Apache-2\.0/);
    assert.equal(docString.includes('floating point'),gpuStages.has(g.name));
    assert.equal(g.name,stages[i]);
    for (const input of g.input) assert.ok(available.delete(input.name),input.name);
    for (const output of g.output) available.add(output.name);
    const local=new Set([...g.input,...g.initializer].map(item=>item.name));
    for (const node of g.node) {
      for (const input of node.input) if (input) assert.ok(local.has(input),input);
      for (const output of node.output) local.add(output);
      if (gpuStages.has(g.name)) {
        assert.ok(!['ConvTranspose','ConvInteger','DequantizeLinear'].includes(node.opType));
        if (node.opType==='Conv') gpuConvs++;
      }
    }
    for (const tensor of g.initializer) {
      if (!tensor.dataLocation) continue;
      const file=Object.fromEntries(tensor.externalData.map(({key,value})=>[key,value]));
      assert.equal(file.location,'model_quantized.onnx');
      const stored=bytes.subarray(+file.offset,+file.offset+Number(file.length));
      assert.ok(weights.get(tensor.name).rawData.equals(stored));
    }
  }
  assert.equal(gpuConvs,49);
  assert.deepEqual([...available],['waveform']);
  assert.ok(graphs.reduce((sum,graph)=>sum+graph.length,0)<2*1024*1024);
});
