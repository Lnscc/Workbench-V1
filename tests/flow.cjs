const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const src = import('../dist/flow.js');

test('logic selects only the correct value and restricts loops and scripts', async()=>{
  const {logic,textScript,wouldCycle} = await src;
  assert.equal(logic('gate',['A','B'],{choice:true}),'B');
  assert.equal(logic('condition',['boat','yes','no'],{instruction:'oat'}),'yes');
  assert.equal(logic('condition',['boat','yes','no'],{instruction:'sea'}),'no');
  assert.equal(logic('loop',['x'],{instruction:'suffix y',repeat:3}),'x y y y');
  assert.throws(()=>logic('loop',['x'],{instruction:'upper',repeat:21}));
  assert.throws(()=>textScript('fetch("http://localhost")',''));
  assert.throws(()=>textScript('replace A => '+ 'B'.repeat(100),'A'.repeat(2000)));
  const items = [{id:'a'},{id:'b',inputs:['a']},{id:'c',inputs:['b']}];
  assert.equal(wouldCycle(items,'a','c'),true);
  assert.equal(wouldCycle(items,'c','a'),false);
  assert.equal(wouldCycle(items,'b','b'),true);
});

test('ComfyUI replaces only explicit text and image slots, keeping the template private', async()=>{
  const {prepareWorkflow} = await src;
  const graph={
    1:{class_type:'LoadImage',inputs:{image:'{{image}}'}},
    2:{class_type:'CLIPTextEncode',inputs:{text:'Test {{prompt}}',path:'{{prompt}}'}}
  };
  assert.throws(()=>prepareWorkflow(graph,'x',''));
  const ready=prepareWorkflow(graph,'x"$&','', 'img.png');
  assert.equal(ready[1].inputs.image,'img.png');
  assert.equal(ready[2].inputs.text,'Test x"$&');
  assert.equal(ready[2].inputs.path,'{{prompt}}');
  assert.equal(graph[1].inputs.image,'{{image}}');
  assert.throws(()=>prepareWorkflow({nodes:[],links:[]},'','',''));
});

test('browser runs logic, cancels and preserves outputs; no imported automation', async t=>{
  const {chromium}=require('playwright');
  const browser=await chromium.launch({channel:'chrome'});
  t.after(()=>browser.close());
  const page=await browser.newPage();
  const calls=[];
  await page.route('**/*',route=>{
    const routePath=new URL(route.request().url()).pathname;
    if(['/flow.js','/icons.js'].includes(routePath))return route.fulfill({path:path.join(__dirname,'../dist',routePath)});
    if(routePath==='/')return route.fulfill({contentType:'text/html',body:'<body><aside></aside></body>'});
    calls.push(routePath);
    return route.fulfill({status:429,body:'limited'});
  });
  await page.goto('http://localhost/');
  await page.evaluate(async()=>{
    const flow=window.flow=await import('/flow.js');
    const note=window.note={id:'a',k:'note',t:'Titel',body:'Boot'};
    const node=window.node={id:'b',k:'node',op:'script',instruction:'upper',inputs:['a'],body:'before',mode:'auto'};
    const project={boards:[{name:'A',items:[note]},{name:'B',items:[node]}]};
    const paint=window.paint=()=>{
      const side=document.querySelector('aside');
      side.replaceChildren();
      flow.properties(side,node);
    };
    flow.init({project:()=>project,toast:()=>{},change:paint});
    paint();
    flow.changed(['a']);
    await new Promise(resolve=>setTimeout(resolve,550));
  });
  const result=()=>page.evaluate(()=>node.body);
  assert.equal(await result(),'before');
  await page.getByText('Automatik für Sitzung aktivieren').click();
  await page.evaluate(()=>flow.changed(['a']));
  await page.waitForFunction(()=>node.body.includes('BOOT'),null,{timeout:2500});
  assert.equal(await result(),'TITEL\nBOOT');
  await page.evaluate(async()=>{
    node.mode='locked';
    node.instruction='lower';
    await flow.run(node);
    flow.changed(['a']);
  });
  assert.equal(await result(),'TITEL\nBOOT');
  for(const mode of ['manual','confirm']){
    await page.evaluate(mode=>{
      node.mode=mode;
      node.op='prompt';
      paint();
      flow.changed(['a']);
    },mode);
    assert.equal(await result(),'TITEL\nBOOT');
  }
  assert.deepEqual(calls,[]);
  await page.evaluate(()=>flow.run(node));
  assert.deepEqual(calls,['/api/prompt']);
  assert.equal(await result(),'TITEL\nBOOT');
  await page.evaluate(()=>{
    node.op='audio';node.instruction='440';paint();
    window.operation=flow.run(node);
  });
  await page.getByText('Abbrechen').click();
  await page.evaluate(()=>window.operation);
  assert.equal(await result(),'TITEL\nBOOT');
  await page.evaluate(()=>flow.run(node));
  assert.match(await page.evaluate(()=>node.src),/^data:audio\/wav;base64,UklG/);
  const clip=await page.evaluate(async()=>{
    const canvas=document.createElement('canvas');
    const context=canvas.getContext('2d');
    context.fillStyle='red';
    context.fillRect(0,0,50,50);
    note.src=canvas.toDataURL();
    node.op='upscale';
    await flow.run(node);
    const img=new Image();
    img.src=node.src;
    await img.decode();
    const width=img.width;
    node.op='video';
    paint();
    const first=flow.run(node);
    document.querySelector('.flow-primary').click();
    await first;
    const preserved=node.src===img.src;
    await flow.run(node);
    const video=document.createElement('video');
    await new Promise((ok,fail)=>{
      video.onloadeddata=ok;
      video.onerror=()=>fail(Error('WebM decode failed'));
      video.src=node.src;
    });
    return {width,preserved,clipWidth:video.videoWidth};
  });
  assert.deepEqual(clip,{width:600,preserved:true,clipWidth:300});
});
