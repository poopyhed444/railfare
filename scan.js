// The worker grants this controller only to the results tab created by Scan this trip.
// No network requests. The only allowed actions are the adult selector, Find Trains,
// Next page and a worker-provided one-way return address.
const RailScan=(()=>{
 const state={managed:true}
 let s,bar,label,toggle,stop,phase='read',stamp='',ticks=0,busy=false,timer,lastClick='',holding=false,pending=null
 const running=()=>!holding&&s?.status==='running'
 const visible=e=>!!e&&e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0&&
  getComputedStyle(e).visibility==='visible'&&!e.closest('[hidden],[inert],[aria-hidden="true"]')
 const clean=t=>t?.replace(/\s+/g,' ').trim()||''
 const enabled=e=>visible(e)&&!e.closest(':disabled,.disabled,[aria-disabled="true"]')
 function unique(root,selector,predicate){
  if(!root)return null
  const matches=[...root.querySelectorAll(selector)].filter(el=>enabled(el)&&predicate(el))
  return matches.length===1?matches[0]:null
 }
 function button(root,name){
  return unique(root,'button',b=>clean(b.getAttribute('aria-label')||b.innerText).toLowerCase()===name.toLowerCase())
 }
 function next(main){
  return unique(main,'a.page-link',a=>!a.target&&['','#',null].includes(a.getAttribute('href'))&&
   /^(?:>\s*)?Next page$/i.test(clean(a.textContent)))
 }
 function draw(){
  if(!bar){
   bar=document.createElement('aside')
   const shadow=bar.attachShadow({mode:'closed'})
   const css=document.createElement('style')
   css.textContent=':host{all:initial;position:fixed;bottom:16px;left:16px;z-index:2147483640;max-width:calc(100vw - 32px)} div{display:flex;align-items:center;gap:10px;border:1px solid #c6d4ec;background:white;color:#111824;padding:10px 12px;border-radius:12px;box-shadow:0 4px 20px #031c4629;font:13px/1.4 system-ui} strong{color:#0756d0} span{max-width:270px} button{font:600 13px system-ui;cursor:pointer;color:#064ebd;border:none;border-radius:7px;background:#eaf2ff;padding:7px 10px} button:last-child{background:#14223a;color:#fff} button[hidden]{display:none}'
   const row=document.createElement('div'),brand=document.createElement('strong')
   brand.textContent='Railfare'
   label=document.createElement('span');label.setAttribute('role','status')
   toggle=document.createElement('button');stop=document.createElement('button')
   toggle.onclick=e=>{if(e.isTrusted)control(running()?'pause':'resume')}
   stop.onclick=e=>{if(e.isTrusted){if(toggle.hidden)bar.remove();else control('stop')}}
   row.append(brand,label,toggle,stop);shadow.append(css,row)
   document.body.append(bar)
  }
  label.textContent=s.note
  toggle.hidden=!(running()||s.status==='paused')
  toggle.textContent=running()?'Pause':'Resume'
  stop.textContent=toggle.hidden?'Dismiss':'Stop'
 }
 function reset(){
  ticks=0;stamp=''
 }
 function update(scan){
  if(!scan||s&&(s.id!==scan.id||scan.rev<=s.rev))return
  if(scan.status!=='running')holding=false
  s=scan;reset();draw()
  if(!running())clearTimeout(timer)
  if(toggle.hidden)state.managed=false
  if(running()&&!busy)queueStep()
 }
 function fail(){
  clearTimeout(timer)
  if(s){s.status='stopped';s.note='Disconnected. Reopen Railfare to restart.';draw()}
 }
 async function send(type,data={}){
  const reply=await chrome.runtime.sendMessage({type,id:s?.id,rev:s?.rev,...data})
  if(!reply||reply.error||!reply.scan){fail();return {}}
  update(reply.scan)
  if(s.rev!==reply.scan.rev)return {}
  return reply
 }
 function control(type){
  if(!s)return
  holding=type!=='resume'
  clearTimeout(timer)
  send(type).catch(fail)
 }
 const help=message=>send('help',{message})
 const results=()=>location.pathname==='/tickets/departure.html'&&!document.hidden
 function blocked(){
  return [...document.querySelectorAll('[aria-busy="true"],iframe[title*="challenge" i],iframe[title*="captcha" i]')].some(visible)
 }
 function dialogs(){
  return [...document.querySelectorAll('[aria-modal="true"],[role="dialog"]')].filter(visible)
 }
 function checkForm(d){
  if(!d||!button(d,'Find Trains'))return false
  const words=clean(d.innerText)
  const [from,to,day]=s.leg?[s.trip.to,s.trip.from,s.trip.back]:[s.trip.from,s.trip.to,s.trip.out]
  const [y,m,n]=day.split('-')
  const dates=[...d.querySelectorAll('input')].filter(el=>visible(el)&&/^\d\d\/\d\d\/\d{4}$/.test(el.value))
  return words.includes('From '+from+' ')&&words.includes('To '+to+' ')&&/Use Points off/i.test(words)&&
    dates.length===1&&dates[0].value===m+'/'+n+'/'+y
 }
 function formTarget(){
  const forms=dialogs().filter(checkForm)
  if(forms.length!==1)return null
  const d=forms[0]
  if(dialogs().some(el=>el!==d&&!d.contains(el)&&!el.contains(d)))return null
  const add=button(d,'+ Add adult')
  if(phase==='travelers')return button(d,'1 Traveler')
  if(phase==='add'&&button(d,'1 Traveler')&&add)return add
  if(phase==='done'&&button(d,'2 Travelers')&&add)return button(d,'Done')
  if(phase==='submit'&&button(d,'2 Travelers')&&!add)return button(d,'Find Trains')
  return null
 }
 async function revise(){
  const target=formTarget()
  if(!target){
   // A manual edit can finish the form while the scanner is paused.
   if(!dialogs().length&&ticks>3)phase='read'
   return
  }
  const reply=await send('permit')
  if(!reply.ok||!running()||!results()||blocked()||target!==formTarget())return
  phase={travelers:'add',add:'done',done:'submit',submit:'read'}[phase]
  reset();target.click()
 }
 function pageReady(main,text){
  return running()&&results()&&!blocked()&&!dialogs().length&&main.isConnected&&main.innerText===text
 }
 async function follow(){
  const {main,text,target,cursor,action}=pending
  if(!results()||!running()||blocked()||dialogs().length)return
  if(!pageReady(main,text)){
   pending=null
   return help('Amtrak changed the page. Review the results before continuing.')
  }
  // A stop or a tab change can arrive while the worker is storing a page.
  const reply=await send('permit')
  if(!reply.ok||!pageReady(main,text))return
  pending=null;lastClick=cursor
  if(action.action==='return'){
   if(!action.url?.startsWith('https://www.amtrak.com/tickets/departure.html?'))return fail()
   location.assign(action.url);phase='leaving'
  }else if(action.action==='next'&&target&&next(main)===target)target.click()
  else await help('Move to result '+(s.through+1)+' on Amtrak and resume.')
 }
 async function read(){
  if(dialogs().length)return
  const main=document.querySelector('main,[role="main"]')
  const text=main?.innerText
  if(!text||text.length>500000||!/\bDEPARTS\b/i.test(text)||!/Compare\s+Fare\s+Types/i.test(text))return
  if(text!==stamp){stamp=text;return}
  const ranges=[...clean(text).matchAll(/Showing (\d+)\s*[-–]\s*(\d+) of (\d+)/gi)]
  // Small markets may have no paginator. Never advance an incomplete page.
  if(ranges.length>1||!ranges.length&&(s.through||next(main)||/\bShowing\s+\d|Next page/i.test(text)))return
  let pages
  try{pages=RailReader.fromText(text,RailReader.today())}catch{return}
  if(pages.length!==1)return
  const page=pages[0],info=RailReader.sheetDetails(page.key),t=s.trip
  if(!info)return
  const n=page.rows.length
  if(!ranges.length&&n>10)return
  const [,start,end,total]=ranges.length?ranges[0].map(Number):[0,1,n,n]
  if(start!==s.through+1){
   if(end===s.through&&start<=end)return // Previous page still on screen. Never click twice.
   return help('Unexpected page. Go to result '+(s.through+1)+' and resume.')
  }
  const [a,b,date]=s.leg?[t.to,t.from,t.back]:[t.from,t.to,t.out]
  if(info.date!==date||info.from!==a||info.to!==b)return help('Route or date changed. Return to your selected trip and resume.')
  if(info.adults!==t.adults){
   if(s.tried)return
   if(start!==1||t.adults!==2||info.adults!==1)return help('Check the traveler count in Revise Search and resume.')
   const revise=button(main,'Revise Search')
   if(!revise)return
   const reply=await send('adjust',{key:page.key})
   if(!reply.ok||!pageReady(main,text)||button(main,'Revise Search')!==revise)return
   phase='travelers';revise.click();return
  }
  if(page.total!==total||end-start+1!==page.rows.length)return
  const target=end<total?next(main):null
  if(end<total&&!target)return
  const cursor=s.leg+'/'+start
  if(cursor===lastClick)return
  const action=await send('advance',{page,first:start})
  if(!action.action)return
  pending={main,text,target,cursor,action}
  await follow()
 }
 function queueStep(){
  clearTimeout(timer)
  if(running())timer=setTimeout(step,450)
 }
 async function step(){
  if(busy||!running())return
  busy=true
  try{
   if(document.hidden){stamp='';return}
   if(!results())return await help('Left the search results. Return to Amtrak or stop this scan.')
   if(++ticks>44){
    const msg=s.through?'Move to result '+(s.through+1)+' on Amtrak and resume.':phase!=='read'||s.tried&&!s.through?'Check 2 adults in Revise Search, run Find Trains and resume.':
      'Check the Amtrak page, then resume or open Amtrak manually.'
    phase='read';return await help(msg)
   }
   if(blocked()||phase==='leaving')return
   if(pending)await follow()
   else if(phase==='read')await read()
   else await revise()
  }catch{fail()}
  finally{busy=false;queueStep()}
 }
 function userInput(e){
  if(e.isTrusted&&running()&&e.target!==bar&&!e.composedPath().includes(bar))control('pause')
 }
 chrome.runtime.onMessage.addListener(m=>{
  if(m.type==='scanChanged'&&s&&m.scan?.id===s.id)update(m.scan)
 })
 chrome.runtime.sendMessage({type:'getScan'}).then(reply=>{
  if(!reply?.scan){state.managed=false;return}
  update(reply.scan)
  document.addEventListener('pointerdown',userInput,true)
  document.addEventListener('keydown',userInput,true)
 }).catch(()=>{state.managed=false})
 return state
})()
