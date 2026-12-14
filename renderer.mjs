import {execFile} from 'node:child_process'
import {existsSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {homedir} from 'node:os'

const cache=join(homedir(),'.cache')
const defaults={
  image:join(cache,'workbench-v1','image-env'),
  speech:join(cache,'workbench-speech','venv'),
  vision:join(cache,'workbench-vision','venv')
}

// No executable, argument list or file path comes from the project.
export async function renderLocal(kind,job,signal){
  if(!Object.hasOwn(defaults,kind))throw Error('Unbekannter Renderer')
  const python=process.env['WORKBENCH_'+kind.toUpperCase()+'_PYTHON']||join(defaults[kind],'Scripts','python.exe')
  const script=fileURLToPath(new URL('./ai/'+kind+'.py',import.meta.url))
  if(!existsSync(python)||!existsSync(script))throw Error('Lokales Modul fehlt: '+kind+' · siehe README')
  if(typeof job.prompt!=='string'||job.prompt.length>8192)throw Error('Ungültiger Prompt')
  if(job.image && (typeof job.image!=='string'||!/^data:image\/(jpeg|png|webp);base64,/.test(job.image)))throw Error('PNG, JPEG oder WebP benötigt')
  const request = {sequence:kind==='image'&&job.sequence===true,prompt:job.prompt,negative:String(job.negative||'').slice(0,2000),image:job.image}
  return new Promise((resolve,reject)=>{
    const child=execFile(python,['-I',script],{
      signal,windowsHide:true,timeout:240000,maxBuffer:32*1024*1024,
      env:{...process.env,HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1'}
    },(error,stdout,stderr)=>{
      if(error){
        console.error(kind,stderr.slice(-500))
        reject(Error('Lokale Verarbeitung fehlgeschlagen: '+kind+' · Installation und Eingabe prüfen'))
        return
      }
      try{
        const result=JSON.parse(stdout)
        if(request.sequence){
          if(result.frames?.length!==8 || !result.frames.every(f=>f.startsWith("data:image/png;base64,")))throw Error()
          return resolve(result)
        }
        if(kind==='vision' ? typeof result.text!=='string' :
          !result.src?.startsWith(kind==='image'?'data:image/png;base64,':'data:audio/wav;base64,'))throw Error()
        resolve(result)
      }catch{reject(Error('Unvollständige Modellausgabe'))}
    })
    child.stdin.on('error',reject)
    child.stdin.end(JSON.stringify(request)+'\n')
  })
}
