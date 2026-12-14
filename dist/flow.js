import {icon} from './icons.js';

/** Only a small text language runs inside a project. No JS, network or filesystem. */
function bounded(text) {
  if (text.length > 65536) throw Error('Ausgabe über 65.536 Zeichen');
  return text;
}

export function textScript(source, input) {
  let text = bounded(input);
  const lines = bounded(source).split('\n');
  if (lines.length > 64) throw Error('Höchstens 64 Zeilen erlaubt');
  for (const line of lines) {
    const [command, ...args] = line.trim().split(' ');
    const value = args.join(' ');
    switch (command) {
      case '': break;
      case 'upper': text = text.toUpperCase(); break;
      case 'lower': text = text.toLowerCase(); break;
      case 'trim': text = text.trim(); break;
      case 'prefix': text = value + ' ' + text; break;
      case 'suffix': text += ' ' + value; break;
      case 'replace': {
        const [from, to] = value.split(' => ');
        if (!from || to === undefined) throw Error('Syntax: replace Alt => Neu');
        const pieces = text.split(from);
        if (to.length * (pieces.length - 1) > 65536) throw Error('Ersetzung zu groß');
        text = pieces.join(to);
        break;
      }
      default: throw Error('Unbekannter Textbefehl: ' + command);
    }
    bounded(text);
  }
  return text;
}

async function local(service, endpoint, data, signal) {
  const port = service === 'Ollama' ? 11434 : 7860;
  let response;
  try {
    response = await fetch('http://127.0.0.1:' + port + endpoint, {
      method: data ? 'POST' : 'GET', signal,
      ...(data && {headers:{'Content-Type':'application/json'}, body:JSON.stringify(data)}),
      credentials:'omit', redirect:'error'
    });
  } catch (e) {
    signal.throwIfAborted();
    throw Error(service + ': lokalen Dienst und erlaubte Webadresse prüfen (Port ' + port + ')');
  }
  if (!response.ok) throw Error(service + ' · HTTP ' + response.status + ' · Keine Alternative gestartet');
  return response.json();
}

async function ollamaModels(signal) {
  const {models} = await local('Ollama','/api/tags', null, signal);
  return models.filter(m => !m.remote_model && !m.remote_host && !/cloud/i.test(m.name))
    .map(m => m.name);
}

async function checkModel(model, vision, signal) {
  const info = await local('Ollama', '/api/show', {model}, signal);
  return !info.remote_model && !info.remote_host && !!info.model_info?.['general.architecture'] &&
    info.capabilities?.includes(vision ? 'vision' : 'completion');
}

const operations = {
  prompt:'Bildprompt · lokal', plan:'Text · ChatGPT-Abo', ollama:'Text · Ollama', vision:'Bildanalyse · Ollama',
  sequence:'Bildsequenz · BK-SDM',localImage:'Bild erzeugen · BK-SDM',localEdit:'Bild bearbeiten · BK-SDM',speech:'Sprache · Piper',localVision:'Bildanalyse · lokal',
  image:'Bild erzeugen · SD WebUI', edit:'Bild bearbeiten · SD WebUI',
  upscale:'Bild vergrößern ×2', cutout:'Hintergrund · Farbschlüssel',
  video:'Kamerafahrt · WebM', audio:'Tonfolge · WAV',
  comfyVideo:'Video · ComfyUI', comfyAudio:'Audio · ComfyUI',
  variable:'Variable', merge:'Zusammenführen', gate:'Schalter', condition:'Bedingung',
  random:'Zufällige Eingabe', loop:'Wiederholen', sub:'Unterworkflow', script:'Textskript'
};
const modes = {confirm:'Auf Nachfrage', manual:'Manuell', auto:'Automatisch', locked:'Gesperrt'};
let api;
export function init(context) { api = context; }
const all = () => api.project().boards.flatMap(b => b.items);
const running = new WeakMap();
const pending = new WeakSet();
const approved = new WeakSet();

export function wouldCycle(nodes, target, source) {
  const table = new Map(nodes.map(n => [n.id,n]));
  const stack = [source], seen = new Set();
  while (stack.length) {
    const id = stack.pop();
    if (id === target) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    const n = table.get(id);
    if (Array.isArray(n?.inputs)) stack.push(...n.inputs);
  }
  return false;
}

const getText = n => n.k === 'node' ? n.body || '' :
  [n.t,n.body,n.colors?.join?.(', '),n.comments?.join?.('\n')].filter(Boolean).join('\n');

export function logic(op, values, n) {
  const input = values.join('\n'), arg = n.instruction || '';
  switch(op) {
    case 'variable': return bounded(arg);
    case 'merge': return bounded(values.join(arg || '\n'));
    case 'gate': return values[n.choice ? 1 : 0] ?? '';
    case 'condition': return values[0]?.includes(arg) ? values[1] ?? '' : values[2] ?? '';
    case 'random': return values[Math.floor(Math.random()*values.length)] ?? '';
    case 'loop': {
      if (!Number.isInteger(n.repeat) || n.repeat < 1 || n.repeat > 20) throw Error('1 bis 20 Wiederholungen');
      let value = input;
      for(let i=0; i<n.repeat; i++) value = textScript(arg,value);
      return value;
    }
    case 'script': return textScript(arg,input);
    default: throw Error('Unbekannter Baustein');
  }
}

function blobURLData(blob) {
  return new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(blob);
  });
}

async function tone(notes, signal) {
  const hz = notes.trim().split(/[ ,\n]+/).map(Number);
  if (!hz.length || hz.length > 32 || !hz.every(f => f>=50 && f<=2000))
    throw Error('1 bis 32 Frequenzen zwischen 50 und 2000 Hz eingeben');
  const length = hz.length * 8000, buf = new ArrayBuffer(44 + 2*length);
  const a = new DataView(buf);
  const write = (offset,s) => [...s].forEach((c,i) => a.setUint8(offset+i,c.charCodeAt(0)));
  write(0,'RIFF'); write(8,'WAVEfmt '); write(36,'data');
  for(const [offset,value] of [[4,buf.byteLength-8],[16,16],[24,16000],[28,32000],[40,length*2]])
    a.setUint32(offset,value,true);
  for(const [offset,value] of [[20,1],[22,1],[32,2],[34,16]]) a.setUint16(offset,value,true);
  for(let i=0;i<length;i++){
    const t=i%8000;
    a.setInt16(44+2*i,10000*Math.sin(2*Math.PI*hz[Math.floor(i/8000)]*t/16000)*Math.min(1,t/400,(8000-t)/800),true);
  }
  // Provide a cancellable preview interval before committing the generated clip.
  await new Promise((ok,fail)=>{
    const timer=setTimeout(ok,600);
    signal.addEventListener('abort',()=>{clearTimeout(timer);fail(signal.reason)}, {once:true});
  });
  return blobURLData(new Blob([buf],{type:'audio/wav'}));
}

async function processImage(op, src, signal, frames) {
  const image = new Image();
  image.src=src;
  await image.decode();
  signal.throwIfAborted();
  const c=document.createElement('canvas'), ctx=c.getContext('2d');
  const factor=op==='upscale'?2:op==='video'?Math.min(1,1024/Math.max(image.width,image.height)):1;
  if (image.width*image.height*factor*factor>16000000) throw Error('Ausgabe über 16 Megapixel');
  c.width=Math.max(2,Math.round(image.width*factor));
  c.height=Math.max(2,Math.round(image.height*factor));
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(image,0,0,c.width,c.height);
  if(op==='cutout'){
    const pixels=ctx.getImageData(0,0,c.width,c.height), d=pixels.data;
    const [r,g,b]=d;
    for(let i=0;i<d.length;i+=4)
      if(Math.abs(d[i]-r)+Math.abs(d[i+1]-g)+Math.abs(d[i+2]-b)<65) d[i+3]=0;
    ctx.putImageData(pixels,0,0);
  }
  if(op!=='video') return c.toDataURL();
  const sequence=frames && await Promise.all(frames.map(async src=>{
    const f=new Image()
    f.src=src
    await f.decode()
    return f
  }))
  signal.throwIfAborted()
  const stream=c.captureStream(24);
  try {
    const rec=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8'}), chunks=[];
    await new Promise((resolve,reject)=>{
      rec.ondataavailable=e=>chunks.push(e.data);
      rec.start();
      const start=performance.now();
      const timer=setInterval(()=>{
        const f=(performance.now()-start)/3000;
        if(sequence)ctx.drawImage(sequence[Math.min(sequence.length-1,Math.floor(f*sequence.length))],0,0,c.width,c.height)
        else ctx.drawImage(image,0,0,c.width*(1+0.2*f),c.height*(1+0.2*f));
        if(f>=1 && rec.state==='recording')rec.stop();
      },42);
      rec.onstop=()=>{clearInterval(timer);resolve()};
      rec.onerror=()=>{clearInterval(timer);reject(Error('WebM-Aufnahme fehlgeschlagen'))};
      signal.addEventListener('abort',()=>{if(rec.state==='recording')rec.stop()},{once:true});
    });
    signal.throwIfAborted();
    if (!chunks.some(c=>c.size)) throw Error('Leere Aufnahme');
    return blobURLData(new Blob(chunks,{type:'video/webm'}));
  } finally {stream.getTracks().forEach(t=>t.stop())}
}

// A local workflow is explicitly selected per node. It never travels in a
// project file and is unavailable to imported nodes until separately linked.
const workflows = new WeakMap();
const comfyURL = 'http://127.0.0.1:8188';
export function prepareWorkflow(template, prompt, negative, image) {
  const graph = structuredClone(template);
  if (!graph || typeof graph !== 'object' || Array.isArray(graph) || !Object.keys(graph).length)
    throw Error('ComfyUI-Workflow im API-Format erforderlich');
  for (const step of Object.values(graph)) {
    if (typeof step?.class_type !== 'string' || typeof step.inputs !== 'object' || !step.inputs)
      throw Error('ComfyUI-Workflow im API-Format erforderlich');
    for (const [key,value] of Object.entries(step.inputs)) {
      if (value === '{{image}}' && key === 'image' && step.class_type === 'LoadImage') {
        if (!image) throw Error('Bildquelle für {{image}} verbinden');
        step.inputs.image=image;
      } else if (['text','prompt','positive_prompt','negative_prompt','lyrics'].includes(key) && typeof value === 'string') {
        step.inputs[key]=value.replace(/{{(prompt|negative)}}/g, (_,kind)=>kind==='prompt'?prompt:negative);
      }
    }
  }
  return graph;
}

async function comfyFetch(path,signal,data) {
  const response=await fetch(comfyURL+path,{
    signal,credentials:'omit',redirect:'error',
    ...(data instanceof FormData ? {method:'POST',body:data} :
      data ? {method:'POST',body:JSON.stringify(data),headers:{'Content-Type':'application/json'}} : {})
  });
  if(!response.ok)throw Error('ComfyUI · HTTP '+response.status);
  return response;
}

async function renderWorkflow(node,prompt,src,signal) {
  const flow=workflows.get(node);
  if(!flow)throw Error('Lokalen API-Workflow auswählen');
  if(!confirm('Vertrauenswürdigen, rein lokalen Workflow '+flow.name+' in ComfyUI starten? Nur Workflows ohne externe Dienste oder Kosten zulassen.'))
    throw Error('Nicht gestartet');
  const needsImage=Object.values(flow.graph).some(step=>step.class_type==='LoadImage' && step.inputs.image==='{{image}}');
  let uploaded;
  if(needsImage && src) {
    const data=new FormData(), blob=await (await fetch(src,{signal})).blob();
    data.append('image',blob,crypto.randomUUID()+'.'+blob.type.split('/')[1]);
    uploaded=(await (await comfyFetch('/upload/image',signal,data)).json()).name;
  }
  const graph=prepareWorkflow(flow.graph,prompt,node.negative||'',uploaded);
  const queued=await (await comfyFetch('/prompt',signal,{prompt:graph})).json();
  if(!queued.prompt_id)throw Error('Auftrag nicht angenommen');
  const id=encodeURIComponent(queued.prompt_id);
  const stop=()=>comfyFetch('/queue',AbortSignal.timeout(3000),{delete:[queued.prompt_id]}).catch(()=>{});
  signal.addEventListener('abort',stop,{once:true});
  try {
    for(let i=0;i<1200;i++){
      await new Promise(resolve=>setTimeout(resolve,1000));
      signal.throwIfAborted();
      const history=await (await comfyFetch('/history/'+id,signal)).json();
      const entry=history[queued.prompt_id];
      if(!entry)continue;
      if(entry.status?.status_str==='error')throw Error('ComfyUI-Auftrag fehlgeschlagen');
      const types=node.op==='comfyVideo'?{webm:'video/webm',mp4:'video/mp4'}:
        {flac:'audio/flac',wav:'audio/wav',mp3:'audio/mpeg',ogg:'audio/ogg'};
      for (const out of Object.values(entry.outputs||{})){
        for(const files of Object.values(out)){
          if(!Array.isArray(files))continue;
          for(const file of files) {
            if(typeof file?.filename!=='string')continue;
            const ext=file.filename.split('.').pop().toLowerCase();
            if(!Object.hasOwn(types,ext))continue;
            const query=new URLSearchParams({filename:file.filename,subfolder:file.subfolder||'',type:file.type||'output'});
            const result=await comfyFetch('/view?'+query,signal);
            const blob=await result.blob();
            if(!blob.size)throw Error('Leere Mediendatei');
            return {body:'',src:await blobURLData(blob.slice(0,blob.size,types[ext]))};
          }
        }
      }
      throw Error('Kein kompatibles Ergebnis. Speicher-Node prüfen.');
    }
    throw Error('Zeitlimit von 20 Minuten erreicht');
  } finally {signal.removeEventListener('abort',stop)}
}

async function execute(n, signal) {
  const entries = new Map(all().map(i=>[i.id,i]));
  const inputs = (n.inputs||[]).map(id => entries.get(id));
  if (inputs.some(i=>!i)) throw Error('Eingabe nicht mehr vorhanden');
  const values=inputs.map(getText);
  let op=n.op;
  if (op==='sub') {
    const ref=entries.get(n.ref);
    if (!ref || !logicOps.includes(ref.op)) throw Error('Logikbaustein auswählen');
    return {body:logic(ref.op, values, ref)};
  }
  if(logicOps.includes(op)) return {body:logic(op,values,n)};
  const src=inputs.find(i=>/^data:image\/(png|jpeg|webp);base64,/.test(i.src))?.src;
  if(['sequence','localEdit','localVision','edit','cutout','upscale','vision','video'].includes(op) && !src)
    throw Error('PNG-, JPEG- oder WebP-Bild verbinden');
  const prompt = bounded(op==='localVision' ? (n.instruction || '') : [n.instruction,...values].filter(Boolean).join('\n'));
  if(op==='comfyVideo'||op==='comfyAudio')return renderWorkflow(n,prompt,src,signal);
  if(['sequence','localImage','localEdit','speech','localVision'].includes(op)){
    const kind=op==='speech'?'speech':op==='localVision'?'vision':'image'
    const result=await fetch('/api/'+kind,{method:'POST',headers:{'Content-Type':'application/json'},
      signal,redirect:'error',body:JSON.stringify({prompt,sequence:op==='sequence',negative:n.negative||'',image:['sequence','localEdit','localVision'].includes(op)?src:undefined})})
    const data=await result.json()
    if(!result.ok)throw Error(data.error||'Lokales Modell nicht verfügbar')
    if(op==='sequence')return {body:'',src:await processImage('video',data.frames[0],signal,data.frames)}
    return kind==='vision'?{body:bounded(data.text)}:{body:'',src:data.src}
  }
  if(op==='plan'){
    if(n.mode==='auto')throw Error('ChatGPT nur manuell oder auf Nachfrage starten.')
    if(!prompt.trim())throw Error('Text fehlt')
    if(!confirm('Diese Eingabe an ChatGPT senden? Nur bestätigen, wenn die zusätzliche Credit-Nutzung in den ChatGPT-Einstellungen deaktiviert ist. Die Anfrage nutzt dein Kontingent.\n\n'+prompt)) throw Error('Abgebrochen')
    const result=await planRequest('prompt',{creditsDisabled:true,prompt},signal)
    return {body:bounded(result.text)}
  }
  if(op==='prompt'){
    if(!prompt.trim()) throw Error('Text eingeben oder verbinden');
    const res=await fetch('/api/prompt',{method:'POST',headers:{'Content-Type':'application/json'},
      signal,redirect:'error',body:JSON.stringify({prompt})});
    const data=await res.json().catch(()=>({}));
    if(!res.ok) throw Error(res.status===429?'Lokales Modell belegt. Bitte gleich erneut ausführen.':data.error || 'Lokalen Workbench-Dienst prüfen (HTTP '+res.status+').');
    if(!data.text?.trim()) throw Error('Keine Antwort');
    return {body:bounded(data.text)};
  }
  if(op==='ollama'||op==='vision'){
    const model=n.model;
    if(!model || !(await ollamaModels(signal)).includes(model) || !await checkModel(model,op==='vision',signal))
      throw Error('Passendes lokales Modell laden');
    const data=await local('Ollama','/api/generate',{model,prompt,stream:false,
      ...(op==='vision' && {images:[src.split(',')[1]]})},signal);
    if(!data.done || !data.response?.trim()) throw Error('Unvollständige Modellantwort');
    return {body:bounded(data.response)};
  }
  if(op==='image'||op==='edit'){
    const data=await local('SD WebUI','/sdapi/v1/'+(op==='image'?'txt2img':'img2img'),
      {prompt,negative_prompt:n.negative||'',steps:20,...(op==='edit'&&{init_images:[src],denoising_strength:0.5})},signal);
    if(!data.images?.[0])throw Error('Keine Bilddaten');
    return {body:'',src:'data:image/png;base64,'+data.images[0]};
  }
  if(op==='audio') return {body:'',src:await tone(n.instruction||values.join(' '),signal)};
  if(['cutout','upscale','video'].includes(op))return {body:'',src:await processImage(op,src,signal)};
  throw Error('Unbekannter Node');
}
const logicOps=['script','loop','variable','merge','gate','condition','random'];

function el(parent, tag, text='', cls='') {
  const part = document.createElement(tag);
  part.textContent = text;
  if (cls) part.className = cls;
  parent.append(part);
  return part;
}
function button(parent, text, action, primary=false) {
  const b = el(parent,'button',text,primary ? 'flow-primary':'');
  b.type='button';
  b.onclick = async () => {
    try { await action(b); } catch(e) { api.toast(e.message); }
  };
  return b;
}
function iconButton(parent, glyph, title, action) {
  const b=button(parent,'',action);
  b.className='flow-icon';
  b.title=title;
  b.setAttribute('aria-label',title);
  b.append(icon(glyph,17));
  return b;
}
function dialog(title) {
  const d=el(document.body,'dialog','','flow-dialog');
  d.setAttribute('aria-label',title);
  const header=el(d,'header');
  el(header,'h2',title);
  iconButton(header,'x','Schließen',()=>d.close());
  d.onclose=()=>d.remove();
  d.showModal();
  return d;
}

function insert(op, inputs=[]) {
  return api.add({k:'node', op, t:operations[op], body:'', w:300, h:205,
    inputs,mode:'confirm', repeat:2, instruction:({
      script:'trim\nupper',loop:'suffix +',audio:'262 330 392 523',
      vision:'Beschreibe Motiv, Licht und Bildsprache.',
      prompt:'Erstelle aus den folgenden Notizen einen kurzen deutschen Bildprompt. Antworte nur mit dem Prompt.'
    })[op] || ''});
}

const categories = [
  ['Bild und Gestaltung', ['localVision','prompt','localImage','localEdit','upscale','cutout']],
  ['Video und Ton', ['sequence','video','speech','audio']],
  ['Weitere KI-Dienste', ['plan','ollama','vision','image','edit','comfyVideo','comfyAudio']],
  ['Workflow-Logik', logicOps.concat('sub')]
];
const hasImage = item => item.k === 'image' || item.src?.startsWith('data:image/');
const supportedImage = item => /^data:image\/(png|jpeg|webp);base64,/.test(item.src);

export function create(items=[]) {
  const d=dialog('Workflow-Schritt hinzufügen');
  d.classList.add('flow-picker');
  const box=el(d,'div','','flow-search');
  box.append(icon('magnifying-glass',18));
  const search=el(box,'input');
  search.type='search';
  search.placeholder='Aktion oder Modell suchen';
  search.setAttribute('aria-label',search.placeholder);
  const summary=el(d,'div','','flow-summary');
  summary.setAttribute('role','status');
  const scroll=el(d,'div','','flow-scroll');
  const sources=items.map(i=>i.id);
  const glyphs=['image','film-strip','plugs','flow-arrow'];
  const sections=categories.map(([group,ops],index)=>{
    const section=el(scroll,'section');
    el(section,'h3',group).prepend(icon(glyphs[index],18));
    const grid=el(section,'div','','flow-grid');
    const choices=ops.map(op=>{
      const b=button(grid,operations[op],()=>{
        d.close();
        const entry=insert(op,sources);
        api.select(entry.id);
      });
      b.setAttribute('aria-label',operations[op]);
      b.append(icon('plus',16));
      b.dataset.search=(group+' '+operations[op]+' '+(
        op==='localVision'?'Bild analysieren Farben Objekte ResNet':
        op==='prompt'?'Text Bildprompt erstellen Qwen':'')).toLocaleLowerCase('de');
      return b;
    });
    return {section,choices};
  });
  const visible=()=>Array.from(scroll.querySelectorAll('button:not([hidden])'));
  search.oninput=()=>{
    const terms=search.value.toLocaleLowerCase('de').trim().split(/\s+/);
    for(const {section,choices} of sections){
      for(const b of choices)b.hidden=!terms.every(term=>b.dataset.search.includes(term));
      section.hidden=choices.every(b=>b.hidden);
    }
    scroll.scrollTop=0;
    const count=visible().length;
    summary.textContent=count===0?'Keine Treffer. Anderen Suchbegriff versuchen.':
      count+(count===1?' Aktion':' Aktionen')+(sources.length?' · Auswahl wird als Eingabe verbunden':'');
  };
  d.addEventListener('keydown',e=>{
    if(e.isComposing)return;
    const choices=visible();
    if(e.target===search && e.key==='Enter'){
      e.preventDefault();
      choices[0]?.click();
    }
    if(!['ArrowDown','ArrowUp'].includes(e.key))return;
    if(e.target!==search && !choices.includes(e.target))return;
    e.preventDefault();
    const list=[search,...choices], delta=e.key==='ArrowDown'?1:-1;
    list[(list.indexOf(e.target)+delta+list.length)%list.length].focus();
  });
  search.oninput();
  search.focus();
}

export function quickLabel(items) {
  return items.some(hasImage) ? 'Bild analysieren' : 'Bildprompt erstellen';
}
export function quick(items) {
  const images=items.filter(hasImage);
  if(images.length>1)return api.toast('Für die Analyse genau ein Bild auswählen.');
  if(images.length && !supportedImage(images[0]))return api.toast('Zur Analyse PNG, JPEG oder WebP wählen.');
  const node=images.length?insert('localVision',[images[0].id]):insert('prompt',items.map(i=>i.id));
  api.select(node.id);
  return run(node);
}
async function planRequest(route,data,signal){
  const res=await fetch('/plan/'+route,{
    signal,redirect:'error',cache:'no-store',
    ...(data&&{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
  })
  if(!res.headers.get('content-type')?.includes('application/json'))throw Error('Workbench lokal mit Node starten.')
  const result=await res.json()
  if(!res.ok)throw Error(result.error||'Kontozugriff fehlgeschlagen')
  return result
}
export function settings() {
  const d=dialog('KI-Verbindungen')
  const plan=el(d,'section','','flow-account')
  el(plan,'strong','ChatGPT-Abo · optional')
  el(plan,'p','Zusätzliche Credit-Nutzung in ChatGPT vorab deaktivieren. Die App kann diese Einstellung nicht selbst prüfen. Nur bestätigte Textanfragen verlassen den Rechner.')
  const status=el(plan,'p','Lokalen Status prüfen …')
  planRequest('status').then(({connected})=>{
    status.textContent=connected?'Für diese Sitzung verbunden':'Nicht verbunden'
    if(connected)button(plan,'Lokal abmelden',async()=>{await planRequest('logout',{});d.close()})
    else button(plan,'Mit ChatGPT anmelden',async()=>{
      if(!confirm('Zusätzliche Credit-Nutzung in ChatGPT deaktiviert? Nur dann fortfahren.'))return
      try{
        const result=await planRequest('start',{creditsDisabled:true})
        const auth=new URL(result.url)
        if(auth.origin!=='https://auth.openai.com')throw Error('Ungültiger Anmeldeanbieter')
        location.assign(auth)
      }catch(e){status.textContent=e.message}
    })
  }).catch(e=>{status.textContent=e.message})
  const localGroup=el(d,'details','','flow-services')
  el(localGroup,'summary','Lokale Dienste und Voraussetzungen')
  el(localGroup,'p','Qwen für Text, BK-SDM für Bilder, lokale Bildanalyse und Piper für Sprache benötigen jeweils die einmalige Einrichtung laut README.')
  el(localGroup,'p','Bildprompt nutzt den lokalen Workbench-Dienst /api/prompt. Keine automatische Umschaltung auf kostenpflichtige APIs.');
  el(localGroup,'p','Ollama · 127.0.0.1:11434 · nur lokal installierte Modelle. Cloud-Modelle sind ausgeschlossen.');
  el(localGroup,'p','Stable Diffusion WebUI · 127.0.0.1:7860 · API-Modus mit einem lokal geladenen Modell. Nur der eigenen Workbench-Adresse Zugriff erlauben.');
  el(localGroup,'p','ComfyUI · 127.0.0.1:8188 · je Node einen eigenen lokalen API-Workflow für Video oder Audio auswählen. Jeder Lauf verlangt eine explizite Bestätigung.');
  el(localGroup,'p','Die Kamerafahrt, Tonfolge, Vergrößerung und Farbauswahl laufen direkt im Browser ohne KI. Externe Modellaufträge können nach dem Abbruch lokal weiterlaufen.');
  const report=el(d,'output');
  button(d,'Lokale Dienste prüfen',async b=>{
    b.disabled=true;
    report.textContent='Prüfe …';
    const [text,sd]=await Promise.allSettled([
      ollamaModels(AbortSignal.timeout(5000)),
      local('SD WebUI','/sdapi/v1/sd-models',null,AbortSignal.timeout(5000))
    ]);
    report.textContent='Ollama: '+(text.status==='fulfilled'?text.value.join(', ')||'Kein Modell':'Nicht erreichbar')+
      '\nSD WebUI: '+(sd.status==='fulfilled' && Array.isArray(sd.value)?sd.value.length+' Modelle':'Nicht erreichbar');
    b.disabled=false;
  },true);
}

const feedback=new WeakMap();
const refreshers=new WeakMap();
function refresh(n) { refreshers.get(n)?.(); }
function dirty(n) {
  running.get(n)?.abort();
  pending.add(n);
  feedback.set(n,'Eingaben geändert');
  refresh(n);
}

export async function run(n) {
  if(n.mode==='locked' || running.has(n))return;
  const controller = new AbortController();
  const signal=controller.signal;
  running.set(n,controller);
  feedback.set(n,'Wird ausgeführt …');
  refresh(n);
  try {
    const result=await execute(n,signal);
    signal.throwIfAborted();
    if (!all().includes(n) || n.mode==='locked') return;
    delete n.src;
    Object.assign(n,result);
    pending.delete(n);
    feedback.set(n,'Abgeschlossen');
    api.change();
    changed([n.id]);
  } catch(e) {
    const message = signal.aborted ? 'Abgebrochen' : e.message;
    feedback.set(n,message);
    if(all().includes(n) && !signal.aborted) api.toast(message);
  } finally {
    running.delete(n);
    refresh(n);
  }
}

// Opening a project never grants permission to run imported automations.
const scheduled = new WeakMap();
export function changed(ids) {
  const updates=new Set(ids);
  for(const n of all()) {
    if (n.k!=='node' || n.mode==='locked' || !Array.isArray(n.inputs))continue;
    if (!n.inputs.some(id=>updates.has(id)) && !(n.op==='sub' && updates.has(n.ref))) continue;
    dirty(n);
    clearTimeout(scheduled.get(n));
    if(n.mode==='auto' && approved.has(n)) {
      scheduled.set(n,setTimeout(()=>{
        if (all().includes(n) && n.mode==='auto' && pending.has(n) &&
            !n.inputs.some(id=>wouldCycle(all(),n.id,id))) run(n);
      },450));
    } else if(n.mode==='confirm') {
      api.toast((n.t||'Node')+' · Eingaben geändert. Zum Übernehmen ausführen.');
    }
  }
}

function select(parent, title, options, value, onChange) {
  const label=el(parent,'label',title);
  const control=el(label,'select');
  for (const [id,name] of options) control.add(new Option(name,id));
  control.value=value;
  control.onchange=()=>onChange(control.value);
  return control;
}

export function properties(container,n) {
  const part=el(container,'div','','flow-panel');
  const options=[];
  const table=new Map();
  for(const b of api.project().boards) for(const i of b.items) {
    if(n===i)continue;
    table.set(i.id,i);
    options.push([i.id,b.name+' / '+(i.t || i.k)]);
  }
  const update=(patch)=>{
    clearTimeout(scheduled.get(n));
    if(patch.mode==='locked')running.get(n)?.abort();
    else dirty(n);
    Object.assign(n,patch);
    if(patch.mode==='auto')approved.add(n);
    api.change();
    if(n.mode==='auto' && approved.has(n) && !patch.mode)
      scheduled.set(n,setTimeout(()=>{if(all().includes(n)&&pending.has(n))run(n)},450));
  };
  select(part,'Ausführung',Object.entries(modes),n.mode||'confirm',mode=>update({mode}));
  if(n.op==='plan')part.querySelector('option[value="auto"]')?.remove()
  if(n.mode==='auto' && !approved.has(n) && n.op!=='plan')
    button(part,'Automatik für Sitzung aktivieren',()=>update({mode:'auto'}));
  const actions=document.createElement('div');
  actions.className='flow-actions';
  const output=el(actions,'output');
  const labelByOp={
    localVision:'Bild analysieren',vision:'Bild analysieren',prompt:'Bildprompt erstellen',
    localImage:'Bild erzeugen',localEdit:'Bild bearbeiten',sequence:'Sequenz erzeugen',
    speech:'Sprache erzeugen',audio:'Tonfolge erzeugen',video:'Kamerafahrt erzeugen',
    cutout:'Farbe entfernen',upscale:'Bild vergrößern',plan:'Text anfragen'
  };
  const play=button(actions,'Ausführen',()=>{
    if(running.has(n))running.get(n).abort();
    else {
      for (const input of part.querySelectorAll('textarea')) n[input.name]=input.value;
      return run(n);
    }
  },true);
  // Avoid replacing this button during a textarea blur before click is delivered.
  play.onmousedown=e=>{if(part.contains(document.activeElement))e.preventDefault()};
  const render=()=>{
    play.disabled=n.mode==='locked';
    const busy=running.has(n);
    const label=busy?'Abbrechen':play.disabled?'Gesperrt':
      pending.has(n)&&n.mode==='confirm'?'Übernehmen & ausführen':labelByOp[n.op]||'Ausführen';
    play.replaceChildren(icon(busy?'stop':play.disabled?'lock':'play',17),document.createTextNode(label));
    play.dataset.busy=String(busy);
    output.textContent=n.mode==='locked'?'Ergebnis eingefroren':feedback.get(n)||'';
  };
  refreshers.set(n,render);
  render();
  if(n.mode==='locked'){part.append(actions);return;}

  const sources=Array.isArray(n.inputs)?n.inputs:[];
  sources.forEach((id,index)=>{
    const row=el(part,'div','','flow-source');
    const label=el(row,'span',(index+1)+' · '+(options.find(o=>o[0]===id)?.[1]||'Fehlende Quelle'));
    label.title=label.textContent;
    if(api.jump && table.has(id)){
      iconButton(row,'arrow-square-out','Quelle öffnen · '+label.textContent,()=>api.jump(id));
    }
    if(index)iconButton(row,'arrow-up','Nach oben',()=>{
      const inputs=[...sources];
      inputs.splice(index-1,0,...inputs.splice(index,1));
      update({inputs});
    });
    iconButton(row,'x','Eingabe lösen',()=>update({inputs:sources.filter((_,i)=>i!==index)}));
  });
  const control=select(part,'Eingaben',[['','Quelle verbinden'],...options.filter(([id])=>!sources.includes(id))],'',id=>{
    if(!id)return;
    if(wouldCycle(all(),n.id,id)){
      control.value='';
      api.toast('Zyklische Verbindung nicht erlaubt');
    } else update({inputs:[...sources,id]});
  });
  if(n.op==='sub'){
    select(part,'Wiederverwendete Logik',[['','Baustein wählen'],...options.filter(([id])=>logicOps.includes(table.get(id).op))],n.ref||'',ref=>update({ref}));
    el(part,'small','Verwendet die Einstellungen des gewählten Logikbausteins mit den Eingaben dieses Nodes.');
  }
  if(n.op==='gate')select(part,'Aktiver Eingang',[['0','Erster'],['1','Zweiter']],n.choice?'1':'0',value=>update({choice:value==='1'}));
  if(n.op==='condition')el(part,'small','Wenn Eingang 1 den Suchtext enthält, nutze Eingang 2, sonst Eingang 3.');
  if(n.op==='loop')select(part,'Durchläufe',Array.from({length:20},(_,i)=>[String(i+1),String(i+1)]),String(n.repeat||2),v=>update({repeat:Number(v)}));
  const field=(title,key)=>{
    const label=el(part,'label',title);
    const input=el(label,'textarea');
    input.name=key;
    input.rows=3;
    input.maxLength=8192;
    input.value=n[key]||'';
    input.onchange=()=>update({[key]:input.value});
  };
  if(n.op==='localVision'){
    select(part,'Bildanalyse',[['','Motive und Farben'],['Objekte','Nur Motive'],['Farben','Nur Farben']],
      n.instruction || '',instruction=>update({instruction}));
    el(part,'small','Das erste verbundene Bild wird lokal ausgewertet. JPEG, PNG oder WebP bis 16 Megapixel.');
  }
  if(!['gate','random','sub','upscale','cutout','video','localVision'].includes(n.op))
    field(({condition:'Suchtext',audio:'Frequenzen (Hz)',script:'Textskript',loop:'Textskript',variable:'Wert',merge:'Trennzeichen'})[n.op]||'Anweisung','instruction');
  if(['script','loop'].includes(n.op))
    el(part,'small','Eine Zeile pro Befehl: trim, upper, lower, prefix Text, suffix Text, replace Alt => Neu. Maximal 64 Zeilen.');
  if(n.op==='sequence')el(part,'small','Acht lokal erzeugte Bildvarianten als drei Sekunden WebM. Mit Bild verbinden und Zielmotiv beschreiben.')
  if(n.op==='cutout')el(part,'small','Entfernt Farben nahe der linken oberen Ecke.');
  if(['sequence','localImage','localEdit','image','edit','comfyAudio','comfyVideo'].includes(n.op))field('Negativer Prompt','negative');
  if(n.op==='comfyAudio'||n.op==='comfyVideo'){
    el(part,'small','Lokaler ComfyUI-Workflow (API-JSON). {{prompt}} und {{negative}} in Textfeldern, {{image}} im LoadImage-Node. Die Verknüpfung gilt bis zum Neuladen.');
    const input=el(part,'input');
    input.type='file';
    input.accept='.json';
    input.hidden=true;
    const picker=button(part,workflows.get(n)?.name||'API-Workflow auswählen',()=>input.click());
    input.onchange=async()=>{
      const file=input.files[0];
      if(!file)return;
      try{
        const graph=JSON.parse(await file.text());
        prepareWorkflow(graph,'','','reference.png');
        workflows.set(n,{graph,name:file.name});
        picker.textContent=file.name;
        dirty(n);
      }catch(e){api.toast(e.message)}
    };
  }
  if(['vision','ollama'].includes(n.op)){
    if(n.model)el(part,'small','Modell: '+n.model);
    button(part,'Ollama-Modelle laden',async()=>{
      const signal=AbortSignal.timeout(12000);
      const names=await ollamaModels(signal);
      const matches=[];
      for(const model of names) if(await checkModel(model,n.op==='vision',signal))matches.push([model,model]);
      if(!matches.length)throw Error('Keine passenden lokalen Modelle');
      const model=select(part,'Modell',[['','Auswählen'],...matches],n.model||'',model=>update({model}));
      actions.before(model.parentElement);
    });
  }
  part.append(actions);
}
