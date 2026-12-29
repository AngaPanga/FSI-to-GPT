const fs=require("fs"),vm=require("vm"),assert=require("node:assert/strict");
const source=fs.readFileSync(require("path").join(__dirname,"bios-camera-extension","background.js"),"utf8");
let listener,settings={provider:"browser",browserVoice:"Google русский",autoRead:true},utterances=[],stops=0,reports=[],lastOptions;
const root="chrome-extension://example/";
const chrome={
  storage:{local:{setAccessLevel:async()=>{},get:async()=>({settings}),set:async x=>{settings=x.settings}},session:{set:async x=>{reports.push(x)},get:async()=>({})}},
  runtime:{id:"example",getURL:()=>root,getContexts:async()=>[{}],sendMessage:async m=>m.type==="speech-voices"?{ok:true,voices:[]}:{ok:true},onMessage:{addListener(fn){listener=fn}}},
  offscreen:{createDocument:async()=>{}},commands:{onCommand:{addListener(){}}},tabs:{onRemoved:{addListener(){}},sendMessage:async()=>{}},
  tts:{getVoices:async()=>[{voiceName:"Microsoft Irina",lang:"ru-RU",remote:false},{voiceName:"Google русский",lang:"ru-RU",remote:true,extensionId:"google-engine"}],
    speak:async(text,options)=>{utterances.push(text);lastOptions=options;queueMicrotask(()=>options.onEvent({type:"start"}))},stop(){stops++},isSpeaking:async()=>true}
};
const ctx={chrome,console,Date,setTimeout,clearTimeout,queueMicrotask,Number,JSON};
vm.runInNewContext(source,ctx);
const chat={id:"example",url:"https://chatgpt.com/c/test",tab:{id:1},frameId:0},ui={id:"example",url:root+"camera.html"};
const send=(type,data={},sender=chat)=>new Promise(resolve=>listener({target:"background",type,...data},sender,resolve));
(async()=>{
  const voices=await send("get-voices",{},ui);assert(voices.ok&&voices.voices[0].name==="Google русский");
  let r=await send("test-speech",{},ui);assert(r.ok&&r.voice==="Google русский");assert.equal(lastOptions.voiceName,"Google русский");
  r=await send("speak-answer",{text:"Ответ из чата",automatic:true,token:"one"});
  assert(r.ok&&r.mode==="tts"&&r.voice==="Google русский");
  assert.equal(utterances.at(-1),"Ответ из чата");assert.equal(lastOptions.extensionId,"google-engine");
  await send("speech-stop",{token:"one"});assert(stops>=1);
  settings.autoRead=false;r=await send("speak-answer",{text:"Ответ",automatic:true,token:"two"});assert.equal(r.mode,"disabled");
  r=await send("speak-notice",{text:"Кадр передан",token:"notice"});
  assert(r.ok&&r.voice==="Google русский");assert.equal(lastOptions.voiceName,"Google русский");
  assert.equal(utterances.at(-1),"Кадр передан");assert.equal(lastOptions.extensionId,"google-engine");
  settings.autoRead=true;settings.browserVoice="not-present";r=await send("speak-answer",{text:"Ответ",automatic:true,token:"three"});assert(!r.ok&&!r.fallback);
  r=await send("speak-notice",{text:"Сообщение",token:"notice2"});assert(!r.ok);assert.notEqual(utterances.at(-1),"Сообщение");
  console.log("PASS: native TTS voice migration, Google exact selection, same test/auto path, F9, disabled auto and no silent fallback.");
})().catch(e=>{console.error(e);process.exitCode=1});
