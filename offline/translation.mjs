// SentencePiece unigram segmentation for this Marian export. Control tokens
// are injected explicitly so literal tags in a post cannot select the target.
export function tokenizer({model:{vocab,unk_id}}) {
  const ids=new Map(vocab.map(([token],id)=>[token,id]));
  const max=Math.max(...vocab.map(([token])=>token.length));
  const end=ids.get('</s>');
  function encode(text) {
    const input='▁'+text.normalize('NFKC').trim().replace(/\s+/g,'▁');
    const scores=new Float64Array(input.length+1).fill(-Infinity);
    scores[0]=0;
    const steps=[];
    for(let i=0;i<input.length;i++) {
      if(!Number.isFinite(scores[i])) continue;
      function offer(j,id,score) {
        if(scores[i]+score>scores[j]) {
          scores[j]=scores[i]+score;
          steps[j]={i,id};
        }
      }
      const width=input.codePointAt(i)>65535?2:1;
      offer(i+width,unk_id,-30);
      for(let j=i+width;j<=Math.min(input.length,i+max);j++) {
        const id=ids.get(input.slice(i,j));
        if(id!==undefined && vocab[id][1]<0) offer(j,id,vocab[id][1]);
      }
    }
    const tokens=[end];
    for(let i=input.length;i>0;i=steps[i].i) tokens.push(steps[i].id);
    tokens.push(ids.get('>>pob<<'));
    return tokens.reverse();
  }
  return {encode,end,start:ids.get('<pad>'),piece:id=>vocab[id][0]};
}

export async function translator({session,json,ints,Tensor}) {
  const tokens=tokenizer(await json('translation.json'));
  const encoder=await session('encoder.onnx');
  const decoder=await session('decoder.onnx');
  const names=decoder.inputNames.filter(name=>name.startsWith('past_key_values.'));
  return async (text,cancelled)=>{
    const source=tokens.encode(text);
    const mask=ints(source.map(()=>1));
    const {last_hidden_state}=await encoder.run({input_ids:ints(source),attention_mask:mask});
    const inputs={encoder_attention_mask:mask,encoder_hidden_states:last_hidden_state};
    // The pinned model has 16 attention heads of width 64. On subsequent
    // iterations reuse the original encoder cache and only grow decoder keys.
    for(const name of names) inputs[name]=new Tensor('float32',new Float32Array(0),[1,16,0,64]);
    let previous=tokens.start;
    const output=[];
    for(let step=0;step<Math.min(384,source.length*3+16);step++) {
      if(cancelled()) return;
      inputs.input_ids=ints([previous]);
      inputs.use_cache_branch=new Tensor('bool',Uint8Array.of(step>0),[1]);
      const result=await decoder.run(inputs);
      const scores=result.logits.data;
      let best=0;
      for(let i=1;i<scores.length;i++) if(scores[i]>scores[best]) best=i;
      if(best===tokens.end) {
        const sentence=output.join('').replaceAll('▁',' ').trim();
        if(sentence) return sentence;
        break;
      }
      previous=best;
      output.push(tokens.piece(best));
      for(const name of names) {
        if(step && name.includes('.encoder.')) continue;
        inputs[name]=result[name.replace('past_key_values.','present.')];
      }
    }
    throw Error('Translation did not finish');
  };
}
