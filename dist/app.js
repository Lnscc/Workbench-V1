import * as storage from './storage.js'
import * as flow from './flow.js'
import * as media from './media.js'

const $ = id => document.getElementById(id)
const uid = () => crypto.randomUUID()
const copy = structuredClone
const view = $('view'), world = $('world'), right = $('right')
let p, baseline, selected = new Set(), past=[], future=[], tabs=[]
let x=0,y=0,z=1, lines=true, drag, toastTimer, revision=0
const board = ()=>p.boards.find(b=>b.id===p.active)
const chosen = ()=>board().items.filter(i=>selected.has(i.id))
const nameOf = o=>o.t || media.types[o.k] || o.k
const el=(tag,parent,text)=>{
  const e=document.createElement(tag)
  if(text!=null)e.textContent=text
  parent.append(e)
  return e
}
function toast(message){
  $('toast').hidden=false
  $('toast').textContent=message
  clearTimeout(toastTimer)
  toastTimer=setTimeout(()=>$('toast').hidden=true,4200)
}
function guard(fn){
  return async (...args)=>{try{await fn(...args)}catch(e){console.error(e);toast(e.message)}}
}
function button(parent,label,fn,title=label){
  const b=el('button',parent,label)
  b.title=title
  b.onclick=guard(fn)
  return b
}
function menu(title,items){
  const d=el('dialog',document.body)
  d.className='palette-menu'
  el('h2',d,title)
  for(const [label,action] of items)button(d,label,()=>{d.close();return action()})
  el('hr',d)
  button(d,'Schließen',()=>d.close())
  d.onclose=()=>d.remove()
  d.showModal()
  return d
}
function persist(){
  const rev=++revision
  $('state').textContent='Speichert …'
  storage.save(p).then(()=>{
    if(rev===revision)$('state').textContent='Lokal gespeichert'
  }).catch(e=>{
    $('state').textContent='Speichern fehlgeschlagen'
    toast(e.message)
  })
}
function change(ids=[]){
  past.push(baseline)
  const mediaBytes=p.boards.reduce((sum,b)=>sum+b.items.reduce((n,i)=>n+(i.src?.length||0),0),0)
  const limit=Math.max(2,Math.min(30,Math.floor(96000000/Math.max(1,mediaBytes))))
  if(past.length>limit)past.splice(0,past.length-limit)
  future=[]
  baseline=copy(p)
  persist()
  if(ids.length)flow.changed(ids)
  render()
}
function restore(from,to){
  if(!from.length)return
  to.push(baseline)
  baseline=from.pop()
  p=copy(baseline)
  selected=new Set(chosen().map(i=>i.id))
  persist()
  render()
}
function open(pj){
  p=pj
  baseline=copy(p)
  selected.clear()
  past=[];future=[];tabs=[p.active]
  fit()
  render()
}
async function demo(){
  const images=await Promise.all([0,1,2,3].map(async n=>{
    const r=await fetch('art'+n+'.jpg')
    if(!r.ok)throw Error('Beispielbild fehlt')
    const blob=await r.blob()
    return new Promise((ok,fail)=>{
      const f=new FileReader()
      f.onload=()=>ok(f.result)
      f.onerror=fail
      f.readAsDataURL(blob)
    })
  }))
  const pic=(n,t,x,y,w,h)=>({id:uid(),k:'image',t,x,y,w,h,src:images[n]})
  const b={id:uid(),name:'Japan · Moodboard',parent:null,items:[
    pic(1,'Die Welle',0,0,280,280),
    {...media.make('note'),id:uid(),t:'Bildrichtung',body:'Kräftiges Rot, tiefes Blau und warmes Papierweiß.\n\nDie feine Körnung der Holzschnitte beibehalten.',x:0,y:300,w:280,h:220},
    {...pic(0,'Fuji im Abendlicht',300,0,400,400),fav:true,comments:['Der Kontrast zwischen Sonne und Berg passt perfekt zur Serie.']},
    {...media.make('color'),id:uid(),x:300,y:420,w:400,h:100},
    pic(2,'Laternen in Kyoto',720,0,280,300),pic(3,'Kranich',720,320,280,200)
  ]}
  return {version:1,id:uid(),name:'Japan · Bildstudie',active:b.id,boards:[b],assets:[]}
}
function select(id,multi=false){
  const i=board().items.find(o=>o.id===id)
  const ids=i?.group?board().items.filter(o=>o.group===i.group).map(o=>o.id):[id]
  const remove=multi&&selected.has(id)
  if(!multi)selected.clear()
  if(i)for(const key of ids)remove?selected.delete(key):selected.add(key)
  highlight()
  properties()
}
function add(data){
  const offset=(board().items.length%5)*16
  const i={w:270,h:190,...data,id:uid()}
  i.x=Math.round((usableWidth()/2-x)/z-i.w/2+offset)
  i.y=Math.round((view.clientHeight/2-y)/z-i.h/2+offset)
  board().items.push(i)
  selected=new Set([i.id])
  change()
  return i
}
const api={project:()=>p,board,open,add,change:()=>change(),toast,select,demo,jump(id){
  const source=p.boards.find(b=>b.items.some(i=>i.id===id))
  if(!source)return toast('Quelle fehlt')
  if(source!==board())activate(source.id)
  select(id)
  const item=source.items.find(i=>i.id===id)
  x=usableWidth()/2-(item.x+item.w/2)*z
  y=view.clientHeight/2-(item.y+item.h/2)*z
  transform()
}}
const mediaApi={...api,change:()=>change([...selected])}
function remove(){
  if(!selected.size)return
  const ids=[...selected]
  board().items=board().items.filter(i=>!selected.has(i.id))
  for(const b of p.boards)for(const i of b.items){
    if(i.inputs)i.inputs=i.inputs.filter(id=>!selected.has(id))
    for(const k of ['leftId','rightId','ref'])if(selected.has(i[k]))delete i[k]
  }
  selected.clear()
  change(ids)
}
function activate(id){
  if(!p.boards.some(b=>b.id===id))return toast('Board fehlt')
  drawer(false)
  p.active=id
  baseline.active=id
  selected.clear()
  fit()
  render()
  persist()
}
function newBoard(parent=null){
  const name=prompt('Boardname','Board '+(p.boards.length+1))?.trim()
  if(!name)return
  const id=uid()
  p.boards.push({id,name,parent,items:[]})
  p.active=id
  selected.clear()
  fit()
  change()
}
function overview(){
  const owners=new Map(p.boards.flatMap(b=>b.items.map(i=>[i.id,b])))
  const d=menu('Projektübersicht',[])
  for(const b of p.boards){
    const row=el('div',d)
    button(row,b.name,()=>{d.close();activate(b.id)})
    const sources=new Set(b.items.flatMap(i=>[...(i.inputs||[]).map(id=>owners.get(id)),p.boards.find(a=>a.id===i.boardId)]).filter(a=>a&&a!==b))
    for(const source of sources)button(row,'← '+source.name,()=>{d.close();activate(source.id)})
  }
}
function transform(){
  world.style.transform='translate('+x+'px,'+y+'px) scale('+z+')'
  view.style.backgroundPosition=x+'px '+y+'px'
  view.style.backgroundSize=24*z+'px '+24*z+'px'
  $('percent').textContent=Math.round(z*100)+' %'
}
function zoom(scale,px=view.clientWidth/2,py=view.clientHeight/2){
  const next=Math.max(.04,Math.min(5,scale))
  x=px-(px-x)*next/z;y=py-(py-y)*next/z;z=next
  transform()
}
function usableWidth(){return view.clientWidth-(view.clientWidth>=900?326:0)}
function fit(){
  const items=board().items
  if(!items.length){x=0;y=0;z=1;transform();return}
  const l=Math.min(...items.map(i=>i.x)),t=Math.min(...items.map(i=>i.y))
  const w=Math.max(...items.map(i=>i.x+i.w))-l,h=Math.max(...items.map(i=>i.y+i.h))-t
  z=Math.max(.01,Math.min(1.5,(usableWidth()-70)/w,(view.clientHeight-240)/h))
  x=(usableWidth()-w*z)/2-l*z;y=(view.clientHeight-h*z)/2-t*z
  transform()
}
function position(e,i){
  Object.assign(e.style,{left:i.x+'px',top:i.y+'px',width:i.w+'px',height:i.h+'px'})
}
function connections(){
  world.querySelector('svg.wires')?.remove()
  if(!lines)return
  const ns='http://www.w3.org/2000/svg'
  const svg=document.createElementNS(ns,'svg')
  svg.classList.add('wires')
  svg.style.cssText='position:absolute;overflow:visible;pointer-events:none'
  world.prepend(svg)
  for(const dst of board().items)for(const id of dst.inputs||[]){
    const src=board().items.find(i=>i.id===id)
    if(!src)continue
    const a=src.x+src.w,b=src.y+src.h/2,c=dst.x,d=dst.y+dst.h/2
    const path=document.createElementNS(ns,'path')
    path.setAttribute('d','M'+a+' '+b+' C'+(a+90)+' '+b+' '+(c-90)+' '+d+' '+c+' '+d)
    path.setAttribute('stroke','var(--accent)')
    path.setAttribute('stroke-width','3')
    path.setAttribute('fill','none')
    svg.append(path)
  }
}
function highlight(){
  for(const e of document.querySelectorAll('[data-item]')){
    const yes=selected.has(e.dataset.item)
    if(e.classList.contains('card')){
      e.classList.toggle('selected',yes)
      e.querySelector('.handle')?.remove()
      if(yes&&selected.size===1)el('div',e).className='handle'
    }else e.classList.toggle('active',yes)
  }
}
function render(){
  const b=board()
  $('project').textContent=p.name
  $('boardsToggle').textContent='▱  '+b.name+'  ⌄'
  $('boardsToggle').title='Boards und Ebenen'
  $('boards').replaceChildren()
  $('tabs').replaceChildren()
  $('layers').replaceChildren()
  world.replaceChildren()
  tabs=[...new Set([...tabs,p.active])].filter(id=>p.boards.some(a=>a.id===id))
  const tree=p.boards.filter(a=>!a.parent).map(a=>[a,0])
  while(tree.length){
    const [a,depth]=tree.shift()
    const btn=button($('boards'),(depth?'↳ ':'◇ ')+a.name,()=>activate(a.id))
    btn.style.paddingLeft=8+Math.min(5,depth)*10+'px'
    btn.classList.toggle('active',a===b)
    tree.unshift(...p.boards.filter(child=>child.parent===a.id).map(child=>[child,depth+1]))
  }
  for(const id of tabs){
    const a=p.boards.find(o=>o.id===id)
    button($('tabs'),a.name,()=>activate(id)).classList.toggle('active',a===b)
    if(tabs.length>1)button($('tabs'),'×',()=>{
      tabs=tabs.filter(key=>key!==id)
      a===b?activate(tabs.at(-1)):render()
    },'Tab schließen')
  }
  for(const i of b.items){
    const card=el('div',world)
    card.dataset.item=i.id;card.className='card'
    position(card,i)
    if(i.k==='ref')button(card,'↗ '+i.t,()=>activate(i.boardId))
    else media.render(card,i,mediaApi)
    if(i.fav||i.comments?.length)el('span',card,(i.fav?'★ ':'')+(i.comments?.length?'◌ '+i.comments.length:'')).className='badge'
    if(i.k==='node'){
      const label=el('span',card,'✦ '+nameOf(i))
      label.className='node-title'
    }
    const layer=button($('layers'),(i.k==='node'?'✦ ':i.group?'▦ ':'▫ ')+nameOf(i),e=>{select(i.id,e.shiftKey);drawer(false)})
    layer.dataset.item=i.id
    $('layers').prepend(layer)
  }
  $('empty').hidden=!!b.items.length
  $('counts').textContent=p.boards.length+(p.boards.length===1?' Board · ':' Boards · ')+b.items.length+' Elemente'
  $('undo').disabled=!past.length
  $('redo').disabled=!future.length
  connections()
  highlight()
  properties()
}
function asAsset(i){
  if(['image','video','audio','pdf','model'].includes(i.k))return i
  if(i.k!=='node'||!i.src)return
  const k=/^data:(image|video|audio)\//.exec(i.src)?.[1]
  if(k)return {k,t:nameOf(i),src:i.src,w:i.w,h:i.h}
}
function properties(){
  const list=chosen(),i=list[0]
  const expanded=right.querySelector('details[open]')?.dataset.image
  right.replaceChildren()
  right.hidden=!i
  const head=el('div',right)
  head.className='is-head'
  el('strong',head,i?(list.length>1?'Auswahl':({image:'Bild',node:'Workflow',ref:'Board'}[i.k]||media.types[i.k]||i.k)):'Einstellungen')
  button(head,'×',()=>select(null),'Schließen')
  if(!i){
    el('h2',right,'Arbeitsfläche')
    el('p',right,board().name)
    button(right,'Board umbenennen',()=>{
      const s=prompt('Boardname',board().name)?.trim()
      if(s){board().name=s;change()}
    })
    button(right,'Unterboard erstellen',()=>newBoard(p.active))
    button(right,'Board verknüpfen',()=>menu('Board auswählen',p.boards.filter(b=>b!==board()).map(b=>[b.name,()=>add({k:'ref',boardId:b.id,t:b.name,w:180,h:46})])))
    if(p.boards.length>1)button(right,'Board löschen',()=>{
      const old=board()
      if(!confirm('Board „'+old.name+'“ und seine Elemente löschen?'))return
      p.boards=p.boards.filter(b=>b!==old)
      const ids=new Set(old.items.map(o=>o.id))
      for(const b of p.boards){
        if(b.parent===old.id)b.parent=old.parent
        b.items=b.items.filter(o=>o.boardId!==old.id)
        for(const o of b.items)if(o.inputs)o.inputs=o.inputs.filter(key=>!ids.has(key))
      }
      p.active=p.boards[0].id;fit();change()
    })
    el('hr',right)
    el('h3',right,'Darstellung')
    const theme=el('select',right)
    theme.ariaLabel='Theme'
    for(const t of ['Minimal','Technical','Blueprint','Studio'])theme.add(new Option(t,t))
    theme.value=document.documentElement.dataset.theme
    theme.onchange=()=>localStorage.setItem('theme',document.documentElement.dataset.theme=theme.value)
    button(right,lines?'Verbindungen ausblenden':'Verbindungen anzeigen',()=>{lines=!lines;render()})
    button(right,'KI-Verbindungen',()=>flow.settings())
    button(right,'KI-Briefing',brief)
    el('hr',right)
    el('p',right,'Ziehen zum Verschieben · Mausrad zum Zoomen · F zeigt alles. Mit Umschalt mehrere Elemente auswählen. Rechtsklick startet eine Schnellaktion.')
    const link=el('a',right,'Bisherigen Editor öffnen')
    link.href='legacy.html';link.target='_blank'
    return
  }
  el('h2',right,list.length===1?nameOf(i):list.length+' ausgewählt')
  button(right,'✦ '+flow.quickLabel(list),()=>flow.quick(list)).className='primary'
  if(list.length===1){
    if(i.k==='image')palette(i)
    if(i.k==='node')flow.properties(right,i)
    else if(i.k!=='ref')media.properties(right,i,mediaApi)
    const row=el('div',right);row.className='row'
    for(const [key,title] of [['x','X'],['y','Y'],['w','Breite'],['h','Höhe']]){
      const lab=el('label',row,title)
      lab.style.width='47%'
      const n=el('input',lab);n.type='number';n.value=Math.round(i[key])
      n.onchange=()=>{if(Number.isFinite(n.valueAsNumber)){i[key]=Math.max('wh'.includes(key)?30:-100000,Math.min(100000,n.valueAsNumber));change()}}
    }
    button(right,i.fav?'★ Favorit entfernen':'☆ Als Favorit markieren',()=>{i.fav=!i.fav;change()})
    for(const c of i.comments||[])el('p',right,c)
    button(right,'Kommentar hinzufügen',()=>{
      const text=prompt('Kommentar')?.trim()
      if(text){(i.comments??=[]).push(text);change([i.id])}
    })
    const asset=asAsset(i)
    if(asset)button(right,'In Medienbibliothek',()=>{storage.addAsset(asset);change();toast('In Projektmedien abgelegt')})
    if(i.k==='node' && i.body){
      const output=el('textarea',right)
      output.readOnly=true
      output.value=i.body
      output.ariaLabel='Ergebnis'
      button(right,'Ergebnis kopieren',()=>navigator.clipboard.writeText(i.body))
    }
    if(i.k==='node' && asset)button(right,'Als eigenes Element einfügen',()=>add(asset))
  }else{
    button(right,'Gruppieren',()=>{const group=uid();list.forEach(o=>o.group=group);change()})
    if(list.some(o=>o.group))button(right,'Gruppe auflösen',()=>{list.forEach(o=>delete o.group);change()})
  }

  button(right,'Löschen',remove)
  if(list.length===1 && i.k==='image'){
    const fields=right.querySelector('.wm-fields')
    const row=right.querySelector('.row')
    const details=el('details',right)
    details.dataset.image=i.id
    details.open=expanded===i.id
    el('summary',details,'Eigenschaften und Kommentare')
    const [left,top]=row.children
    details.append(fields,left,top)
    while(row.nextElementSibling!==details)details.append(row.nextElementSibling)
    const fav=details.querySelector('button')
    fav.title=fav.textContent
    fav.textContent=i.fav?'★':'☆'
    head.insertBefore(fav,head.lastChild)
  }
}
function brief(){
  const d=menu('KI-Briefing',[])
  const txt=el('textarea',d)
  txt.value='Entwickle drei Entwürfe für '+board().name+'. Beachte Favoriten und Feedback.\n'+board().items.map(i=>[i.fav?'★':'',nameOf(i),i.body,...i.colors||[],...i.comments||[]].join(' ')).join('\n')
  button(d,'Text kopieren',()=>navigator.clipboard.writeText(txt.value))
}
const fingers = new Map()
let pinchStart
function span(){
  const [a,b]=[...fingers.values()]
  return Math.hypot(a.x-b.x,a.y-b.y)
}
function pointer(e){
  if(e.target.closest('button,input,textarea,select,video,audio,a,#zoom'))return
  if(e.pointerType==='touch'){
    fingers.set(e.pointerId,{x:e.clientX,y:e.clientY})
    view.setPointerCapture(e.pointerId)
    if(fingers.size>1){
      if(drag?.moved)change()
      drag=null
      pinchStart={span:Math.max(1,span()),z}
      return
    }
  }
  const card=e.target.closest('.card')
  const id=card?.dataset.item
  if(e.button===2)return
  if(id&&e.button===0){
    if(e.shiftKey||!selected.has(id))select(id,e.shiftKey)
    if(!selected.has(id))return
  }else select(null)
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,ox:x,oy:y,resize:e.target.matches('.handle'),
    list:chosen().map(i=>({i,start:{x:i.x,y:i.y,w:i.w,h:i.h},e:world.querySelector('[data-item="'+i.id+'"]')}))}
  view.setPointerCapture(e.pointerId)
}
view.onpointerdown=pointer
view.onpointermove=e=>{
  if(fingers.has(e.pointerId)){
    fingers.set(e.pointerId,{x:e.clientX,y:e.clientY})
    if(fingers.size===2){
      const [a,b]=[...fingers.values()],r=view.getBoundingClientRect()
      zoom(pinchStart.z*span()/pinchStart.span,(a.x+b.x)/2-r.left,(a.y+b.y)/2-r.top)
      return
    }
  }
  if(!drag||drag.id!==e.pointerId)return
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y
  if(!drag.list.length){x=drag.ox+dx;y=drag.oy+dy;transform();return}
  if(!dx&&!dy&&!drag.moved)return
  drag.moved=true
  for(const {i,start,e:element} of drag.list){
    if(drag.resize){i.w=Math.max(50,start.w+dx/z);i.h=Math.max(36,start.h+dy/z)}
    else{i.x=start.x+dx/z;i.y=start.y+dy/z}
    position(element,i)
  }
  connections()
}
view.onpointerup=view.onpointercancel=view.onlostpointercapture=e=>{
  fingers.delete(e.pointerId)
  if(drag?.id!==e.pointerId)return
  const done=drag;drag=null
  if(done.moved)change()
}
view.oncontextmenu=e=>{
  const card=e.target.closest('.card')
  if(!card)return
  e.preventDefault()
  const id=card.dataset.item
  if(!selected.has(id))select(id)
  menu('Auswahl',[['✦ '+flow.quickLabel(chosen()),()=>flow.quick(chosen())],['Löschen',remove]])
}
view.onwheel=e=>{
  e.preventDefault()
  const r=view.getBoundingClientRect()
  zoom(z*Math.exp(-e.deltaY*.0015),e.clientX-r.left,e.clientY-r.top)
}
async function ingest(files){
  for(const file of files){
    try{
      if(/\.(workbench|json)$/i.test(file.name))await storage.importFile(file)
      else add(await media.fromFile(file))
    }catch(error){toast(error.message)}
  }
}
$('files').onchange=e=>{ingest([...e.target.files]);e.target.value=''}
view.ondragover=e=>e.preventDefault()
view.ondrop=e=>{e.preventDefault();ingest([...e.dataTransfer.files])}
document.onpaste=e=>{if(!document.querySelector('dialog[open]')&&e.clipboardData.files.length)ingest([...e.clipboardData.files])}
document.onkeydown=e=>{
  if(e.target.closest('input,textarea,select,dialog,[contenteditable]')||document.querySelector('dialog[open]'))return
  const mod=e.ctrlKey||e.metaKey
  if(mod&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?restore(future,past):restore(past,future)}
  else if(mod&&e.key==='y')restore(future,past)
  else if(mod&&e.key==='s'){e.preventDefault();persist()}
  else if(e.key==='Delete')remove()
  else if(e.key==='Escape'){drawer(false);select(null)}
  else if(e.key==='f'&&!mod)fit()
}
function drawer(show){
  $('left').hidden=!show
  $('boardsToggle').setAttribute('aria-expanded',String(show))
}
function palette(item){
  const group=el('div',right)
  const img=new Image()
  img.onload=()=>{
    if(!group.isConnected)return
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=48
    const ctx=canvas.getContext('2d')
    ctx.drawImage(img,0,0,48,48)
    const data=ctx.getImageData(0,0,48,48).data
    const bins=new Map()
    for(let n=0;n<data.length;n+=4){
      if(data[n+3]<128)continue
      const rgb=Array.from(data.slice(n,n+3))
      const key=rgb.map(c=>c>>6).join()
      if(!bins.has(key))bins.set(key,{rgb,count:0})
      bins.get(key).count++
    }
    const colors=[...bins.values()].sort((a,b)=>b.count-a.count).slice(0,5)
    if(!colors.length)return
    el('small',group,'Farbpalette · zum Kopieren anklicken')
    const row=el('div',group)
    row.className='swatches'
    for(const {rgb} of colors){
      const hex='#'+rgb.map(v=>v.toString(16).padStart(2,'0')).join('')
      const swatch=button(row,'',async()=>{await navigator.clipboard.writeText(hex);toast(hex+' kopiert')},hex)
      swatch.style.background=hex
    }
  }
  img.src=item.src
}
function setup(){
  document.documentElement.dataset.theme=localStorage.getItem('theme')||'Minimal'
  $('platform').textContent=location.search.includes('desktop')?'Windows · Vorschau':'Web · Vorschau'
  $('project').onclick=guard(()=>storage.library())
  $('newboard').onclick=()=>newBoard()
  $('assets').onclick=guard(()=>storage.assets())
  button($('boardTools'),'Übersicht',overview)
  button($('boardTools'),'Verlauf',()=>storage.history())
  const tools=$('tools')
  $('boardsToggle').onclick=()=>drawer($('left').hidden)
  document.addEventListener('pointerdown',e=>{
    if(!e.target.closest('#left,#switcher,dialog'))drawer(false)
  })
  const note=()=>add(media.make('note'))
  const files=()=>$('files').click()
  function tool(label,path,fn){
    const b=button(tools,label,fn)
    b.insertAdjacentHTML('afterbegin','<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+path+'"/></svg>')
    return b
  }
  tool('Auswahl','M4 3l16 9-7 1-3 7z',()=>select(null)).className='primary'
  tool('Medien','M3 4h18v16H3z M3 16l5-6 5 6 3-3 5 5 M16 9h.1',()=>menu('Medien',[['Dateien importieren',files],['Projektmedien',()=>storage.assets()]]))
  tool('Notiz','M4 3h16v12l-6 6H4z M14 21v-6h6 M8 8h8 M8 12h4',note)
  tool('Text','M4 7V4h16v3 M12 4v16 M8 20h8',()=>add(media.make('text')))
  tool('Zeichnen','M3 21l1-5L17 3l4 4L8 20z M14 6l4 4',()=>add(media.make('draw')))
  tool('Formen','M3 3h12v12H3z M15 9a6 6 0 1 1-6 6',()=>menu('Formen und Elemente',Object.entries(media.types).map(([k,t])=>[t,()=>add(media.make(k))])))
  tool('Workflow','M2 3h7v6H2z M15 15h7v6h-7z M9 6h3v12h3',()=>flow.create())
  button($('empty'),'Medien importieren',files).className='primary'
  button($('empty'),'Notiz schreiben',note)
  const actions=$('actions')
  button(actions,'↶',()=>restore(past,future),'Rückgängig').id='undo'
  button(actions,'↷',()=>restore(future,past),'Wiederholen').id='redo'
  button(actions,'⚙',()=>{
    const show=right.hidden||selected.size
    select(null)
    right.hidden=!show
  },'Einstellungen und KI').id='settings'
  button($('actions'),'Exportieren',()=>menu('Exportieren',[
    ['Projekt (.workbench)',()=>storage.exportProject()],
    ...['png','jpeg','pdf'].map(f=>[f.toUpperCase(),()=>media.exportBoard(board(),f)])
  ])).className='primary'
  button($('zoom'),'−',()=>zoom(z/1.2),'Verkleinern')
  button($('zoom'),'100 %',()=>zoom(1),'Originalgröße').id='percent'
  button($('zoom'),'＋',()=>zoom(z*1.2),'Vergrößern')
  button($('zoom'),'⛶',fit,'Einpassen (F)')
}
try{
  setup()
  flow.init(api)
  open(await storage.init(api))
  $('state').textContent='Bereit'
  const result=new URLSearchParams(location.search).get('plan')
  if(!result && performance.getEntriesByType('navigation')[0]?.type==='navigate'){
    await storage.library()
  }
  if(result){
    toast(result==='ok'?'ChatGPT verbunden':'Anmeldung fehlgeschlagen oder abgebrochen')
    history.replaceState(null,'',location.port==='48322'?'/?desktop':'/')
  }
}catch(e){console.error(e);$('state').textContent='Start fehlgeschlagen: '+e.message}
