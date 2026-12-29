const fs=require("fs"),vm=require("vm"),assert=require("node:assert/strict"),path=require("path");
const source=fs.readFileSync(path.join(__dirname,"bios-camera-extension","background.js"),"utf8");
let listener,settings={source:"site",siteUrl:"https://example.test/page"},granted=true,active=1,shots=0,created=0,interrupt=false,redirect=false,lastShotId=0,lastShotUrl="",hang=false;
const session={};
const tabMap=new Map([[1,{id:1,windowId:5,url:"https://chatgpt.com/c/test",status:"complete"}],[2,{id:2,windowId:5,url:"https://example.test/page",status:"complete"}],[3,{id:3,windowId:5,url:"https://other.test/",status:"complete"}]]);
const events=()=>{const ls=new Set;return {addListener(f){ls.add(f)},removeListener(f){ls.delete(f)},emit(...x){for(const f of ls)f(...x)}}};
const onActivated=events(),onUpdated=events();
const chrome={runtime:{id:"example",getURL:()=>"chrome-extension://example/",getContexts:async()=>[],onMessage:{addListener:fn=>listener=fn}},
  storage:{local:{setAccessLevel:async()=>{},get:async()=>({settings}),set:async x=>settings=x.settings},session:{set:async x=>Object.assign(session,x),get:async key=>({[key]:session[key]})}},
  windows:{getLastFocused:async()=>({id:5})},
  permissions:{contains:async()=>granted},commands:{onCommand:{addListener(){}}},action:{setBadgeText:async()=>{},setBadgeBackgroundColor:async()=>{}},
  tabs:{onRemoved:{addListener(){}},onActivated,onUpdated,
    query:async o=>[...tabMap.values()].filter(t=>t.windowId===o.windowId&&(!o.active||t.id===active)).map(t=>({...t,active:t.id===active})),
    get:async id=>({...tabMap.get(id)}),
    create:async o=>{created++;const t={id:10+created,windowId:o.windowId,url:redirect?"https://redirect.test/":o.url,status:"complete"};tabMap.set(t.id,t);return t},
    update:async(id,o)=>{if(o.active){active=id;onActivated.emit({windowId:5,tabId:id})}return tabMap.get(id)},
    captureVisibleTab:async(windowId,opts)=>{assert.equal(windowId,5);assert.equal(opts.format,"png");assert.equal(new URL(tabMap.get(active).url).origin,new URL(settings.siteUrl).origin);if(hang)return new Promise(()=>{});lastShotId=active;lastShotUrl=tabMap.get(active).url;shots++;if(interrupt){active=3;onActivated.emit({windowId:5,tabId:3})}return "data:image/png;base64,AAAA"}}
};
vm.runInNewContext(source,{chrome,console,URL,Date,setTimeout:(f)=>setImmediate(f),clearTimeout,Number,JSON});
const chat={id:"example",url:"https://chatgpt.com/c/test",frameId:0,tab:tabMap.get(1)};
const ui={id:"example",url:"chrome-extension://example/popup.html"};
const send=(type,data={},sender=chat)=>new Promise(resolve=>listener({target:"background",type,...data},sender,resolve));
(async()=>{
 // Reproduce user's sequence: save URL from active tab with an earlier duplicate,
 // navigate before capturing, then capture from ChatGPT.
 tabMap.set(4,{id:4,windowId:5,url:"https://example.test/page",status:"complete"});
 active=2;let r=await send("save-source",{source:"site",siteUrl:"https://example.test/page"},ui);assert(r.ok);assert.equal(r.bindingStatus,"bound");assert.equal(session["fsi-site-tab-5"].tabId,2);
 tabMap.get(2).url="https://example.test/first-folder";active=1;
 r=await send("capture");assert(r.ok&&r.source==="site");assert.equal(shots,1);assert.equal(lastShotId,2);assert.equal(lastShotUrl,"https://example.test/first-folder");assert.equal(created,0);assert.equal(active,1);
 tabMap.get(2).url="https://example.test/letter2";tabMap.get(2).status="loading";
 vm.runInNewContext(source,{chrome,console,URL,Date,setTimeout:(f)=>setImmediate(f),clearTimeout,Number,JSON});
 r=await send("capture");assert(r.ok);assert.equal(lastShotId,2);assert.equal(lastShotUrl,"https://example.test/letter2");assert.equal(created,0);assert.equal(active,1);
 tabMap.get(2).pendingUrl=tabMap.get(2).url;r=await send("capture");assert(r.ok);assert.equal(active,1);assert.equal(shots,3);
 tabMap.get(2).pendingUrl="https://example.test/letter3";r=await send("capture");assert(!r.ok);assert.equal(active,1);assert.equal(shots,3);delete tabMap.get(2).pendingUrl;
 hang=true;r=await send("capture");assert(!r.ok&&r.error.includes("5 секунд"));assert.equal(active,1);assert.equal(shots,3);hang=false;
 granted=false;r=await send("capture");assert(!r.ok);assert.equal(shots,3);granted=true;
 tabMap.get(2).url="https://other.test/secret";r=await send("capture");assert(!r.ok);assert.equal(shots,3);assert.equal(created,0);tabMap.get(2).url="https://example.test/letter2";
 interrupt=true;r=await send("capture");assert(!r.ok);assert.equal(active,3);interrupt=false;active=1;
 tabMap.delete(2);tabMap.delete(4);r=await send("capture");assert(!r.ok);assert.equal(created,0);assert.equal(active,1);
 r=await send("open-site",{},ui);assert(r.ok);assert.equal(created,1);active=1;r=await send("capture");assert(r.ok);assert.equal(active,1);
 r=await send("save-source",{source:"site",siteUrl:"file:///C:/test"},ui);assert(!r.ok);
 r=await send("save-source",{source:"site",siteUrl:"fresh.test/new"},ui);assert(r.ok);assert.equal(settings.siteUrl,"https://fresh.test/new");
 redirect=true;r=await send("capture");assert(!r.ok);assert.equal(active,1);
 active=3;r=await send("use-current-site",{},ui);assert(r.ok);assert.equal(settings.siteUrl,"https://other.test/");active=1;
 r=await send("capture");assert(r.ok);assert.equal(lastShotId,3);assert.equal(active,1);
 // On a fresh save from the chat, two indistinguishable tabs must not be silently selected.
 tabMap.set(8,{id:8,windowId:5,url:"https://other.test/",status:"complete"});
 r=await send("save-source",{source:"site",siteUrl:"https://other.test/"},ui);assert(r.ok);assert.equal(r.bindingStatus,"ambiguous");
 const prev=shots;r=await send("capture");assert(!r.ok);assert.equal(shots,prev);
 tabMap.get(8).url="https://other.test/different";r=await send("save-source",{source:"site",siteUrl:"https://other.test/"},ui);assert(r.ok);assert.equal(r.bindingStatus,"ambiguous");
 active=3;r=await send("save-source",{source:"site",siteUrl:"https://other.test/old-path"},ui);assert(r.ok);assert.equal(r.bindingStatus,"bound");assert.equal(session["fsi-site-tab-5"].tabId,3);active=1;
 r=await send("capture");assert(r.ok);assert.equal(lastShotId,3);
 granted=false;r=await send("save-source",{source:"site",siteUrl:"https://other.test/"},ui);assert(r.ok&&r.bindingStatus==="permission");granted=true;active=3;
 r=await send("bind-saved-site",{siteRevision:settings.siteRevision},ui);assert(r.ok&&r.bindingStatus==="bound");assert.equal(session["fsi-site-tab-5"].tabId,3);active=1;
 r=await send("save-source",{source:"camera"},ui);assert(r.ok);assert.equal(settings.source,"camera");
 console.log("PASS site: save binds active tab before first capture, navigation with stale duplicate, ambiguous tabs rejected, repeat while loading and timeout return.");
})().catch(e=>{console.error(e);process.exitCode=1});
