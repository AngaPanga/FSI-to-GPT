"use strict";
const fsiEnglish = !!chrome.i18n?.getUILanguage && !chrome.i18n.getUILanguage().toLowerCase().startsWith("ru");
const tr = (ru, en) => fsiEnglish ? en : ru;
const video=document.getElementById("video");
let stream=null,starting=null,cameraEpoch=0,job=null;
function notify(on){chrome.runtime.sendMessage({target:"background",type:"camera-state",on}).catch(()=>{})}
function release(){cameraEpoch++;if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;notify(false)}
function status(){
  const track=stream?.getVideoTracks()[0],on=!!track&&track.readyState==="live"&&video.videoWidth>0;
  return {ok:true,on,width:on?video.videoWidth:0,height:on?video.videoHeight:0,deviceId:on?track.getSettings().deviceId:""};
}
async function startCamera(deviceId){
  if(starting)return {ok:false,error:tr("Камера уже запускается.","Camera is already starting.")};
  if(status().on&&(!deviceId||deviceId===status().deviceId))return status();
  release();const epoch=cameraEpoch;
  starting=(async()=>{
    try{
      const permission=await navigator.permissions.query({name:"camera"}).catch(()=>null);
      if(permission?.state!=="granted")return {ok:false,permissionRequired:true,error:tr("Открой полную панель и разреши доступ к камере.","Open settings and allow camera access.")};
      const constraints={width:{ideal:3840},height:{ideal:2160}};
      if(deviceId)constraints.deviceId={exact:deviceId};
      const next=await navigator.mediaDevices.getUserMedia({video:constraints,audio:false});
      if(epoch!==cameraEpoch){next.getTracks().forEach(t=>t.stop());return {ok:false,error:tr("Запуск отменён.","Startup cancelled.")}}
      stream=next;video.srcObject=next;await video.play();
      if(!video.videoWidth)await new Promise((resolve,reject)=>{
        const timeout=setTimeout(()=>reject(new Error(tr("Камера не выдаёт кадры.","Camera is not producing frames."))),5000);
        video.addEventListener("loadeddata",()=>{clearTimeout(timeout);resolve()},{once:true});
      });
      if(epoch!==cameraEpoch)return {ok:false,error:tr("Запуск отменён.","Startup cancelled.")};
      const track=next.getVideoTracks()[0];track.addEventListener("ended",()=>{if(stream===next)release()},{once:true});
      notify(true);return status();
    }catch(e){if(epoch===cameraEpoch)release();return {ok:false,permissionRequired:e.name==="NotAllowedError",error:e.message||tr("Камера недоступна.","Camera unavailable.")}}
  })();
  try{return await starting}finally{starting=null}
}
function frame(preview=false){
  if(!status().on)return {ok:false,on:false,error:tr("Камера выключена.","Camera is off.")};
  const canvas=document.createElement("canvas"),ratio=preview?Math.min(1,640/video.videoWidth):1;
  canvas.width=Math.round(video.videoWidth*ratio);canvas.height=Math.round(video.videoHeight*ratio);
  canvas.getContext("2d").drawImage(video,0,0,canvas.width,canvas.height);
  let data=canvas.toDataURL("image/jpeg",preview?.72:.97);
  if(data.length>24_000_000)data=canvas.toDataURL("image/jpeg",.85);
  if(data.length>24_000_000)return {ok:false,error:tr("Кадр слишком большой.","Frame is too large.")};
  return {ok:true,on:true,data,width:canvas.width,height:canvas.height};
}
function chunks(text){
  const out=[];let rest=text.trim();
  while(rest.length){
    if(rest.length<=650){out.push(rest);break}
    let cut=rest.lastIndexOf(". ",650)+1;
    if(cut<250)cut=Math.max(rest.lastIndexOf(" ",650),rest.lastIndexOf("\n",650));
    if(cut<1)cut=650;
    out.push(rest.slice(0,cut).trim());rest=rest.slice(cut).trim();
  }return out;
}
function stopSpeech(tabId=null,token=null){
  if(!job||(tabId!==null&&job.tabId!==tabId)||(token&&job.token!==token))return;
  const old=job;job=null;old.controller.abort();old.audio?.pause();
  if(old.web)speechSynthesis.cancel();
  if(old.url)URL.revokeObjectURL(old.url);old.resolve?.();
}
async function webVoices(){
  const synth=globalThis.speechSynthesis;
  if(!synth)return [];
  let list=synth.getVoices();
  if(!list.length){await new Promise(resolve=>{const t=setTimeout(resolve,1300);synth.addEventListener("voiceschanged",()=>{clearTimeout(t);resolve()},{once:true})});list=synth.getVoices()}
  return list;
}
async function webSpeech(m){
  const voices=await webVoices(),voice=voices.find(v=>v.voiceURI===m.voice);
  if(!voice)return {ok:false,error:tr("Голос браузера недоступен.","Browser voice unavailable.")};
  stopSpeech();const j={...m,web:true,controller:new AbortController(),resolve:null};job=j;
  const parts=chunks(m.text);let index=0,started=false;
  return new Promise(resolve=>{
    const timer=setTimeout(()=>fail(tr("Голос браузера не начал воспроизведение.","Browser voice did not start playing.")),10000);
    const finish=r=>{clearTimeout(timer);j.resolve=null;resolve(r)};
    j.resolve=()=>finish({ok:false,cancelled:true});
    const fail=error=>{
      if(job!==j)return;job=null;speechSynthesis.cancel();
      if(!started)finish({ok:false,error});
      else if(Number.isInteger(j.tabId))chrome.runtime.sendMessage({target:"background",type:"speech-error",tabId:j.tabId,token:j.token,error}).catch(()=>{});
    };
    const next=()=>{
      if(job!==j)return;
      if(index===parts.length){job=null;if(!started)finish({ok:true,mode:"tts",voice:voice.name});return}
      const u=new SpeechSynthesisUtterance(parts[index++]);u.voice=voice;u.lang=voice.lang;u.rate=m.speed||1;
      u.onstart=()=>{if(!started&&job===j){started=true;finish({ok:true,mode:"tts",voice:voice.name})}};
      u.onend=()=>{if(job===j){if(!started){started=true;finish({ok:true,mode:"tts",voice:voice.name})}next()}};
      u.onerror=e=>fail(tr("Ошибка голоса ","Voice error: ")+voice.name+": "+e.error);
      speechSynthesis.speak(u);
    };next();
  });
}
async function synthesize(j,part){
  let url="https://tts.api.cloud.yandex.net/speech/v1/tts:synthesize";
  let headers={Authorization:"Api-Key "+j.key,"Content-Type":"application/x-www-form-urlencoded"};
  let body=new URLSearchParams({text:part,lang:"ru-RU",voice:j.voice,speed:String(j.speed),format:"mp3"});
  const service=j.provider==="azure"?"Microsoft Speech":"SpeechKit";
  if(j.provider==="azure"){
    if(!/^[a-z0-9]{2,30}$/.test(j.region)||!["ru-RU-DmitryNeural","ru-RU-SvetlanaNeural"].includes(j.voice))throw new Error(tr("Проверь регион и голос Microsoft.","Check Microsoft region and voice."));
    url="https://"+j.region+".tts.speech.microsoft.com/cognitiveservices/v1";
    headers={"Ocp-Apim-Subscription-Key":j.key,"Content-Type":"application/ssml+xml","X-Microsoft-OutputFormat":"audio-24khz-96kbitrate-mono-mp3"};
    const escaped=part.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[c]));
    body='<speak version="1.0" xml:lang="ru-RU" xmlns="http://www.w3.org/2001/10/synthesis"><voice name="'+j.voice+'"><prosody rate="'+Math.round((j.speed-1)*100)+'%">'+escaped+'</prosody></voice></speak>';
  }
  const timeout=setTimeout(()=>j.controller.abort(),20000);
  try{
    const r=await fetch(url,{method:"POST",headers,body,signal:j.controller.signal,credentials:"omit",redirect:"error",cache:"no-store"});
    if(!r.ok)throw new Error(r.status===401||r.status===403?service+tr(": проверь ключ, регион или права.",": check your key, region or permissions."):r.status===429?service+tr(": превышен лимит запросов.",": request limit exceeded."):service+tr(": ошибка HTTP ",": HTTP error ")+r.status+".");
    const blob=await r.blob();if(!blob.size)throw new Error(service+tr(" вернул пустой звук."," returned empty audio."));return blob;
  }finally{clearTimeout(timeout)}
}
async function speechStart(m){
  stopSpeech();const j={...m,controller:new AbortController(),audio:null,url:null,resolve:null};job=j;
  const parts=chunks(m.text);if(!parts.length){job=null;return {ok:false,error:tr("Нет текста.","No text.")}}
  const play=async(part)=>{
    const blob=await synthesize(j,part);if(job!==j)throw new Error(tr("Отменено.","Cancelled."));
    j.url=URL.createObjectURL(blob);j.audio=new Audio(j.url);
    const finished=new Promise(resolve=>{j.resolve=resolve;j.audio.onended=()=>resolve(true);j.audio.onerror=()=>resolve(false)});
    await j.audio.play();return {finished};
  };
  try{
    const first=await play(parts[0]);
    void(async()=>{
      try{
        let current=first;
        for(let i=0;i<parts.length;i++){
          const ended=await current.finished;if(job!==j)return;
          if(!ended)throw new Error(tr("Не удалось воспроизвести звук.","Could not play audio."));
          URL.revokeObjectURL(j.url);j.url=null;j.audio=null;
          if(i+1<parts.length)current=await play(parts[i+1]);
        }
      }catch(e){if(job===j&&Number.isInteger(j.tabId))chrome.runtime.sendMessage({target:"background",type:"speech-error",tabId:j.tabId,token:j.token,error:e.message}).catch(()=>{})}
      finally{if(job===j)stopSpeech()}
    })();
    return {ok:true,mode:m.provider==="azure"?"azure":"yandex"};
  }catch(e){if(job===j){stopSpeech();return {ok:false,error:e.message||tr("Не удалось озвучить ответ.","Could not read the answer.")}}return {ok:false,cancelled:true,error:tr("Отменено.","Cancelled.")}}
}
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
  if(m?.target!=="media"||sender.id!==chrome.runtime.id||sender.tab)return;
  (async()=>{
    switch(m.type){
      case "status":return status();case "preview":return frame(true);case "capture":return frame();
      case "camera-start":return startCamera(m.deviceId);case "camera-stop":release();return {ok:true,on:false};
      case "speech-voices":return {ok:true,voices:(await webVoices()).filter(v=>v.lang?.toLowerCase().startsWith("ru")||(fsiEnglish&&v.lang?.toLowerCase().startsWith("en"))).map(v=>({id:"web:"+v.voiceURI,name:v.name,lang:v.lang,remote:!v.localService,web:true}))};
      case "speech-start-web":return webSpeech(m);
      case "speech-start":return speechStart(m);case "speech-stop":stopSpeech(m.tabId,m.token);return {ok:true};
    }return {ok:false};
  })().then(reply).catch(e=>reply({ok:false,error:e.message}));return true;
});
window.addEventListener("pagehide",()=>{release();stopSpeech()});
