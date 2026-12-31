'use strict';
// A separate key per language prevents one selection overwriting the other.
globalThis.readxVoices={
  'pt-BR':{key:'ptEngine',fallback:'piper',choices:{piper:'Piper · Faber',kokoro:'Kokoro · Dora'}},
  en:{key:'enEngine',fallback:'kokoro',choices:{kokoro:'Kokoro · Michael',piper:'Piper · LJ Speech'}}
};
globalThis.readxSettings=async()=>{
  const saved=await chrome.storage.local.get(['lang','speed','ptEngine','enEngine']);
  const settings={lang:saved.lang==='en'?'en':'pt-BR',speed:saved.speed || 1};
  for(const {key,choices,fallback} of Object.values(readxVoices)){
    settings[key]=Object.hasOwn(choices,saved[key])?saved[key]:fallback;
  }
  return settings;
};
