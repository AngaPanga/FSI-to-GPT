"use strict";
const fsiEnglish = !!chrome.i18n?.getUILanguage && !chrome.i18n.getUILanguage().toLowerCase().startsWith("ru");
const tr = (ru, en) => fsiEnglish ? en : ru;
if (fsiEnglish) {
  const uiLabels = {"FSI to GPT — настройки":"FSI to GPT — Settings","Источник изображения":"Image source","Камера":"Camera","Сайт":"Website","Проверка…":"Checking…","Включи камеру для предпросмотра":"Enable the camera to preview","Устройство":"Device","Камера по умолчанию":"Default camera","Включить камеру":"Turn camera on","Скопировать кадр":"Copy frame","Скачать кадр":"Download frame","При первом запуске разреши доступ к камере. После включения можешь закрыть эту вкладку: камера останется включённой. Отключай её через значок расширения.":"Allow camera access on first use. Once enabled, you can close these settings and the camera will stay on. Turn it off using the extension icon.","Снимок сайта":"Website screenshot","Ссылка на сайт":"Website URL","Сохранить ссылку":"Save URL","Открыть сайт":"Open website","Открой сайт, при необходимости перейди на другую страницу или прокрути её и вернись в ChatGPT. По F8 расширение снимет текущую видимую область уже выбранной вкладки и вернётся в чат.":"Open the website, navigate or scroll to the desired area, and return to ChatGPT. F8 captures the visible area of the selected tab and returns to the chat.","Чтобы выбрать уже открытую вкладку, открой на ней мини-окно FSI to GPT и нажми «Использовать текущую вкладку».":"To select an open tab, open the FSI to GPT popup on it and click “Use current tab”.","При первом сохранении браузер запросит разрешение на чтение сайтов. Снимки передаются в чат только по твоей команде. При смене источника на сайт камера выключается.":"The first time you save a URL, the browser requests website access. Images are sent to ChatGPT only on your command. Switching to website mode turns the camera off.","Озвучивание":"Read aloud","Синтез речи":"Speech engine","Встроенный голос ChatGPT":"ChatGPT built-in voice","Голоса браузера / Edge":"Browser / Edge voices","Автоматически читать ответ на снимок":"Automatically read the answer to an image","При ошибке читать голосом ChatGPT":"Use ChatGPT voice if synthesis fails","Доступные русские голоса":"Available voices","Не найдено":"None found","Голоса, доступные расширению через речевой движок браузера. Сетевые голоса помечены Online. Для них текст отправляется провайдеру.":"Voices exposed by the browser's speech engine. Online voices send text to their provider for synthesis.","Скорость речи":"Speech rate","Обычная":"Normal","Русский голос":"Russian voice","Филипп — мужской":"Filipp — male","Ермил — мужской":"Ermil — male","Захар — мужской":"Zahar — male","Джейн — женский":"Jane — female","Омаж — женский":"Omazh — female","API-ключ сервисного аккаунта":"Service account API key","Ключ сохраняется локально. Текст ответа отправляется в Yandex Cloud для синтеза, но кадры камеры туда не передаются. Услуга может быть платной.":"The key is stored locally. Answer text is sent to Yandex Cloud for synthesis; images are not. The provider may charge for usage.","Как получить ключ":"How to get a key","В":"In","создай сервисный аккаунт с ролью для синтеза речи и API-ключом с соответствующей областью доступа. Настрой биллинг.":"create a service account with a text-to-speech role and an API key with the appropriate scope. Configure billing.","Документация SpeechKit":"SpeechKit documentation","Нейросетевой голос":"Neural voice (Russian)","Дмитрий — мужской":"Dmitry — male","Светлана — женский":"Svetlana — female","Регион Speech":"Speech region","Ключ Microsoft Speech":"Microsoft Speech key","Официальный облачный API Microsoft. Нужен ключ и регион ресурса Speech из":"Official Microsoft cloud API. A Speech resource key and region are required from",". Текст передаётся Microsoft; синтез может быть платным.":". Text is sent to Microsoft; synthesis may incur charges.","Сохранить":"Save","Проверить голос":"Test voice","Остановить":"Stop","Последнее событие озвучивания":"Latest speech event","Пока нет событий.":"No events yet.","Сделать и отправить снимок":"Capture and send image","Прочитать последний ответ":"Read latest answer","Остановить озвучивание":"Stop reading","Предварительный просмотр камеры":"Camera preview","Вставь ключ SpeechKit":"Enter SpeechKit key","Например, westeurope":"For example, westeurope","Ключ ресурса Speech":"Speech resource key","Горячие клавиши в ChatGPT":"Shortcuts in ChatGPT","Проверка камеры…":"Checking camera…","Камера выключена":"Camera off","Использовать текущую вкладку":"Use current tab","F8 в чате — снимок видимой области сайта.":"Press F8 in the chat to capture the website viewport.","Открыть полную панель":"Open settings","Озвучивание: ожидание.":"Speech: idle.","F8 — снимок":"F8 — capture","F7 — голос":"F7 — read","F9 — стоп":"F9 — stop","USB-камера":"USB camera","Изображение с камеры":"Camera image","Настройки сайта":"Website settings"};
  const localize = value => {
    const key = value.trim();
    return Object.hasOwn(uiLabels, key) ? value.replace(key, uiLabels[key]) : value;
  };
  document.documentElement.lang = "en";
  const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.parentElement?.tagName !== "SCRIPT") node.nodeValue = localize(node.nodeValue);
  }
  for (const el of document.querySelectorAll("[aria-label], [alt], [placeholder]"))
    for (const attr of ["aria-label", "alt", "placeholder"])
      if (el.hasAttribute(attr)) el.setAttribute(attr, localize(el.getAttribute(attr)));
}

const $=id=>document.getElementById(id);
const full=!!$("provider");
const request=(type,data={})=>chrome.runtime.sendMessage({target:"background",type,...data}).catch(e=>({ok:false,error:e.message}));
let on=false,busy=false,polling=false;
let source="camera",siteUrl="",sourceBusy=false,siteAllowed=false,sourceReady=false;
let lastSpeechStatus="";
function renderSource(){
  $("source").value=source;
  $("cameraPanel").hidden=source!=="camera";
  $("sitePanel").hidden=source!=="site";
  $("source").disabled=sourceBusy||!sourceReady;
  $("saveSite").disabled=sourceBusy;
  $("openSite").disabled=sourceBusy||!siteUrl||!siteAllowed||$("siteUrl").value.trim()!==siteUrl;
  if($("useCurrent"))$("useCurrent").disabled=sourceBusy;
}
async function loadSource(){
  const result=await request("get-source");
  if(!result.ok){$("siteMessage").textContent=result.error||tr("Не удалось загрузить источник.","Could not load source.");return}
  source=result.source;siteUrl=result.siteUrl||"";siteAllowed=!!result.sitePermission;sourceReady=true;
  $("siteUrl").value=siteUrl;renderSource();
}
$("source").onchange=async()=>{
  const next=$("source").value;
  sourceBusy=true;renderSource();
  const r=await request("save-source",{source:next});
  if(r.ok){source=r.source;siteUrl=r.siteUrl||"";$("siteUrl").value=siteUrl;$("siteMessage").textContent=""}
  else{cameraError(r.error);$("siteMessage").textContent=r.error||tr("Не удалось выбрать источник.","Could not select source.")}
  sourceBusy=false;renderSource();void poll();
};
$("siteUrl").oninput=()=>renderSource();
$("saveSite").onclick=async()=>{
  const value=$("siteUrl").value.trim();
  if(!value){$("siteMessage").textContent=tr("Введи ссылку на сайт.","Enter a website URL.");return}
  try{
    const url=new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(value)?value:"https://"+value);
    if(!["https:","http:"].includes(url.protocol)||!url.hostname||url.username||url.password)throw Error();
  }catch{$("siteMessage").textContent=tr("Укажи корректную ссылку HTTP или HTTPS.","Enter a valid HTTP or HTTPS URL.");return}
  sourceBusy=true;renderSource();
  // Request optional capture permission directly from the user's click.
  const saved=request("save-source",{source:"site",siteUrl:value});
  const permission=chrome.permissions.request({origins:["<all_urls>"]}).catch(()=>false);
  try{
    const [r,granted]=await Promise.all([saved,permission]);
    siteAllowed=granted;
    if(!r.ok)throw new Error(r.error||tr("Не удалось сохранить ссылку.","Could not save URL."));
    source=r.source;siteUrl=r.siteUrl;$("siteUrl").value=siteUrl;
    let binding=r.bindingStatus;
    if(granted&&binding==="permission"){
      const b=await request("bind-saved-site",{siteRevision:r.siteRevision});
      if(!b.ok)throw new Error(b.error||tr("Не удалось закрепить вкладку.","Could not select tab."));
      binding=b.bindingStatus;
    }
    $("siteMessage").textContent=!granted?tr("Ссылка сохранена, но доступ к сайтам не разрешён.","URL saved, but website access was not granted."):binding==="bound"?tr("Ссылка сохранена. Вкладка закреплена. Можно менять страницы и нажимать F8.","URL saved. Tab selected. You can navigate and press F8."):binding==="ambiguous"?tr("Открыто несколько вкладок сайта. На нужной вкладке нажми «Использовать текущую вкладку».","Multiple tabs are open. Click “Use current tab” on the desired one."):tr("Ссылка сохранена. Сайт откроется по F8.","URL saved. F8 will open the site.");
  }catch(e){$("siteMessage").textContent=e.message}
  finally{sourceBusy=false;renderSource()}
};
$("siteUrl").addEventListener("keydown",event=>{if(event.key==="Enter"&&!sourceBusy){event.preventDefault();$("saveSite").click()}});
$("openSite").onclick=async()=>{
  const r=await request("open-site");
  if(!r.ok)$("siteMessage").textContent=r.error||tr("Не удалось открыть сайт.","Could not open the site.");
};
if($("useCurrent"))$("useCurrent").onclick=async()=>{
  sourceBusy=true;renderSource();
  try{
    if(!siteAllowed){
      siteAllowed=await chrome.permissions.request({origins:["<all_urls>"]}).catch(()=>false);
      if(!siteAllowed)throw new Error(tr("Доступ к сайтам не разрешён.","Website access not granted."));
      $("siteMessage").textContent=tr("Разрешение получено. Нажми «Использовать текущую вкладку» ещё раз.","Permission granted. Click “Use current tab” again.");
      return;
    }
    const r=await request("use-current-site");
    if(!r.ok)throw new Error(r.error||tr("Не удалось выбрать вкладку.","Could not select tab."));
    source=r.source;siteUrl=r.siteUrl;$("siteUrl").value=siteUrl;
    $("siteMessage").textContent=tr("Текущая вкладка выбрана. Вернись в ChatGPT и нажми F8.","Current tab selected. Return to ChatGPT and press F8.");
  }catch(e){$("siteMessage").textContent=e.message}
  finally{sourceBusy=false;renderSource()}
};
chrome.storage.onChanged.addListener((changes,area)=>{
  if(area!=="local"||!changes.settings||sourceBusy)return;
  // Settings may change in a second extension window. Preserve a link while it is being edited.
  const s=changes.settings.newValue||{},old=changes.settings.oldValue||{};
  if(s.source!==old.source||s.siteUrl!==old.siteUrl)void loadSource();
});
function cameraError(value){$("cameraError").textContent=value||""}
function setState(s){
  on=!!s.on;$("state").dataset.on=String(on);
  $("stateText").textContent=on?tr("Камера включена","Camera on"):tr("Камера выключена","Camera off");
  $("toggle").setAttribute("aria-checked",String(on));
  $("toggleText").textContent=on?tr("Выключить камеру","Turn camera off"):tr("Включить камеру","Turn camera on");
  $("toggle").disabled=busy;
  $("resolution").textContent=on&&s.width?s.width+" × "+s.height+tr(" пикселей"," pixels"):"";
  if(!on){$("preview").hidden=true;$("preview").removeAttribute("src");$("empty").hidden=false}
  if(full){$("copy").disabled=!on;$("download").disabled=!on}
}
async function poll(){
  if(polling||busy||document.hidden)return;polling=true;
  try{
    const [s,voice]=await Promise.all([source==="camera"?request("status"):Promise.resolve({on:false}),request("get-speech-status")]);
    if(busy)return;
    setState(s);
    if(voice.status?.text&&lastSpeechStatus!==voice.status.text){lastSpeechStatus=voice.status.text;$("lastSpeech").textContent=lastSpeechStatus}
    if(source==="camera"&&s.on){const f=await request("preview");if(f.data&&!busy&&on&&source==="camera"){$("preview").src=f.data;$("preview").hidden=false;$("empty").hidden=true}}
  }finally{polling=false}
}
async function listDevices(selected){
  if(!full)return;
  try{
    const list=(await navigator.mediaDevices.enumerateDevices()).filter(x=>x.kind==="videoinput"&&x.deviceId);
    const select=$("devices");select.replaceChildren(new Option(tr("Камера по умолчанию","Default camera"),""),...list.map((x,i)=>new Option(x.label||tr("Камера ","Camera ")+(i+1),x.deviceId)));
    if(list.some(x=>x.deviceId===selected))select.value=selected;
  }catch{}
}
async function grant(deviceId){
  // Only the visible settings page requests permission. Release immediately before starting the background stream.
  const c={width:{ideal:3840},height:{ideal:2160}};
  if(deviceId)c.deviceId={exact:deviceId};
  const temp=await navigator.mediaDevices.getUserMedia({video:c,audio:false});
  const actual=temp.getVideoTracks()[0]?.getSettings().deviceId;
  temp.getTracks().forEach(x=>x.stop());
  return actual||deviceId;
}
async function toggle(forceStart=false){
  if(busy||source!=="camera")return;busy=true;$("toggle").disabled=true;cameraError("");
  try{
    let r;
    if(on&&!forceStart)r=await request("camera-stop");
    else{
      let deviceId=full?$("devices").value:undefined;
      if(full){
        const permission=await navigator.permissions.query({name:"camera"}).catch(()=>null);
        if(permission?.state!=="granted"&&!on)deviceId=await grant(deviceId);
      }
      r=await request("camera-start",{...(deviceId!==undefined?{deviceId}:{})});
      if(r.permissionRequired){
        if(!full){cameraError(tr("Разреши доступ к камере в открывшейся панели.","Allow camera access in settings."));await request("open-settings");return}
        deviceId=await grant(deviceId);r=await request("camera-start",{deviceId});
      }
    }
    if(!r.ok)throw new Error(r.error||tr("Не удалось изменить состояние камеры.","Could not change camera state."));
    setState(r);if(full)await listDevices(r.deviceId);
  }catch(e){cameraError(e.message)}
  finally{busy=false;$("toggle").disabled=false;await poll()}
}
$("toggle").addEventListener("click",()=>toggle());
if(!full)$("open").onclick=()=>request("open-settings");
else{
  $("devices").onchange=()=>{if(on)void toggle(true)};
  async function getFrame(){
    const r=await request("capture");if(!r.ok||!r.data)throw new Error(r.error||tr("Камера выключена.","Camera is off."));
    return r.data;
  }
  $("copy").onclick=async()=>{
    try{
      const png=getFrame().then(async data=>{
        const image=new Image();image.src=data;await image.decode();
        const canvas=document.createElement("canvas");canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;canvas.getContext("2d").drawImage(image,0,0);
        return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error(tr("Пустой кадр.","Empty frame."))),"image/png"));
      });
      await navigator.clipboard.write([new ClipboardItem({"image/png":png})]);$("cameraMessage").textContent=tr("Кадр скопирован. Вставь его в ChatGPT.","Frame copied. Paste it into ChatGPT.");
    }catch(e){cameraError(tr("Копирование: ","Copying: ")+e.message)}
  };
  $("download").onclick=async()=>{try{const data=await getFrame(),a=document.createElement("a");a.href=data;a.download="bios-frame.jpg";a.click();$("cameraMessage").textContent=tr("Кадр скачан.","Frame downloaded.")}catch(e){cameraError(e.message)}};
  let chosenBrowserVoice="";
  async function loadVoices(){
    const response=await request("get-voices"),list=response.voices||[];
    const select=$("browserVoice");const selected=select.value||chosenBrowserVoice;
    select.replaceChildren(new Option(list.length?tr("Выбрать голос","Choose a voice"):tr("Нет доступных русских голосов","No available voices"),""),...list.map(v=>new Option(v.name+(v.remote?" — Online":""),v.id)));
    const match=list.find(v=>v.id===selected||v.name===selected)||(selected&&/google|гугл/i.test(selected)?list.find(v=>/google|гугл/i.test(v.name)):null);
    if(match)select.value=match.id;
    else if(!selected&&list.length){const preferred=list.filter(v=>v.lang?.toLowerCase().startsWith(fsiEnglish?"en":"ru"));select.value=(preferred.find(v=>/google|гугл/i.test(v.name))||preferred[0]||list[0]).id;}
    if(select.value)chosenBrowserVoice=select.value;
  }
  chrome.tts?.onVoicesChanged?.addListener(loadVoices);
  $("browserVoice").onchange=()=>{chosenBrowserVoice=$("browserVoice").value};
  const yandex=()=>{
    const provider=$("provider").value,custom=provider!=="chatgpt";
    $("yandexFields").hidden=provider!=="yandex";$("azureFields").hidden=provider!=="azure";
    $("browserFields").hidden=provider!=="browser";$("speedField").hidden=!custom;
    $("test").hidden=!custom;$("stopVoice").hidden=!custom;
    if(provider==="browser")loadVoices();
  };
  $("provider").onchange=yandex;
  async function save(){
    const settings={provider:$("provider").value,autoRead:$("autoRead").checked,fallback:$("fallback").checked,voice:$("voice").value,speed:Number($("speed").value),apiKey:$("apiKey").value,browserVoice:$("browserVoice").value||chosenBrowserVoice,azureVoice:$("azureVoice").value,azureRegion:$("azureRegion").value.trim().toLowerCase(),azureKey:$("azureKey").value};
    if(settings.provider==="azure"&&settings.azureRegion&&!/^[a-z0-9]{2,30}$/.test(settings.azureRegion)){$("speechMessage").textContent=tr("Регион должен выглядеть как westeurope.","Use a region such as westeurope.");return false}
    const r=await request("save-settings",{settings});
    $("speechMessage").textContent=r.ok?tr("Настройки сохранены.","Settings saved."):r.error||tr("Не удалось сохранить.","Could not save settings.");
    return r.ok;
  }
  $("save").onclick=save;
  $("test").onclick=async()=>{
    if(!await save())return;$("test").disabled=true;$("speechMessage").textContent=tr("Запрашиваю тестовый голос…","Requesting voice test…");
    try{
      const r=await request("test-speech");$("speechMessage").textContent=r.ok?tr("Воспроизведение тестовой фразы","Playing the test phrase")+(r.voice?": "+r.voice:"."):r.error||tr("Ошибка синтеза.","Speech synthesis failed.");
    }finally{$("test").disabled=false}
  };
  $("stopVoice").onclick=async()=>{speechSynthesis.cancel();await request("speech-stop");$("speechMessage").textContent=tr("Озвучивание остановлено.","Reading stopped.")};
  (async()=>{const r=await request("get-settings"),s=r.settings;if(!s)return;
    $("provider").value=s.provider;$("autoRead").checked=s.autoRead;$("fallback").checked=!!s.fallback;$("voice").value=s.voice;$("speed").value=String(s.speed);$("apiKey").value=s.apiKey||"";chosenBrowserVoice=s.browserVoice||"";$("azureVoice").value=s.azureVoice;$("azureRegion").value=s.azureRegion||"";$("azureKey").value=s.azureKey||"";await loadVoices();yandex();await listDevices(s.deviceId)})();
}
loadSource().then(poll);setInterval(poll,full?430:750);document.addEventListener("visibilitychange",poll);
