"""Offline ImageNet classification and palette extraction. See VISION.md."""
import base64
import hashlib
import io
import json
from pathlib import Path
import sys

import numpy as np
import onnxruntime as ort
from PIL import Image, ImageOps

CACHE = Path.home() / ".cache" / "workbench-vision"
MAX_REQUEST = 16 * 1024 * 1024


def checked(name, digest):
    data = (CACHE / name).read_bytes()
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError(f"Prüfsumme von {name} stimmt nicht.")
    return data


def classify(image):
    weights = checked("resnet18.onnx", "4e8f8653e7a2222b3904cc3fe8e304cd8b339ce1d05fd24688162f86fb6df52c")
    labels = json.loads(checked("config.json", "11a01bcc873444bb433140e5f30f3687356641ed923266d738eef1c3438f6d22"))["id2label"]
    resized = ImageOps.fit(image, (256, 256), method=Image.Resampling.BILINEAR)
    rgb = np.asarray(resized.crop((16, 16, 240, 240)), dtype=np.float32) / 255
    normalized = (rgb - [0.485, 0.456, 0.406]) / [0.229, 0.224, 0.225]
    batch = normalized.transpose(2, 0, 1)[None].astype(np.float32)
    session = ort.InferenceSession(weights, providers=["CPUExecutionProvider"])
    logits = session.run(None, {"data": batch})[0][0]
    scores = np.exp(logits - logits.max())
    scores /= scores.sum()
    return ", ".join(f"{labels[str(i)].split(',')[0]} ({scores[i]:.1%})"
                     for i in scores.argsort()[-3:][::-1])


def palette(image):
    reduced = ImageOps.fit(image, (128, 128)).quantize(colors=5)
    colors = reduced.getpalette()
    return " · ".join("#" + bytes(colors[3*i:3*i+3]).hex().upper()
                      for _, i in sorted(reduced.getcolors(), reverse=True))


def analyze(job):
    header, _, payload = job["image"].partition(",")
    if header not in {"data:image/jpeg;base64", "data:image/png;base64", "data:image/webp;base64"}:
        raise ValueError("JPEG, PNG oder WebP als Datenadresse erforderlich.")
    with Image.open(io.BytesIO(base64.b64decode(payload, validate=True)),
                    formats=["JPEG", "PNG", "WEBP"]) as loaded:
        if loaded.width * loaded.height > 16_000_000:
            raise ValueError("Höchstens 16 Megapixel zulässig.")
        image = ImageOps.exif_transpose(loaded).convert("RGB")
    focus = str(job.get("prompt", "")).strip().lower()
    parts = [f"{image.width} × {image.height} px"]
    if focus != "farben":
        parts.append("Mögliche Motive (ResNet-18): " + classify(image))
    if focus != "objekte":
        parts.append("Farben: " + palette(image))
    return "\n".join(parts)


if __name__ == "__main__":
    sys.stderr.reconfigure(encoding="utf-8")
    try:
        raw = sys.stdin.buffer.read(MAX_REQUEST + 1)
        if len(raw) > MAX_REQUEST:
            raise ValueError("Anfrage größer als 16 MiB.")
        print(json.dumps({"text": analyze(json.loads(raw))}))
    except FileNotFoundError:
        sys.exit("ResNet-18 fehlt. Siehe ai/VISION.md.")
    except (ValueError, KeyError, TypeError, AttributeError, OSError, Image.DecompressionBombError):
        sys.exit("Bild oder Modell ungültig. JPEG, PNG oder WebP bis 16 MP und 16 MiB als JSON verwenden.")
