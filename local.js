'use strict'
// This page and the side panel share storage.session. The public Railfare
// site has no channel into this extension.
let plannerJob=null,plannerCache={},pendingRequest=false
const isScanning=job=>job&&['running','paused'].includes(job.status)
function showJob(job){
 plannerJob=job
 const on=!!isScanning(job)
 const message=job?.note?.replace('. Review your fares in Railfare.','. Confirm prices on Amtrak.')
 $('scanStatus').hidden=!job||!on&&Date.now()-job.started>RailFares.ttl
 $('scanProgress').textContent=message||''
 $('pauseScan').hidden=$('viewScan').hidden=!on
 $('pauseScan').textContent=job?.status==='paused'?'Resume':'Pause'
 $('stopScan').textContent=on?'Stop':'Dismiss'
}
function updateSession(db){
 plannerCache=db
 const current=RailFares.clean(db,Date.now()),next={}
 for(const [key,s] of Object.entries(current)){
  if(key.startsWith('r-'))continue
  const rows=s.items.map(i=>i.row),checkedAt=Math.max(...s.items.map(i=>i.at))
  next[key]={rows,total:s.total,updated:easternDay.format(new Date(checkedAt)),complete:rows.length===s.total,session:true,checkedAt}
 }
 if(JSON.stringify(next)===JSON.stringify(serverDays))return
 serverDays=next;resetInventory()
}
async function plannerCommand(type,trip){
 try{
  const r=await chrome.runtime.sendMessage({type,trip,id:plannerJob?.id})
  if(r?.error)notify(r.error)
  else if(r?.scan)showJob(r.scan)
  else if(!r)notify('Reopen the panel and try again.')
 }catch{notify('Close and reopen this planner after updating Railfare.')}
}
async function startPlannerScan(){
 if(pendingRequest||isScanning(plannerJob))return notify('Finish or stop your current scan first.')
 const searches=amtrakSearches()
 if(query.error||searches.length!==1)return notify('Select one route and a specific date.')
 const url=new URL(searches[0][0])
 const get=k=>JSON.parse(url.searchParams.get(k))
 const [out,back='']=get('service_date'),[from]=get('from_ticketing_stop_time_id'),[to]=get('to_ticketing_stop_time_id')
 pendingRequest=true
 if(dialog.open)dialog.close()
 try{await plannerCommand('start',{from,to,out,back,adults:state.adults,mode:!back?'one':out===back?'day':'round'})}
 finally{pendingRequest=false}
}
document.addEventListener('click',e=>{
 if(!e.isTrusted||!e.target.closest('button.scanTrip'))return
 e.preventDefault();e.stopImmediatePropagation();startPlannerScan()
},true)
$('viewScan').onclick=()=>chrome.tabs.update(plannerJob.tabId,{active:true}).catch(()=>plannerCommand('stop'))
$('pauseScan').onclick=()=>plannerCommand(plannerJob?.status==='paused'?'resume':'pause')
$('stopScan').onclick=()=>isScanning(plannerJob)?plannerCommand('stop'):showJob(null)
async function loadPlanner(){
 const {trip:t,fares,scan,plannerFilters:p}=await chrome.storage.session.get(['trip','fares','scan','plannerFilters'])
 if(t&&['NYP-BAL','BAL-NYP','NWK-BAL','BAL-NWK'].includes(t.from+'-'+t.to)){
  state.adults=t.adults
  const mode=t.mode==='one'?ONE:t.mode==='day'?DAY:ROUND
  if(t.from==='NWK'||t.to==='NWK'){
   if(t.from==='NWK'&&cityDays.includes(t.out)&&(!t.back||cityDays.includes(t.back))){
    Object.assign(city,{open:true,via:2,mode,date:t.out,back:t.back||t.out})
   }else notify('Use the side panel for this Newark trip. Showing New York in the planner.')
  }else{
   state.dir=t.from==='BAL'?1:0
   enterMode(mode)
   state.dates=[t.out,t.back||t.out]
   if(mode===DAY)finder.date=t.out
  }
  if(p&&['mode','adults','from','to','out','back'].every(k=>t[k]===p.trip[k])){
   state.cls=p.cls
   if(p.price!==null&&t.mode==='day'&&!city.open)applyText('up to $'+p.price)
   if(t.mode==='day'&&!city.open&&stayHours.includes(p.stay/60))finder.stay=stayHours.indexOf(p.stay/60)
  }
  render()
 }
 updateSession(fares||{});showJob(scan)
 chrome.storage.onChanged.addListener((changes,area)=>{
  if(area!=='session')return
  if(changes.scan)showJob(changes.scan.newValue||null)
  if(changes.fares)updateSession(changes.fares.newValue||{})
 })
 setInterval(()=>{updateSession(plannerCache);showJob(plannerJob)},30000)
}
loadPlanner()
