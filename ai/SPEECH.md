# Deutsche Sprachausgabe mit Piper

Das optionale Modul erzeugt deutsche Sprache aus Text, keine Musik. Das Modell und seine Python-Pakete bleiben im persönlichen Cache. Nach der Einrichtung läuft die Synthese ohne Netzwerk, Cloud-Anmeldung oder API-Kosten.

## Einmalige Einrichtung unter Windows

Voraussetzungen sind Python 3.12 (64 Bit) und PowerShell im Repository. Die folgenden Downloads benötigen eine Internetverbindung.

```powershell
$ErrorActionPreference = 'Stop'
$root = "$HOME/.cache/workbench-speech"
python -m venv "$root/venv"
if ($LASTEXITCODE) { throw 'Python-Umgebung konnte nicht eingerichtet werden.' }
$python = "$root/venv/Scripts/python.exe"
& $python -m pip install --only-binary=:all: piper-tts==1.9.1
if ($LASTEXITCODE) { throw 'Piper-Installation fehlgeschlagen.' }
$revision = '58a8b9408e89ae616f72cdef2df05ebce43aa58d'
$url = "https://huggingface.co/rhasspy/piper-voices/resolve/$revision/de/de_DE/thorsten/medium"
foreach ($file in 'de_DE-thorsten-medium.onnx.json','de_DE-thorsten-medium.onnx','MODEL_CARD') {
    Invoke-WebRequest -Uri "$url/$file" -OutFile "$root/$file"
}
'{"prompt":"Rotes Boot im Morgennebel."}' | & $python -I ai/speech.py | ConvertFrom-Json | ForEach-Object { $_.src.Substring(0,30) }
```

Der letzte Befehl muss eine Datenadresse mit `data:audio/wav;base64,UklG` ausgeben. Das Programm prüft vor dem Laden SHA-256 für das Modell und die Konfiguration. Zum Entfernen der optionalen Installation reicht es, den dafür angelegten Ordner `.cache/workbench-speech` im eigenen Benutzerprofil zu entfernen.

## Schnittstelle und Test

Der Prozess liest ein UTF-8-JSON-Objekt mit `prompt` (1 bis 2000 Zeichen) aus der Standardeingabe. Bei Erfolg liefert er ein JSON-Objekt mit `src` (WAV, 22.050 Hz, Mono, 16 Bit PCM). Bei Fehlern gibt er eine Meldung auf stderr aus und endet mit einem Fehlercode. Der aufrufende Dienst kann den Prozess beim Abbruch beenden.

Am 14.12.2026 unter Windows mit Python 3.12.10 und Piper 1.9.1 geprüft. Der Beispielsatz ergab in einem Testlauf 38.656 Samples mit von null abweichender Amplitude. Die genaue Länge kann variieren.

## Herkunft und Lizenzen

- [Piper TTS](https://pypi.org/project/piper-tts/1.9.1/) steht unter GPL-3.0-or-later. Quellcode und Hinweise zu eingebundenen Komponenten wie eSpeak NG sind im [Piper-Repository](https://github.com/OHF-Voice/piper1-gpl) verfügbar.
- Das Modell [Thorsten Medium](https://huggingface.co/rhasspy/piper-voices/tree/58a8b9408e89ae616f72cdef2df05ebce43aa58d/de/de_DE/thorsten/medium) stammt aus dem als MIT gekennzeichneten Stimmen-Repository. Die Modellkarte nennt CC0 für Trainingsdaten und Basismodell.
- Im Test wurden ONNX Runtime 1.32.0 und pathvalidate 3.3.1 (MIT) sowie NumPy, FlatBuffers, packaging und protobuf installiert. Die Paketmetadaten und Lizenztexte liegen im jeweiligen `.dist-info`-Ordner unter `venv/Lib/site-packages`. Diese externen Pakete und Modellgewichte sind nicht Teil des Git-Repositorys.
