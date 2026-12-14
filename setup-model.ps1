$ErrorActionPreference='Stop'
$dir=Join-Path $HOME '.cache/workbench-v1'
New-Item -ItemType Directory -Force $dir | Out-Null
$file=Join-Path $dir 'qwen.gguf'
if (!(Test-Path $file)) {
  $temp=Join-Path $dir ([guid]::NewGuid().ToString()+'.part')
  Invoke-WebRequest -Uri 'https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/main/qwen2.5-0.5b-instruct-q4_k_m.gguf' -OutFile $temp
  if ((Get-FileHash $temp).Hash -ne '74a4da8c9fdbcd15bd1f6d01d621410d31c6fc00986f5eb687824e7b93d7a9db') {throw 'Prüfsumme falsch'}
  Move-Item -LiteralPath $temp -Destination $file
}
Get-FileHash $file
