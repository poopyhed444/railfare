importScripts('places.js')
importScripts('stations.js')
importScripts('reader.js')
importScripts('store.js')
const memory=chrome.storage.session
// One side panel stays open across both Amtrak legs.
chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:true}).catch(()=>{
 chrome.action.onClicked.addListener(()=>chrome.tabs.create({url:chrome.runtime.getURL('panel.html')}))
})
let queue=Promise.resolve()
async function badge(text){
 await chrome.action.setBadgeBackgroundColor({color:'#095bda'})
 await chrome.action.setBadgeText({text})
}
async function ingest({type,page},fresh=false){
 if(type==='clear'){
  await memory.remove(['fares','latest','scan']);await badge('');return
 }
 if(!(await chrome.storage.local.get({enabled:true})).enabled)return
 const at=Date.now()
 if(type==='unreadable'){
  await memory.set({latest:{at,error:true}});await badge('!');return
 }
 if(!page||!RailReader.sheetDetails(page.key)||!page.rows?.length||page.rows.length>250)return
 const {fares={}}=await memory.get('fares')
 if(fresh)delete fares[page.key]
 const updated=RailFares.merge(fares,page,at)
 await memory.set({fares:updated,latest:{key:page.key,at}})
 await badge(String(updated[page.key].items.length))
 return true
}
// Each explicit request gets exactly one foreground tab and at most two dated legs.
// Only this worker can set the route, cursor and next destination.
const active=s=>s&&['running','paused'].includes(s.status)
const route=(s,back=s.leg)=>back?[s.trip.to,s.trip.from,s.trip.back]:[s.trip.from,s.trip.to,s.trip.out]
function link(s){
 const [from,to,date]=route(s)
 const param=v=>JSON.stringify([v])
 const query=new URLSearchParams({service_date:param(date),from_ticketing_stop_time_id:param(from),to_ticketing_stop_time_id:param(to),dynamicFaresale:'true'})
 return 'https://www.amtrak.com/tickets/departure.html?'+query
}
function valid(t){
 const today=Stations.get(t?.from)?Stations.today(t.from):RailReader.today()
 const date=d=>/^20\d\d-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&d>=today&&Date.parse(d)-Date.parse(today)<=365*86400000&&new Date(d).toISOString().slice(0,10)===d
 return t&&Stations.valid(t.from,t.to)&&
  [1,2].includes(t.adults)&&date(t.out)&&
  (t.mode==='one'?t.back==='':t.mode==='round'?date(t.back)&&t.back>=t.out:t.mode==='day'&&t.back===t.out)
}
async function save(s,notify=false){
 s.rev++
 await memory.set({scan:s})
 if(notify)chrome.tabs.sendMessage(s.tabId,{type:'scanChanged',scan:s}).catch(()=>{})
 return {scan:s}
}
async function end(s,reason){
 s.status='stopped';s.note=reason
 return save(s,true)
}
async function start(trip){
 if(!valid(trip))return {error:'Choose a valid trip within the next year.'}
 if(!(await chrome.storage.local.get({enabled:true})).enabled)return {error:'Turn on Read visible fares in the side panel.'}
 const tab=await chrome.tabs.create({url:'about:blank',active:true})
 const s={id:crypto.randomUUID(),rev:0,tabId:tab.id,trip,started:Date.now(),status:'running',
  leg:0,through:0,total:null,pages:0,seen:[],tried:false,note:'Opening outbound trains…'}
 await memory.set({trip,scan:s})
 try{await chrome.tabs.update(tab.id,{url:link(s)})}
 catch{return end(s,'Couldn’t open Amtrak. Start a new scan.')}
 return {scan:s}
}
function pause(s,message){
 s.status='paused';s.note=message
 return save(s,true)
}
async function scanAction(m,sender,own){
 const {scan:s}=await memory.get('scan')
 if(m.type==='start'){
  if(active(s)&&Date.now()-s.started<300000)return {error:'Stop the current scan first.'}
  return start(m.trip)
 }
 if(!active(s)||(!own&&s.tabId!==sender.tab?.id))return {}
 if(Date.now()-s.started>=300000)return end(s,'Scan expired. Start again to refresh fares.')
 if(m.type==='getScan')return {scan:s}
 if(m.id!==s.id)return {}
 if(m.type==='stop')return end(s,'Scan stopped. Saved fares are still available.')
 if(m.type==='pause')return pause(s,'Paused. Resume when the results are ready.')
 if(m.type==='resume'&&s.status==='paused'){
  s.status='running';s.note=s.leg?'Checking return…':'Checking outbound…'
  return save(s,true)
 }
 if(s.status!=='running'||m.rev!==s.rev)return {scan:s}
 if(m.type==='help')return pause(s,typeof m.message==='string'?m.message.slice(0,150):'Check the Amtrak tab.')
 if(!(await chrome.storage.local.get({enabled:true})).enabled)return end(s,'Reading is off.')
 if(!(await chrome.tabs.get(s.tabId)).active)return {scan:s}
 if(m.type==='permit')return {scan:s,ok:true}
 const expected=RailReader.sourceKey(...route(s),s.trip.adults)
 if(m.type==='adjust'){
  if(s.through||s.tried||s.trip.adults!==2||m.key!==RailReader.sourceKey(...route(s),1))return pause(s,'Set the traveler count on Amtrak, then resume.')
  s.tried=true;s.note='Setting 2 adults…'
  return {...await save(s),ok:true}
 }
 if(m.type!=='advance')return {}
 const {page,first}=m
 const n=page?.rows?.length,last=first+n-1
 if(!page||page.key!==expected||!Number.isInteger(first)||first!==s.through+1||
    !Array.isArray(page.rows)||!n||n>50||!Number.isInteger(page.total)||page.total<last||page.total>250||
    (s.total!==null&&s.total!==page.total)||s.pages>=12)
  return pause(s,'Results changed. Check the trip and start again.')
 const seen=s.seen.concat(page.rows.map(r=>[r[0]||r[1],r[2],r[3]].join('/')))
 if(new Set(seen).size!==seen.length)return pause(s,'Overlapping results. Start a new scan.')
 if(!await ingest({type:'page',page},!s.through))return end(s,'Fares could not be saved.')
 s.through=last;s.pages++;s.total=page.total;s.seen=seen
 s.note=(s.leg?'Return':'Outbound')+' · '+last+' of '+page.total
 if(last<page.total)return {...await save(s),action:'next'}
 if(!s.leg&&s.trip.back){
  Object.assign(s,{leg:1,outCount:last,through:0,total:null,pages:0,seen:[],tried:false,note:'Opening return trains…'})
  return {...await save(s),action:'return',url:link(s)}
 }
 s.status='complete'
 s.note='Done · '+(s.outCount?s.outCount+' out · '+last+' back':last+' departures')+'. Review your fares in Railfare.'
 return save(s)
}
function enqueue(f){
 const answer=queue.then(f)
 queue=answer.catch(()=>{})
 return answer
}
chrome.runtime.onMessage.addListener((msg,sender,respond)=>{
 if(sender.id!==chrome.runtime.id||sender.frameId>0)return
 const own=['panel.html','planner.html'].some(path=>sender.url?.split(/[?#]/)[0]===chrome.runtime.getURL(path))
 const results=/^https:\/\/www\.amtrak\.com\/tickets\/departure\.html(?:[?#]|$)/.test(sender.url)
 const commands=['pause','resume','stop']
 if(own)commands.push('start','clear')
 else if(results)commands.push('page','unreadable','getScan','adjust','permit','help','advance')
 else return
 if(!commands.includes(msg.type))return
 enqueue(async()=>{
  if(['page','unreadable','clear'].includes(msg.type)){
   const {scan}=await memory.get('scan')
   if(active(scan)&&(msg.type==='clear'||scan.tabId===sender.tab?.id))return false
   await ingest(msg);return true
  }
  return scanAction(msg,sender,own)
 }).then(respond,()=>respond({error:'Couldn’t reach Amtrak. Stop and try again.'}))
 return true
})
chrome.storage.onChanged.addListener((changes,area)=>{
 if(area!=='local'||!changes.enabled)return
 enqueue(async()=>{
  const on=changes.enabled.newValue
  const {scan}=await memory.get('scan')
  if(!on&&active(scan))await end(scan,'Reading is off.')
  await badge(on?'':'off')
 })
})
chrome.tabs.onRemoved?.addListener(tabId=>enqueue(async()=>{
 const {scan}=await memory.get('scan')
 if(active(scan)&&tabId===scan.tabId)await end(scan,'Amtrak tab closed. Scan stopped.')
}))
