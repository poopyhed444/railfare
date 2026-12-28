'use strict'
// The published GTFS agency clock is Eastern time, including on western routes.
// Index once by origin. Only instantiate a run for an applicable service day.
const RailRoutes=(()=>{
 const [first,last,cal,runs]=Timetable,byStop=new Map(),cache=new Map()
 for(const run of runs){
  const times=run[3]
  for(let i=0;i<times.length-4;i+=4){
   if(times[i+3]&1)continue
   if(!byStop.has(times[i]))byStop.set(times[i],[])
   byStop.get(times[i]).push([run,i])
  }
 }
 const covered=date=>Stations.day(date)>=first&&Stations.day(date)<=last
 function service(ids,day){
  const mask=1<<((day+3)%7)
  return ids.some(i=>cal[i][0]<=day&&cal[i][1]>=day&&(cal[i][2]&mask))
 }
 function departures(from,date){
  const day=Stations.day(date),key=from+'/'+day
  if(cache.has(key))return cache.get(key)
  const rows=[]
  if(covered(day))for(const [[num,name,ids,times],i] of byStop.get(from)||[]){
   const dep=times[i+2],origin=day-Math.floor(dep/1440)
   for(let d=origin;d<=origin+1;d++){
    if(!service(ids,d))continue
    const at=Stations.instant('NYP',d,dep),start=Stations.local(from,at)-day*1440
    if(start>=0&&start<1440)rows.push({num,name,times,i,d,start,at})
   }
  }
  if(cache.size>600)cache.clear()
  cache.set(key,rows)
  return rows
 }
 function leg(run,j,day){
  const {num,name,times,i,d,start,at}=run
  const to=times[j],arr=Stations.instant('NYP',d,times[j+1])
  return {from:times[i],to,num,name,start,end:Stations.local(to,arr)-day*1440,len:arr-at,at,arr,seat:'Schedule only'}
 }
 const unique=rows=>[...new Map(rows.filter(x=>x.len>0).map(x=>[[x.num,x.at,x.arr,x.via].join('/'),x])).values()].sort((x,y)=>x.at-y.at||x.len-y.len)
 function direct(from,to,date){
  const rows=[],day=Stations.day(date)
  for(const run of departures(from,day)){
   const j=run.times.indexOf(to,run.i+4)
   if(j>=0&&!(run.times[j+3]&2))rows.push(leg(run,j,day))
  }
  return unique(rows)
 }
 // Fall back to plausible same-station transfers. These are schedule
 // comparisons only. Amtrak decides which combinations can be ticketed.
 const toStops=new Map()
 for(const [stop,links] of byStop){
  const targets=new Set()
  for(const [[,,,times],i] of links)for(let j=i+4;j<times.length;j+=4)if(!(times[j+3]&2))targets.add(times[j])
  toStops.set(stop,targets)
 }
 function connections(from,to,date){
  const rows=[],day=Stations.day(date),memo=new Map()
  for(const run of departures(from,day)){
   for(let j=run.i+4;j<run.times.length;j+=4){
    const via=run.times[j]
    if(via===to)break
    if(via===from||run.times[j+3]&2||!toStops.get(via)?.has(to))continue
    const a=leg(run,j,day)
    if(a.len<=0)continue
    const dateAtTransfer=Math.floor(Stations.local(via,a.arr)/1440)
    for(let d=dateAtTransfer;d<=dateAtTransfer+1;d++){
     const key=via+d
     if(!memo.has(key))memo.set(key,direct(via,to,d))
     for(const b of memo.get(key)){
      const wait=b.at-a.arr
      if(wait<45||wait>360||a.num===b.num)continue
      rows.push({from,to,at:a.at,arr:b.arr,start:a.start,end:b.end+1440*(d-day),
       len:b.arr-a.at,via,wait,a,b,num:a.num+' + '+b.num,name:a.name+' + '+b.name,seat:'Via '+via})
     }
    }
   }
  }
  // One result per departure and arrival, preferring less waiting.
  const best=new Map()
  for(const x of rows){
   const key=x.at+'/'+x.arr
   if(!best.has(key)||x.wait<best.get(key).wait)best.set(key,x)
  }
  return unique([...best.values()]).sort((a,b)=>a.len-b.len).slice(0,50)
 }
 const outbound=(x,f)=>x.start>=f.after&&x.start<f.before&&(!f.train||x.num===f.train||x.a?.num===f.train)&&f.words.every(w=>(x.name+' '+x.num).toLowerCase().includes(w))
 function choices(t,f,order){
  const get=(from,to,d)=>{
   const directRows=direct(from,to,d)
   return directRows.length||f.direct?directRows:connections(from,to,d)
  }
  const go=get(t.from,t.to,t.out).filter(x=>outbound(x,f))
  const ret=t.back?get(t.to,t.from,t.back):[]
  const options=[]
  for(const x of go){
   if(!t.back)options.push({x,ride:x.len,stay:0})
   for(const y of ret){
    const stay=y.at-x.arr
    if(stay<1||stay<f.stay||t.mode==='day'&&y.end>=1440)continue
    options.push({x,y,stay,ride:x.len+y.len})
   }
  }
  const unpaired=!!t.back&&!options.length
  if(unpaired)for(const x of go)options.push({x,ride:x.len,stay:0})
  options.sort((a,b)=>(order==='ride'?a.ride-b.ride:order==='stay'?b.stay-a.stay:0)||a.x.at-b.x.at||b.stay-a.stay||a.ride-b.ride)
  // In unpriced round trips, show a range of departures before repeating
  // one outbound paired with many returns. Preserve explicit sort choices.
  if(!unpaired&&t.back&&(order==='early'||order==='price')){
   const seen=new Set(),first=[],remaining=[]
   for(const o of options){
    if(seen.has(o.x.at))remaining.push(o)
    else{seen.add(o.x.at);first.push(o)}
   }
   if(order==='price')options.splice(0,options.length,...first,...remaining)
  }
  return {options,unpaired,transfers:options.some(o=>o.x.via||o.y?.via)}
 }
 return {direct,connections,choices,covered}
})()
