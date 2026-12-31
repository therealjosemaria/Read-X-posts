'use strict';
globalThis.readxLocale={
  labels:{ready:'Ouvir',playing:'Pausar',paused:'Retomar',done:'Repetir'},
  cancel:'Cancelar',clear:'Limpar',stop:'Parar',estimate:'Aguarde…',
  preparing:'Preparando trecho',loading:'Preparando áudio…',ready:'Áudio pronto · Clique para ouvir',
  empty:'Nenhum post compatível nesta página.',refresh:'Recarregue a página do X para exibir os alto-falantes.'
};
const lang=document.querySelector('#lang');
const voice=document.querySelector('#voice');
function renderChoices(settings){
  const {key,choices}=readxVoices[settings.lang];
  lang.value=settings.lang;
  voice.replaceChildren(...Object.entries(choices).map(([id,name])=>new Option(name,id)));
  voice.value=settings[key];
}
readxSettings().then(settings=>{
  renderChoices(settings);
  lang.disabled=voice.disabled=false;
  async function change(key,value){
    settings[key]=value;
    renderChoices(settings);
    await chrome.storage.local.set({[key]:value});
    await chrome.runtime.sendMessage({target:'readx',command:{type:'stop'}});
  }
  lang.onchange=()=>change('lang',lang.value);
  voice.onchange=()=>change(readxVoices[settings.lang].key,voice.value);
});
window.addEventListener('keydown',event=>{
  if(event.target.matches('select')) event.stopImmediatePropagation();
},true);
