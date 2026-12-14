const test=require('node:test')
const assert=require('node:assert/strict')
const {generateKeyPairSync,sign,createHash}=require('node:crypto')
const {mkdtemp,readFile,rm}=require('node:fs/promises')
const {join}=require('node:path')
const {tmpdir}=require('node:os')
const {Readable}=require('node:stream')
const {EventEmitter}=require('node:events')

test('ChatGPT loopback registration, identity, quota and expiry without network',async t=>{
  const {createPlanHandler}=await import('../plan-access.mjs')
  const dir=await mkdtemp(join(tmpdir(),'wb-plan-'))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048})
  const issuer='https://auth.openai.com', client='test_client'
  let params,cookie,origin='http://127.0.0.1:48321',mode='ok',calls=0
  const encode=data=>Buffer.from(JSON.stringify(data)).toString('base64url')
  async function mock(url,opts){
    calls++
    if(url===issuer+'/api/accounts/oauth/token'){
      assert.equal(opts.body.get('client_id'),client)
      assert.equal(opts.body.get('redirect_uri'),origin+'/plan/callback')
      assert.equal(createHash('sha256').update(opts.body.get('code_verifier')).digest('base64url'),params.get('code_challenge'))
      const payload={iss:issuer,sub:'subject',aud:client,exp:Date.now()/1000+300,nonce:params.get('nonce')}
      if(mode==='nonce') payload.nonce='different'
      if(mode==='expired') payload.exp=1
      const msg=encode({alg:'RS256',kid:'1'})+'.'+encode(payload)
      const sig=sign('RSA-SHA256',Buffer.from(msg),privateKey).toString('base64url')
      return Response.json({id_token:msg+'.'+(mode==='bad'?'invalid':sig),access_token:'secret-token',
        expires_in:300,scope:mode==='scope'?'openid':params.get('scope'),token_type:'Bearer'})
    }
    if(url===issuer+'/.well-known/jwks.json') return Response.json({keys:[{...publicKey.export({format:'jwk'}),kid:'1'}]})
    assert.equal(opts.headers.Authorization,'Bearer secret-token')
    if(url==='https://api.openai.com/v1/models') return Response.json({models:[{visibility:'list',slug:'test-model'}]})
    assert.equal(url,'https://api.openai.com/v1/responses')
    const body=JSON.parse(opts.body)
    assert.equal(body.store,false)
    assert.equal(body.stream,true)
    assert.equal(body.model,'test-model')
    const delta='data: {"type":"response.output_text.delta","delta":"Text"}\r\n\r\n'
    if(mode==='partial')return new Response(delta)
    const end=mode==='limit'?{type:'response.failed',response:{error:{code:'subscription_sharing_usage_limit_exceeded'}}}:{type:'response.completed'}
    return new Response(delta+'data: '+JSON.stringify(end)+'\n\n')
  }
  let handle=createPlanHandler(dir,mock)
  const confirmed={creditsDisabled:true,prompt:'Test'}
  async function send(path,method='POST',data=confirmed,agent=cookie){
    const req=Readable.from([JSON.stringify(data)])
    req.headers={origin,cookie:agent,'content-type':'application/json'}
    req.method=method
    const res=new EventEmitter()
    res.setHeader=(k,v)=>{if(k==='Set-Cookie')cookie=v.split(';')[0]}
    res.writeHead=(status,h)=>{res.status=status;res.loc=h.Location}
    res.end=body=>{if(body)res.body=JSON.parse(body)}
    await handle(req,res,new URL('/plan/'+path,origin),origin)
    return res
  }
  assert.equal((await send('start','POST',{})).status,403)
  const start=async()=>{
    params=new URL((await send('start')).body.url).searchParams
    return 'callback?state='+params.get('state')+'&code=test&client_id='+client
  }
  for(mode of ['nonce','bad','scope','expired']){
    assert.equal((await send(await start(),'GET')).loc,'/?plan=error')
    assert.equal((await send('status','GET')).body.connected,false)
  }
  mode='ok'
  const cb=await start(), n=calls
  assert.equal(params.get('client_id'),'dynamic_agent_client')
  assert.equal((await send(cb,'GET',{},'other=1')).loc,'/?plan=error')
  assert.equal((await send(cb.replace('state=','state=no'),'GET')).loc,'/?plan=error')
  assert.equal(calls,n)
  assert.equal((await send(cb,'GET')).loc,'/?plan=ok')
  assert.equal((await send(cb,'GET')).loc,'/?plan=error')
  assert.equal((await send('status','GET')).body.connected,true)
  assert.equal((await send('prompt','POST',{prompt:'test'})).status,403)
  assert.equal((await send('prompt','POST',confirmed,'other=1')).status,401)
  assert.equal((await send('prompt')).body.text,'Text')
  mode='limit'
  assert.equal((await send('prompt')).status,429)
  mode='partial'
  assert.equal((await send('prompt')).status,502)
  await send('logout')
  assert.equal((await send('prompt')).status,401)
  assert.doesNotMatch(await readFile(join(dir,'registration.json'),'utf8'),/secret-token/)
  const host=params.get('ext_agent_host_id')
  origin='http://127.0.0.1:48322'
  handle=createPlanHandler(dir,mock)
  assert.equal((await send(await start(),'GET')).loc,'/?plan=ok')
  assert.equal(params.get('client_id'),client)
  assert.equal(params.get('ext_agent_host_id'),host)
})
