import {createHash, createPublicKey, randomBytes, randomUUID, verify} from 'node:crypto'
import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {homedir} from 'node:os'

const issuer = 'https://auth.openai.com'
const resource = 'https://api.openai.com/v1'
const random = () => randomBytes(32).toString('base64url')
const digest = value => createHash('sha256').update(value).digest('base64url')
const decode = part => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'))
const limit = 'ChatGPT-Kontingent nicht verfügbar. Nutzung in den ChatGPT-Einstellungen prüfen.'
const permission = 'chatgpt.tokens.use.direct'

// Stable public registration across restarts and loopback ports. No OAuth tokens on disk.
async function registration(dir) {
  await mkdir(dir,{recursive:true, mode:0o700})
  const hostFile = join(dir,'host-id')
  try {
    await writeFile(hostFile,'urn:uuid:'+randomUUID(),{flag:'wx',mode:0o600})
  } catch (e) { if(e.code!=='EEXIST') throw e }
  const host = await readFile(hostFile,'utf8')
  if(!/^urn:uuid:[a-f0-9-]{36}$/.test(host)) throw Error()
  const file = join(dir,'registration.json')
  try {
    const {client,subject} = JSON.parse(await readFile(file,'utf8'))
    if(!client || !subject) throw Error()
    return {host,client,subject,file}
  } catch(e) { if(e.code!=='ENOENT') throw e }
  return {host,file}
}

async function validatedSession(query, attempt, request) {
  const {client,subject,file} = attempt.registration
  const id = query.get('client_id') ?? client
  if(query.has('error') || !query.get('code') || !id || id==='dynamic_agent_client' || (client && client!==id)) throw Error()
  const result = await request(issuer+'/api/accounts/oauth/token',{
    method:'POST', redirect:'error', signal:AbortSignal.timeout(15000),
    body:new URLSearchParams({grant_type:'authorization_code',client_id:id,code:query.get('code'),
      code_verifier:attempt.verifier,redirect_uri:attempt.redirect,resource})
  })
  if(!result.ok) throw Error()
  const tokens = await result.json()
  if(!tokens.scope?.split(' ').includes(permission) || !tokens.access_token ||
      tokens.token_type?.toLowerCase()!=='bearer' || !Number.isFinite(tokens.expires_in) || tokens.expires_in<=0) throw Error()
  const parts = tokens.id_token.split('.')
  if(parts.length!==3) throw Error()
  const [header,payload,signature] = parts
  const {alg,kid} = decode(header)
  if(alg!=='RS256' || !kid) throw Error()
  const keys = await request(issuer+'/.well-known/jwks.json',{redirect:'error',signal:AbortSignal.timeout(10000)})
  if(!keys.ok) throw Error()
  const key = (await keys.json()).keys.find(k=>k.kid===kid && k.kty==='RSA' && (!k.use || k.use==='sig') && (!k.alg || k.alg===alg))
  if(!key || !verify('RSA-SHA256',Buffer.from(header+'.'+payload),createPublicKey({key,format:'jwk'}),Buffer.from(signature,'base64url'))) throw Error()
  const c = decode(payload)
  const aud = Array.isArray(c.aud) ? c.aud : [c.aud]
  if(c.iss!==issuer || !aud.includes(id) || ((aud.length>1 || c.azp) && c.azp!==id) ||
     !Number.isFinite(c.exp) || c.exp<=Date.now()/1000 || c.nbf>Date.now()/1000 ||
     c.nonce!==attempt.nonce || typeof c.sub!=='string' || !c.sub || (subject && subject!==digest(c.sub))) throw Error()
  if(!client) await writeFile(file,JSON.stringify({client:id,subject:digest(c.sub)}),{flag:'wx',mode:0o600})
  return {token:tokens.access_token,expires:Date.now()+1000*tokens.expires_in}
}

async function generate(request,token,prompt,signal) {
  const headers = {Authorization:'Bearer '+token}
  const options = {headers,redirect:'error',signal}
  const catalog = await request(resource+'/models',options)
  if(!catalog.ok) throw Error(String(catalog.status))
  const model = (await catalog.json()).models.find(m=>m.visibility==='list' && m.slug)?.slug
  if(!model) throw Error()
  const response = await request(resource+'/responses',{...options,method:'POST',
    headers:{...headers,'Content-Type':'application/json',Accept:'text/event-stream'},
    body:JSON.stringify({model,store:false,stream:true,input:[{role:'user',content:prompt}]})})
  if(!response.ok) throw Error(String(response.status))
  let buffer='', text=''
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    buffer+=chunk
    if(buffer.length>4_000_000) throw Error()
    let boundary
    while((boundary=/\r?\n\r?\n/.exec(buffer))) {
      const data = buffer.slice(0,boundary.index).split(/\r?\n/).filter(s=>s.startsWith('data:')).map(s=>s.slice(5)).join('\n').trim()
      buffer=buffer.slice(boundary.index+boundary[0].length)
      if(!data) continue
      const event=JSON.parse(data)
      if(event.type==='response.output_text.delta') text+=event.delta
      if(event.type==='response.completed' && text.trim()) return text
      if(['error','response.failed','response.incomplete','response.completed'].includes(event.type)) {
        const code=event.response?.error?.code ?? event.error?.code ?? event.code
        throw Error(['subscription_sharing_usage_limit_exceeded','subscription_sharing_usage_unavailable'].includes(code)?'429':'failed')
      }
    }
  }
  throw Error()
}

export function createPlanHandler(dir,request=fetch) {
  let pending, session, active
  return async function handlePlan(req,res,url,origin) {
    const route=url.pathname
    const name='wb_plan_'+new URL(origin).port
    const cookie=req.headers.cookie?.split(/;\s*/).find(c=>c.startsWith(name+'='))?.slice(name.length+1)
    const setCookie=value=>res.setHeader('Set-Cookie',name+'='+value+'; Path=/plan/; HttpOnly; SameSite=Lax'+(value?'':'; Max-Age=0'))
    const send=(status,body)=>{res.writeHead(status,{'Content-Type':'application/json'}); res.end(JSON.stringify(body))}
    const fail=(status,error)=>send(status,{error})
    const redirect=state=>{res.writeHead(303,{Location:'/?plan='+state,'Referrer-Policy':'no-referrer'}); res.end()}
    res.setHeader('Cache-Control','no-store')
    if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin) || url.origin!==origin) return fail(403,'Nur lokal verfügbar.')
    if(session?.expires<=Date.now()) session=undefined
    const connected=Boolean(session && cookie===session.cookie)
    if(route==='/plan/status' && req.method==='GET') return send(200,{connected})
    if(route==='/plan/callback' && req.method==='GET') {
      if(!pending || pending.exchanging || pending.cookie!==cookie || pending.origin!==origin ||
         pending.expires<=Date.now() || url.searchParams.get('state')!==pending.state) return redirect('error')
      const attempt=pending
      attempt.exchanging=true
      try {
        const result=await validatedSession(url.searchParams,attempt,request)
        if(pending!==attempt || session) return redirect('error')
        session={...result,cookie:random()}
        setCookie(session.cookie)
        return redirect('ok')
      } catch { return redirect('error') } finally { if(pending===attempt) pending=undefined }
    }
    if(req.method!=='POST' || req.headers.origin!==origin) return fail(403,'Anfrage abgelehnt.')
    if(route==='/plan/logout') {
      if(connected){active?.abort(); session=undefined}
      if(cookie && pending?.cookie===cookie) pending=undefined
      setCookie('')
      return send(200,{connected:false})
    }
    if(!req.headers['content-type']?.startsWith('application/json')) return fail(400,'JSON erwartet.')
    let data
    try {
      let body=''
      req.setEncoding('utf8')
      for await(const part of req){body+=part; if(body.length>16000) return fail(413,'Eingabe zu lang.')}
      data=JSON.parse(body)
    } catch { return fail(400,'Ungültige Eingabe.') }
    if(data?.creditsDisabled!==true) return fail(403,'Zusätzliche Credits in ChatGPT deaktivieren und bestätigen.')
    if(route==='/plan/start') {
      if(session) return fail(409,'Laufende Sitzung zuerst abmelden.')
      try {
        const reg=await registration(dir)
        const state=random(),nonce=random(),verifier=random(),redirect=origin+'/plan/callback'
        pending={registration:reg,origin,state,nonce,verifier,redirect,expires:Date.now()+300000,cookie:random()}
        setCookie(pending.cookie)
        const params=new URLSearchParams({client_id:reg.client || 'dynamic_agent_client',ext_agent_host_id:reg.host,
          response_type:'code',redirect_uri:redirect,scope:'openid profile email offline_access resource.invoke '+permission,
          state,nonce,resource,code_challenge_method:'S256',code_challenge:digest(verifier)})
        if(!reg.client) params.set('agent_name_hint','Workbench V1')
        return send(200,{url:issuer+'/api/accounts/authorize?'+params})
      } catch { return fail(500,'Lokale Registrierung nicht verfügbar.') }
    }
    if(route!=='/plan/prompt') return fail(404,'Unbekannte Aktion.')
    if(!connected || session?.cookie!==cookie) return fail(401,'Bitte erneut anmelden.')
    if(typeof data.prompt!=='string' || !data.prompt.trim()) return fail(400,'Text fehlt.')
    if(active) return fail(409,'Eine Anfrage läuft bereits.')
    const controller=new AbortController()
    active=controller
    res.once('close',()=>controller.abort())
    try {
      const text=await generate(request,session.token,data.prompt,AbortSignal.any([controller.signal,AbortSignal.timeout(90000)]))
      return send(200,{text})
    } catch(e) {
      if(e.message==='429') return fail(429,limit)
      if(e.message==='401'){session=undefined;return fail(401,'Bitte erneut anmelden.')}
      return fail(502,'ChatGPT hat keine vollständige Antwort geliefert.')
    } finally {active=undefined}
  }
}

export const handlePlan=createPlanHandler(join(homedir(),'.config','workbench-v1','plan'))
