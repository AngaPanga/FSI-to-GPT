"use strict";
const fsiEnglish = !!chrome.i18n?.getUILanguage && !chrome.i18n.getUILanguage().toLowerCase().startsWith("ru");
const tr = (ru, en) => fsiEnglish ? en : ru;
const root=chrome.runtime.getURL(""),offscreenUrl=root+"offscreen.html";
const defaults={provider:"chatgpt",voice:"filipp",speed:1,autoRead:true,deviceId:"",browserVoice:"",azureVoice:"ru-RU-DmitryNeural",azureRegion:"",azureKey:"",fallback:false,source:"camera",siteUrl:"",siteRevision:""};
let creating;
let ttsJob=null;
let settingsWrite=Promise.resolve();
const speechRequests=new Map();
let siteCaptureBusy=false;
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function bounded(promise,ms,message){
  let timer;
  return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(message)),ms)})]).finally(()=>clearTimeout(timer));
}
const protectStorage=chrome.storage.local.setAccessLevel({accessLevel:"TRUSTED_CONTEXTS"});
async function config(){await protectStorage;return {...defaults,...(await chrome.storage.local.get("settings")).settings}}
async function save(patch){
  const task=settingsWrite.then(async()=>{const s={...await config(),...patch};await chrome.storage.local.set({settings:s});return s});
  settingsWrite=task.catch(()=>{});return task;
}
async function exists(){return (await chrome.runtime.getContexts({contextTypes:["OFFSCREEN_DOCUMENT"],documentUrls:[offscreenUrl]})).length>0}
async function ensure(){
  if(creating)return creating;
  creating=(async()=>{if(!await exists())await chrome.offscreen.createDocument({url:"offscreen.html",reasons:["USER_MEDIA","AUDIO_PLAYBACK","BLOBS"],justification:"Keep the explicitly enabled USB camera and requested speech available without an open tab."})})();
  try{await creating}finally{creating=null}
}
async function media(type,data={},create=false){
  if(create)await ensure();else if(!await exists())return {ok:true,on:false};
  return chrome.runtime.sendMessage({target:"media",type,...data});
}
async function openSettings(){
  const tabs=await chrome.tabs.query({url:root+"camera.html"});
  if(tabs.length){await chrome.windows.update(tabs[0].windowId,{focused:true});await chrome.tabs.update(tabs[0].id,{active:true})}
  else await chrome.tabs.create({url:root+"camera.html"});
  return {ok:true};
}
async function badge(on){await chrome.action.setBadgeText({text:on?"ON":""});await chrome.action.setBadgeBackgroundColor({color:"#13865a"})}
function siteAddress(value){
  if(typeof value!=="string"||!value.trim()||value.length>8192)throw new Error(tr("Введи ссылку на сайт.","Enter a website URL."));
  let url;
  try{const raw=value.trim();url=new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)?raw:"https://"+raw)}catch{throw new Error(tr("Некорректная ссылка на сайт.","Invalid website URL."))}
  if(!["https:","http:"].includes(url.protocol)||!url.hostname||url.username||url.password)throw new Error(tr("Поддерживаются только адреса HTTP и HTTPS без логина и пароля.","Only HTTP/HTTPS URLs without embedded credentials are supported."));
  return url.href;
}
async function sitePermission(){
  return chrome.permissions.contains({origins:["<all_urls>"]});
}
function exactSite(tab,url){try{return siteAddress(tab.url)===url}catch{return false}}
function sameOrigin(value,url){try{return new URL(siteAddress(value)).origin===new URL(url).origin}catch{return false}}
function bindingKey(windowId){return "fsi-site-tab-"+windowId}
async function rememberSite(s,tab){
  await chrome.storage.session.set({[bindingKey(tab.windowId)]:{tabId:tab.id,siteUrl:siteAddress(s.siteUrl),revision:s.siteRevision||""}});
}
function chooseSiteTab(tabs,url,exclude,preferActive=false){
  const candidates=tabs.filter(t=>t.id!==exclude&&Number.isInteger(t.id)&&sameOrigin(t.pendingUrl||t.url,url));
  if(preferActive){
    const active=candidates.find(t=>t.active);
    if(active)return {tab:active,status:"bound"};
  }
  if(candidates.length===1)return {tab:candidates[0],status:"bound"};
  // An old link can still match a duplicate tab. Do not select any of several
  // same-site tabs by URL alone; the user must choose the active one explicitly.
  return {tab:null,status:candidates.length?"ambiguous":"not-open"};
}
async function bindSavedSite(s,windowId,preferActive=true){
  if(!await sitePermission())return "permission";
  const choice=chooseSiteTab(await chrome.tabs.query({windowId}),siteAddress(s.siteUrl),null,preferActive);
  if(choice.tab)await rememberSite(s,choice.tab);
  return choice.status;
}
async function findSiteTab(windowId,s,exclude,activate){
  const url=siteAddress(s.siteUrl),key=bindingKey(windowId);
  const bound=(await chrome.storage.session.get(key))[key];
  if(bound&&bound.siteUrl===url&&bound.revision===(s.siteRevision||"")){
    const tab=await chrome.tabs.get(bound.tabId).catch(()=>null);
    if(tab&&Number.isInteger(tab.id)){
      if(tab.windowId!==windowId)throw new Error(tr("Сохранённая вкладка перемещена в другое окно. Выбери её заново.","Selected tab moved to another window. Select it again."));
      if(tab.id===exclude)throw new Error(tr("Сохранённая вкладка совпадает с текущим чатом. Выбери вкладку сайта.","Selected tab is the current chat. Choose a website tab."));
      // The selected tab may navigate to other pages on the same origin.
      // Never silently capture a different origin or open the original page instead.
      const currentUrl=tab.pendingUrl||tab.url;
      if(currentUrl&&!sameOrigin(currentUrl,url))throw new Error(tr("Вкладка перешла на другой сайт. Выбери её заново или сохрани новую ссылку.","Tab navigated to another site. Select it again or save a new URL."));
      return activate?chrome.tabs.update(tab.id,{active:true}):tab;
    }
    if(!activate)throw new Error(tr("Выбранная вкладка закрыта. Открой сайт или выбери текущую вкладку заново.","Selected tab was closed. Open the site or select a tab again."));
  }
  const tabs=await chrome.tabs.query({windowId});
  const choice=chooseSiteTab(tabs,url,exclude,false);
  if(choice.status==="ambiguous")throw new Error(tr("Открыто несколько вкладок этого сайта. На нужной вкладке нажми «Использовать текущую вкладку».","Multiple site tabs are open. Click “Use current tab” on the desired one."));
  const tab=choice.tab||await chrome.tabs.create({windowId,url,active:false});
  await rememberSite(s,tab);
  return activate?chrome.tabs.update(tab.id,{active:true}):tab;
}
async function activeTab(windowId){return (await chrome.tabs.query({windowId,active:true}))[0]}
// A page can already be visible while its background resources are still loading.
// Reject uncommitted navigations to a different URL; do not wait for tab.status.
function viewportAddress(tab,allowedUrl){
  let address=null,pending=null;
  try{address=siteAddress(tab.url)}catch{}
  if(tab.pendingUrl){
    try{pending=siteAddress(tab.pendingUrl)}catch{throw new Error(tr("Вкладка переходит на другой сайт. Снимок отменён.","Tab is navigating to another site. Capture cancelled."))}
    if(!sameOrigin(pending,allowedUrl))throw new Error(tr("Вкладка переходит на другой сайт. Снимок отменён.","Tab is navigating to another site. Capture cancelled."));
  }
  if(!address||tab.discarded||(pending&&pending!==address))return "";
  if(!sameOrigin(address,allowedUrl))throw new Error(tr("Вкладка перешла на другой сайт. Выбери её заново.","Tab navigated to another site. Select it again."));
  return address;
}
async function captureSite(s,chatTab){
  if(siteCaptureBusy)return {ok:false,error:tr("Предыдущий снимок сайта ещё создаётся.","Previous capture is still running.")};
  if(!s.siteUrl)return {ok:false,error:tr("Введи и сохрани ссылку на сайт в окне расширения.","Enter and save a website URL in the extension.")};
  if(!await sitePermission())return {ok:false,error:tr("Для снимков сайтов нужно разрешение. Открой расширение и нажми «Сохранить ссылку».","Website capture requires permission. Open the extension and click “Save URL”.")};
  const url=siteAddress(s.siteUrl),windowId=chatTab.windowId,chatId=chatTab.id;
  if(!Number.isInteger(windowId)||!Number.isInteger(chatId)|| (await activeTab(windowId))?.id!==chatId)return {ok:false,error:tr("Открой вкладку ChatGPT перед снимком.","Open ChatGPT before capturing.")};
  if(exactSite(chatTab,url))return {ok:false,error:tr("Указана сама вкладка ChatGPT. Выбери другой адрес.","Selected tab is ChatGPT. Choose another URL.")};
  if(siteCaptureBusy)return {ok:false,error:tr("Предыдущий снимок сайта ещё создаётся.","Previous capture is still running.")};
  siteCaptureBusy=true;
  let target=null,interrupted=false,activationRequested=false,loadingChanged=false,capturing=false;
  const changed=info=>{if(info.windowId===windowId&&target&&info.tabId!==target.id&&(activationRequested||info.tabId!==chatId))interrupted=true};
  const navigation=(id,change)=>{if(target&&id===target.id&&capturing&&(change.url||change.status==="loading"))loadingChanged=true};
  const readActive=()=>bounded(activeTab(windowId),2000,tr("Браузер не сообщил активную вкладку. Повтори F8.","Browser did not report the active tab. Press F8 again."));
  const readTarget=()=>bounded(chrome.tabs.get(target.id),2000,tr("Браузер не ответил на запрос вкладки. Повтори F8.","Browser did not respond to the tab request. Press F8 again."));
  async function checkActive(){
    if(interrupted||(await readActive())?.id!==target.id||interrupted)throw new Error(tr("Ты переключил вкладку. Снимок отменён.","You switched tabs. Capture cancelled."));
  }
  chrome.tabs.onActivated.addListener(changed);
  chrome.tabs.onUpdated.addListener(navigation);
  try{
    target=await bounded(findSiteTab(windowId,s,chatId,false),5000,tr("Не удалось открыть вкладку сайта. Повтори F8.","Could not open the website tab. Press F8 again."));
    if((await readActive())?.id!==chatId||interrupted)throw new Error(tr("Активная вкладка изменилась. Снимок отменён.","Active tab changed. Capture cancelled."));
    activationRequested=true;
    await bounded(chrome.tabs.update(target.id,{active:true}),3000,tr("Браузер не смог переключиться на сайт. Повтори F8.","Browser could not switch to the site. Press F8 again."));
    if(interrupted)throw new Error(tr("Активная вкладка изменилась. Снимок отменён.","Active tab changed. Capture cancelled."));
    let loadedUrl="";
    const deadline=Date.now()+5000;
    for(let i=0;i<25&&Date.now()<deadline;i++){
      await checkActive();
      const candidate=viewportAddress(await readTarget(),url);
      if(candidate){
        // Let the newly active viewport paint. An already committed page need
        // not finish downloading scripts, mail images, analytics, or ads.
        await pause(300);
        await checkActive();
        if(viewportAddress(await readTarget(),url)===candidate){loadedUrl=candidate;break}
      }else await pause(150);
    }
    if(!loadedUrl)throw new Error(tr("Адрес страницы ещё меняется. Повтори F8 после перехода.","Page is still navigating. Press F8 when it settles."));
    const verify=async()=>{
      const [current,active]=await Promise.all([readTarget(),readActive()]);
      if(interrupted||loadingChanged||active?.id!==target.id||viewportAddress(current,url)!==loadedUrl)throw new Error(tr("Вкладка или адрес изменились. Снимок отменён.","Tab or URL changed. Capture cancelled."));
    };
    capturing=true;await verify();
    const data=await bounded(chrome.tabs.captureVisibleTab(windowId,{format:"png"}),5000,tr("Браузер не вернул снимок за 5 секунд. Повтори F8.","Browser did not return a screenshot in five seconds. Press F8 again."));
    await verify();
    const latest=await bounded(config(),2000,tr("Не удалось проверить настройки. Повтори F8.","Could not verify settings. Press F8 again."));
    if(latest.source!=="site"||latest.siteUrl!==s.siteUrl||latest.siteRevision!==s.siteRevision)throw new Error(tr("Источник изображения изменился. Снимок отменён.","Image source changed. Capture cancelled."));
    const origin=await bounded(chrome.tabs.get(chatId),2000,tr("Не удалось проверить вкладку ChatGPT.","Could not verify the ChatGPT tab."));
    if(origin.url!==chatTab.url||origin.pendingUrl)throw new Error(tr("Вкладка ChatGPT изменилась. Снимок отменён.","ChatGPT tab changed. Capture cancelled."));
    if(!data?.startsWith("data:image/png;base64,"))throw new Error(tr("Браузер не вернул изображение сайта.","Browser did not return a website image."));
    return {ok:true,data,source:"site"};
  }finally{
    chrome.tabs.onActivated.removeListener(changed);chrome.tabs.onUpdated.removeListener(navigation);
    // Return only if the target is still active; never override a manual tab switch.
    try{
      if(target&&activationRequested&&!interrupted&&(await readActive())?.id===target.id&&!interrupted)
        await bounded(chrome.tabs.update(chatId,{active:true}),3000,tr("Не удалось вернуться в ChatGPT.","Could not return to ChatGPT."));
    }catch{throw new Error(tr("Не удалось автоматически вернуться в ChatGPT. Переключись обратно и повтори F8.","Could not return to ChatGPT automatically. Switch back and press F8 again."))}
    finally{siteCaptureBusy=false}
  }
}
async function report(text){await chrome.storage.session.set({speechStatus:{text:String(text).slice(0,240),time:Date.now()}}).catch(()=>{})}
async function getVoices(){
  const voices=await chrome.tts.getVoices();
  const native=voices.filter(v=>v.lang?.toLowerCase().startsWith("ru")||(fsiEnglish&&v.lang?.toLowerCase().startsWith("en"))||/русск|russian/i.test(v.voiceName||""))
    .map(v=>({id:JSON.stringify([v.voiceName,v.lang||"",v.extensionId||""]),name:v.voiceName,lang:v.lang,extensionId:v.extensionId,remote:!!v.remote}))
    .sort((a,b)=>Number(b.remote)-Number(a.remote));
  // Some browser-provided voices are exposed only through Web Speech.
  const web=(await media("speech-voices",{},true).catch(()=>({voices:[]}))).voices||[];
  return [...native,...web.filter(v=>!native.some(n=>n.name===v.name&&n.lang===v.lang))].sort((a,b)=>Number(b.remote)-Number(a.remote));
}
function stopTts(tabId=null,token=null){
  if(!ttsJob||(tabId!==null&&ttsJob.tabId!==tabId)||(token&&ttsJob.token!==token))return;
  const old=ttsJob;ttsJob=null;old.finish?.({ok:false,cancelled:true});chrome.tts.stop();
}
async function stopPlayback(tabId=null,token=null){
  stopTts(tabId,token);return media("speech-stop",{tabId,token});
}
async function browserSpeak(text,s,tabId,token){
  const voices=await getVoices();
  const current=()=>tabId===null||speechRequests.get(tabId)===token;
  if(!current())return {ok:false,cancelled:true};
  let voice=voices.find(v=>v.id===s.browserVoice||v.name===s.browserVoice);
  if(!voice&&s.browserVoice&&/google|гугл/i.test(s.browserVoice))voice=voices.find(v=>/google|гугл/i.test(v.name));
  if(!voice&&!s.browserVoice){const preferred=voices.filter(v=>v.lang?.toLowerCase().startsWith(fsiEnglish?"en":"ru"));voice=preferred.find(v=>/google|гугл/i.test(v.name))||preferred.find(v=>v.remote)||preferred[0];}
  if(!voice)return {ok:false,error:tr("Выбранный русский голос не обнаружен. Открой настройки и выбери доступный голос снова.","Selected voice not found. Open settings and choose an available voice again."),fallback:s.fallback};
  await stopPlayback();
  if(!current())return {ok:false,cancelled:true};
  if(voice.web)return {...await media("speech-start-web",{text,voice:voice.id.slice(4),speed:s.speed,tabId,token},true),fallback:s.fallback};
  const j={tabId,token,finish:null};ttsJob=j;
  const parts=text.match(/.{1,1400}(?:\s|$)|.{1,1400}/gs)||[text];
  let index=0,started=false;
  return new Promise(resolve=>{
    let timer;
    const finish=r=>{clearTimeout(timer);j.finish=null;resolve({...r,fallback:s.fallback})};
    j.finish=finish;
    const error=message=>{
      if(ttsJob!==j)return;
      ttsJob=null;chrome.tts.stop();void report(message);
      if(!started)finish({ok:false,error:message});
      else if(Number.isInteger(tabId))chrome.tabs.sendMessage(tabId,{target:"chat",type:"speech-error",error:message,token,fallback:s.fallback}).catch(()=>{});
    };
    const next=()=>{
      if(ttsJob!==j)return;
      if(index===parts.length){ttsJob=null;void report(tr("Чтение завершено: ","Reading completed: ")+voice.name);if(!started)finish({ok:true,mode:"tts",voice:voice.name});return}
      const options={voiceName:voice.name,lang:voice.lang||"ru-RU",rate:s.speed,enqueue:false,onEvent:e=>{
        if(ttsJob!==j)return;
        if(e.type==="start"||e.type==="word"||e.type==="sentence"){
          if(!started){started=true;void report(tr("Читает ","Reading with ")+voice.name);finish({ok:true,mode:"tts",voice:voice.name})}
        }
        if(e.type==="end"){if(!started){started=true;finish({ok:true,mode:"tts",voice:voice.name})}next()}
        if(e.type==="error")error(tr("Ошибка голоса ","Voice error: ")+voice.name+": "+(e.errorMessage||tr("синтез недоступен.","Speech synthesis unavailable.")))
        if(["interrupted","cancelled"].includes(e.type))error(tr("Чтение прервано голосовым движком.","Reading was interrupted by the speech engine."));
      }};
      if(voice.extensionId)options.extensionId=voice.extensionId;
      chrome.tts.speak(parts[index++],options).catch(e=>error(tr("Ошибка голоса ","Voice error: ")+voice.name+": "+e.message));
    };
    timer=setTimeout(async()=>{
      if(ttsJob!==j||started)return;
      if(await chrome.tts.isSpeaking().catch(()=>false)){started=true;void report(tr("Читает ","Reading with ")+voice.name);finish({ok:true,mode:"tts",voice:voice.name})}
      else error(tr("Голос ","Voice ")+voice.name+tr(" не начал воспроизведение."," did not start playing."));
    },9000);
    next();
  });
}
chrome.commands.onCommand.addListener(async(command,tab)=>{if(tab?.id!=null)try{await chrome.tabs.sendMessage(tab.id,{target:"chat",type:command})}catch{}});
chrome.tabs.onRemoved.addListener(tabId=>{speechRequests.delete(tabId);void stopPlayback(tabId).catch(()=>{})});
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
  if(m?.target!=="background"||sender.id!==chrome.runtime.id)return;
  const ui=[root+"popup.html",root+"camera.html"].includes(sender.url);
  const chat=sender.url?.startsWith("https://chatgpt.com/")&&sender.tab?.id!=null&&sender.frameId===0;
  const hidden=sender.url===offscreenUrl;
  if(!ui&&!chat&&!hidden)return;
  (async()=>{
    if(hidden){
      if(m.type==="camera-state"){await badge(!!m.on);return {ok:true}}
      if(m.type==="speech-error"&&Number.isInteger(m.tabId)){
        await report(m.error);
        try{await chrome.tabs.sendMessage(m.tabId,{target:"chat",type:"speech-error",error:m.error,token:m.token,fallback:(await config()).fallback})}catch{}
        return {ok:true};
      }return {ok:false};
    }
    if(m.type==="speech-stop"){
      if(chat&&(!m.token||speechRequests.get(sender.tab.id)===m.token))speechRequests.delete(sender.tab.id);
      if(ui)speechRequests.clear();
      return stopPlayback(chat?sender.tab.id:null,chat?m.token:null);
    }
    if(chat){
      if(m.type==="speech-status"){await report(m.text);return {ok:true}}
      if(m.type==="capture"){
        const s=await config();
        if(s.source==="site")return captureSite(s,sender.tab);
        const r=await media("capture");return r.data?{...r,source:"camera"}:{ok:false,error:r.error||tr("Камера выключена. Включи её через значок расширения.","Camera is off. Enable it from the extension icon.")}
      }
      if(m.type==="speak-answer"||m.type==="speak-notice"){
        const notice=m.type==="speak-notice",tabId=sender.tab.id;
        speechRequests.set(tabId,m.token);
        const s=await config();
        if(speechRequests.get(tabId)!==m.token)return {ok:false,cancelled:true};
        if(!notice&&m.automatic&&!s.autoRead)return {ok:true,mode:"disabled"};
        if(s.provider==="chatgpt"){
          if(!notice)return {ok:true,mode:"native"};
          if(!s.browserVoice)return {ok:true,mode:"disabled"};
          s.provider="browser";
        }
        if(s.provider==="yandex"&&!s.apiKey)return {ok:false,error:tr("Не задан API-ключ Яндекса.","Yandex API key is missing."),fallback:s.fallback};
        if(s.provider==="azure"&&(!s.azureKey||!s.azureRegion))return {ok:false,error:tr("Не заданы ключ и регион Microsoft Speech.","Microsoft Speech key and region are missing."),fallback:s.fallback};
        const value=typeof m.text==="string"?m.text.trim():"";
        if(!value)return {ok:false,error:tr("Текст ответа не найден.","Answer text was not found."),fallback:s.fallback};
        if(s.provider==="browser")return browserSpeak(value.slice(0,60000),s,tabId,m.token);
        stopTts();
        return {...await media("speech-start",{...speechConfig(s),text:value.slice(0,60000),tabId:sender.tab.id,token:m.token},true),fallback:s.fallback};
      }return {ok:false};
    }
    switch(m.type){
      case "get-settings":return {ok:true,settings:await config()};
      case "get-source":{const s=await config();return {ok:true,source:s.source,siteUrl:s.siteUrl,sitePermission:await sitePermission()}}
      case "save-source":{
        if(!["camera","site"].includes(m.source))return {ok:false,error:tr("Неизвестный источник изображения.","Unknown image source.")};
        const patch={source:m.source};
        if(m.source==="site"&&typeof m.siteUrl==="string"&&m.siteUrl.trim()){
          patch.siteUrl=siteAddress(m.siteUrl);patch.siteRevision=Date.now()+"-"+Math.random();
        }
        let choice=null;
        if(patch.siteUrl&&await sitePermission()){
          const windowId=sender.tab?.windowId??(await chrome.windows.getLastFocused()).id;
          choice=chooseSiteTab(await chrome.tabs.query({windowId}),patch.siteUrl,null,true);
        }
        if(m.source==="site"){await media("camera-stop");await badge(false)}
        const s=await save(patch);
        if(choice?.tab)await rememberSite(s,choice.tab);
        return {ok:true,source:s.source,siteUrl:s.siteUrl,siteRevision:s.siteRevision,bindingStatus:choice?.status||(patch.siteUrl?"permission":"unchanged")};
      }
      case "bind-saved-site":{
        const s=await config();
        if(s.source!=="site"||!s.siteUrl||s.siteRevision!==m.siteRevision)throw new Error(tr("Настройки источника изменились. Сохрани ссылку заново.","Source settings changed. Save the URL again."));
        const windowId=sender.tab?.windowId??(await chrome.windows.getLastFocused()).id;
        return {ok:true,bindingStatus:await bindSavedSite(s,windowId,true)};
      }
      case "open-site":{
        const s=await config();
        if(s.source!=="site"||!s.siteUrl)throw new Error(tr("Сначала сохрани ссылку.","Save a URL first."));
        if(!await sitePermission())throw new Error(tr("Разреши доступ к сайтам.","Allow website access."));
        const windowId=sender.tab?.windowId??(await chrome.windows.getLastFocused()).id;
        await findSiteTab(windowId,s,sender.tab?.id,true);return {ok:true};
      }
      case "use-current-site":{
        if(sender.url!==root+"popup.html")throw new Error(tr("Открой мини-окно расширения на нужной вкладке сайта.","Open the extension popup on the desired website tab."));
        if(!await sitePermission())throw new Error(tr("Разреши доступ к сайтам.","Allow website access."));
        const windowId=(await chrome.windows.getLastFocused()).id;
        const tab=await activeTab(windowId);
        if(!tab||!tab.url||(tab.pendingUrl&&!exactSite(tab,siteAddress(tab.pendingUrl))))throw new Error(tr("Дождись перехода на нужный сайт.","Wait for website navigation to finish."));
        const url=siteAddress(tab.url);
        if(new URL(url).hostname==="chatgpt.com")throw new Error(tr("Переключись с ChatGPT на нужную вкладку сайта.","Switch from ChatGPT to the desired website tab."));
        await media("camera-stop");await badge(false);
        const s=await save({source:"site",siteUrl:url,siteRevision:Date.now()+"-"+Math.random()});
        await rememberSite(s,tab);
        return {ok:true,source:s.source,siteUrl:s.siteUrl};
      }
      case "get-voices":return {ok:true,voices:await getVoices()};
      case "get-speech-status":return {ok:true,provider:(await config()).provider,status:(await chrome.storage.session.get("speechStatus")).speechStatus||null};
      case "save-settings":{
        const p=m.settings||{},patch={};
        if(["chatgpt","yandex","browser","azure"].includes(p.provider))patch.provider=p.provider;
        if(["filipp","ermil","zahar","jane","omazh"].includes(p.voice))patch.voice=p.voice;
        if(Number.isFinite(p.speed))patch.speed=Math.max(.7,Math.min(1.6,p.speed));
        if(typeof p.autoRead==="boolean")patch.autoRead=p.autoRead;
        if(typeof p.fallback==="boolean")patch.fallback=p.fallback;
        if(typeof p.apiKey==="string"&&p.apiKey.length<=512)patch.apiKey=p.apiKey.trim();
        if(typeof p.browserVoice==="string"&&p.browserVoice.length<=512)patch.browserVoice=p.browserVoice;
        if(["ru-RU-DmitryNeural","ru-RU-SvetlanaNeural"].includes(p.azureVoice))patch.azureVoice=p.azureVoice;
        if(typeof p.azureRegion==="string"&&(/^[a-z0-9]{2,30}$/.test(p.azureRegion)||!p.azureRegion))patch.azureRegion=p.azureRegion;
        if(typeof p.azureKey==="string"&&p.azureKey.length<=512)patch.azureKey=p.azureKey.trim();
        return {ok:true,settings:await save(patch)};
      }
      case "open-settings":return openSettings();
      case "status":return media("status");
      case "preview":return media("preview");
      case "capture":return media("capture");
      case "camera-start":{
        const s=await config(),deviceId=typeof m.deviceId==="string"?m.deviceId:s.deviceId;
        if(s.source!=="camera")return {ok:false,error:tr("Выбери режим «Камера».","Choose Camera mode.")};
        const r=await media("camera-start",{deviceId},true);
        if(r.ok){await save({deviceId:r.deviceId||deviceId});await badge(true)}return r;
      }
      case "camera-stop":{const r=await media("camera-stop");await badge(false);return r}
      case "test-speech":{
        const s=await config();
        if(s.provider==="browser")return browserSpeak(tr("Привет! Это проверка русского голоса. Нажми F8, чтобы отправить снимок в ChatGPT.","Hello! This is a voice test. Press F8 to send an image to ChatGPT."),s,null,"test");
        if(s.provider==="yandex"&&!s.apiKey)return {ok:false,error:tr("Сначала сохрани API-ключ SpeechKit.","Save the SpeechKit API key first.")};
        if(s.provider==="azure"&&(!s.azureKey||!s.azureRegion))return {ok:false,error:tr("Сначала сохрани ключ и регион Microsoft Speech.","Save Microsoft Speech key and region first.")};
        if(!["yandex","azure"].includes(s.provider))return {ok:false,error:tr("Выбери облачный голос.","Choose a cloud voice.")};
        return media("speech-start",{...speechConfig(s),text:"Привет! Это проверка русского голоса. Нажми F8, чтобы отправить снимок в ChatGPT.",tabId:null,token:"test"},true);
      }
      default:return {ok:false,error:tr("Неизвестная команда.","Unknown command.")};
    }
  })().then(reply).catch(e=>reply({ok:false,error:e.message||tr("Ошибка расширения.","Extension error.")}));return true;
});
function speechConfig(s){return {provider:s.provider,key:s.provider==="azure"?s.azureKey:s.apiKey,voice:s.provider==="azure"?s.azureVoice:s.voice,region:s.azureRegion,speed:s.speed}}
