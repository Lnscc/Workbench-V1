const {test}=require('node:test')
const {chromium}=require('playwright')
const {join}=require('node:path')
const assert=require('node:assert/strict')

test('a large board survives failed writes, offline inference and reload',async t=>{
  const browser=await chromium.launch({channel:'chrome'})
  t.after(()=>browser.close())
  const page=await browser.newPage()
  const errors=[]
  page.on('pageerror',err=>errors.push(err.message))
  await page.route('**/*',route=>{
    const file=new URL(route.request().url()).pathname.slice(1)||'index.html'
    if(!/^[a-z0-9-]+\.(js|html|css|jpg)$/.test(file))return route.abort()
    return route.fulfill({path:join(__dirname,'../dist',file)})
  })
  await page.goto('http://localhost/')
  await page.locator('dialog.wb-library').getByText('Schließen',{exact:true}).click()
  await page.locator('#layers button').first().waitFor({state:'attached'})
  const stats=await page.evaluate(async()=>{
    // Uncompressed noise makes a repeatable, nontrivial media fixture.
    const c=document.createElement('canvas')
    c.width=2048;c.height=1536
    const ctx=c.getContext('2d')
    const pixels=ctx.createImageData(c.width,c.height)
    let seed=123
    for(let i=0;i<pixels.data.length;i++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0
      pixels.data[i]=i%4===3?255:seed>>>24
    }
    ctx.putImageData(pixels,0,0)
    const src=c.toDataURL()
    const file=new File([JSON.stringify({name:'Gross',items:[
      {k:'image',t:'Rauschen',src,x:0,y:0,w:400,h:300},
      {k:'note',t:'Notiz',body:'Vor dem Fehler',x:410,y:0,w:200,h:100}
    ]})],'large.json')
    const start=performance.now()
    const storage=await import('/storage.js')
    await storage.importFile(file)
    return {bytes:file.size,validationMs:performance.now()-start}
  })
  assert.ok(stats.bytes>10000000)
  await page.getByText('Als neues Projekt').click()
  await page.locator('#project').filter({hasText:'Gross'}).waitFor()
  await page.reload()
  await page.waitForFunction(()=>document.querySelector('.card img')?.naturalWidth===2048)
  const metrics=await page.evaluate(()=>({
    loadMs:performance.getEntriesByType('navigation')[0].duration,
    heap:performance.memory?.usedJSHeapSize
  }))
  t.diagnostic(JSON.stringify({...stats,...metrics}))
  await page.locator('#boardsToggle').click()
  await page.locator('#layers button').filter({hasText:'Notiz'}).click()
  await page.getByText('✦ Bildprompt erstellen').click()
  await page.locator('.flow-panel output').filter({hasText:/fetch|network/i}).waitFor({timeout:5000})
  await page.getByText('Lokal gespeichert',{exact:true}).waitFor()
  await page.evaluate(()=>{
    const put=IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put=function(...args){
      if(this.name==='projects')throw new DOMException('Quota exhausted','QuotaExceededError')
      return put.apply(this,args)
    }
  })
  await page.getByRole('button',{name:'Notiz',exact:true}).first().click()
  await page.getByText('Speichern fehlgeschlagen',{exact:true}).waitFor({timeout:5000})
  await page.reload()
  await page.waitForFunction(()=>document.querySelector('.card img')?.naturalWidth===2048)
  assert.equal(await page.locator('#layers button').count(),3)
  assert.deepEqual(errors,[])
})
