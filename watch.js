// Passive mode. The guided tab has its own reader so partial views are never counted twice.
(()=>{
 let timer,enabled=false,last=''
 const observer=new MutationObserver(schedule)
 function schedule(){
  clearTimeout(timer)
  if(enabled&&!document.hidden)timer=setTimeout(collect,650)
 }
 function send(data){
  chrome.runtime.sendMessage(data).catch(()=>{})
 }
 function collect(){
  if((typeof RailScan!=='undefined'&&RailScan.managed)||!enabled||document.hidden||location.pathname!=='/tickets/departure.html')return
  const main=document.querySelector('main,[role="main"]')
  if(!main||[...main.querySelectorAll('[aria-busy="true"],[aria-modal="true"]')].some(el=>el.getBoundingClientRect().height>0&&el.getBoundingClientRect().width>0))return
  const text=main.innerText
  if(!text||text.length>500000||!(/Compare\s+Fare\s+Types/i.test(text)&&/\bDEPARTS\b/i.test(text)))return
  try{
   const pages=RailReader.fromText(text,RailReader.today())
   if(!pages.length)throw Error()
   for(const page of pages){
    const id=JSON.stringify(page)
    if(id===last)continue
    last=id
    send({type:'page',page})
   }
  }catch{
   if(last==='error')return
   last='error';send({type:'unreadable'})
  }
 }
 function toggle(on){
  enabled=on;observer.disconnect();clearTimeout(timer)
  if(!on)return
  observer.observe(document.body,{subtree:true,childList:true,characterData:true})
  schedule()
 }
 chrome.storage.local.get({enabled:true}).then(({enabled})=>toggle(enabled))
 chrome.storage.onChanged.addListener((changes,area)=>{
  if(area==='local'&&changes.enabled)toggle(changes.enabled.newValue!==false)
 })
 document.addEventListener('visibilitychange',schedule)
 window.addEventListener('pageshow',schedule)
})()
