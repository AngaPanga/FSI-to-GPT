const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const source=fs.readFileSync(process.argv[2],'utf8');
const tick=()=>new Promise(r=>setImmediate(r));
async function scenario({existingDraft=false,baselineEnabled=false,attachmentAppears=true,hiddenStop=false,manual=false,mode="native",noNode=false,noNewButton=false,site=false}={}){
 let clicks=0,captures=0,pasted=0,nativeClicks=0,stopped=0,spoken=[],reads=[],notices=[],now=0,enabled=baselineEnabled,messages=[],attached=false,activeNative=null;
 const visible={getClientRects:()=>[{}]};
 const native=(id)=>({...visible,disabled:false,getAttribute(k){return k==='aria-pressed'?String(activeNative===this):null},closest(){return {getAttribute(k){return k==='data-turn-id'?id:null},innerText:'answer '+id,querySelector(){return {innerText:'answer '+id}}}},click(){if(activeNative===this){activeNative=null;stopped++}else{activeNative=this;nativeClicks++}}});
 const nativeList=[native('old')];
 const button={...visible,get disabled(){return !enabled},getAttribute:()=>null,click(){clicks++;enabled=false;if(!noNode)messages.push({innerText:"Test answer.",querySelector(){return null}});if(!noNewButton)nativeList.push(native('new'))}};
 const hidden={getClientRects:()=>[]};
 const scope={querySelectorAll(s){return s.startsWith("input")?[]:attached?[visible]:[]}};
 const composer={...visible,innerText:existingDraft?'unsent draft':'',closest:()=>scope,focus(){},dispatchEvent(event){assert.equal(event.type,'paste');assert.equal(event.clipboardData.files[0].name,site?'site-frame.png':'bios-frame.jpg');assert.equal(event.clipboardData.files[0].type,site?'image/png':'image/jpeg');pasted++;enabled=true;attached=attachmentAppears}};
 const status={style:{},setAttribute(){},remove(){},textContent:''};
 const listeners={};
 const document={querySelectorAll(s){if(s.startsWith("#prompt-textarea"))return [composer];if(s.startsWith("button[data-testid='send-button']"))return [button];if(s.startsWith("button[data-testid='stop-button']"))return hiddenStop?[hidden]:[];if(s.startsWith("button[aria-label^='Прочитать вслух']"))return nativeList;if(s.includes('data-message-author-role'))return messages;return []},
 getElementById(){return status},createElement(){return status},body:{append(){}},addEventListener(type,fn){listeners[type]=fn}};
 const context={document,location:{pathname:'/c/test'},window:{},getComputedStyle(){return {visibility:'visible'}},chrome:{runtime:{onMessage:{addListener(fn){listeners.message=fn}},async sendMessage(m){if(m.type==="speak-notice"){notices.push(m);return {ok:true,mode:"tts"}}if(m.type==="speak-answer"){reads.push(m);return mode==="error"?{ok:false,error:"engine unavailable",fallback:false}:{ok:true,mode,voice:"Google Russian"}}if(m.type!=="capture")return {ok:true};captures++;return {ok:true,data:site?"data:image/png;base64,AAAA":"data:image/jpeg;base64,/9j/2Q=="}}}},
 speechSynthesis:{cancel(){},getVoices(){return []},speak(u){spoken.push(u.text);setImmediate(()=>u.onend?.())}},SpeechSynthesisUtterance:function(t){this.text=t},
 setTimeout(fn,ms){if(ms===6500)return;now+=ms;setImmediate(fn)},Date:class extends Date{static now(){return now}},File,Uint8Array,atob,
 DataTransfer:class{constructor(){this.files=[];this.items={add:f=>this.files.push(f)}}},ClipboardEvent:class{constructor(type,init){this.type=type;Object.assign(this,init)}}};
 context.window.top=context.window.self=context.window;
 vm.runInNewContext(source,context);listeners.message({target:'chat',type:manual?'read':'capture'});
 for(let i=0;i<140;i++)await tick();
 assert.equal(spoken.length,0);if(!manual)assert(notices.length>0);
 if(manual){assert.equal(nativeClicks,1);assert.equal(captures,0);listeners.keydown({key:'F9',preventDefault(){},stopPropagation(){}});assert.equal(stopped,1)}
 else if(existingDraft){assert.equal(captures,0);assert.equal(clicks,0);assert.equal(nativeClicks,0)}
 else{assert.equal(captures,1);assert.equal(pasted,1);assert.equal(clicks,baselineEnabled&&!attachmentAppears?0:1);assert.equal(nativeClicks,mode==="native"?clicks:0);if(clicks&&mode==="native")assert.equal(activeNative,nativeList.at(-1));if(clicks){assert.equal(reads.length,1);assert.equal(reads[0].automatic,true);assert.match(reads[0].text,/Test answer|answer new/)}}
}
(async()=>{await scenario();await scenario({baselineEnabled:true});await scenario({baselineEnabled:true,attachmentAppears:false});await scenario({hiddenStop:true});await scenario({existingDraft:true});await scenario({manual:true});await scenario({mode:"yandex"});await scenario({mode:"azure"});await scenario({mode:"disabled"});await scenario({mode:"tts"});await scenario({mode:"tts",site:true});await scenario({mode:"tts",noNode:true});await scenario({mode:"tts",noNewButton:true});await scenario({mode:"error"});console.log('PASS: native auto-read, manual read, stop, camera JPEG and site PNG, draft/attachment protection')})().catch(e=>{console.error(e);process.exitCode=1});
