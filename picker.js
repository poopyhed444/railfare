'use strict'
function stationPicker(key){
 const input=$(key),menu=$(key+'Menu')
 let matches=[],index=0,dirty=false
 function show(){
  const s=Stations.get(trip[key])
  $(key+'Code').textContent=(key==='from'?'From':'To')+' · '+s.code+(s.bus?' · Bus':'')
  input.value=s.title
  input.title=[s.title,s.facility,s.code].filter(Boolean).join(' · ')
  input.setAttribute('aria-invalid','false')
  dirty=false
 }
 function close(){
  menu.hidden=true
  input.setAttribute('aria-expanded','false')
  input.removeAttribute('aria-activedescendant')
 }
 function highlight(i){
  index=i
  Array.from(menu.children).forEach((el,j)=>el.setAttribute('aria-selected',i===j))
  if(matches[i]){
   input.setAttribute('aria-activedescendant',key+'Opt'+i)
   menu.children[i].scrollIntoView({block:'nearest'})
  }else input.removeAttribute('aria-activedescendant')
 }
 function suggest(q){
  matches=Stations.find(q,30)
  menu.replaceChildren()
  matches.forEach((s,i)=>{
   const row=create('div',undefined,'choice')
   row.id=key+'Opt'+i
   row.setAttribute('role','option')
   const info=create('div')
   info.append(create('strong',s.title),create('small',[s.bus?'Bus stop':'Rail station',s.facility].filter(Boolean).join(' · ')))
   row.append(info,create('b',s.code))
   row.onmousedown=e=>e.preventDefault()
   row.onclick=()=>select(s)
   menu.append(row)
  })
  if(!matches.length)menu.append(create('p','No matching Amtrak stop. Try a nearby city or a three-letter code.','empty'))
  menu.hidden=false;input.setAttribute('aria-expanded','true')
  highlight(q?0:matches.findIndex(s=>s.code===trip[key]))
  menu.scrollTop=0
 }
 function select(s){
  close();dirty=false
  change({[key]:s.code})
  input.blur()
 }
 input.onfocus=()=>{input.select();suggest(dirty?input.value:'')}
 input.onclick=()=>{if(menu.hidden)suggest(dirty?input.value:'')}
 input.oninput=()=>{
  dirty=true
  $(key+'Code').textContent=key==='from'?'From':'To'
  problem='Select a station from the list.'
  $('scan').disabled=$('open').disabled=$('full').disabled=true
  $('notice').textContent='';$('list').hidden=true
  suggest(input.value)
 }
 input.onkeydown=e=>{
  if(e.key==='Escape'){
   e.preventDefault();close();show();problem=trip.from===trip.to?'Choose two different stations.':'';render();input.blur()
  }else if(e.key==='ArrowDown'||e.key==='ArrowUp'){
   e.preventDefault()
   if(menu.hidden)suggest(dirty?input.value:'')
   if(matches.length)highlight((index+(e.key==='ArrowDown'?1:-1)+matches.length)%matches.length)
  }else if(e.key==='Enter'){
   e.preventDefault()
   if(!menu.hidden&&matches[index])select(matches[index])
  }
 }
 input.onblur=()=>{
  if(menu.hidden)return
  close()
  if(!dirty)return
  const code=Stations.resolve(input.value)
  if(code)select(Stations.get(code))
  else{
   // Restore the committed stop. A partially typed city must never launch a search.
   show()
   problem='Choose a '+(key==='from'?'departure':'destination')+' station from the list.'
   render()
  }
 }
 return {show,close}
}
function drawCalendar(local){
 const date=focusDate==='back'?trip.back:trip.out
 if(!month)month=date.slice(0,7)+'-01'
 const page=new Date(month),max=RailSearch.add(today,365)
 const shift=n=>new Date(Date.UTC(page.getUTCFullYear(),page.getUTCMonth()+n,1)).toISOString().slice(0,10)
 $('month').textContent=page.toLocaleString('en-US',{month:'long',year:'numeric',timeZone:'UTC'})
 $('prev').disabled=month.slice(0,7)<=(focusDate==='back'?trip.out:today).slice(0,7)
 $('next').disabled=shift(1)>max
 $('prev').onclick=()=>{month=shift(-1);drawCalendar(local)}
 $('next').onclick=()=>{month=shift(1);drawCalendar(local)}
 $('selectBack').hidden=trip.mode!=='round'
 for(const [id,d] of [['selectOut','out'],['selectBack','back']]){
  $(id).setAttribute('aria-pressed',focusDate===d)
  $(id).onclick=()=>{focusDate=d;month='';drawCalendar(local)}
 }
 const grid=$('grid')
 grid.replaceChildren()
 for(const day of ['Su','Mo','Tu','We','Th','Fr','Sa'])grid.append(create('small',day))
 for(let i=0;i<page.getUTCDay();i++)grid.append(create('span'))
 const end=shift(1)
 for(let day=month;day<end;day=RailSearch.add(day,1)){
  const button=create('button',String(+day.slice(-2)))
  button.type='button'
  button.disabled=day<(focusDate==='back'?trip.out:today)||day>max
  button.classList.toggle('picked',day===trip.out||day===trip.back)
  button.classList.toggle('between',day>trip.out&&day<trip.back)
  const next=focusDate==='back'?{...trip,back:day}:{...trip,out:day,back:trip.mode==='one'?'':trip.mode==='day'||day>trip.back?day:trip.back}
  const price=button.disabled?null:RailSearch.compare(local,next,filters).options[0]?.cost
  const returning=focusDate==='back'
  const count=price||button.disabled?0:RailRoutes.direct(returning?trip.to:trip.from,returning?trip.from:trip.to,day).length
  const text=price?money(price):count?count+' dir.':''
  if(count)button.classList.add('count')
  button.append(create('small',text))
  button.setAttribute('aria-label',smallDate(day)+(price?', from '+text:count?', '+count+' direct departures':''))
  button.title=button.getAttribute('aria-label')
  button.onclick=()=>{
   if(trip.mode==='round'&&focusDate==='out')focusDate='back'
   change(next)
  }
  grid.append(button)
 }
}
