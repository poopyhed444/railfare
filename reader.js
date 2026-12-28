// Browser-only fare parser shared by the viewer and the Chrome extension.
const RailReader=(()=>{
const dateAt=d=>new Date(d+'T12:00:00Z');
const iso=d=>d.toISOString().slice(0,10);
const fmt=(d,o)=>new Intl.DateTimeFormat('en-US',{timeZone:'UTC',...o}).format(dateAt(d));
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York'}).format(new Date());
function sourceKey(from,to,date,adults){
 if(!Stations.valid(from,to)||![1,2].includes(adults))throw Error('Use two distinct stations and one or two adults.')
 if(!Stations.legacy(from,to))return ['r',from,to,adults,date].join('-')
 return (from==='NWK'||to==='NWK'?'nw-':'')+(adults===2?'pair-':'')+(from==='BAL'?1:0)+'-'+date
}
function sheetDetails(key){
 if(typeof key!=='string')return null
 const m=key.match(/^r-([A-Z]{3})-([A-Z]{3})-([12])-(20\d\d-\d\d-\d\d)$/)
 const old=key.match(/^(nw-)?(pair-)?([01])-(20\d\d-\d\d-\d\d)$/)
 if(!m&&!old)return null
 const date=(m||old)[4]
 if(!Number.isFinite(+dateAt(date))||iso(dateAt(date))!==date)return null
 if(m)return Stations.valid(m[1],m[2])&&!Stations.legacy(m[1],m[2])?{from:m[1],to:m[2],date,adults:+m[3]}:null
 const [,nw,two,k]=old,gate=nw?'NWK':'NYP'
 return {from:+k?'BAL':gate,to:+k?gate:'BAL',date,adults:two?2:1}
}
function parsePage(body,from,to,date){
 const matches=Array.from(body.matchAll(/\bDEPARTS (\d{1,2}):(\d\d)\s*([ap])(?:m)?\s+((?:\d+\s*d(?:ays?)?\s*)?(?:\d+\s*h(?:ours?|rs?)?\s*)?(?:\d+\s*m(?:in(?:ute)?s?)?\s*)?)(?:\d+ Segments? )?ARRIVES (\d{1,2}):(\d\d)\s*([ap])/gi))
 const minutes=(h,m,a)=>(+h%12)*60+Number(m)+(a.toLowerCase()==='p'?720:0)
 if(!matches.length||matches.length!==body.split(/\bDEPARTS\b/i).length-1)throw Error('Incomplete train list.')
 const rows=matches.map(([_,h,m,ap,duration,ah,am,aap],idx)=>{
  const prior=body.slice(Math.max(0,matches[idx].index-88),matches[idx].index).trim()
  const service=prior.match(/\b(Mixed Service|Multiple Trains|Connecting Service|Multiple Services|Multiple Segments)$/i)
  const train=prior.match(/(?:^|[^$\d.,])\b(\d{1,5})\s*([a-z][a-z .'’&/–-]{0,65})?$/i)
  const number=service?'':train?.[1]||''
  const name=service?.[1]||train?.[2]?.trim()||'Amtrak'
  if(!number&&!service)throw Error('Missing train number or connection type.')
  const unit=u=>Number(duration.match(new RegExp('(\\d+)\\s*'+u,'i'))?.[1]||0)
  const dur=unit('d')*1440+unit('h')*60+unit('m')
  if(!+h||+h>12||!+ah||+ah>12||+m>59||+am>59||!dur||dur>10080)throw Error('Check the times on the Amtrak page.')
  const start=minutes(h,m,ap),tail=body.slice(matches[idx].index,matches[idx+1]?.index??body.length)
  const prices=['Coach','Business','First','Private Rooms?'].map(c=>Number(tail.match(new RegExp('\\b'+c+'(?: Class)? (?:from )?\\$\\s*((?:\\d{1,2},\\d{3}|\\d{1,5})(?:\\.\\d{2})?)(?![.,\\d])','i'))?.[1].replace(',','')||0))
  const end=Stations.arrival(from,to,date,start,dur)
  if(((end%1440)+1440)%1440!==minutes(ah,am,aap)||!prices.some(Boolean)&&!/sold out/i.test(tail))throw Error('Unverified time or price.')
  return [number,name,start,dur,...prices]
 })
 const range=body.match(/Showing (\d+)\s*[-–]\s*(\d+) of (\d+)/i)
 if(range&&(+range[1]<1||+range[2]>+range[3]||rows.length!==range[2]-range[1]+1))throw Error('Some listings are missing.')
 return {rows,total:range?+range[3]:rows.length}
}
function routeFor(header,body){
 const heading=header.match(/\b([A-Z]{3})\s+(?:to\s+|→\s*)?([A-Z]{3})\s*$/)
 const list=body.match(/^\s*([A-Z]{3})\s+(?:to|→)\s+([A-Z]{3})\b/)
 if(!heading&&!list)throw Error('Missing station codes.')
 let [,a,b]=heading||list
 if(!Stations.valid(a,b))throw Error('Unknown route.')
 const words=header.slice(0,heading?.index).split(/\s+to\s+/i)
 if(words.length>=2){
  const left=Stations.fold(words.at(-2)),right=Stations.fold(words.at(-1))
  const has=(text,code)=>{
   const s=Stations.get(code)
   return [s.city,s.title,...s.names.filter(n=>n.length>3),code].some(v=>(' '+text+' ').includes(' '+Stations.fold(v)+' '))
  }
  const correct=has(left,a)&&has(right,b),backwards=has(left,b)&&has(right,a)
  if(!correct&&backwards)[a,b]=[b,a]
  else if(!correct)throw Error('Inconsistent cities and station codes.')
 }
 if(list&&(a!==list[1]||b!==list[2]))throw Error('Conflicting direction.')
 return [a,b]
}
function fareDate(text,stamp){
 const months='January February March April May June July August September October November December'.split(' ');
 const match=text.match(/\b(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday),? (January|February|March|April|May|June|July|August|September|October|November|December) (\d{1,2})\b(?:,? (20\d\d)\b)?/);
 if(!match)throw Error('Include the full departure date.');
 const [,wd,m,d,y]=match,year=+stamp.slice(0,4);
 const years=y?[+y]:[year,year+1,year-1];
 const value=years.map(n=>n+'-'+String(months.indexOf(m)+1).padStart(2,'0')+'-'+d.padStart(2,'0')).find(date=>Number.isFinite(+dateAt(date))&&iso(dateAt(date))===date&&fmt(date,{weekday:'long'})===wd);
 if(!value)throw Error('The day and date don’t match. Include the travel year.');
 return value
}
function fromText(text,stamp){
 // Round trips also show a collapsed leg with a second heading and no listings.
 // Associate each visible train list with its own nearest route and service date.
 const pages=text.replace(/\s+/g,' ').replace(/Showing (\d+)\s*[-–]\s*(\d+) of (\d+)/gi,'Showing $1 - $2 of $3\n').trim().split('\n');
 const parsed=[];
 for(const page of pages){
  if(!/Compare Fare Types/i.test(page)||!(/\bDEPARTS\b/i.test(page)))continue;
  const count=[...page.matchAll(/\b(\d+)\s*(?:Pass Rider\s*)?Travelers?\b/gi)];
  if(!count.length||count.some(c=>c[1]!==count[0][1]))throw Error('Include the stations and traveler count.');
  const adults=+count[0][1];
  if(![1,2].includes(adults))throw Error('Choose one or two adults.');
  const parts=page.split(/Compare Fare Types/i);
  const populated=parts.map((part,i)=>i&&/\bDEPARTS\b/i.test(part)?i:0).filter(Boolean);
  if(populated.length!==1)throw Error('Copy one results page at a time with its listing count.');
  const section=populated[0],prefix=parts[section-1];
  const header=prefix.split(/\b(?:Departure|Return)\b/i).at(-1).trim()
  const [from,to]=routeFor(header,parts[section])
  const date=fareDate(header,stamp)
  const result=parsePage(parts[section],from,to,date)
  parsed.push({key:sourceKey(from,to,date,adults),...result,updated:stamp})
 }
 return parsed
}
return {sourceKey,sheetDetails,parsePage,fromText,today}
})()
