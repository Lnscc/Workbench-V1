import {renderLocal} from './renderer.mjs'
import {handlePlan} from './plan-access.mjs'
import {launchDesktop} from './desktop.mjs'
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {spawn} from 'node:child_process'
import {existsSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {createReadStream} from 'node:fs'

const desktop = process.argv.includes('--desktop')
const port = Number(process.env.WORKBENCH_PORT || (desktop ? 48322 : 48321))
const host = '127.0.0.1:' + port
const origin = 'http://' + host
const modelPath = join(homedir(), '.cache','workbench-v1','qwen.gguf')
let model, busy = false
async function prompt(input, signal) {
  if (!existsSync(modelPath)) throw Error('Modell fehlt. Zuerst setup-model.ps1 starten.')
  if (!model) {
    const hash = createHash('sha256')
    for await (const chunk of createReadStream(modelPath)) hash.update(chunk)
    if (hash.digest('hex') !== '74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db') throw Error('Ungültige Modellprüfsumme')
    const {getLlama} = await import('node-llama-cpp')
    const llama = await getLlama({gpu:false, build:'never'})
    model = await llama.loadModel({modelPath})
  }
  const {LlamaChatSession} = await import('node-llama-cpp')
  const context = await model.createContext({contextSize:2048,threads:4})
  try {
    const session = new LlamaChatSession({contextSequence:context.getSequence()})
    return await session.prompt(input,{signal,maxTokens:160,temperature:0.2})
  } finally { await context.dispose() }
}
const mime = {html:'text/html',css:'text/css',js:'text/javascript',jpg:'image/jpeg'}
const server = createServer(async (req,res)=>{
  function send(status,value) {
    res.writeHead(status,{'Content-Type':'application/json'})
    res.end(JSON.stringify(value))
  }
  if(req.headers.host !== host) return send(403,{})
  const url = new URL(req.url,origin)
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Frame-Options','DENY')
  if(url.pathname.startsWith('/plan/')){
    try {await handlePlan(req,res,url,origin)} catch {if(!res.headersSent)send(500,{error:'Anmeldung fehlgeschlagen'})}
    return
  }
  const route=/^\/api\/(prompt|image|speech|vision)$/.exec(url.pathname)
  if(req.method==='POST' && route){
    if(req.headers.origin!==origin || !req.headers['content-type']?.startsWith('application/json')) return send(403,{})
    if(busy) return send(429,{error:'Modell belegt'})
    busy=true
    const abort = new AbortController()
    res.on('close',()=>abort.abort())
    try {
      let body=''
      req.setEncoding('utf8')
      for await(const part of req){ body+=part; if(body.length>(route[1]==='prompt'?16000:24*1024*1024)) return send(413,{}) }
      const job=JSON.parse(body)
      if(route[1]!=='prompt'){
        send(200,await renderLocal(route[1],job,abort.signal))
        return
      }
      const input=job.prompt
      if(typeof input!=='string'||!input.trim())return send(400,{})
      send(200,{text:await prompt(input,abort.signal)})
    }catch(error){send(503,{error:error.message})}finally{busy=false}
    return
  }
  if(url.pathname==='/favicon.ico'){res.writeHead(204);res.end();return}
  const file=url.pathname==='/'?'index.html':url.pathname.slice(1)
  if(req.method!=='GET'|| !/^[\w-]+\.(js|css|html|jpg)$/.test(file)) return send(404,{})
  try {
    const data=await readFile(new URL('./dist/'+file,import.meta.url))
    res.writeHead(200,{'Content-Type':mime[file.split('.').pop()]})
    res.end(data)
  } catch { send(404,{}) }
})
server.listen(port,'127.0.0.1',()=>{
  console.log(origin)
  if(desktop) launchDesktop(origin)
})
