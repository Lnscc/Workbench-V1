// A single raster page. Offsets count bytes (including the binary JPEG stream).
function pdfPage(jpeg, width, height) {
  const scale = 842 / Math.max(width, height)
  const w = (width * scale).toFixed(3), h = (height * scale).toFixed(3)
  const chunks = [], offsets = [0]
  let size = 0
  function write(data) {
    chunks.push(data)
    size += typeof data === 'string' ? data.length : data.size
  }
  function object(id, metadata, stream) {
    offsets.push(size)
    write(`${id} 0 obj\n<< ${metadata} >>\n`)
    if (stream) {
      write('stream\n')
      write(stream)
      write('\nendstream\n')
    }
    write('endobj\n')
  }
  write('%PDF-1.4\n')
  object(1, '/Type /Catalog /Pages 2 0 R')
  object(2, '/Type /Pages /Kids [3 0 R] /Count 1')
  object(3, `/Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Photo 4 0 R >> >> /Contents 5 0 R`)
  object(4, `/Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.size}`, jpeg)
  const commands = `q\n${w} 0 0 ${h} 0 0 cm\n/Photo Do\nQ`
  object(5, '/Length ' + commands.length, commands)
  const start = size
  write('xref\n0 6\n0000000000 65535 f \n')
  for (const n of offsets.slice(1)) write(String(n).padStart(10,'0') + ' 00000 n \n')
  write(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`)
  return new Blob(chunks, {type:'application/pdf'})
}

function el(tag, props = {}, parent) {
  const node = Object.assign(document.createElement(tag), props)
  parent?.append(node)
  return node
}
function color(value, fallback = '#4576d8') {
  return /^#[a-f0-9]{6}$/i.test(value) ? value : fallback
}
function validLink(value) {
  try {
    const url = new URL(value)
    if (['http:', 'https:'].includes(url.protocol)) return url.href
  } catch {}
  return ''
}

export const types = {
  note:'Notiz', text:'Text', color:'Farbpalette', shape:'Form', arrow:'Pfeil',
  draw:'Freihand', frame:'Rahmen', table:'Tabelle', checklist:'Checkliste',
  compare:'Vorher / Nachher', link:'Link', web:'Webseite', bookmark:'Lesezeichen'
}
const mime = {
  jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',gif:'image/gif',svg:'image/svg+xml',
  avif:'image/avif',webp:'image/webp',webm:'video/webm',mp4:'video/mp4',ogv:'video/ogg',
  mov:'video/quicktime',mp3:'audio/mpeg',wav:'audio/wav',ogg:'audio/ogg',m4a:'audio/mp4',
  flac:'audio/flac',pdf:'application/pdf',obj:'model/obj',glb:'model/gltf-binary',
  gltf:'model/gltf+json',stl:'model/stl'
}
export function make(k) {
  const item = { k,t:types[k] || '', body:'', w:270,h:190 }
  const defaults = {
    note:{bg:'#fff0af'}, color:{colors:['#17334a','#20716a','#f7dcaa','#e57a44','#ce4455'],h:130},
    shape:{shape:'Rechteck',bg:'#5780db'}, frame:{w:540,h:380}, arrow:{w:220,h:70},
    draw:{strokes:[]}, table:{body:'Name;Status\nMotiv;Offen\nEntwurf;In Arbeit'},
    checklist:{body:'[ ] Referenzen sammeln\n[ ] Entwurf erstellen'},compare:{split:50,w:340,h:230}
  }
  return {...item,...defaults[k]}
}

export async function fromFile(file) {
  const ext = file.name.toLowerCase().split('.').pop()
  let type = Object.hasOwn(mime,ext) ? mime[ext] : ''
  if (Object.values(mime).includes(file.type) || file.type === 'audio/webm') type = file.type
  if (!file.size || !type) throw Error('Leere oder nicht unterstützte Datei: ' + file.name)
  const src = await new Promise((resolve,reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(Error('Datei nicht lesbar'))
    reader.onload = () => resolve(reader.result)
    reader.readAsDataURL(file.slice(0,file.size,type))
  })
  const k = type === 'application/pdf' ? 'pdf' : type.split('/')[0]
  const item = {...make(k),src,t:file.name,w:320,h:k==='audio'?110:210}
  if (k === 'image') {
    const img = new Image()
    img.src = src
    await img.decode()
    item.h = Math.max(70,Math.min(600, Math.round(item.w*img.naturalHeight/img.naturalWidth)))
  }
  return item
}

function presentable(item) {
  if (typeof item?.src !== 'string') return ''
  const media = /^data:(image\/(?:jpeg|png|gif|webp|avif|svg\+xml)|video\/(?:mp4|webm|ogg|quicktime)|audio\/(?:mpeg|wav|mp4|flac|ogg|webm));base64,/i.exec(item.src)
  return media?.[1].split('/')[0] || (/^art[0-3]\.jpg$/.test(item.src) ? 'image' : '')
}
// Draw a bounded OBJ wireframe without loading textures or external materials.
function wireframe(g, o, w, h) {
  if (!o.src?.startsWith('data:model/obj;base64,') || o.src.length>4_000_000) return false
  const vertices=[], paths=[]
  const angle=Number(o.angle??30)*Math.PI/180
  const sin=Math.sin(angle), cos=Math.cos(angle)
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity
  try {
    const source=atob(o.src.split(',')[1])
    for (const raw of source.split('\n')) {
      if (vertices.length>50000 || paths.length>25000) return false
      const line=raw.trim()
      if (/^v\s/.test(line)) {
        const [x,y,z]=line.split(/\s+/).slice(1,4).map(Number)
        const u=x*cos-z*sin, v=(x*sin+z*cos)*.4-y
        if(!Number.isFinite(u+v))return false
        vertices.push([u,v])
        minX=Math.min(minX,u);minY=Math.min(minY,v)
        maxX=Math.max(maxX,u);maxY=Math.max(maxY,v)
      } else if (/^f\s/.test(line)) {
        paths.push(line.split(/\s+/).slice(1,65).map(s=>{
          const index=Number(s.split('/')[0])
          return index<0?vertices.length+index:index-1
        }))
      }
    }
  } catch {return false}
  if (!paths.length || !vertices.length) return false
  const scale=.8*Math.min(w/Math.max(.0001,maxX-minX),h/Math.max(.0001,maxY-minY))
  g.fillStyle='#18273b';g.fillRect(0,0,w,h)
  g.strokeStyle='#7edce9'
  g.lineWidth=1.2
  g.beginPath()
  for (const path of paths) {
    if (path.length<2 || path.some(i=>!vertices[i])) continue
    path.forEach((v,i)=>{
      const [x,y]=vertices[v]
      const u=w/2+scale*(x-(minX+maxX)/2), t=h/2+scale*(y-(minY+maxY)/2)
      if (!i)g.moveTo(u,t)
      else g.lineTo(u,t)
    })
    g.closePath()
  }
  g.stroke()
  return true
}
function strokes(g,o,w,h) {
  g.strokeStyle = color(o.bg)
  g.lineWidth = Math.max(1,w/90)
  g.lineCap = g.lineJoin = 'round'
  for (const line of Array.isArray(o.strokes) ? o.strokes : []) {
    if (!Array.isArray(line)) continue
    g.beginPath()
    for (const point of line) if (Array.isArray(point)) g.lineTo(point[0]*w, point[1]*h)
    g.stroke()
  }
}
function graphic(g,o,w,h) {
  g.fillStyle = g.strokeStyle = color(o.bg)
  g.lineWidth = 3
  if (o.k === 'draw') return strokes(g,o,w,h)
  if (o.k === 'frame') {
    g.strokeRect(2,2,w-4,h-4)
    g.font = 'bold 14px sans-serif'
    g.fillText(o.t,12,23,w-24)
    return
  }
  g.beginPath()
  if (o.k === 'arrow') {
    if (o.reverse) { g.translate(w,0); g.scale(-1,1) }
    const a = Math.min(20,h/2,w/4)
    g.moveTo(4,h/2); g.lineTo(w-4,h/2)
    g.moveTo(w-4-a,h/2-a); g.lineTo(w-4,h/2); g.lineTo(w-4-a,h/2+a)
    g.lineWidth = 5
    g.stroke()
  } else {
    if (o.shape === 'Ellipse') g.ellipse(w/2,h/2,w/2,h/2,0,0,2*Math.PI)
    else if (o.shape === 'Dreieck') { g.moveTo(w/2,0); g.lineTo(w,h); g.lineTo(0,h) }
    else g.roundRect(0,0,w,h,Math.min(15,w/4,h/4))
    g.fill()
  }
}
const graphics = ['shape','arrow','draw','frame']
const links = ['web','link','bookmark']
const caption = o => {
  if (o.k === 'model') return '3D-Modell · Keine eingebettete Vorschau'
  if (o.k === 'pdf') return 'PDF · Zum Lesen herunterladen'
  if (links.includes(o.k)) return validLink(o.body) || 'Adresse unter Eigenschaften eintragen'
  if (presentable(o) === 'audio') return 'Audio'
  return String(o.body || '')
}
function cells(o) {
  return String(o.body || '').split('\n').map(line=>line.split(';'))
}
function comparison(o,items) {
  const images = items.filter(i=>presentable(i)==='image')
  return [images.find(i=>i.id===o.leftId) || images[0],images.find(i=>i.id===o.rightId) || images[1]]
}

export function render(container,o,api) {
  const root = el('div',{className:'wm-root'},container)
  const media = presentable(o)
  if (media) {
    const tag = media==='image' ? 'img' : media
    if (media==='audio') el('strong',{textContent:o.t},root)
    const preview = el(tag,{alt:o.t,draggable:false,controls:true,preload:'metadata'},root)
    preview.onerror = () => preview.replaceWith('Vorschau nicht verfügbar')
    preview.src = o.src
    return
  }
  if (o.k === 'model') {
    const canvas=el('canvas',{width:Math.min(1024,o.w),height:Math.min(1024,o.h)})
    if(wireframe(canvas.getContext('2d'),o,canvas.width,canvas.height)) {
      root.append(canvas)
      return
    }
  }
  if (graphics.includes(o.k)) {
    const canvas=el('canvas',{width:Math.max(1,Math.min(2048,o.w)),height:Math.max(1,Math.min(2048,o.h))},root)
    graphic(canvas.getContext('2d'),o,canvas.width,canvas.height)
    return
  }
  if (o.k === 'compare') {
    const [a,b]=comparison(o,api.board().items)
    if (!a || !b) { root.textContent='Zwei Bilder auf diesem Board hinzufügen'; return }
    el('img',{src:b.src,draggable:false},root)
    const left=el('img',{src:a.src,draggable:false,className:'wm-overlay'},root)
    const slider=el('input',{type:'range',min:0,max:100,value:o.split??50,ariaLabel:'Vergleich'},root)
    slider.oninput = () => left.style.clipPath='inset(0 '+(100-slider.value)+'% 0 0)'
    slider.oninput()
    slider.onchange = () => {o.split=+slider.value; api.change()}
    return
  }
  root.classList.add('wm-sheet')
  if (o.k==='note') {
    root.style.background=color(o.bg,'#fff0af')
    root.style.color='#252733'
  }
  el('strong',{textContent:o.t},root)
  if (o.k==='color') {
    const swatches = el('div',{className:'wm-colors'},root)
    for (const c of o.colors || []) {
      const btn=el('button',{title:String(c),ariaLabel:String(c)},swatches)
      btn.style.background=color(c)
      btn.onclick=async()=>{try{await navigator.clipboard.writeText(c);api.toast(c+' kopiert')}catch{api.toast(c)}}
    }
  } else if (o.k==='table') {
    const table=el('table',{},root)
    cells(o).forEach((row,i)=>{
      const tr=el('tr',{},table)
      row.forEach(value=>el(i?'td':'th',{textContent:value},tr))
    })
  } else if (o.k==='checklist') {
    const lines=String(o.body||'').split('\n')
    lines.forEach((line,i)=>{
      const label=el('label',{},root)
      const checkbox=el('input',{type:'checkbox',checked:/^\[x\]/i.test(line)},label)
      const text=line.replace(/^\[[ x]\]\s*/i,'')
      label.append(text)
      checkbox.onchange=()=>{
        lines[i]=(checkbox.checked?'[x] ':'[ ] ')+text
        o.body=lines.join('\n')
        api.change()
      }
    })
  } else if (links.includes(o.k) && validLink(o.body)) {
    el('a',{href:validLink(o.body),target:'_blank',rel:'noopener noreferrer',textContent:validLink(o.body)},root)
    if (o.k==='web') el('small',{textContent:'Extern öffnen · keine eingebettete Vorschau'},root)
  } else root.append(caption(o))
}


export function properties(container,o,api) {
  const panel=el('div',{className:'wm-fields'},container)
  function field(key,label,kind='text',options) {
    const wrap=el('label',{textContent:label},panel)
    const control=el(options?'select':kind==='textarea'?'textarea':'input',{},wrap)
    if (options) for (const [value,name] of options) control.add(new Option(name,value))
    else if (kind!=='textarea') control.type=kind
    control.value=kind==='color'?color(o[key]):(o[key]??'')
    control.onchange=()=>{
      if (kind==='url' && !control.checkValidity()) return api.toast('Bitte eine vollständige URL eingeben')
      o[key]=control.value
      api.change()
    }
    return control
  }
  field('t','Titel')
  if (['note','text','table','checklist'].includes(o.k)) {
    const hint = o.k==='table'?'Spalten mit ; trennen':o.k==='checklist'?'Eine Aufgabe je Zeile':'Inhalt'
    field('body',hint,'textarea')
  }
  if (links.includes(o.k)) field('body','Webadresse','url').placeholder='https://…'
  if (o.k==='shape') field('shape','Form','select',['Rechteck','Ellipse','Dreieck'].map(s=>[s,s]))
  if (o.k==='arrow') el('button',{textContent:'Richtung umkehren',onclick:()=>{o.reverse=!o.reverse;api.change()}},panel)
  if (graphics.includes(o.k) || o.k==='note') field('bg','Farbe','color')
  if (o.k==='color') {
    const row=el('div',{className:'wm-colors'},panel)
    o.colors.forEach((value,i)=>el('input',{type:'color',value:color(value),ariaLabel:'Farbe '+(i+1),
      onchange:e=>{o.colors[i]=e.target.value; api.change()}},row))
  }
  if (o.k==='draw') {
    el('small',{textContent:'Hier zeichnen · Striche erscheinen auf dem Board'},panel)
    const pad=el('canvas',{width:480,height:340},panel)
    const g=pad.getContext('2d')
    let line
    function point(e) {
      const r=pad.getBoundingClientRect()
      return [(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height]
    }
    function repaint(){
      g.clearRect(0,0,pad.width,pad.height)
      strokes(g,o,pad.width,pad.height)
    }
    repaint()
    pad.onpointerdown=e=>{
      pad.setPointerCapture(e.pointerId)
      line=[point(e)]
      ;(o.strokes??=[]).push(line)
    }
    pad.onpointermove=e=>{if(line){line.push(point(e));repaint()}}
    pad.onpointerup=pad.onpointercancel=()=>{if(line){line=null;api.change()}}
    el('button',{textContent:'Letzten Strich entfernen',onclick:()=>{o.strokes?.pop();api.change()}},panel)
  }
  if (o.k==='compare') {
    const images=api.board().items.filter(i=>presentable(i)==='image')
    const options=images.map(i=>[i.id,i.t])
    for(const [key,label] of [['leftId','Vorher'],['rightId','Nachher']]) {
      field(key,label,'select',options).value=o[key]||images[key==='leftId'?0:1]?.id||''
    }
  }
  if (['model','pdf'].includes(o.k) && /^data:(application\/pdf|model\/(obj|gltf-binary|gltf\+json|stl));base64,/i.test(o.src)){
    if(o.src.startsWith('data:model/obj;')) {
      const angle=field('angle','Ansicht drehen','range')
      angle.min=-180; angle.max=180
      angle.value=o.angle??30
    }
    const ext={'application/pdf':'pdf','model/obj':'obj','model/gltf-binary':'glb','model/gltf+json':'gltf','model/stl':'stl'}
    const suffix=ext[o.src.slice(5,o.src.indexOf(';')).toLowerCase()]
    const title=String(o.t||'Datei').replace(/[\\/:*?"<>|]/g,'-').replace(/\.[^.]+$/,'')
    const download=el('a',{href:o.src,download:title+'.'+suffix,textContent:'Datei herunterladen'},panel)
    download.onclick=e=>e.stopPropagation()
  }
}

async function frame(o) {
  if (presentable(o)==='image') {
    const img=new Image()
    img.src=o.src
    await img.decode()
    return img
  }
  const vid=el('video',{muted:true,preload:'auto'})
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Video nicht lesbar')),5000)
    vid.onloadeddata=()=>{clearTimeout(timer);resolve()}
    vid.onerror=()=>{clearTimeout(timer);reject(Error('Video nicht lesbar'))}
    vid.src=o.src
  })
  return vid
}

async function drawCard(g,o,items) {
  const {w,h}=o
  g.beginPath();g.rect(0,0,w,h);g.clip()
  if(graphics.includes(o.k)) return graphic(g,o,w,h)
  if(o.k==='model' && wireframe(g,o,w,h)) return
  g.fillStyle=o.k==='note'?color(o.bg,'#fff0af'):'#ffffff'
  g.fillRect(0,0,w,h)
  let description=caption(o)
  if (['image','video'].includes(presentable(o)) || o.k==='compare') {
    const list=o.k==='compare'?comparison(o,items):[o]
    try {
      for (const item of list.reverse()) {
        if (!item) throw Error()
        const image=await frame(item)
        if (list.length===2 && item===list[1]){
          g.beginPath();g.rect(0,0,w*(o.split??50)/100,h);g.clip()
        }
        const iw=image.videoWidth||image.naturalWidth,ih=image.videoHeight||image.naturalHeight
        const scale=Math.max(w/iw,h/ih)
        g.drawImage(image,(w-iw*scale)/2,(h-ih*scale)/2,iw*scale,ih*scale)
      }
      return
    } catch { description='Vorschau nicht verfügbar' }
  }
  g.fillStyle='#242733'
  g.font='bold 17px sans-serif'
  const space=Math.max(1,w-28)
  g.fillText(String(o.t||''),14,26,space)
  g.font='14px sans-serif'
  if (o.k==='color'){
    const step=space/Math.max(1,o.colors.length)
    o.colors.forEach((c,i)=>{
      g.fillStyle=color(c)
      g.fillRect(14+i*step,40,step,h-54)
    })
  } else if (o.k==='table'){
    const rows=cells(o),step=space/rows.reduce((n,row)=>Math.max(n,row.length),1)
    g.strokeStyle='#d5d9de'
    rows.forEach((row,i)=>row.forEach((s,j)=>{
      g.strokeRect(14+step*j,40+25*i,step,25)
      g.fillText(s,18+step*j,57+25*i,Math.max(1,step-8))
    }))
  } else {
    let y=50
    for (const line of description.split('\n')) {
      let text=''
      for (const word of line.split(' ')) {
        if (text && g.measureText(text+' '+word).width>space) {
          g.fillText(text,14,y,space);text='';y+=20
        }
        text+=text?' '+word:word
        if(y>h)return
      }
      g.fillText(text,14,y,space);y+=20
    }
  }
}

export async function exportBoard(board,format) {
  if(!['png','jpeg','pdf'].includes(format))throw Error('Unbekanntes Format')
  const items=board.items
  if(!items.length)throw Error('Das Board ist leer')
  const l=Math.min(...items.map(o=>o.x))-36,top=Math.min(...items.map(o=>o.y))-36
  const w=Math.max(...items.map(o=>o.x+o.w))-l+36,h=Math.max(...items.map(o=>o.y+o.h))-top+36
  const scale=Math.min(2,5000/Math.max(w,h))
  const canvas=el('canvas',{width:Math.ceil(w*scale),height:Math.ceil(h*scale)})
  const g=canvas.getContext('2d')
  g.fillStyle='#f6f7fa';g.fillRect(0,0,canvas.width,canvas.height)
  g.scale(scale,scale); g.translate(-l,-top)
  for(const item of items) {
    g.save()
    g.translate(item.x,item.y)
    await drawCard(g,item,items)
    g.restore()
  }
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,format==='png'?'image/png':'image/jpeg',.95))
  if (!blob) throw Error('Export nicht möglich')
  const result=format==='pdf'?pdfPage(blob,canvas.width,canvas.height):blob
  const url=URL.createObjectURL(result)
  el('a',{href:url,download:board.name+'.'+format}).click()
  setTimeout(()=>URL.revokeObjectURL(url),60000)
  return result
}
