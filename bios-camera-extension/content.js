"use strict";
const fsiEnglish = !!chrome.i18n?.getUILanguage && !chrome.i18n.getUILanguage().toLowerCase().startsWith("ru");
const tr = (ru, en) => fsiEnglish ? en : ru;
(()=>{
  if(window.top!==window.self)return;
  const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  let sending=false, reading=false, speechEpoch=0, waitEpoch=0, sentAt=0, lastNativeButton=null, answerEpoch=0, activeToken=null, noticeToken=null;
  const visible=el=>!!el&&el.getClientRects().length>0&&getComputedStyle(el).visibility!=="hidden";
  const firstVisible=selector=>Array.from(document.querySelectorAll(selector)).find(visible)||null;
  function findComposer(){
    const direct=firstVisible("#prompt-textarea, [contenteditable='true'][data-testid='prompt-textarea'], textarea[data-testid='prompt-textarea'], [contenteditable='true'][aria-label='Работайте с ChatGPT'], textarea[aria-label='Работайте с ChatGPT']");
    if(direct)return direct;
    const candidate=Array.from(document.querySelectorAll("main [contenteditable='true'][role='textbox'], main .ProseMirror[contenteditable='true'], main textarea, #thread-bottom [contenteditable='true']")).filter(visible);
    return candidate.find(el=>el===document.activeElement)|| (candidate.length===1?candidate[0]:null);
  }
  const findSend=()=>firstVisible("button[data-testid='send-button'], button#composer-submit-button[aria-label*='Send'], button#composer-submit-button[aria-label*='Отправ'], button[aria-label='Send prompt'], button[aria-label='Send message'], button[aria-label='Отправить сообщение'], button[aria-label='Отправить'], button[aria-label='Отправить запрос']");
  const findStop=()=>firstVisible("button[data-testid='stop-button'], button[aria-label='Stop generating'], button[aria-label='Stop streaming'], button[aria-label='Stop'], button[aria-label='Остановить'], button[aria-label='Остановить генерацию'], button[title='Остановить']");
  const isEnabled=button=>visible(button)&&!button.disabled&&button.getAttribute("aria-disabled")!=="true";
  const draft=el=>(el?.value??el?.innerText??el?.textContent??"").replace(/[\u200B\uFEFF]/g,"").trim();
  const scopeFor=el=>el?.closest("form")||el?.closest("[data-testid='composer']")||el?.closest("#thread-bottom")||el?.parentElement?.parentElement||null;
  function attachments(el){
    const scope=scopeFor(el);
    if(!scope)return [];
    return Array.from(scope.querySelectorAll("button[aria-label*='Remove file'], button[aria-label*='Remove attachment'], button[aria-label*='Удалить файл'], button[aria-label*='Удалить вложение'], button[title*='Удалить файл'], [data-testid*='attachment-preview'], [data-testid*='file-preview'], img[src^='blob:'], img[src^='data:image/'], [title='bios-frame.jpg'], [aria-label='bios-frame.jpg'], [title='site-frame.png'], [aria-label='site-frame.png']")).filter(visible);
  }
  const headingSelector="h1,h2,h3,h4,h5,h6,[role='heading'],[aria-label],.sr-only,[class*='screen-reader'],span";
  const label=el=>(el.getAttribute?.("aria-label")||el.textContent||"").replace(/[\u200B\uFEFF]/g,"").replace(/\s+/g," ").trim();
  const isAssistantHeading=el=>/^(?:ChatGPT (?:said|сказал)):?$/i.test(label(el));
  const isUserHeading=el=>/^(?:You said|Вы сказали):?$/i.test(label(el));
  const answerSelector=".markdown, [data-message-content], [data-testid='message-content'], [data-testid*='markdown'], [class*='markdown'], [class*='prose']";
  const readerSelector="button[aria-label^='Прочитать вслух'], button[title^='Прочитать вслух'], button[aria-label^='Read aloud' i], button[title^='Read aloud' i], button[data-testid='read-aloud-button'], button[data-testid='voice-play-turn-action-button']";
  function markers(root){
    const all=Array.from(root.querySelectorAll(headingSelector)).filter(n=>isAssistantHeading(n)||isUserHeading(n));
    return all.filter(n=>!all.some(p=>p!==n&&n.contains(p)));
  }
  function cleanText(node){
    if(!node)return "";
    if(!node.cloneNode)return (node.innerText||node.textContent||"").trim();
    const copy=node.cloneNode(true);
    for(const n of copy.querySelectorAll("button,[role='button'],[role='toolbar'],nav,svg,script,style,[hidden],[aria-hidden='true'],.sr-only,[class*='screen-reader'],#bios-camera-status,textarea,input"))n.remove();
    for(const n of markers(copy))n.remove();
    for(const n of copy.querySelectorAll("p,li,pre,blockquote,h1,h2,h3,h4,h5,h6,tr,br,section,div"))n.append("\n");
    return (copy.textContent||"").replace(/[\u200B\uFEFF]/g,"").replace(/[ \t]+/g," ").replace(/\n\s*\n/g,"\n").trim();
  }
  function rangeText(button){
    if(!button||!document.createRange||!button.compareDocumentPosition)return null;
    const preceding=markers(document).filter(n=>!n.contains(button)&&(n.compareDocumentPosition(button)&4));
    const marker=preceding.at(-1);
    if(!marker)return null;
    if(isUserHeading(marker))return "";
    try{
      const range=document.createRange();range.setStartAfter(marker);range.setEndBefore(button);
      const fragment=range.cloneContents();
      if(fragment.querySelector(readerSelector))return "";
      return cleanText(fragment);
    }catch{return ""}
  }
  function assistants(){
    const direct=Array.from(document.querySelectorAll('[data-message-author-role="assistant"], [data-turn="assistant"], [data-role="assistant"]'));
    if(direct.length)return direct;
    const headings=markers(document).filter(isAssistantHeading);
    return headings.map(h=>{
      let candidate=null;
      for(let el=h.parentElement,i=0;el&&i<10;el=el.parentElement,i++){
        if(el===document.body||el.tagName==="MAIN")break;
        const hs=markers(el);
        if(hs.filter(isAssistantHeading).length!==1||hs.some(isUserHeading))break;
        if(el.querySelector(".markdown, [data-message-content], [data-testid='message-content']"))return el;
        const value=(el.innerText||"").replace(/^(?:ChatGPT (?:said|сказал)):?\s*/i,"").trim();
        if(value)candidate=el;
      }
      return candidate;
    }).filter(Boolean);
  }
  const lastAssistant=()=>assistants().at(-1)||null;
  function messageText(el){
    if(!el)return "";
    const markdown=Array.from(el.querySelectorAll?.(answerSelector)||[]).filter(n=>visible(n));
    if(markdown.length){
      const separate=markdown.filter(n=>!markdown.some(p=>p!==n&&p.contains(n)));
      const joined=separate.map(cleanText).filter(Boolean).join("\n");
      if(joined)return joined;
    }
    return cleanText(el).trim()
      .replace(/^(?:ChatGPT (?:said|сказал):)\s*/i,"").trim();
  }
  function readButtons(){
    return Array.from(document.querySelectorAll(readerSelector)).filter(isEnabled);
  }
  function turnIdentity(button){
    if(!button)return "";
    const turn=button.closest("article, [data-testid^='conversation-turn'], [data-message-id], [data-turn-id]");
    if(!turn)return "";
    return [turn.getAttribute("data-message-id"),turn.getAttribute("data-turn-id"),turn.getAttribute("data-testid"),turn.innerText?.trim()].filter(Boolean).join("|");
  }
  function readSnapshot(){
    const buttons=readButtons(),last=buttons.at(-1)||null;
    return {last,count:buttons.length,identity:turnIdentity(last),buttons:new Set(buttons)};
  }
  function textFor(button,node){
    if(button){
      const ranged=rangeText(button);
      if(ranged!==null)return ranged;
      // Action buttons and text can be siblings, even when old conversation turns are virtualized.
      for(let el=button.parentElement,i=0;el&&i<12;el=el.parentElement,i++){
        if(el===document.body||el.tagName==="MAIN")break;
        const messages=Array.from(el.querySelectorAll('[data-message-author-role="assistant"], [data-turn="assistant"], [data-role="assistant"]'));
        const readers=Array.from(el.querySelectorAll(readerSelector));
        const roleHeadings=markers(el);
        if(readers.length>1||messages.length>1||roleHeadings.some(isUserHeading)||roleHeadings.filter(isAssistantHeading).length>1||el.querySelector('[data-message-author-role="user"], [data-turn="user"]'))break;
        if(messages.length===1){const value=messageText(messages[0]);if(value)return value}
        const md=Array.from(el.querySelectorAll(answerSelector));
        if(md.length&&readers.length===1){
          const value=md.filter(n=>!md.some(p=>p!==n&&p.contains(n))).map(cleanText).filter(Boolean).join("\n");
          if(value)return value;
        }
        if(readers.length===1&&el.querySelector("p,li,pre,blockquote,table")){
          const value=cleanText(el);if(value)return value;
        }
      }
    }
    const turn=button?.closest("article, [data-testid^='conversation-turn'], [data-turn-id]");
    const turnText=turn?.querySelector(".markdown")?.innerText?.trim();
    if(turnText)return turnText;
    if(!button&&node){const value=messageText(node);if(value)return value}
    return "";
  }
  function diagnostic(text){
    inform(text);
    chrome.runtime.sendMessage({target:"background",type:"speech-status",text}).catch(()=>{});
  }
  function generating(){
    const composer=findComposer(),scope=scopeFor(composer);
    const buttons=Array.from(document.querySelectorAll("button[data-testid='stop-button'], button[aria-label='Stop generating'], button[aria-label='Stop streaming'], button[aria-label='Stop'], button[aria-label='Остановить'], button[aria-label='Остановить генерацию'], button[title='Остановить']")).filter(visible);
    return buttons.some(b=>b.getAttribute("data-testid")==="stop-button"||!scope||typeof scope.contains!=="function"||scope.contains(b));
  }
  function stopNative(){
    const stop=firstVisible("button[aria-label^='Остановить чтение'], button[aria-label^='Остановить озвучивание'], button[aria-label^='Приостановить чтение'], button[aria-label^='Stop reading' i], button[aria-label^='Pause reading' i], button[aria-label^='Stop read aloud' i], button[aria-label^='Pause read aloud' i], button[data-testid='voice-stop-turn-action-button']");
    if(isEnabled(stop))stop.click();
    else if(isEnabled(lastNativeButton)&&lastNativeButton.getAttribute("aria-pressed")==="true")lastNativeButton.click();
    lastNativeButton=null;
  }
  function startNative(button){
    if(!isEnabled(button))return false;
    haltSpeech();
    if(button.getAttribute("aria-pressed")!=="true")button.click();
    lastNativeButton=button;
    inform(tr("Озвучивание средствами ChatGPT.","Reading with ChatGPT."));
    return true;
  }
  function inform(text){
    let status=document.getElementById("bios-camera-status");
    if(!status){
      status=document.createElement("div");status.id="bios-camera-status";status.setAttribute("role","status");status.setAttribute("aria-live","polite");
      Object.assign(status.style,{position:"fixed",bottom:"110px",left:"16px",maxWidth:"min(640px,90vw)",background:"#111",color:"#fff",border:"2px solid #fff",padding:"12px",fontSize:"20px",zIndex:"2147483647",borderRadius:"8px",pointerEvents:"none"});
      document.body.append(status);
    }
    status.textContent=text;
    const current=text;
    setTimeout(()=>{if(status.textContent===current)status.remove()},6500);
  }
  function haltSpeech(){
    speechEpoch++;
    const token=noticeToken;noticeToken=null;
    if(token)chrome.runtime.sendMessage({target:"background",type:"speech-stop",token}).catch(()=>{});
  }
  function speak(text,announce=true){
    if(!text)return;
    if(announce)inform(text.length>140?text.slice(0,140)+"…":text);
    haltSpeech();const epoch=speechEpoch;
    const token="notice-"+Date.now()+"-"+epoch;noticeToken=token;
    chrome.runtime.sendMessage({target:"background",type:"speak-notice",text,token}).then(result=>{
      if(epoch===speechEpoch&&result&&!result.ok&&!result.cancelled)diagnostic(result.error||tr("Ошибка голосового уведомления.","Voice notification failed."));
    }).catch(()=>{});
  }
  function cancelAnswer(){
    answerEpoch++;
    const token=activeToken;activeToken=null;
    if(token)chrome.runtime.sendMessage({target:"background",type:"speech-stop",token}).catch(()=>{});
    stopNative();haltSpeech();
  }
  async function playAnswer(button,node,automatic=false){
    cancelAnswer();const epoch=answerEpoch;
    const token=Date.now()+"-"+epoch;activeToken=token;
    let text=textFor(button,node);
    for(let i=0;!text&&i<6&&epoch===answerEpoch;i++){
      await sleep(250);
      text=textFor(button,node);
    }
    if(epoch!==answerEpoch)return false;
    let result;
    diagnostic(automatic?tr("Авточтение: ответ обнаружен.","Auto-read: answer detected."):tr("Чтение последнего ответа.","Reading the latest answer."));
    try{result=await chrome.runtime.sendMessage({target:"background",type:"speak-answer",text,automatic,token})}catch(e){result={ok:false,error:tr("Нет связи с расширением. Обнови вкладку ChatGPT.","Cannot connect to extension. Refresh ChatGPT.")}}
    if(epoch!==answerEpoch){
      chrome.runtime.sendMessage({target:"background",type:"speech-stop",token}).catch(()=>{});return false;
    }
    if(!result)result={ok:false,error:tr("Нет ответа от расширения. Обнови вкладку ChatGPT.","No response from extension. Refresh ChatGPT.")};
    if(result?.mode==="disabled"){diagnostic(tr("Авточтение отключено в настройках.","Auto-read is disabled."));return true}
    if(result?.ok&&result.mode==="tts"){diagnostic(tr("Озвучивание: ","Reading with: ")+result.voice);return true}
    if(result?.ok&&["yandex","azure"].includes(result.mode)){inform(result.mode==="azure"?tr("Озвучивание Microsoft Speech.","Reading with Microsoft Speech."):tr("Озвучивание Yandex SpeechKit.","Reading with Yandex SpeechKit."));return true}
    if(result&&!result.ok&&!result.cancelled){
      const error=result.error||tr("Ошибка синтеза.","Speech synthesis failed.");
      if(!result.fallback){speak(error);diagnostic(error);return false}
      diagnostic(error+tr(" Резервный голос ChatGPT."," Falling back to ChatGPT voice."));
    }
    if(result?.cancelled)return false;
    if(startNative(button)){diagnostic(result?.ok?tr("Озвучивание ChatGPT.","Reading with ChatGPT."):(result?.error||tr("Ошибка синтеза.","Speech synthesis failed."))+tr(" Резервный голос ChatGPT."," Falling back to ChatGPT voice."));return true}
    speak(tr("Не удалось озвучить ответ. Проверь настройки голоса.","Could not read the answer. Check voice settings."));diagnostic(tr("Не удалось найти кнопку чтения этого ответа.","Could not find the read-aloud button for this answer."));return false;
  }
  function readLatest(){
    if(generating()){speak(tr("Ответ ещё формируется.","Answer is still being generated."));return}
    waitEpoch++;reading=false;
    void playAnswer(readButtons().at(-1),lastAssistant());
  }
  function preflight(){
    if(generating())return tr("ChatGPT ещё формирует ответ. Дождись завершения.","ChatGPT is still generating an answer. Wait until it finishes.");
    const c=findComposer();
    if(!c)return tr("Поле ввода ChatGPT не найдено. Обнови страницу.","ChatGPT composer not found. Refresh the page.");
    if(draft(c))return tr("В поле ввода обнаружен текст. Сначала очисти его.","Composer contains text. Clear it first.");
    if(attachments(c).length)return tr("В поле уже есть вложение. Сначала отправь или убери его.","Composer already has an attachment. Send or remove it first.");
    return "";
  }
  function makeFile(data){
    const match=/^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/=]+)$/.exec(data);
    if(!match)throw new Error(tr("Изображение пустое или имеет неподдерживаемый формат.","Image is empty or has an unsupported format."));
    const [,mime,encoded]=match;
    const binary=atob(encoded);const bytes=new Uint8Array(binary.length);
    for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
    return new File([bytes],mime==="image/png"?"site-frame.png":"bios-frame.jpg",{type:mime,lastModified:Date.now()});
  }
  function attach(composer,file){
    const transfer=new DataTransfer();transfer.items.add(file);
    const scope=scopeFor(composer);
    const inputs=scope?Array.from(scope.querySelectorAll("input[type='file']")).filter(x=>!x.disabled&&(!x.accept||/image|\.jpg|\.jpeg|\.png|\*/i.test(x.accept))):[];
    if(inputs.length===1){
      inputs[0].files=transfer.files;
      inputs[0].dispatchEvent(new Event("change",{bubbles:true}));
      return;
    }
    composer.focus();
    composer.dispatchEvent(new ClipboardEvent("paste",{clipboardData:transfer,bubbles:true,cancelable:true,composed:true}));
  }
  async function readWhenFinished(before,path,epoch){
    reading=true;let seen="",changedAt=Date.now(),readyButton=null,readyAt=0,sawBusy=false,idleAt=0;
    diagnostic(tr("Авточтение: ожидаю ответ на снимок.","Auto-read: waiting for the answer to the image."));
    try{
      for(let i=0;i<900;i++){
        await sleep(700);
        if(epoch!==waitEpoch)return;
        if(location.pathname!==path){
          if(path==="/"&&location.pathname.startsWith("/c/"))path=location.pathname;
          else{diagnostic(tr("Авточтение отменено: открыт другой чат.","Auto-read cancelled: another chat is open."));return}
        }
        const node=lastAssistant(),list=assistants(),current=readSnapshot();
        const nativeText=textFor(current.last,null),value=messageText(node)||nativeText;
        const fresh=!!value&&(list.length>before.count||value!==before.text&&value!==before.nativeText);
        if(value!==seen){seen=value;changedAt=Date.now()}
        const newTurn=!!current.last&&(current.count>before.native.count||
          (!!nativeText&&nativeText!==before.nativeText)||
          (!!current.identity&&current.identity!==before.native.identity&&fresh)||
          (!before.native.buttons.has(current.last)&&(fresh||!before.native.last)));
        const busy=generating();
        if(busy){sawBusy=true;idleAt=0}else if(!idleAt)idleAt=Date.now();
        // A newly rendered native Read Aloud action is stronger evidence of completion than text timing.
        if(!busy&&newTurn){
          if(current.last!==readyButton){readyButton=current.last;readyAt=Date.now()}
          if(Date.now()-readyAt>=700&&Date.now()-changedAt>=700){await playAnswer(current.last,node,true);return}
        }else{readyButton=null;readyAt=0}
        if(fresh&&value&&!busy&&Date.now()-changedAt>(sawBusy?2400:8500)&&Date.now()-idleAt>1800){
          await playAnswer(newTurn?current.last:null,node,true);
          return;
        }
      }
      speak(tr("Ответ не удалось озвучить автоматически. Нажми F7.","Could not read the answer automatically. Press F7.")); diagnostic(tr("Авточтение: завершённый ответ не обнаружен.","Auto-read: no completed answer detected."));
    }finally{if(epoch===waitEpoch)reading=false}
  }
  async function capture(){
    if(sending||(reading&&(generating()||Date.now()-sentAt<3000))){speak(tr("Предыдущий кадр ещё обрабатывается.","Previous image is still being processed."));return}
    if(reading){waitEpoch++;reading=false}
    cancelAnswer();
    const initialError=preflight();
    if(initialError){speak(initialError);return}
    sending=true;const path=location.pathname;
    try{
      speak(tr("Получаю кадр.","Capturing image."));
      const frame=await chrome.runtime.sendMessage({target:"background",type:"capture"});
      if(!frame?.ok)throw new Error(frame?.error||tr("Не удалось получить изображение.","Could not capture image."));
      if(path!==location.pathname)throw new Error(tr("Открыт другой чат. Кадр не отправлен.","Another chat is open. Image was not sent."));
      const currentError=preflight();
      if(currentError)throw new Error(currentError);
      const file=makeFile(frame.data),composer=findComposer();
      const baseline=readSnapshot();
      const before={node:lastAssistant(),count:assistants().length,text:messageText(lastAssistant()),native:baseline,nativeText:textFor(baseline.last,null)};
      const baselineEnabled=isEnabled(findSend());
      const baselineFiles=new Set(attachments(composer));
      attach(composer,file);
      // Require a new attachment preview or an initially disabled send button becoming enabled.
      for(let i=0;i<100;i++){
        await sleep(500);
        const currentComposer=findComposer();
        if(path!==location.pathname||!currentComposer||draft(currentComposer)||generating())throw new Error(tr("Состояние чата изменилось. Автоматическая отправка отменена.","Chat state changed. Automatic sending cancelled."));
        const button=findSend();
        const newAttachment=attachments(currentComposer).some(el=>!baselineFiles.has(el));
        if(isEnabled(button)&&(newAttachment||!baselineEnabled)){
          sentAt=Date.now();
          button.click();
          speak(tr("Кадр передан в чат. Жду ответ.","Image sent to the chat. Waiting for the answer."));
          const epoch=++waitEpoch;
          void readWhenFinished(before,path,epoch);
          return;
        }
      }
      throw new Error(tr("ChatGPT не подтвердил загрузку кадра. Используй кнопку копирования в окне камеры, затем Control V.","ChatGPT did not confirm upload. Use Copy frame in camera settings and press Control V."));
    }catch(e){speak(e.message||tr("Не удалось отправить изображение.","Could not send image."))}
    finally{sending=false}
  }
  document.addEventListener("keydown",event=>{
    if(event.repeat||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
    if(event.key==="F8"){event.preventDefault();event.stopPropagation();void capture()}
    if(event.key==="F7"){event.preventDefault();event.stopPropagation();readLatest()}
    if(event.key==="F9"){event.preventDefault();event.stopPropagation();waitEpoch++;reading=false;cancelAnswer();inform(tr("Озвучивание остановлено.","Reading stopped."))}
  },true);
  chrome.runtime.onMessage.addListener(message=>{
    if(message?.target!=="chat")return;
    if(message.type==="capture")void capture();
    if(message.type==="read")readLatest();
    if(message.type==="speech-error"&&message.token===activeToken){
      const error=message.error||tr("Ошибка синтезатора.","Speech engine error.");
      diagnostic(error);
      if(message.fallback)startNative(readButtons().at(-1));else speak(error);
    }
  });
})();
