// The browser contacts one service, on demand. Do not pass the user-supplied
// URL to fetch. Keep only the exact decimal post number (never cast to Number).
const PostLink = (() => {
  'use strict';
  function id(input) {
    let s = String(input || '').trim().replace(/[\u200B\u200E\u200F\uFEFF]/gu,'');
    if (!s || s.length > 8192) return null;
    // Some share sheets and chat apps wrap URLs or escape the query string.
    const md = /^\[[^\]\r\n]*\]\(\s*(https:\/\/[^\s]+?)\s*\)$/i.exec(s);
    if (md) s = md[1];
    s = s.replace(/^<([^<>]+)>$/,'$1').trim();
    const result = /^(?:https:\/\/)?(?:(?:www|mobile|m)\.)?(?:x|twitter)\.com\/(?:[a-z0-9_]{1,15}\/|i\/web\/)?status(?:es)?\/([1-9][0-9]{1,19})(?:\/(?:photo|video)\/[1-4])?\/?(?:[?#][^\s]*)?$/i.exec(s);
    return result && BigInt(result[1]) <= 18446744073709551615n ? result[1] : null;
  }
  class Failure extends Error {
    constructor(code, message) { super(message); this.code = code; }
  }
  function missing() {
    return new Failure('unavailable', 'This post may be private, deleted or unavailable on FxTwitter.');
  }
  function incomplete() {
    return new Failure('incomplete', 'FxTwitter returned only a preview. The full post is unavailable right now.');
  }
  function noEnglish() {
    return new Failure('translation','No English translation available for this post.');
  }
  function language(tag) {
    if (typeof tag !== 'string') return '';
    const code = tag.trim().toLowerCase().split(/[-_]/)[0];
    if (!/^[a-z]{2,3}$/.test(code) || /^(?:und|unk|zxx|mul|q[a-t][a-z])$/.test(code)) return '';
    return code === 'eng' ? 'en' : code;
  }
  function preview(text) {
    return /(?:…|\.\.\.)\s*https?:\/\/t\.co\/\S+$/i.test(text);
  }
  // Ignore URLs and handles when checking the language. A Chinese post can
  // contain English product names and numbers that the voice would otherwise read alone.
  function sample(text) {
    return text.slice(0,4096).replace(/https?:\/\/\S+|@[a-z0-9_]+/gi,' ').trim();
  }
  function mostlyNonLatin(text) {
    const letters = text.replace(/[^\p{L}]/gu,'');
    return letters.replace(/\p{Script=Latin}/gu,'').length > letters.length/2;
  }
  function translation(post) {
    // A status translation describes its caption, never the full attached article.
    const t = post.translation;
    if (language(t.target_lang) !== 'en' || typeof t.text !== 'string' || t.truncated === true) return '';
    const text = t.text.trim(), excerpt = sample(text);
    if (!/\p{Script=Latin}/u.test(excerpt) || mostlyNonLatin(excerpt) || preview(text)) return '';
    if (text.replace(/\s+/gu,' ') === post.text.trim().replace(/\s+/gu,' ')) return '';
    return text;
  }
  function parse(data, number) {
    if (data?.code === 429) throw new Failure('limit','FxTwitter is busy. Please try again in a minute.');
    if ([401,403,404].includes(data?.code)) throw missing();
    const post = data?.status ?? data?.tweet;
    if (data?.code !== 200 || !post || !number || post.id !== number ||
        (post.type && post.type !== 'status')) throw missing();
    let text;
    if (post.article != null) {
      const article = post.article, blocks = article.content?.blocks;
      if (!Array.isArray(blocks)) throw incomplete();
      const lines = [];
      for (const b of blocks) {
        if (typeof b?.text !== 'string') {
          if (b?.type === 'atomic') continue;
          throw incomplete();
        }
        if (b.text.trim()) lines.push(b.text.trim());
      }
      if (!lines.length) throw incomplete();
      const title = typeof article.title === 'string' ? article.title.trim() : '';
      if (title && title !== lines[0]) lines.unshift(title);
      text = lines.join('\n\n');
    } else {
      if (post.truncated === true) throw incomplete();
      text = typeof post.text === 'string' ? post.text.trim() : '';
      if (!text || text.split(/\s+/u).every(w=>/^https?:\/\//i.test(w))) {
        throw new Failure('empty','This post has no readable text. Images, videos and external webpages are not read aloud.');
      }
      if (preview(text)) throw incomplete();
    }
    const result = {text, lang:language(post.article?.lang) || language(post.lang)};
    if (post.article) result.article = true;
    else if (post.translation) {
      result.lang ||= language(post.translation.source_lang);
      result.english = translation(post);
    }
    return result;
  }
  function networkError() {
    return new Failure('network','Your browser couldn’t reach api.fxtwitter.com. Check your internet connection and whether a content blocker is blocking FxTwitter.');
  }
  async function get(number, route, signal, english=false) {
    if (signal.aborted) throw new Failure('cancel','Cancelled.');
    const timer = new AbortController();
    const abort = () => timer.abort();
    const timeout = setTimeout(abort, 11000);
    signal.addEventListener('abort',abort,{once:true});
    try {
      const suffix = english ? (route === '2' ? '?lang=en' : '/en') : '';
      const url = 'https://api.fxtwitter.com/' + route + '/status/' + number + suffix;
      const res = await fetch(url,{signal:timer.signal,credentials:'omit',redirect:'error',
        referrerPolicy:'no-referrer',mode:'cors',cache:'no-store'});
      if (res.status === 429) throw new Failure('limit','FxTwitter is busy. Please try again in a minute.');
      if ([401,403,404].includes(res.status)) throw missing();
      if (!res.ok) throw new Failure('server','FxTwitter returned an error (' + res.status + '). Try again shortly.');
      if (Number(res.headers.get('content-length')) > 8388608) throw incomplete();
      let data;
      try { data = await res.json(); }
      catch { throw new Failure('invalid','FxTwitter did not return a readable post. Try again later.'); }
      if (signal.aborted) throw new Failure('cancel','Cancelled.');
      return parse(data,number);
    } catch (error) {
      if (signal.aborted) throw new Failure('cancel','Cancelled.');
      if (timer.signal.aborted) throw new Failure('timeout','FxTwitter took too long to respond. Please try again.');
      if (error instanceof Failure) throw error;
      throw networkError();
    } finally {
      signal.removeEventListener('abort',abort);
      clearTimeout(timeout);
    }
  }
  async function forSpeech(post,number,route,signal,detectLanguage) {
    const {text,lang} = post;
    const excerpt = sample(text);
    const foreignScript = mostlyNonLatin(excerpt);
    // X sometimes supplies no language for short posts and article links.
    // Use Chrome's local language detector only when the metadata is ambiguous.
    let detected = lang;
    if ((!lang || post.article) && !foreignScript && detectLanguage) {
      try { detected = language(await detectLanguage(excerpt)) || lang; } catch {}
    }
    if (signal.aborted) throw new Failure('cancel','Cancelled.');
    if (!foreignScript && (detected === 'en' || (!detected && !post.english))) return {text,lang:detected};
    if (post.article) throw noEnglish();
    if (post.english) return {text:post.english,lang:'en'};
    // Reuse the successful route. No user-supplied text or language enters the URL.
    let localized;
    try { localized = await get(number,route,signal,true); }
    catch (e) {
      if (['cancel','limit'].includes(e.code)) throw e;
      if (['unavailable','empty','incomplete'].includes(e.code)) throw noEnglish();
      throw new Failure('translation','Couldn’t check for an English translation. Try again.');
    }
    if (!localized.english) throw noEnglish();
    return {text:localized.english,lang:'en'};
  }
  async function load(input,signal,onRetry,detectLanguage) {
    const number = id(input);
    if (!number) throw new Failure('link', /\/i\/article\//i.test(input) ?
      'Use Share → Copy link on the post that contains this Article.' :
      'Paste a public X post link with /status/ and the post number.');
    let first;
    for (const route of ['2','i']) {
      let original;
      try { original = await get(number,route,signal); }
      catch (e) {
        // Do not send a second request for a definitive answer from the service.
        if (signal.aborted || ['cancel','limit','unavailable','empty'].includes(e.code)) throw e;
        if (first) {
          // Retain a specific content error if the other route merely failed to connect.
          if (['incomplete','empty'].includes(first.code)) throw first;
          throw e;
        }
        first = e;
        onRetry?.();
        continue;
      }
      return forSpeech(original,number,route,signal,detectLanguage);
    }
  }
  return {id,parse,load};
})();
if (typeof module !== 'undefined') module.exports = PostLink;
