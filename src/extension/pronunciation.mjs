// Misaki emits Kokoro's alphabet directly. Keep each passage intact for
// context-sensitive pronunciations, punctuation and decimal numbers.
export function speechBatches(passages,{phonemize,vocab}) {
  const batches=[];
  let total=0;
  for (const [index,passage] of passages.entries()) {
    // Avoid sending standalone emoji or speed suffixes to the word predictor.
    const text=passage.replace(/\p{Extended_Pictographic}[\uFE0F\u200D\p{Emoji_Modifier}]*/gu,' ')
      .replace(/(\d)×/gu,'$1 times ').trim();
    if (!text) continue;
    const phones=phonemize(text).trim();
    if (!/\p{L}/u.test(phones)) continue;
    const ids=Array.from(phones,ch=>vocab[ch]).filter(Number.isInteger);
    total+=ids.length;
    // Reserve two positions in the 512-token model input for start/end padding.
    while (ids.length) {
      let n=Math.min(510,ids.length);
      if (ids.length>n) n=ids.lastIndexOf(vocab[' '],n-1)+1 || n;
      const tokens=ids.splice(0,n);
      batches.push({tokens,passageEnd:ids.length ? null : index});
    }
  }
  if (!total) throw Error('No speech tokens');
  return {batches,total};
}
