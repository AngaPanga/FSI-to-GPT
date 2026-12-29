const fs=require("fs"),vm=require("vm"),assert=require("node:assert/strict");
const source=fs.readFileSync(require("path").join(__dirname,"bios-camera-extension","offscreen.js"),"utf8");
let listener,requests=[],audio,failed=false,notices=[];
class Audio{
  constructor(url){this.url=url;audio=this}
  async play(){this.played=true}
  pause(){this.paused=true}
}
const ctx={Audio,URL,URLSearchParams,Blob,AbortController,setTimeout,clearTimeout,console,
  document:{getElementById:()=>({})},window:{addEventListener(){}},
  chrome:{runtime:{id:"extension",onMessage:{addListener(fn){listener=fn}},sendMessage(m){notices.push(m);return Promise.resolve()}}},
  async fetch(url,options){requests.push({url,options});return failed?{ok:false,status:403}:{ok:true,blob:async()=>new Blob(["fake-mp3"],{type:"audio/mpeg"})}}
};
vm.runInNewContext(source,ctx);
const send=(type,data={})=>new Promise(resolve=>listener({target:"media",type,...data},{id:"extension"},resolve));
const tick=()=>new Promise(resolve=>setImmediate(resolve));
(async()=>{
  const y={provider:"yandex",text:("Это тестовая фраза. ").repeat(90),key:"fake",voice:"filipp",speed:1.2,tabId:8,token:"one"};
  assert((await send("speech-start",y)).ok);assert.equal(requests[0].url,"https://tts.api.cloud.yandex.net/speech/v1/tts:synthesize");
  assert.equal(requests[0].options.headers.Authorization,"Api-Key fake");
  assert(requests[0].options.body.get("text").length<=650);
  assert.equal(requests[0].options.body.get("voice"),"filipp");
  audio.onended();await tick();await tick();assert(requests.length>1);
  await send("speech-stop",{tabId:8,token:"one"});assert(audio.paused);
  const a={provider:"azure",text:"A & B <проверка>",key:"mock",voice:"ru-RU-DmitryNeural",region:"westeurope",speed:1,tabId:9,token:"two"};
  const result=await send("speech-start",a);
  assert(result.ok&&result.mode==="azure");
  const req=requests.at(-1);assert.equal(req.url,"https://westeurope.tts.speech.microsoft.com/cognitiveservices/v1");
  assert.equal(req.options.headers["Ocp-Apim-Subscription-Key"],"mock");assert(req.options.body.includes("&amp;")&&req.options.body.includes("&lt;"));
  await send("speech-stop",{tabId:8,token:"one"});assert(!audio.paused);
  await send("speech-stop",{tabId:9,token:"two"});assert(audio.paused);
  failed=true;const bad=await send("speech-start",y);assert(!bad.ok&&bad.error.includes("SpeechKit"));
  console.log("PASS: Yandex request, chunking, Azure SSML, token-scoped stop, API error handling (mocked network/audio).");
})().catch(e=>{console.error(e);process.exitCode=1});
