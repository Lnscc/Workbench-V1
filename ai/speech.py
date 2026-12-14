"""Optional, offline German speech renderer. See SPEECH.md for installation."""
import base64
import hashlib
import io
import json
from pathlib import Path
import sys
import wave

CACHE = Path.home() / ".cache" / "workbench-speech"
VOICE = CACHE / "de_DE-thorsten-medium.onnx"
FILES = {
    VOICE: "fd270eb3d1ebf91d763f8a0f949b1b1bebdfefaea18c3aaf8577dd34536e064f",
    VOICE.with_suffix(".onnx.json"): "e5bb7410dcbbcc0be6f4544f6bc66612b315ab5cb3099ec44bb46d860bc7cca9",
}


def synthesize(prompt):
    if not isinstance(prompt, str) or not 1 <= len(prompt.strip()) <= 2000:
        raise ValueError("Für die Sprachausgabe 1 bis 2000 Zeichen eingeben.")
    for path, digest in FILES.items():
        with path.open("rb") as source:
            if hashlib.file_digest(source, "sha256").hexdigest() != digest:
                raise ValueError(f"Ungültige Prüfsumme für {path.name}.")

    from piper_tts import PiperVoice

    voice = PiperVoice.load(VOICE)
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as wav:
        voice.synthesize_wav(prompt.strip(), wav)
        if not wav.getnframes():
            raise ValueError("Keine Sprache erzeugt.")
    return "data:audio/wav;base64," + base64.b64encode(buffer.getbuffer()).decode("ascii")


if __name__ == "__main__":
    sys.stderr.reconfigure(encoding="utf-8")
    try:
        job = json.loads(sys.stdin.buffer.read(32769))
        print(json.dumps({"src": synthesize(job["prompt"])}))
    except (ModuleNotFoundError, FileNotFoundError):
        sys.exit("Piper oder Modell fehlt. Siehe ai/SPEECH.md.")
    except (KeyError, TypeError, json.JSONDecodeError):
        sys.exit("Erwarte ein JSON-Objekt mit prompt.")
    except (ValueError, wave.Error) as exc:
        sys.exit(str(exc))
