const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

test('legacy import, atomic restore, independent copies, library and rejected archives', async t => {
  const browser = await chromium.launch({channel:'chrome'});
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror',err=>errors.push(err.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    const file = url.pathname.substring(1);
    if (!file) return route.fulfill({ contentType:'text/html',body:'<!DOCTYPE html><body></body>' });
    if (['storage.js','art0.jpg'].includes(file))
      return route.fulfill({path:path.join(__dirname,'../dist/',file)});
    return route.abort();
  });
  await page.goto('http://localhost/');
  async function init() {
    await page.evaluate(async () => {
      window.s=await import('./storage.js');
      window.msg=[];
      window.p=await s.init({
        demo:async()=>({id:'demo',version:1,name:'Demo',boards:[{id:'one',name:'One',items:[],parent:null}],active:'one',assets:[]}),
        toast:m=>msg.push(m),project:()=>p,open:project=>window.p=project,add:item=>window.inserted=item
      });
    });
  }
  await init();
  await page.evaluate(async()=>{
    const item={k:'image',t:'Fuji',src:'art0.jpg',comments:['Test'],x:12,y:42,w:80,h:80};
    const board={name:'One',items:[item]};
    await s.importFile(new File([JSON.stringify(board)],'board.json'));
  });
  const click=name=>page.getByRole('button',{name,exact:true}).first().click();
  await click('Zum aktuellen Projekt hinzufügen');
  await page.waitForFunction(()=>p.boards.length===2);
  assert.equal(await page.evaluate(()=>p.boards[1].items[0].src.startsWith('data:image/jpeg;base64,')),true);
  // Only substitute the picker. Chrome creates and persists a real directory
  // handle and writes the mirror into this test context's private filesystem.
  await page.evaluate(async () => {
    const root=await navigator.storage.getDirectory();
    const dir=await root.getDirectoryHandle('Projekte',{create:true});
    window.showDirectoryPicker=async()=>dir;
    await s.library();
  });
  await click('Projektordner verbinden');
  await page.getByRole('button',{name:'Projekte · Trennen'}).waitFor();
  const mirror=()=>page.evaluate(async()=>{
    const root=await navigator.storage.getDirectory();
    const dir=await root.getDirectoryHandle('Projekte');
    const file=await dir.getFileHandle('demo.workbench');
    return JSON.parse(await (await file.getFile()).text());
  });
  const original=await mirror();
  assert.deepEqual(original,await page.evaluate(()=>JSON.parse(JSON.stringify(p))));
  await page.reload();
  await init();
  await page.evaluate(async()=> {
    p.name='Neue Fassung';
    await s.save(p);
    await s.history();
  });
  assert.deepEqual(await mirror(),{...original,name:'Neue Fassung'});
  await click('Wiederherstellen');
  await page.waitForFunction(()=>p.name==='Demo');
  assert.deepEqual(await mirror(),original);
  await page.evaluate(()=>s.assets());
  await click('Global ablegen');
  await page.waitForFunction(()=>document.querySelector('.wb-main')?.textContent==='Global');
  await click('Einfügen');
  assert.equal(await page.evaluate(()=>inserted.t),'Fuji');
  await page.evaluate(async()=>{
    const data=JSON.stringify(p);
    await s.importFile(new File([data],'copy.workbench'));
  });
  assert.notEqual(await page.evaluate(()=>p.id),'demo');
  const rejected = await page.evaluate(async()=>{
    const id=p.id;
    for (const patch of [{group:{}},{src:'https://example.org/'},{x:null},{k:'invalid'},{comments:[{}]},{inputs:[1]},{inputs:[p.boards[1].items[0].id]},{inputs:['absent']}]) {
      const bad=structuredClone(p);
      Object.assign(bad.boards[1].items[0],patch);
      await s.importFile(new File([JSON.stringify(bad)],'bad.workbench'));
    }
    const cycle=structuredClone(p);
    cycle.boards[0].parent='one';
    await s.importFile(new File([JSON.stringify(cycle)],'cycle.workbench'));
    return [p.id===id,msg.length];
  });
  assert.deepEqual(rejected,[true,9]);
  // Inject an interrupted multi-store transaction. The original state must
  // survive and a later successful commit must not inherit the rejection.
  const interrupted = await page.evaluate(async () => {
    const transaction = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (...args) {
      const tx = transaction.apply(this,args);
      if (args[1] === 'readwrite') queueMicrotask(() => tx.abort());
      return tx;
    };
    try {
      await s.save({...p,name:'Nicht gespeichert'},'Unterbrochen');
      return false;
    } catch { return true; }
    finally { IDBDatabase.prototype.transaction = transaction; }
  });
  assert.equal(interrupted,true);
  await page.reload();
  await init();
  assert.equal(await page.evaluate(()=>p.name),'Demo');
  await page.evaluate(async () => {
    await s.save({...p,name:'Fortgesetzt'});
    await s.history();
  });
  assert.equal(await page.getByText('Unterbrochen').count(),0);
  assert.deepEqual(errors,[]);
});
