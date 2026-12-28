'use strict'
const $=id=>document.getElementById(id)
const memory=chrome.storage.session
const wide=location.hash==='#planner'
const pickers=['from','to'].map(stationPicker)
let month='',focusDate='out'
if(wide){
 document.body.classList.add('wide')
 $('full').hidden=true
 document.title='Railfare · Trip planner'
}
const active=s=>['running','paused'].includes(s?.status)
const nfmt=n=>n.toLocaleString('en-US')
const money=n=>'$'+n.toLocaleString('en-US',{maximumFractionDigits:2})
function clock(t){
 const m=((t%1440)+1440)%1440,n=Math.floor(t/1440)
 return (Math.floor(m/60)%12||12)+':'+String(m%60).padStart(2,'0')+(m<720?' AM':' PM')+(n?' '+(n>0?'+':'')+n:'')
}
const span=t=>[t>=1440?Math.floor(t/1440)+'d':'',t%1440>=60?Math.floor(t%1440/60)+'h':'',t%60?t%60+'m':''].filter(Boolean).join(' ')||'0m'
const smallDate=d=>new Intl.DateTimeFormat('en-US',{timeZone:'UTC',month:'short',day:'numeric'}).format(new Date(d))
const create=(tag,text,cls)=>{
 const el=document.createElement(tag)
 if(cls)el.className=cls
 if(text!==undefined)el.textContent=text
 return el
}
let comparing=false,preferred='price'
let today=RailReader.today(),base=RailSearch.initial(today),db={},scan,trip,filters,problem='',alertText='',cap=12,openId=''
function lead(to){
 const source=to?trip.to:trip.from,dest=to?trip.from:trip.to
 const dates=to?[trip.back]:trip.back?[trip.out,trip.back]:[trip.out]
 const params=new URLSearchParams({service_date:JSON.stringify(dates),
  from_ticketing_stop_time_id:JSON.stringify(dates.map((_,i)=>i?dest:source)),
  to_ticketing_stop_time_id:JSON.stringify(dates.map((_,i)=>i?source:dest)),dynamicFaresale:'true'})
 chrome.tabs.create({url:'https://www.amtrak.com/tickets/departure.html?'+params})
}
function updateControls(){
 $('mode').value=trip.mode;$('adults').value=trip.adults
 pickers.forEach(p=>p.show())
 today=Stations.today(trip.from)
 if(trip.mode!=='round')focusDate='out'
 month=''
 $('outLabel').textContent=trip.mode==='day'?'Travel date':'Depart'
 $('out').min=today;$('out').max=$('back').max=RailSearch.add(today,365)
 $('out').value=trip.out;$('back').min=trip.out;$('back').value=trip.back||trip.out
 $('backLabel').hidden=trip.mode!=='round';$('stayLabel').hidden=!trip.back
 $('sort').querySelector('[value=stay]').hidden=!trip.back
 if(!trip.back&&$('sort').value==='stay')$('sort').value='price'
}
function typed(){
 let parsed=RailSearch.parse($('q').value,base,today)
 const localDay=Stations.today(parsed.trip.from)
 if(localDay!==today)parsed=RailSearch.parse($('q').value,base,localDay)
 problem=parsed.error;trip=parsed.trip;filters=parsed.filters
 $('cls').value=filters.cls
 $('limit').value=Number.isFinite(filters.price)?Math.max(0,filters.price):''
 $('stay').value=filters.stay/60
 if($('stay').value===''){
  const h=filters.stay/60
  $('stay').add(new Option(h+'h+',String(h)));$('stay').value=h
 }
 updateControls();refresh()
}
function change(part){
 // Keep price, class and time filters when nearby dates are selected.
 base={...trip,...part}
 if(base.back<base.out)base.back=base.out
 if(base.mode==='day')base.back=base.out
 if(base.mode==='one')base.back=''
 trip={...base}
 if($('q').value){
  // Never leave an invisible train or time filter after a manual edit.
  const f=RailSearch.parse('',base,today).filters
  filters={...f,price:filters.price,cls:filters.cls,stay:filters.stay}
 }
 $('q').value=''
 problem=trip.from===trip.to?'Choose two different stations.':(!RailSearch.valid(trip.out,today)||trip.back&&!RailSearch.valid(trip.back,today))?'Choose a valid travel date.':''
 updateControls();refresh()
}
function refresh(){
 alertText='';openId='';cap=12
 if(!Stations.valid(trip.from,trip.to))problem='Choose two different stations.'
 if(!RailSearch.valid(trip.out,today))problem='Choose a valid travel date within the next year.'
 if(!problem&&!active(scan))memory.set({trip})
 render()
}
function strip(local){
 const box=$('strip');box.replaceChildren()
 if(problem)return
 const width=trip.back?RailSearch.days(trip.out,trip.back):0
 const from=RailSearch.add(trip.out,-Math.min(2,RailSearch.days(today,trip.out)))
 for(let i=0;i<5;i++){
  const d=RailSearch.add(from,i),ret=trip.back?RailSearch.add(d,width):''
  const options=RailSearch.compare(local,{...trip,out:d,back:ret},filters).options
  const btn=create('button')
  btn.type='button'
  btn.disabled=!RailSearch.valid(ret||d,today)
  btn.className=d===trip.out?'selected':''
  btn.setAttribute('aria-pressed',d===trip.out)
  const hint=smallDate(d)+(ret&&d!==ret?' – '+smallDate(ret):'')
  const count=options.length||btn.disabled?0:RailRoutes.direct(trip.from,trip.to,d).length
  const label=count?count+' direct':'—'
  btn.title=hint+(options.length?' from '+money(options[0].cost):count?' · '+count+' direct outbound departures':' · No matching fares')
  btn.setAttribute('aria-label',btn.title)
  btn.append(create('small',smallDate(d)),options.length?money(options[0].cost):label)
  btn.onclick=()=>change({out:d,back:ret})
  box.append(btn)
 }
}
function leg(x,dir){
 const l=create('span',undefined,'leg')
 l.append(create('i',dir),clock(x.start)+' – '+clock(x.end),create('small',x.via?'via '+x.via:x.num?(x.name.toLowerCase().includes('bus')?'Bus ':'')+'#'+x.num:x.name))
 if(wide&&trip.back&&!x.via)l.append(create('span',x.name,'service'))
 return l
}
function renderList(list,scheduled=false){
 const results=$('results');results.replaceChildren()
 for(const o of list.slice(0,cap)){
  const item=create('article',undefined,'entry')
  const btn=create('button'),cost=create('span',scheduled?span(o.ride):money(o.cost),'amount'+(scheduled?' duration':''))
  const id=[o.x.num,o.x.start,o.x.end,o.x.via,o.y?.num,o.y?.start,o.y?.end,o.y?.via].join('-')
  btn.setAttribute('aria-expanded',id===openId)
  cost.append(create('small',o.y?span(o.stay)+' visit':scheduled?(o.x.via?'1 change':'Direct'):span(o.ride)))
  btn.append(leg(o.x,'→'))
  if(o.y)btn.append(leg(o.y,'←'))
  else btn.append(create('span',o.x.name+(scheduled?'':' · '+o.x.seat),'single'))
  btn.append(cost)
  if(!scheduled&&comparing&&o!==list[0]){
   const delta=o.y?o.stay-list[0].stay:list[0].ride-o.ride
   btn.append(create('span','+'+money(o.cost-list[0].cost)+' for '+span(delta)+(o.y?' longer in '+Stations.get(trip.to).city:' less on board'),'gain'))
  }
  item.append(btn)
  const detail=create('div',undefined,'detail')
  detail.hidden=id!==openId
  for(const [x,r] of [[o.x,false],[o.y,true]]){
   if(!x)continue
   detail.append(create('strong',smallDate(r?trip.back:trip.out)+' · '+(r?trip.to:trip.from)+' → '+(r?trip.from:trip.to)+' · '+span(x.len)),
    create('p',x.name+(x.num?' #'+x.num:'')+(scheduled?'':' · '+x.seat+' · '+money(x.cost))))
   if(x.via)detail.append(create('p','Change at '+Stations.get(x.via).title+' ('+x.via+') · '+span(x.wait)+' wait · '+clock(x.a.end)+' to '+clock(x.b.start)))
   if(x.end>=1440)detail.append(create('p','Arrives '+smallDate(RailSearch.add(r?trip.back:trip.out,Math.floor(x.end/1440)))+' local time.'))
  }
  const actions=create('div'),go=create('button','Check on Amtrak ↗')
  go.onclick=()=>lead(false);actions.append(go)
  if(o.y){const ret=create('button','Return only ↗');ret.onclick=()=>lead(true);actions.append(ret)}
  detail.append(actions,create('p','Confirm '+trip.adults+' adult'+(trip.adults===1?'':'s')+' and the train numbers on Amtrak.'))
  btn.onclick=()=>{
   const wasOpen=!detail.hidden
   for(const row of results.querySelectorAll('.detail'))row.hidden=true
   for(const row of results.querySelectorAll('[aria-expanded]'))row.setAttribute('aria-expanded','false')
   detail.hidden=wasOpen;btn.setAttribute('aria-expanded',!wasOpen);openId=wasOpen?'':id
  }
  item.append(detail);results.append(item)
 }
 $('more').hidden=cap>=list.length;$('more').textContent='Show '+Math.min(12,Math.max(0,list.length-cap))+' more'
}
function render(){
 const now=Date.now(),local=RailFares.clean(db,now),busy=active(scan)
 const enabled=$('enabled').checked
 $('full').disabled=!!problem
 $('calendar').hidden=!wide||!!problem
 $('corridor').hidden=!!problem||!Stations.legacy(trip.from,trip.to)||busy
 $('fields').disabled=busy;$('controls').hidden=!busy;$('defaultActions').hidden=busy
 $('clear').disabled=busy||!Object.keys(db).length
 $('scan').disabled=!!problem||!enabled;$('open').disabled=!!problem
 $('pause').textContent=scan?.status==='paused'?'Resume':'Pause'
 $('permission').hidden=busy||!enabled
 const same=scan&&['out','back','adults','from','to'].every(k=>trip[k]===scan.trip[k])
 const note=alertText||problem||(!enabled?'Reading is off. Enable it below to scan.':busy?scan.note:same&&now-scan.started<1800000?scan.note.replace('. Review your fares in Railfare.','.'):'')
 $('notice').classList.toggle('bad',!!(problem||alertText||scan?.status==='paused'))
 $('notice').textContent=note
 strip(local)
 $('list').hidden=!!problem
 if(problem)return
 if(wide)drawCalendar(local)
 $('routeNote').hidden=true
 $('sort').querySelector('[value=stay]').disabled=false
 if(preferred==='stay'&&!trip.back)preferred='price'
 $('sort').value=comparing?'price':preferred
 const set=RailSearch.compare(local,trip,filters,$('sort').value)
 if(!set.options.length)comparing=false
 const {a,b}=set,options=comparing?RailSearch.tradeoffs(set.options,!!b):set.options
 $('sort').disabled=comparing
 $('sort').querySelector('[value=price]').textContent='Lowest price'
 $('compare').setAttribute('aria-pressed',comparing)
 $('compare').textContent=comparing?'Show all '+nfmt(set.options.length):'Price vs. time'
 $('compare').hidden=!comparing&&!options.length
 $('explain').hidden=!comparing||!options.length
 $('explain').textContent=options.length===1?(b?'The cheapest trip also gives you the longest visit.':'The cheapest train is also the fastest.'):(b?'Extra cost and time in '+Stations.get(trip.to).city+' compared with the cheapest trip.':'Extra cost and time saved compared with the cheapest train.')
 const legs=[a,b].filter(Boolean)
 const fresh=legs.filter(x=>x.kind==='scan')
 const archived=legs.filter(x=>x.kind==='saved')
 const coverage=legs.map((l,i)=>(i?'Back':'Out')+' '+(l.kind==='missing'?'—':l.kind==='saved'?'saved':l.rows.length+(l.total?'/'+l.total:''))).join(' · ')
 const age=fresh.length?Math.max(0,Math.floor((now-Math.min(...fresh.map(x=>x.at)))/60000)):0
 $('source').textContent=(!fresh.length&&archived.length===legs.length?'':coverage+' · ')+(fresh.length?'Read '+(age?age+'m ago':'just now')+(archived.length?' + ':''):'')+(archived.length?'Saved Dec 24, 2026':'')
 $('heading').textContent=nfmt(options.length)+' '+(trip.mode==='one'?'train':'trip')+(options.length===1?'':'s')
 $('basis').textContent='Total for '+trip.adults+(trip.adults===1?' adult':' adults')+(b?' · Both ways':' · One way')
 renderList(options)
 if(!options.length){
  const missing=legs.some(l=>l.kind==='missing')
  if(!missing){
   $('results').append(create('p','No matching fares. Reset the filters or choose another date.','empty'))
   return
  }
  const data=RailRoutes.choices(trip,filters,$('sort').value)
  const {unpaired,transfers}=data
  const n=data.options.length
  if(unpaired){
   $('sort').querySelector('[value=stay]').disabled=true
   if($('sort').value==='stay')$('sort').value='early'
  }
  $('heading').textContent=n?nfmt(n)+(unpaired?' outbound':n===1?' option':' options'):'Timetable'
  $('basis').textContent='Schedule only · Local times'
  $('sort').querySelector('[value=price]').textContent=unpaired||!trip.back?'Departures':'Top departures'
  $('source').textContent=(busy?'Checking Amtrak… ':fresh.length||archived.length?coverage+' · ':'')+'Check Amtrak for '+(trip.back?'round-trip ':'')+'prices.'
  const notes=[]
  if(trip.from==='LOR'||trip.to==='LOR'||trip.from==='SFA'||trip.to==='SFA')notes.push('Auto Train requires a vehicle.')
  if(trip.back&&unpaired&&n)notes.push('No matching return in this timetable. Showing outbound only.')
  if(transfers)notes.push('Suggested connections include a 45 min to 6 hr wait. Confirm that Amtrak sells the whole trip.')
  if(Number.isFinite(filters.price)||filters.cls)notes.push('Price and class filters apply when fares are available.')
  if(Stations.get(trip.from).bus||Stations.get(trip.to).bus)notes.push('Includes a bus stop. A rail connection may be required.')
  $('routeNote').hidden=!notes.length
  $('routeNote').textContent=notes.join(' ')
  if(unpaired&&n){
   const one=create('button','Show one way')
   one.onclick=()=>change({mode:'one'})
   $('routeNote').append(' ',one)
  }
  renderList(data.options,true)
  if(!n){
   const unavailable=!RailRoutes.covered(trip.out)
   const msg=unavailable?'This date falls outside the saved timetable.':filters.train||filters.words.length||filters.after||filters.before<1440?'No departures match your filters.':'No matching itinerary in the saved timetable.'
   $('results').append(create('p',msg+' Try another station or date, or check Amtrak for other connections.','empty'))
  }
 }
}
async function command(type){
 try{
  const r=await chrome.runtime.sendMessage({type,id:scan?.id,trip:type==='start'?trip:undefined})
  if(r?.error)alertText=r.error
  else if(r?.scan)scan=r.scan
  else if(!r)alertText='Could not start. Reopen Railfare and try again.'
 }catch{alertText='Railfare was reloaded. Close and reopen the panel.'}
 render()
}
async function init(){
 const saved=await memory.get(['trip','fares','scan','plannerFilters'])
 db=saved.fares||{};scan=saved.scan
 const chosen=active(scan)?scan.trip:saved.trip
 if(chosen&&Stations.valid(chosen.from,chosen.to)&&RailSearch.valid(chosen.out,Stations.today(chosen.from))){
  base=chosen;today=Stations.today(chosen.from)
 }
 $('enabled').checked=(await chrome.storage.local.get({enabled:true})).enabled
 $('q').oninput=typed
 $('q').onfocus=()=>pickers.forEach(p=>p.close())
 $('mode').onchange=e=>change({mode:e.target.value})
 $('adults').onchange=e=>change({adults:+e.target.value})
 $('swap').onclick=()=>change({from:trip.to,to:trip.from})
 $('out').onchange=e=>change({out:e.target.value})
 $('back').onchange=e=>change({back:e.target.value})
 $('cls').onchange=e=>{filters.cls=+e.target.value;refresh()}
 $('sort').onchange=()=>{preferred=$('sort').value;cap=12;render()}
 $('limit').oninput=e=>{filters.price=e.target.value===''?Infinity:+e.target.value;refresh()}
 $('stay').onchange=e=>{filters.stay=+e.target.value*60;refresh()}
 $('compare').onclick=()=>{
  comparing=!comparing;$('sort').value='price';cap=12;openId='';render()
 }
 $('reset').onclick=()=>{comparing=false;preferred='price';base=trip;$('q').value='';$('sort').value='price';typed()}
 async function full(corridor){
  if(problem)return
  const url=chrome.runtime.getURL(corridor?'planner.html':'panel.html')+(corridor?'':'#planner')
  await memory.set({trip,plannerFilters:{trip,...filters,price:Number.isFinite(filters.price)?filters.price:null,preferred}})
  await chrome.tabs.create({url})
 }
 $('full').onclick=()=>full(false)
 $('corridor').onclick=()=>full(true)
 $('searchForm').onsubmit=e=>{
  e.preventDefault()
  if(!e.isTrusted||active(scan)||problem||!$('enabled').checked)return
  $('scan').disabled=true;alertText='';command('start')
 }
 $('open').onclick=()=>lead(false)
 $('pause').onclick=()=>command(scan.status==='paused'?'resume':'pause')
 $('stop').onclick=()=>command('stop')
 $('view').onclick=()=>chrome.tabs.update(scan.tabId,{active:true}).catch(()=>command('stop'))
 $('clear').onclick=()=>command('clear')
 $('more').onclick=()=>{cap+=12;render()}
 $('enabled').onchange=()=>{chrome.storage.local.set({enabled:$('enabled').checked});render()}
 chrome.storage.onChanged.addListener((changes,area)=>{
  if(area==='local'&&changes.enabled){$('enabled').checked=changes.enabled.newValue;render()}
  if(area!=='session')return
  if(changes.fares)db=changes.fares.newValue||{}
  if(changes.scan){
   scan=changes.scan.newValue||null
   if(active(scan)&&['out','back','from','to','adults','mode'].some(k=>scan.trip[k]!==trip[k])){
    base=scan.trip;$('q').value='';typed();return
   }
  }
  if(changes.scan||changes.fares)render()
 })
 typed()
 const p=saved.plannerFilters
 if(wide&&p&&['mode','adults','from','to','out','back'].every(k=>p.trip[k]===trip[k])){
  const {trip:_,preferred:sort,...old}=p
  filters={...filters,...old,price:p.price??Infinity}
  preferred=p.preferred||'price'
  $('cls').value=filters.cls;$('limit').value=p.price??'';$('stay').value=filters.stay/60
  render()
 }
 setInterval(()=>{
  today=Stations.today(trip.from)
  if(trip.out<today)problem='Choose a future travel date.'
  render()
 },30000)
}
init()
