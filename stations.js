'use strict'
const Stations=(()=>{
 const fold=text=>text.normalize('NFD').replace(/[\u0300-\u036f.']/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()
 const main='NYP WAS BOS PHL CHI LAX SEA BAL NWK SAN PDX SFC MKE RVR ALB BFX SAC MSP OKJ MIA HOS ATL EMY DEN NOL STL ORL'.split(' ')
 const all=RailPlaces.map(([code,city,state,facility,other,zone,bus,scheduled])=>{
  if(code==='ALB'){city='Albany';facility='Albany–Rensselaer Station';other+=',rensselaer,rensselaer ny'}
  if(code==='BUF'){city='Buffalo';facility='Depew Station';other+=',depew ny'}
  const title=city+', '+state
  const names=[city,title,facility,city+' '+facility,...other.split(',')].map(fold).filter(Boolean)
  const rank=main.includes(code)?main.indexOf(code):100+(bus?10:0)+(scheduled?0:1)
  return {code,city,state,title,facility,bus,scheduled,names,rank,zone:'America/'+zone}
 }).sort((a,b)=>a.rank-b.rank||a.city.localeCompare(b.city)||a.code.localeCompare(b.code))
 const index=new Map(all.map(s=>[s.code,s]))
 const get=code=>index.get(code)
 const valid=(a,b)=>a!==b&&index.has(a)&&index.has(b)
 const legacy=(a,b)=>a==='BAL'?b==='NYP'||b==='NWK':b==='BAL'&&(a==='NYP'||a==='NWK')
 function find(value,limit=12){
  const q=fold(value),cap=q.toUpperCase()
  if(!q)return all.slice(0,limit)
  const output=[]
  for(const s of all){
   const n=s.names
   const score=s.code===cap?0:n[0]===q||n[1]===q?1:n.includes(q)?2:
    n[0].startsWith(q)||n[1].startsWith(q)?3:s.code.startsWith(cap)?4:
    n.some(k=>k.startsWith(q))?5:n.some(k=>k.includes(' '+q))?6:
    q.length>=3&&n.some(k=>k.includes(q))?7:8
   if(score<8)output.push({s,score})
  }
  return output.sort((a,b)=>a.score-b.score).slice(0,limit).map(x=>x.s)
 }
 function matches(value){
  const q=fold(value)
  if(!q)return []
  const exact=get(q.toUpperCase())
  if(exact)return [exact]
  const cities=all.filter(s=>s.names[0]===q||s.names[1]===q)
  if(cities.length)return cities
  return all.filter(s=>s.names.includes(q))
 }
 function resolve(value){
  const candidates=matches(value)
  if(!candidates.length)return ''
  // Retain the Newark shortcut and primary DC terminal for unqualified searches.
  if(fold(value)==='newark')return 'NWK'
  if(fold(value)==='washington')return 'WAS'
  return candidates.every(s=>s.title===candidates[0].title)?candidates[0].code:''
 }
 const formats=new Map(),cache=new Map()
 function offset(zone,epochMinute){
  if(!formats.has(zone))formats.set(zone,new Intl.DateTimeFormat('en-US',{timeZone:zone,timeZoneName:'shortOffset'}))
  const key=zone+'/'+Math.floor(epochMinute/60)
  if(cache.has(key))return cache.get(key)
  const name=formats.get(zone).formatToParts(new Date(epochMinute*60000)).find(p=>p.type==='timeZoneName').value
  const n=Number(name.slice(3))*60
  if(cache.size>=10000)cache.clear()
  cache.set(key,n)
  return n
 }
 const day=date=>typeof date==='number'?date:Date.parse(date)/86400000
 const local=(code,at)=>at+offset(get(code).zone,at)
 function instant(code,date,minute){
  const zone=get(code).zone,wall=day(date)*1440+minute
  const first=wall-offset(zone,wall)
  return wall-offset(zone,first)
 }
 const arrival=(a,b,date,start,len)=>local(b,instant(a,date,start)+len)-day(date)*1440
 const today=code=>new Date(local(code,Math.floor(Date.now()/60000))*60000).toISOString().slice(0,10)
 return {get,find,matches,resolve,valid,legacy,fold,instant,local,arrival,day,today}
})()
