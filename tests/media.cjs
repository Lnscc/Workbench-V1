const {test} = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const {chromium} = require('playwright')

test('Canvas elements, local file import and static board output', async t=>{
  const browser = await chromium.launch({channel:'chrome'})
  t.after(()=>browser.close())
  const page = await browser.newPage()
  await page.route('**/*', route=>{
    const url=new URL(route.request().url())
    if (url.origin!=='http://localhost') return route.abort()
    if (['/media.js','/media.css'].includes(url.pathname)) {
      return route.fulfill({path:path.join(__dirname,'../dist',url.pathname)})
    }
    return route.fulfill({contentType:'text/html',body:'<link rel="stylesheet" href="/media.css"><main></main><aside></aside>'})
  })
  await page.goto('http://localhost/')
  const result=await page.evaluate(async()=>{
    const m=await import('./media.js')
    const board={name:'Référence',items:Object.keys(m.types).map(m.make)}
    const host=document.querySelector('main'), properties=document.querySelector('aside')
    const api={board:()=>board, change(){}, toast(){}}
    const image=document.createElement('canvas')
    image.width=96;image.height=96
    const ctx=image.getContext('2d')
    ctx.fillStyle='#ff0000'
    ctx.fillRect(0,0,96,96)
    // Fixed 96 × 96 WebM (VP8, generated red/blue frames). Creating a
    // MediaRecorder on a background tab can yield a header with no frames.
    const webm=Uint8Array.from(atob(
      'GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZwEAAAAAAANJEU2bdLlNu4tTq4QVSalmU6yB' +
      'bk27i1OrhBZUrmtTrIGTTbuLU6uEH0O2dVOsgdRNu4xTq4QcU7trU6yCAzfsrgAAAAAAAAAAAAAAAAAAAAAAAAAA' +
      'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmoCrXsYMPQkBEiYRERFMzTYCGQ2hyb21lV0GGQ2hyb21lFlSu' +
      'a7yuuteBAXPFhwVoX3ghfMyDgQFV7oEBhoVWX1ZQOOCdsIFguoFgU8CBAVWwkFWxgQFVuYECVbqBDVW7gQEfQ7Z1' +
      'AQAAAAAAAlfngQCgQIihzYEAAACwBACdASpgAGAAAAcIhYWImYSIASQQE61QH8AQNW0RZvdQ5xeIxdTe6hzi8Ri4' +
      'AP7/p3k//8nu/8nu/8nu//ye7/87BsS7XgAAdaG2prTugQGlrxAEAJ0BKmAAYAAABwiFhYiZhIgBJBAAMdDwi8sA' +
      '91N7qHOLxGLqb3UGAP7/uoMAoNqhuIEAowARAwAAEAkgAMA5wEDcn5ZqAEHa1gLasFrWAsD+/uu8v/lPY4r6P/Kf' +
      'v/+T3Z40pol/+TgAdaGappjugQGlk/EBAAAQCSAAwADCwX+gAEQrMAD7gQCg2aG3gQE9ANECAAAQCSAAwADH/6Bg' +
      'ADbBbVgtawFtWBj+/6d5P//J7s8aU0S//J7v/zr5rqOLqb1EAHWhmqaY7oEBpZPxAQAAEAkgAMAAwsF/oABEKzAA' +
      '+4GjoNmhtoEB3ADRAgAAEAkgAMAAx/+gYAA2wW1YLWsBbVgY/v7rvL/5T2OK+j/yn7//k92eNKaJf/k4AHWhmqaY' +
      '7oEBpZPxAQAAEAkgAMAAwsF/oABEKzAA+4IBPaDaobeBAncA0QIAABAJIADAAMf/oGAANsFtWC1rAW1YGP7/p3k/' +
      '/8nuzxpTRL/8nu//Ovmuo4upvUQAdaGappjugQGlk/EBAAAQCSAAwADCwX+gAEQrMAD7ggHcoNmhtoEDEQDRAgAA' +
      'EAkgAMAAx/+gYAA2wW1YLWsBbVgY/v7rvL/5T2OK+j/yn7//k92eNKaJf/k4AHWhmqaY7oEBpZPxAQAAEAkgAMAA' +
      'wsF/oABEKzAA+4ICdxxTu2uNu4uzgQC3hveBAfGB1A=='
    ),c=>c.charCodeAt(0))
    const movie=new File([webm],'movie.webm')
    const gif=Uint8Array.from(atob('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='),c=>c.charCodeAt(0))
    // 0.1 seconds of generated PCM silence
    const samples=new Uint8Array(844)
    const dv=new DataView(samples.buffer)
    for (const [pos,mark] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']])
      samples.set(new TextEncoder().encode(mark),pos)
    for(const [offset,n] of [[4,836],[16,16],[20,65537],[24,8000],[28,8000],[32,524289],[40,800]])
      dv.setUint32(offset,n,true)
    samples.fill(128,44)
    const asFile=async(name,type)=>new File([await new Promise(r=>image.toBlob(r,type))],name)
    const testFiles=[
      await asFile('sun.png','image/png'), await asFile('sky.jpg','image/jpeg'),
      new File(['<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"/>'],'x.svg'),
      new File(['v 1 1 1\nv 0 2 3\nv 0 0 1\nf 1 2 3'],'x.obj'),
      new File(['%PDF-1.4'],'x.pdf'),new File([gif],'example.gif'),
      movie,new File([samples],'silence.wav')
    ]
    for (const file of testFiles) board.items.push(await m.fromFile(file))
    let i=0
    for(const o of board.items) {
      Object.assign(o,{x:(i%4)*350,y:Math.floor(i/4)*270,id:String(i++)})
      if(o.k==='link')o.body='javascript:void(0)'
      if(o.k==='web')o.body='https://example.com/'
      const box=document.createElement('div')
      host.append(box)
      m.render(box,o,api)
      m.properties(properties,o,api)
    }
    const players=[...host.querySelectorAll('audio,video')]
    await Promise.all(players.map(player=>new Promise((resolve,reject)=>{
      if(player.readyState>0)return resolve()
      const timer=setTimeout(()=>reject(Error(player.tagName+' metadata timeout')),5000)
      player.addEventListener('loadedmetadata',()=>{clearTimeout(timer);resolve()},{once:true})
      player.addEventListener('error',()=>{clearTimeout(timer);reject(Error(player.error?.message))},{once:true})
    })))
    const formats=[]
    for(const f of ['png','jpeg','pdf']){
      const b=await m.exportBoard(board,f)
      const bytes=new Uint8Array(await b.arrayBuffer())
      const text=new TextDecoder('latin1').decode(bytes)
      const xref=Number(/startxref\n(\d+)/.exec(text)?.[1])
      formats.push([b.type,bytes[0],bytes[1],f==='pdf'&&text.slice(xref,xref+4)])
    }
    return {formats,hrefs:[...host.querySelectorAll('a')].map(a=>a.href),
      media:board.items.filter(o=>o.src).map(o=>o.k),
      playback:[...host.querySelectorAll('audio,video')].map(el=>el.readyState>0)}
  })
  assert.deepEqual(result.hrefs,['https://example.com/'])
  assert.deepEqual(result.media,['image','image','image','model','pdf','image','video','audio'])
  assert.deepEqual(result.playback,[true,true])
  assert.deepEqual(result.formats,[
    ['image/png',137,80,false],['image/jpeg',255,216,false],['application/pdf',37,80,'xref']
  ])
})
