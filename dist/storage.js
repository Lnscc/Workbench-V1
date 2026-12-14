// A project file contains the current state only. Handles, history and the global
// media library stay private to this browser profile.
let api, db, pending = Promise.resolve();
const uid = () => crypto.randomUUID();
const copy = value => structuredClone(value);
const stores = ['projects','settings','versions','global','folders'];

function database() {
  return new Promise((resolve,reject) => {
    const req = indexedDB.open('workbench-v1',1);
    req.onupgradeneeded = () => stores.forEach(s => req.result.createObjectStore(s));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function read(store,key) {
  return new Promise((resolve,reject) => {
    const table = db.transaction(store).objectStore(store);
    const req = key === undefined ? table.getAll() : table.get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function write(rows) {
  return new Promise((resolve,reject) => {
    const tx = db.transaction([...new Set(rows.map(r => r[0]))],'readwrite');
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || Error('Speicherung abgebrochen'));
    try {
      for (const [table,key,value] of rows) {
        if (value === undefined) tx.objectStore(table).delete(key);
        else tx.objectStore(table).put(value,key);
      }
    } catch (error) {
      tx.abort();
      reject(error);
    }
  });
}

export async function init(editor) {
  api = editor;
  db = await database();
  const id = await read('settings','active');
  if (id) {
    const project = await read('projects',id);
    if (project) return project;
  }
  const project = await api.demo();
  await save(project,'Ausgangsstand');
  return project;
}

async function mirror(p,handle) {
  const file = await handle.getFileHandle(p.id + '.workbench',{create:true});
  const stream = await file.createWritable();
  try {
    await stream.write(JSON.stringify(p));
    await stream.close();
  } catch (e) {
    await stream.abort().catch(() => {});
    throw e;
  }
}

async function persist(p,label) {
  const now = Date.now();
  const rows = [['projects',p.id,p],['settings','active',p.id]];
  const key = 'checkpoint:' + p.id;
  const last = await read('settings',key);
  if (label || !last || now - last >= 300000) {
    const versions = (await read('settings','versions:' + p.id)) || [];
    const entry = {id:uid(),time:now,label:label || 'Automatisch',auto:!label};
    versions.unshift(entry);
    const expired = versions.filter(v => v.auto).slice(10);
    for (const old of expired) rows.push(['versions',old.id,undefined]);
    rows.push(['versions',entry.id,p],['settings',key,now],
      ['settings','versions:' + p.id,versions.filter(v => !expired.includes(v))]);
  }
  await write(rows);
  const handle = await read('folders',p.id);
  if (handle) {
    try { await mirror(p,handle); }
    catch {
      api.toast('Im Browser gespeichert. Projektordner neu verbinden oder Datei exportieren.');
    }
  }
}

export function save(project,label) {
  const snapshot = copy(project);
  const operation = pending.then(() => persist(snapshot,label));
  pending = operation.catch(() => {});
  return operation;
}

function check(test) {
  if (!test) throw Error('Ungültige oder unvollständige Projektdatei');
}
const validId = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
const mediaTypes = ['image','video','audio','pdf','model'];
const itemTypes = new Set([...mediaTypes,'note','text','color','shape','arrow','draw',
  'frame','table','checklist','compare','link','web','bookmark','ref','node']);
const validSrc = src => typeof src === 'string' &&
  /^data:(?:image\/(?:png|jpeg|webp|gif|svg\+xml|avif)|audio\/(?:wav|ogg|mpeg|mp4|flac|webm)|video\/(?:webm|mp4|ogg|quicktime)|model\/(?:obj|gltf\+json|gltf-binary|stl)|application\/pdf);base64,[A-Za-z0-9+/]+={0,2}$/.test(src);

function validateItem(item) {
  check(item && itemTypes.has(item.k));
  if (item.src != null && item.src !== '') check(validSrc(item.src));
  if (mediaTypes.includes(item.k)) {
    const prefix = item.k === 'pdf' ? 'application/pdf;' : item.k + '/';
    check(item.src?.startsWith('data:' + prefix));
  }
  if (item.group != null && item.group !== '') check(validId(item.group));
  if (item.inputs != null) check(Array.isArray(item.inputs) && item.inputs.every(validId));
  if (item.bg) check(typeof item.bg === 'string' && /^#[0-9a-f]{6}$/i.test(item.bg));
  if (item.mode) check(['confirm','manual','auto','locked'].includes(item.mode));
  if (item.strokes != null) check(Array.isArray(item.strokes) && item.strokes.every(line=>
    Array.isArray(line) && line.every(pt=>Array.isArray(pt) && pt.length===2 && pt.every(Number.isFinite))));
  if (item.k==='node') check(typeof item.op==='string' && Array.isArray(item.inputs));
  for (const key of ['body','t','folder','op','model','instruction','negative','ref','leftId','rightId'])
    if (item[key] != null) check(typeof item[key] === 'string');
  for (const key of ['comments','colors','tags','inputs']) {
    if (item[key] != null) check(Array.isArray(item[key]) && item[key].every(x => typeof x === 'string'));
  }
  if (item.k === 'color') check(item.colors?.length && item.colors.every(x => /^#[0-9a-f]{6}$/i.test(x)));
}

export function validate(p) {
  check(p?.version === 1 && typeof p.name === 'string' && p.name.trim() &&
    Array.isArray(p.boards) && p.boards.length && Array.isArray(p.assets));
  check(p.folder == null || typeof p.folder === 'string');
  check(!p.tags || (Array.isArray(p.tags) && p.tags.every(x=>typeof x==='string')));
  const parents = new Map(), ids = new Set();
  for (const b of p.boards) {
    check(b && validId(b.id) && !parents.has(b.id) && typeof b.name === 'string' && Array.isArray(b.items));
    parents.set(b.id,b.parent);
    for (const o of b.items) {
      validateItem(o);
      check(validId(o.id) && !ids.has(o.id) && [o.x,o.y,o.w,o.h].every(Number.isFinite) && o.w>0 && o.h>0);
      check(o.w<=100000 && o.h<=100000 && Math.abs(o.x)<=10000000 && Math.abs(o.y)<=10000000);
      ids.add(o.id);
    }
  }
  check(parents.has(p.active));
  const done = new Set();
  for (let id of parents.keys()) {
    const seen = new Set();
    while (id != null && !done.has(id)) {
      check(parents.has(id) && !seen.has(id));
      seen.add(id);
      id = parents.get(id);
    }
    for (const x of seen) done.add(x);
  }
  // Imported workflows must not introduce recursive data dependencies.
  const inbound = new Map(), downstream = new Map();
  for(const b of p.boards) for(const o of b.items){
    const inputs=o.inputs||[];
    inbound.set(o.id,inputs.length);
    for(const id of inputs) {
      check(ids.has(id));
      if(!downstream.has(id))downstream.set(id,[]);
      downstream.get(id).push(o.id);
    }
  }
  const queue=[...ids].filter(id=>!inbound.get(id));
  let visited=0;
  while(queue.length){
    const source=queue.pop();
    visited++;
    for(const id of downstream.get(source)||[]){
      inbound.set(id,inbound.get(id)-1);
      if(!inbound.get(id))queue.push(id);
    }
  }
  check(visited===ids.size);
  const assetIds = new Set();
  for (const asset of p.assets) {
    validateItem(asset);
    check(validId(asset.id) && !assetIds.has(asset.id) && mediaTypes.includes(asset.k));
    assetIds.add(asset.id);
  }
  return p;
}

async function convertLegacy(board) {
  check(typeof board?.name === 'string' && board.name.trim() && Array.isArray(board.items));
  const items = [];
  for (const old of board.items) {
    check(['image','color','note','text'].includes(old?.k));
    const {k,x,y,w,h,t,body,bg,comments,fav,colors,src} = old;
    const item = {id:uid(),k,x,y,w,h,t,body,bg,comments,fav,colors,src};
    if (/^art[0-3]\.jpg$/.test(src)) {
      const response = await fetch(src);
      check(response.ok);
      const blob = await response.blob();
      item.src = await new Promise((resolve,reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
    }
    items.push(item);
  }
  return {id:uid(),name:board.name,parent:null,items};
}

function projectFor(name,b={id:uid(),name:'Board 1',parent:null,items:[]}) {
  return {id:uid(),version:1,name,active:b.id,boards:[b],assets:[]};
}

export function exportProject() {
  downloadProject(api.project());
}

function downloadProject(p) {
  const a = document.createElement('a');
  a.download = p.name.replace(/[^\p{L}\p{N} _.-]/gu,'_') + '.workbench';
  a.href = URL.createObjectURL(new Blob([JSON.stringify(p)],{type:'application/json'}));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href),60000);
}

function el(parent,tag,text='',cls='') {
  const node=document.createElement(tag);
  node.className=cls;
  node.textContent=text;
  parent.append(node);
  return node;
}
// The standalone storage tests only serve this module. Keep text labels usable
// even when the shared icon set cannot be loaded.
const glyphs = import('./icons.js').catch(() => null);
function decorate(node,name,size=16) {
  glyphs.then(module => {
    if (module && node.isConnected) node.prepend(module.icon(name,size));
  });
}
const actionsByLabel=new Map([
  ['Neues Projekt','plus'],['Importieren','upload-simple'],['Projekt exportieren','download-simple'],
  ['Projektordner verbinden','folder'],['Ordner','folder'],['Umbenennen','pencil-simple'],
  ['Wiederherstellen','clock-counter-clockwise'],['Speicherpunkt setzen','plus'],
  ['Schließen','x'],['Einfügen','plus'],['Favorit','star']
]);

function ask(title,initial='',allowEmpty=false) {
  const d=el(document.body,'dialog','','wb-library wb-entry');
  d.setAttribute('aria-label',title);
  const form=el(d,'form');
  form.method='dialog';
  const label=el(form,'label',title);
  const field=el(label,'input');
  field.value=initial;
  field.required=!allowEmpty;
  field.maxLength=180;
  field.oninput=()=>field.setCustomValidity('');
  const actions=bar(form);
  const cancel=el(actions,'button','Abbrechen');
  cancel.type='button';
  cancel.onclick=()=>d.close();
  el(actions,'button','Bestätigen','wb-main').value='ok';
  form.onsubmit=e=>{
    if (!allowEmpty && !field.value.trim()) {
      e.preventDefault();
      field.setCustomValidity('Bitte einen Namen eingeben.');
      field.reportValidity();
    }
  };
  return new Promise(resolve=>{
    d.onclose=()=>{
      resolve(d.returnValue==='ok'?field.value.trim():null);
      d.remove();
    };
    d.showModal();
    field.select();
  });
}

function bar(parent) { return el(parent,'div','','wb-bar'); }
function button(parent,text,fn,major=false) {
  const node=el(parent,'button',text,major?'wb-main':'');
  node.type='button';
  if (actionsByLabel.has(text)) decorate(node,actionsByLabel.get(text));
  node.onclick=async () => {
    node.disabled=true;
    try { await fn(); }
    catch (error) {
      if (error.name !== 'AbortError') report(error);
    } finally { node.disabled=false; }
  };
  return node;
}
let modal;
function report(err) {
  const text=err.name==='QuotaExceededError' ? 'Speicher voll. Projekt als Datei sichern.' : err.message;
  if (modal?.open) modal.querySelector('.wb-error').textContent=text;
  else if (document.querySelector('.wb-projects')) document.querySelector('.wb-projects .wb-error').textContent=text;
  else api.toast(text);
}
function dialog(title) {
  modal?.close();
  const d=modal=el(document.body,'dialog','','wb-library');
  d.onclose=()=>d.remove();
  d.addEventListener('keydown',e=>e.stopPropagation());
  d.setAttribute('aria-label',title);
  const row=bar(d);
  el(row,'h2',title);
  button(row,'Schließen',()=>d.close());
  el(d,'p','','wb-error').setAttribute('role','alert');
  d.showModal();
  return d;
}
async function activate(p,label) {
  await save(p,label);
  modal?.close();
  leaveLibrary();
  api.open(p);
}

export async function importFile(file) {
  try {
    const data=JSON.parse(await file.text());
    if (data?.version !== undefined || file.name.toLowerCase().endsWith('.workbench')) {
      validate(data);
      data.id=uid();
      await activate(data,'Import');
      return;
    }
    const b=await convertLegacy(data);
    const fresh=validate(projectFor(b.name,b));
    const d=dialog('Board importieren');
    d.classList.add('wb-import');
    el(d,'p',b.name+' · '+b.items.length+' Elemente');
    const row=bar(d);
    button(row,'Zum aktuellen Projekt hinzufügen',async()=>{
      const project=copy(api.project());
      project.boards.push(b);
      project.active=b.id;
      await activate(project,'Import · '+b.name);
    },true);
    button(row,'Als neues Projekt',()=>activate(fresh,'Import'));
  } catch (e) {
    report(e instanceof SyntaxError ? Error('Ungültiges JSON – Import abgebrochen') : e);
  }
}

function preview(parent,item,label) {
  if (item?.src?.startsWith('data:image/')) {
    const img=el(parent,'img','','wb-preview');
    img.src=item.src;
    img.alt=item.t || '';
    img.loading='lazy';
  } else el(parent,'div',label,'wb-preview');
}

function collection(parent,entries,draw,empty) {
  const controls=bar(parent);
  controls.classList.add('wb-filters');
  const field=el(controls,'div','','wb-search');
  decorate(field,'magnifying-glass',18);
  const search=el(field,'input');
  search.type='search';
  search.placeholder='Name, Ordner oder Tag suchen';
  search.setAttribute('aria-label',search.placeholder);
  const filter=el(controls,'select');
  filter.setAttribute('aria-label','Ordner');
  el(filter,'option','Alle Ordner').value='';
  const favorites=el(controls,'input');
  favorites.type='checkbox';
  el(controls,'label','Favoriten').prepend(favorites);
  const grid=el(parent,'div','','wb-grid');
  function render() {
    grid.replaceChildren();
    const previous=filter.value;
    filter.length=1;
    const folders=new Set();
    for (const {folder} of entries) if (folder) {
      const parts=folder.split('/');
      parts.forEach((_,n)=>folders.add(parts.slice(0,n+1).join('/')));
    }
    for (const name of [...folders].sort()) el(filter,'option',name).value=name;
    filter.value=folders.has(previous)?previous:'';
    const query=search.value.toLowerCase().trim();
    for (const item of entries) {
      if (favorites.checked && !item.fav) continue;
      if (filter.value && item.folder!==filter.value && !item.folder?.startsWith(filter.value+'/')) continue;
      if (![item.t,item.name,item.folder,...(item.tags||[])].join(' ').toLowerCase().includes(query)) continue;
      const tile=el(grid,'section','','wb-tile');
      draw(tile,item,render);
    }
    if (!grid.children.length) el(grid,'p',entries.length?'Keine Treffer':empty,'wb-empty');
  }
  search.oninput=filter.onchange=favorites.onchange=render;
  render();
}

function metadata(row,item,update) {
  const star=button(row,'Favorit',()=>update({fav:!item.fav}));
  star.title='Favorit umschalten';
  star.setAttribute('aria-label','Favorit');
  star.setAttribute('aria-pressed',String(!!item.fav));
  star.className='wb-star';
  button(row,'Ordner',async()=>{
    const value=await ask('Ordner / Unterordner',item.folder||'',true);
    if (value!==null) return update({folder:value.split('/').map(s=>s.trim()).filter(Boolean).join('/')});
  });
}

export function leaveLibrary() {
  const page=document.querySelector('.wb-projects');
  if (!page) return;
  page.remove();
  api.resumeEditor?.();
}

export async function library() {
  document.querySelector('.wb-projects')?.remove();
  const d=el(document.body,'section','','wb-library wb-projects');
  d.setAttribute('role','main');
  d.setAttribute('aria-label','Projekte');
  const header=bar(d);
  const heading=el(header,'h1','Projekte');
  heading.tabIndex=-1;
  heading.focus();
  const row=bar(header);
  button(row,'Neues Projekt',async()=>{
    const name=await ask('Projektname');
    if (name) return activate(projectFor(name),'Neues Projekt');
  },true);
  const input=el(row,'input');
  input.type='file';
  input.accept='.json,.workbench';
  input.hidden=true;
  input.onchange=()=>{ if (input.files[0]) importFile(input.files[0]); input.value=''; };
  button(row,'Importieren',()=>input.click());
  button(header,'Zurück zum Board',leaveLibrary);
  el(d,'p','','wb-error').setAttribute('role','alert');
  const current=api.project();
  await pending;
  const folder=window.showDirectoryPicker && await read('folders',current.id);
  const projects=(await read('projects')).filter(p=>p.id!==current.id);
  projects.unshift(current);
  if (!d.isConnected) return;
  collection(d,projects,(tile,p,render)=>{
    const main=p.id===current.id;
    const open=async()=>{
      if (main) return leaveLibrary();
      await save(current);
      await activate(p);
    };
    const cover=button(tile,'',open);
    cover.className='wb-cover';
    cover.setAttribute('aria-label',p.name+' öffnen');
    const pictures=[];
    for (const board of p.boards) {
      for (const item of board.items) {
        if (item.src?.startsWith('data:image/')) pictures.push(item);
        if (pictures.length===3) break;
      }
      if (pictures.length===3) break;
    }
    cover.dataset.images=pictures.length;
    for (const item of pictures) {
      const img=el(cover,'img');
      img.alt='';
      img.loading='lazy';
      img.src=item.src;
    }
    if (!pictures.length) el(cover,'span',p.name.slice(0,2).toUpperCase(),'wb-initials');
    if (main) el(cover,'span','Aktiv','wb-badge');
    const title=el(tile,'div','','wb-title');
    el(title,'h3',p.name);
    el(title,'small',[p.folder,p.boards.length===1?'1 Board':p.boards.length+' Boards'].filter(Boolean).join(' · '));
    const actions=bar(tile);
    const change=async patch=>{
      const next={...p,...patch};
      if (main) {
        Object.assign(p,patch);
        await save(p);
      } else {
        await write([['projects',p.id,next]]);
        Object.assign(p,patch);
        const handle=await read('folders',p.id);
        if (handle) await mirror(p,handle);
      }
      render();
    };
    button(actions,'Öffnen',open,true);
    const download=button(actions,'Projekt exportieren',()=>downloadProject(p));
    download.title=p.name+' als .workbench speichern';
    const more=el(tile,'details','','wb-more');
    el(more,'summary','Projekt verwalten');
    const manage=bar(more);
    metadata(manage,p,change);
    tile.append(manage.querySelector('.wb-star'));
    button(manage,'Umbenennen',async()=>{
      const name=await ask('Projektname',p.name);
      if (name) return change({name});
    });
    if (main && window.showDirectoryPicker) {
      const local=bar(tile);
      local.classList.add('wb-location');
      button(local,'Projektordner verbinden',async()=>{
        const handle=await window.showDirectoryPicker({mode:'readwrite'});
        await pending;
        await mirror(p,handle);
        await write([['folders',p.id,handle]]);
        await library();
      });
      if (folder) button(local,folder.name+' · Trennen',async()=>{
        await write([['folders',p.id,undefined]]);
        await library();
      });
    }
  },'Noch keine Projekte');
}

export async function history() {
  const p=api.project();
  const d=dialog('Versionsverlauf');
  d.classList.add('wb-history');
  const head=bar(d);
  button(head,'Speicherpunkt setzen',async()=>{
    const label=await ask('Name des Speicherpunkts');
    if (label) { await save(p,label); await history(); }
  },true);
  el(head,'p','Bis zu zehn automatische Stände, bei Änderungen alle fünf Minuten.');
  await pending;
  const versions=await read('settings','versions:'+p.id) || [];
  for (const entry of versions) {
    const row=bar(d);
    row.classList.add('wb-version');
    el(row,'h3',entry.label);
    el(row,'small',new Date(entry.time).toLocaleString('de-DE'));
    button(row,'Wiederherstellen',async()=>{
      const old=await read('versions',entry.id);
      if (old?.id!==p.id) throw Error('Speicherpunkt nicht gefunden');
      await save(p,'Vor Wiederherstellung');
      await activate(old,'Wiederhergestellt · '+entry.label);
    });
  }
}

export function addAsset(item) {
  if (!item.src || !mediaTypes.includes(item.k)) return;
  const list=api.project().assets;
  if (list.some(o=>o.src===item.src)) return;
  const {k,t,src,w,h,tags,folder,fav} = item;
  list.push({k,t,src,w,h,tags,folder,fav,id:uid()});
}

export async function assets(global=false) {
  global = global === true;
  const d=dialog('Medienbibliothek');
  const row=bar(d);
  button(row,'Projekt',()=>assets(false),!global);
  button(row,'Global',()=>assets(true),global);
  const p=api.project();
  const list=global ? await read('global') : p.assets;
  if (!global) {
    for (const board of p.boards) for (const o of board.items) {
      if (o.src && o.k!=='node') addAsset(o);
    }
  }
  collection(d,list,(tile,item,render)=>{
    preview(tile,item,item.k.toUpperCase());
    el(tile,'h3',item.t || 'Medium');
    el(tile,'small',[item.folder,...(item.tags||[]).map(t=>'#'+t)].filter(Boolean).join(' · '));
    const actions=bar(tile);
    const change=async patch=>{
      if (global) await write([['global',item.id,{...item,...patch}]]);
      Object.assign(item,patch);
      if (!global) await save(p);
      render();
    };
    button(actions,'Einfügen',()=>{
      const entry=copy(item);
      entry.id=uid();
      delete entry.x;
      delete entry.y;
      d.close();
      addAsset(entry);
      api.add(entry);
    },true);
    metadata(actions,item,change);
    button(actions,'Tags',async()=>{
      const value=await ask('Tags mit Komma trennen',(item.tags||[]).join(', '),true);
      if (value!==null) return change({tags:value.split(',').map(s=>s.trim()).filter(Boolean)});
    });
    if (!global) button(actions,'Global ablegen',async()=>{
      const id=uid();
      await write([['global',id,{...item,id}]]);
      await assets(true);
    });
  },global?'Über „Global ablegen“ im Projekt Medien freigeben.':'Medien auf das Board ziehen, um sie hier zu sammeln.');
}
