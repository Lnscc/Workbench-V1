# Lokale Bilder mit BK-SDM-Tiny

Der optionale Renderer erzeugt 512 × 512 Pixel große PNGs aus Text. Mit einem Bild als Eingabe erzeugt er eine neue Variante. Das Ausgangsbild wird mittig quadratisch zugeschnitten. Kurze englische Prompts funktionieren meist am besten. Der negative Prompt beschreibt unerwünschte Motive.

## Windows mit NVIDIA-GPU

Voraussetzungen sind Python 3.12 und ein aktueller NVIDIA-Treiber für CUDA 12.8. Die Einrichtung lädt einmalig rund 4,7 GB, einschließlich des Sicherheitsfilters. Modell und Python-Umgebung liegen außerhalb des Repositorys. Die folgenden Befehle im Projektordner ausführen.

```powershell
$envDir = "$HOME\.cache\workbench-v1\image-env"
python -m venv $envDir
$python = "$envDir\Scripts\python.exe"
& $python -m pip install --only-binary=:all: --extra-index-url https://download.pytorch.org/whl/cu128 -r ai/requirements.txt
& $python -I ai/image.py --download
```

Der lokale Workbench-Server erkennt diese Umgebung automatisch. Bei eigenem Installationspfad vor dem Start `$env:WORKBENCH_IMAGE_PYTHON` auf die vollständige python.exe der Umgebung setzen. Der Server startet pro Auftrag einen Prozess. Die Inferenz läuft offline. Für die optionale Sprachausgabe siehe [SPEECH.md](SPEECH.md).

## Quelle und Test

[BK-SDM-Tiny von Nota AI](https://huggingface.co/nota-ai/bk-sdm-tiny/tree/0364108e53b7f7f4d2585e817a0b7a83dc261cfa) ist unter [CreativeML Open RAIL-M](https://huggingface.co/spaces/CompVis/stable-diffusion-license) mit Nutzungseinschränkungen veröffentlicht. Nur die benötigten Konfigurationsdateien und FP16-Safetensors werden heruntergeladen und gegen die veröffentlichten Dateihashes geprüft. Ein abgebrochener Download lässt sich mit demselben Befehl wiederholen.

```powershell
$job = @{ prompt = 'A red sailboat in morning fog'; negative = 'letters' }
$result = ($job | ConvertTo-Json -Compress | & $python -I ai/image.py) | ConvertFrom-Json
$result.src.StartsWith('data:image/png;base64,')
$job.image = $result.src
$job.prompt = 'A yellow sailboat at sunset'
$variant = ($job | ConvertTo-Json -Compress | & $python -I ai/image.py) | ConvertFrom-Json
$variant.src.StartsWith('data:image/png;base64,')
```

Für Bildvarianten sind PNG, JPEG und WebP als Base64-Daten-URL zulässig. Eine fehlende GPU, zurückgehaltene Ergebnisse und ungültige Eingaben führen zu einem Fehler ohne kostenpflichtigen Ersatzdienst.
