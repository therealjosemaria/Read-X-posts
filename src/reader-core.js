// Dependency-free, reusable helpers. All operations are on caller-supplied text.
// Import as a normal script (StillRead) or via require('./reader-core.js').
const StillRead = (() => {
  'use strict';
  function language(text) {
    const words = text.toLowerCase().match(/[\p{L}]+/gu) || [];
    const es = new Set('el la los las de del una un que es para por en y con como se lo al más pero esta está este son fue su sus mi también cuando cómo hay entre muy puedo quiero'.split(' '));
    const en = new Set('the a an of they for and to their when with on in are or this from can if it is as how but has we that be will about'.split(' '));
    let score = /[¿¡ñ]/i.test(text) ? 3 : 0;
    for (const w of words) score += es.has(w) ? 1 : en.has(w) ? -1 : 0;
    return score > 0 ? 'es' : 'en';
  }

  // Break at sentence boundaries, then whitespace or graphemes. Preserve
  // every character, even for long code fragments with no spaces or punctuation.
  function chunks(text, lang = 'en', size = 240) {
    if (!Number.isInteger(size) || size < 8 || size > 16000) throw new RangeError('Invalid chunk size');
    const out = [];
    const graphemes = new Intl.Segmenter(lang, {granularity: 'grapheme'});
    for (const {segment} of new Intl.Segmenter(lang, {granularity: 'sentence'}).segment(text)) {
      if (segment.length <= size) { out.push(segment); continue; }
      let piece = '', lastSpace = 0;
      for (const {segment: g} of graphemes.segment(segment)) {
        if (piece && piece.length + g.length > size) {
          const end = lastSpace >= size * 0.45 ? lastSpace : piece.length;
          out.push(piece.slice(0, end));
          piece = piece.slice(end);
          lastSpace = 0;
        }
        if (g.length > size) throw new RangeError('This text contains an unusually long combined character.');
        piece += g;
        if (/\s/u.test(g)) lastSpace = piece.length;
      }
      if (piece) out.push(piece);
    }
    return out;
  }

  function best(voices, lang) {
    const names = lang === 'es' ? ['es-MX','es-ES','es-US'] : lang === 'en' ? ['en-AU','en-US','en-GB'] : [];
    return names.map(n => voices.find(v => v.lang?.replace('_','-') === n)).find(Boolean)
      || voices.find(v => v.lang?.toLowerCase().split(/[-_]/)[0] === lang);
  }

  function plan(text, lang) {
    // Keep short utterances for reliable speech, with a separate index so the
    // slider represents the proportion of words regardless of sentence length.
    const parts = [], words = [];
    const segmenter = new Intl.Segmenter(lang, {granularity:'word'});
    for (const segment of chunks(text, lang)) {
      const line=segment.trim();
      if (!line) continue;
      const part=parts.length;
      words.push({part,offset:0});
      // Keep contractions, links and adjacent punctuation together. Use language
      // boundaries for writing systems that do not normally separate words with spaces.
      if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Khmer}\p{Script=Lao}\p{Script=Myanmar}]/u.test(line)) {
        let first=true;
        for (const token of segmenter.segment(line)) {
          if (!token.isWordLike) continue;
          if (!first) words.push({part,offset:token.index});
          first=false;
        }
      } else {
        for (const match of line.matchAll(/\S+/gu)) {
          if (match.index) words.push({part,offset:match.index});
        }
      }
      parts.push({text:line,endWord:words.length});
    }
    return {parts,words};
  }

  return {language, chunks, best, plan};
})();
if (typeof module !== 'undefined') module.exports = StillRead;
