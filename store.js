// Session-only storage, partitioned by station, travel date, direction and party.
const RailFares=(()=>{
 const ttl=30*60*1000
 const id=r=>[r[0]||r[1],r[2],r[3]].join('/')
 const isFresh=(at,now)=>Number.isFinite(at)&&at<=now&&at>now-ttl
 function clean(db,now){
  const kept={}
  for(const [k,s] of Object.entries(db)){
   const items=s.items.filter(t=>isFresh(t.at,now))
   if(items.length)kept[k]={total:s.total,items}
  }
  return kept
 }
 function merge(db,page,now){
  const data=clean(db,now)
  const {key,rows,total}=page
  const old=data[key]
  const replace=!old||old.total!==total||rows.length===total
  const byId=new Map((replace?[]:old.items).map(t=>[id(t.row),t]))
  for(const row of rows)byId.set(id(row),{row,at:now})
  data[key]={total,items:[...byId.values()]}
  return data
 }
 function trains(sheet,n,a,b,d){
  return (sheet?.items||[]).flatMap(({row,at})=>{
   const [num,name,start,len,...prices]=row
   const totals=prices.map((p,i)=>!p?Infinity:i===3?p:p*n)
   const cost=Math.min(...totals)
   if(!Number.isFinite(cost))return []
   return [{num,name,start,end:Stations.arrival(a,b,d,start,len),at,cost,seat:['Coach','Business','First','Room'][totals.indexOf(cost)]}]
  }).sort((a,b)=>a.cost-b.cost||a.start-b.start)
 }
 function compare(db,trip,now){
  const data=clean(db,now)
  const {from,to,out,back,adults}=trip
  const a=data[RailReader.sourceKey(from,to,out,adults)]
  const b=back?data[RailReader.sourceKey(to,from,back,adults)]:null
  const go=trains(a,adults,from,to,out),ret=trains(b,adults,to,from,back)
  const offset=(Date.parse(back)-Date.parse(out))/60000
  const combined=!!(back&&a&&b)
  const options=[]
  if(combined){
   for(const x of go)for(const y of ret){
    if(y.start+offset<=x.end)continue
    options.push({x,y,cost:x.cost+y.cost,at:Math.min(x.at,y.at)})
   }
   options.sort((m,n)=>m.cost-n.cost||(n.y.start-n.x.end)-(m.y.start-m.x.end))
  }else for(const x of a?go:ret)options.push({x,cost:x.cost,at:x.at})
  return {a,b,options,combined}
 }
 return {merge,compare,clean,ttl}
})()
