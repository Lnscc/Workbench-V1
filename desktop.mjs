import {existsSync} from 'node:fs'
import {join} from 'node:path'
import {spawn} from 'node:child_process'

export function browserPath(){
  const browser=[process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA]
    .filter(Boolean).flatMap(root=>['Google/Chrome/Application/chrome.exe','Microsoft/Edge/Application/msedge.exe'].map(p=>join(root,p))).find(existsSync)
  if(!browser) throw Error('Chrome oder Edge benötigt')
  return browser
}
export function desktopArgs(origin){
  return ['--app='+origin+'/?desktop','--no-first-run','--no-default-browser-check','--disable-background-mode']
}
export function launchDesktop(origin){
  const profile=join(process.env.LOCALAPPDATA,'Workbench V1','Profile')
  const app=spawn(browserPath(),[...desktopArgs(origin),'--user-data-dir='+profile])
  app.on('exit',code=>process.exit(code??0))
}
