'use strict'
const RailSearch=(()=>{
 const months='jan feb mar apr may jun jul aug sep oct nov dec'.split(' ')
 const iso=d=>d.toISOString().slice(0,10)
 const add=(d,n)=>iso(new Date(Date.parse(d)+86400000*n))
 const days=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/86400000)
 const valid=(d,today)=>/^20\d\d-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&d>=today&&days(today,d)<=365&&add(d,0)===d
 const types=['Coach','Business','First','Room']
 const empty=()=>({price:Infinity,cls:0,after:0,before:1440,stay:0,direct:false,words:[],train:''})
 const dates=/\b(?:(20\d\d)-(\d\d)-(\d\d)|(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s*(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(20\d\d))?|(\d{1,2})\/(\d{1,2})(?:\/(20\d\d))?|today|tomorrow)\b/g
 function route(text,trip){
  const input=text.trim().replace(/\s+/g,' ').replace(/^from /,'').replace(/ (?:on|for|leaving|departing|return|returning|until|and)($| )/g,' ').trim()
  const pair=input.replace(/\s+(?:to|[-–→])$/,'').match(/^(.+?)\s*(?:\bto\b|→|->|–|\s-\s|(?<=^[a-z]{3})-)\s*(.+)$/)
  if(!pair)return /\bto$|(?:->|→)$/.test(input)&&input!=='to'&&Stations.matches(input.replace(/(?:\bto|->|→)$/,'').trim()).length?{text:'',error:'Enter a destination city or station code.'}:{text}
  const left=pair[1].trim().split(' '),right=pair[2].trim().split(' ')
  function pick(parts,first){
   for(let i=0;i<parts.length;i++){
    const value=(first?parts.slice(i):parts.slice(0,parts.length-i)).join(' ')
    const choices=Stations.matches(value)
    if(!choices.length)continue
    const code=Stations.resolve(value)
    if(!code)return {error:'Several stops match “'+value+'”. Add the state or use a station code.'}
    return {code,rest:first?parts.slice(0,i):parts.slice(parts.length-i),choices}
   }
   return {error:'Choose a city or station code for '+(first?'From':'To')+'.'}
  }
  const a=pick(left,true),b=pick(right,false)
  if(a.error||b.error)return {text:'',error:a.error||b.error}
  if(!Stations.valid(a.code,b.code))return {text:'',error:'Choose two different stations.'}
  trip.from=a.code;trip.to=b.code
  if(typeof RailRoutes!=='undefined'&&RailRoutes.covered(trip.out)&&!RailRoutes.direct(trip.from,trip.to,trip.out).length){
   // A city can have separate terminals for different lines, e.g. Boston.
   const sameCity=p=>p.choices.filter(x=>x.title===Stations.get(p.code).title&&!x.bus)
   for(const x of sameCity(a)){
    const y=sameCity(b).find(y=>RailRoutes.direct(x.code,y.code,trip.out).length)
    if(y){trip.from=x.code;trip.to=y.code;break}
   }
  }
  return {text:[...a.rest,...b.rest].join(' ')}
 }
 const initial=today=>({from:'NYP',to:'BAL',out:today>='2026-12-24'&&today<='2026-12-31'?'2026-12-31':today,adults:2,mode:'day'})
 function parse(value,base,today){
  const trip={...base},filters=empty(),when=[]
  let error='',text=value.toLowerCase().replace(/\s+/g,' ').trim()
  text=text.replace(dates,(s,yy,mm,dd,name,dom,y,m,d,year)=>{
   const md=String(name?months.indexOf(name.slice(0,3))+1:+(mm||m)).padStart(2,'0')+'-'+String(+(dd||dom||d)).padStart(2,'0')
   const low=when.at(-1)||today
   const yr=yy||y||year||(+low.slice(0,4)+Number(md<low.slice(5)))
   const date=s==='today'?today:s==='tomorrow'?add(today,1):yr+'-'+md
   if(!valid(date,today))error='Choose a valid travel date within the next year.'
   else when.push(date)
   return ' '
  })
  let explicit=false
  text=text.replace(/\b(day trip|same[ -]day(?: trip)?|round[ -]?trip|one[ -]?way)\b/,(_,m)=>{
   trip.mode=m.startsWith('one')?'one':m.startsWith('round')?'round':'day';explicit=true;return ' '
  })
  if(when.length>2||when[1]<when[0])error='Use one outbound date and a return on or after it.'
  if(when[0])trip.out=when[0]
  if(when[1]){
   if(explicit&&trip.mode!=='round'&&!(trip.mode==='day'&&when[1]===when[0]))error='Use round trip for two different dates.'
   else if(!explicit)trip.mode=when[0]===when[1]?'day':'round'
   trip.back=when[1]
  }
  text=text.replace(/\b(\d+|one|two)\s*(?:adults?|travelers?|passengers?|people|riders?)\b/,(_,n)=>{
   const count=n==='one'?1:n==='two'?2:+n
   if(![1,2].includes(count))error='Choose one or two adults.'
   else trip.adults=count
   return ' '
  })
  text=text.replace(/(?:\b(?:under|below|less than|up to|max(?:imum)?|at most)\s*\$?|<=?\s*\$?|\$)\s*(\d{1,5}(?:\.\d{1,2})?)\b/,(m,n)=>{
   filters.price=(Math.round(+n*100)-Number(/^(under|below|less than|<(?![=]))/.test(m)))/100;return ' '
  })
  text=text.replace(/\b(after|before|from|by)\s*(\d{1,2})(?::(\d\d))?\s*(am|pm)\b/g,(_,w,h,m,ap)=>{
   if(+h<1||+h>12||+m>59)error='Use a time like 7 am or 5:30 pm.'
   const t=+h%12*60+(+(m||0))+(ap==='pm'?720:0)
   if(w==='after'||w==='from')filters.after=t+Number(w==='after')
   else filters.before=t+Number(w==='by')
   return ' '
  })
  text=text.replace(/\b(morning|afternoon|evening)\b/,(_,m)=>{
   const k=['morning','afternoon','evening'].indexOf(m)
   filters.after=Math.max(filters.after,[0,720,1020][k]);filters.before=Math.min(filters.before,[720,1020,1440][k]);return ' '
  })
  text=text.replace(/\b(coach|first(?: class)?|business(?: class)?|rooms?)\b/,(_,c)=>{
   filters.cls=c.startsWith('coach')?1:c.startsWith('business')?2:c.startsWith('first')?3:4;return ' '
  })
  text=text.replace(/\b(?:at least\s*)?(\d+)\s*(?:h|hrs?|hours?)\b/,(_,h)=>{filters.stay=+h*60;return ' '})
  text=text.replace(/\bdirect(?: only)?\b/,()=>{filters.direct=true;return ' '})
  text=text.replace(/#\s*(\d{1,4})\b/,(_,num)=>{filters.train=num;return ' '})
  const parsed=route(text,trip)
  if(parsed.error)error=parsed.error
  text=parsed.text
  filters.words=text.replace(/\b(amtrak|trains?|from|on|to|for|and|the|departing|leaving|return(?:ing)?|until|only|trips?|in|stay|visit)\b/g,' ').split(/[\s,–\-→]+/).filter(Boolean)
  if(trip.mode==='day')trip.back=trip.out
  else if(trip.mode==='one')trip.back=''
  else if(!trip.back||trip.back<trip.out)trip.back=trip.out
  if(!valid(trip.out,today)||trip.back&&!valid(trip.back,today))error='Choose a valid travel date within the next year.'
  return {trip,filters,error}
 }
 function schedule(db,trip,reverse){
  const key=RailReader.sourceKey(reverse?trip.to:trip.from,reverse?trip.from:trip.to,reverse?trip.back:trip.out,trip.adults)
  const captured=db[key]
  if(captured)return {kind:'scan',rows:captured.items.map(i=>i.row),total:captured.total,at:Math.min(...captured.items.map(i=>i.at))}
  const rows=RailSnapshot[key]||[]
  return {kind:rows.length?'saved':'missing',rows,total:rows.length,at:null}
 }
 function trains(sheet,n,f,from,to,date){
  return sheet.rows.flatMap(([num,name,start,len,...prices])=>{
   const costs=prices.map((p,k)=>!p||(f.cls&&f.cls!==k+1)?Infinity:(k===3?p:p*n))
   const cost=Math.min(...costs)
   if(!Number.isFinite(cost)||f.direct&&!num)return []
   const at=Stations.instant(from,date,start)
   return [{num,name,start,at,arr:at+len,end:Stations.local(to,at+len)-Stations.day(date)*1440,len,cost,seat:types[costs.indexOf(cost)]}]
  })
 }
 function compare(db,t,f,sort='price'){
  const a=schedule(db,t,false),b=t.back?schedule(db,t,true):null
  const go=trains(a,t.adults,f,t.from,t.to,t.out),ret=b?trains(b,t.adults,f,t.to,t.from,t.back):[]
  const options=[]
  for(const x of go){
   if(x.start<f.after||x.start>=f.before||f.train&&x.num!==f.train||!f.words.every(w=>(x.name+' '+x.num).toLowerCase().includes(w)))continue
   if(!b){if(x.cost<=f.price)options.push({x,cost:x.cost,ride:x.len,stay:0});continue}
   for(const y of ret){
    const stay=y.at-x.arr,cost=x.cost+y.cost
    if(stay<=0||stay<f.stay||cost>f.price||t.mode==='day'&&y.end>=1440)continue
    options.push({x,y,cost,stay,ride:x.len+y.len})
   }
  }
  const order={price:(x,y)=>x.cost-y.cost,ride:(x,y)=>x.ride-y.ride,early:(x,y)=>x.x.start-y.x.start,stay:(x,y)=>y.stay-x.stay}
  options.sort((x,y)=>(order[sort]||order.price)(x,y)||x.cost-y.cost||y.stay-x.stay||x.ride-y.ride||x.x.start-y.x.start)
  return {options,a,b}
 }
 // Lowest price first. Keep the next price only if it improves the visit
 // (or one-way ride), with the best qualifying trip first at each price.
 function tradeoffs(options,paired){
  const measure=o=>paired?o.stay:-o.ride
  const sorted=[...options].sort((a,b)=>a.cost-b.cost||measure(b)-measure(a)||a.ride-b.ride||a.x.start-b.x.start)
  const kept=[]
  for(const o of sorted){
   if(!kept.length||measure(o)>measure(kept.at(-1)))kept.push(o)
  }
  return kept
 }
 return {parse,compare,add,days,initial,valid,tradeoffs}
})()
