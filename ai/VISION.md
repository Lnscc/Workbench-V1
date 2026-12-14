# Lokale Bilderkennung mit ResNet-18

Diese optionale Funktion klassifiziert das zentrale Motiv anhand der 1000 ImageNet-Klassen und extrahiert fünf häufige Farben aus dem mittleren Bildausschnitt. Die Modellwerte geben relative Gewichte unter den vorgegebenen Klassen an. Motive außerhalb dieser Klassen können irreführende Ergebnisse liefern. Das Modul beantwortet keine beliebigen Bildfragen.

## Einrichtung unter Windows

Einmal in PowerShell mit Python 3.12 (64 Bit) im Repository ausführen. Die Downloads benötigen Internetzugang. Das Programm selbst liest ausschließlich lokale Dateien.

```powershell
$ErrorActionPreference = 'Stop'
$root = "$HOME/.cache/workbench-vision"
python -m venv "$root/venv"
if ($LASTEXITCODE) { throw 'Umgebung fehlt' }
$python = "$root/venv/Scripts/python.exe"
& $python -m pip install --only-binary=:all: onnxruntime==1.32.0 pillow==13.0.0 numpy==2.5.5
if ($LASTEXITCODE) { throw 'Installation fehlgeschlagen' }
Invoke-WebRequest 'https://huggingface.co/onnxmodelzoo/resnet18-v1-7/resolve/e7cb849a949bdceba02356b8b923d53cc01108e1/resnet18-v1-7.onnx' -OutFile "$root/resnet18.onnx"
Invoke-WebRequest 'https://huggingface.co/microsoft/resnet-18/resolve/65a5785d9156231087c481e0c7dd33a5ff6f7e3e/config.json' -OutFile "$root/config.json"
$data = [Convert]::ToBase64String([IO.File]::ReadAllBytes((Resolve-Path dist/art0.jpg).Path))
@{image="data:image/jpeg;base64,$data"} | ConvertTo-Json -Compress | & $python -I ai/vision.py | ConvertFrom-Json
```

Der lokale Prozess prüft die SHA-256-Werte beider Dateien vor der Inferenz. Die Installation bleibt außerhalb des Repositorys im separaten Cache.

## Eingaben und Grenzen

UTF-8-JSON auf stdin mit `image` als Base64-Datenadresse (JPEG, PNG oder WebP, höchstens 16 Megapixel und 16 MiB einschließlich Base64 und JSON). Optional erlaubt `prompt` die exakten Filter `Objekte` für die drei stärksten englischen Klassen oder `Farben` für die Palette ohne neuronale Auswertung. Andere Angaben liefern beides. Die Antwort ist ein JSON-Objekt mit `text`. Ungültige Eingaben führen zu einem Fehlercode.

Im lokalen Test mit `dist/art0.jpg` am 14.12.2026 ergab die Klassifikation für 617 × 617 Pixel unter anderem „volcano“ mit 56,6 %. Die häufigste Farbe der extrahierten Palette war #213842.

## Quellen

- [ONNX Model Zoo, ResNet18 v1](https://huggingface.co/onnxmodelzoo/resnet18-v1-7/tree/e7cb849a949bdceba02356b8b923d53cc01108e1) und [Microsoft, ResNet-18-Klassenliste](https://huggingface.co/microsoft/resnet-18/blob/65a5785d9156231087c481e0c7dd33a5ff6f7e3e/config.json) sind in den Repository-Metadaten jeweils als Apache-2.0 gekennzeichnet.
- ONNX Runtime (MIT), Pillow (MIT-CMU) und NumPy mit seinen eingebundenen Komponenten werden lokal installiert. Vollständige Paketlizenzen stehen in den jeweiligen `.dist-info`-Ordnern unter `venv/Lib/site-packages`.
