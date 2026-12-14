"""Offline image generation for Workbench. Only --download uses the network."""
import base64
import hashlib
import io
import json
import os
from pathlib import Path
import re
import sys

MODEL = 'nota-ai/bk-sdm-tiny'
REVISION = '0364108e53b7f7f4d2585e817a0b7a83dc261cfa'
DEST = Path.home() / '.cache' / 'workbench-v1' / 'bk-sdm-tiny' / REVISION
FILES = (
    'model_index.json', 'feature_extractor/preprocessor_config.json',
    'scheduler/scheduler_config.json', 'tokenizer/merges.txt',
    'tokenizer/special_tokens_map.json', 'tokenizer/tokenizer_config.json',
    'tokenizer/vocab.json', 'text_encoder/config.json', 'safety_checker/config.json',
    'unet/config.json', 'vae/config.json', 'text_encoder/model.fp16.safetensors',
    'safety_checker/model.fp16.safetensors', 'unet/diffusion_pytorch_model.fp16.safetensors',
    'vae/diffusion_pytorch_model.fp16.safetensors',
)


def download():
    from urllib.request import urlopen
    from shutil import copyfileobj
    with urlopen(f'https://huggingface.co/api/models/{MODEL}/revision/{REVISION}?blobs=true', timeout=60) as reply:
        files = {f['rfilename']: f for f in json.load(reply)['siblings']}
    for name in FILES:
        info = files[name]
        dest = DEST / name
        dest.parent.mkdir(parents=True, exist_ok=True)

        def valid(path):
            if not path.exists() or path.stat().st_size != info['size']:
                return False
            if 'lfs' in info:
                with path.open('rb') as src:
                    return hashlib.file_digest(src, 'sha256').hexdigest() == info['lfs']['sha256']
            prefix = f"blob {info['size']}\0".encode()
            return hashlib.sha1(prefix + path.read_bytes()).hexdigest() == info['blobId']

        if valid(dest):
            continue
        print(name, flush=True, file=sys.stderr)
        partial = dest.with_suffix(dest.suffix + '.partial')
        with urlopen(f'https://huggingface.co/{MODEL}/resolve/{REVISION}/{name}', timeout=120) as src:
            with partial.open('wb') as out:
                copyfileobj(src, out, length=1024 * 1024)
        if not valid(partial):
            raise ValueError(f'Prüfsumme ungültig: {name}')
        partial.replace(dest)


if __name__ == '__main__' and sys.argv[1:] == ['--download']:
    download()
    sys.exit(0)


def render(request):
    if not isinstance(request, dict):
        raise ValueError('JSON-Objekt erwartet.')
    prompt = request.get('prompt')
    negative = request.get('negative', '')
    if not isinstance(prompt, str) or not 1 <= len(prompt.strip()) <= 2000:
        raise ValueError('Bildbeschreibung mit 1 bis 2000 Zeichen eingeben.')
    if not isinstance(negative, str) or len(negative) > 2000:
        raise ValueError('Negativer Prompt maximal 2000 Zeichen.')
    if not all((DEST / f).is_file() for f in FILES):
        raise ValueError('BK-SDM fehlt. Bitte ai/image.py --download ausführen.')
    os.environ['HF_HUB_OFFLINE'] = '1'
    os.environ['HF_HUB_DISABLE_TELEMETRY'] = '1'
    os.environ['HF_HUB_DISABLE_PROGRESS_BARS'] = '1'
    os.environ['TOKENIZERS_PARALLELISM'] = 'false'
    import torch
    from PIL import Image, ImageOps
    from diffusers import StableDiffusionPipeline, StableDiffusionImg2ImgPipeline

    if not torch.cuda.is_available():
        raise ValueError('Diese Installation benötigt eine NVIDIA-GPU mit CUDA.')
    pipeline = StableDiffusionPipeline
    options = dict(prompt=prompt, negative_prompt=negative, num_inference_steps=24,
                   guidance_scale=7.5)
    source = request.get('image')
    if source is not None:
        if not isinstance(source, str) or not re.match(r'^data:image/(png|jpeg|webp);base64,', source):
            raise ValueError('Bild als PNG, JPEG oder WebP übergeben.')
        raw = base64.b64decode(source.split(',', 1)[1], validate=True)
        with Image.open(io.BytesIO(raw), formats=['PNG', 'JPEG', 'WEBP']) as image:
            if image.width * image.height > 32_000_000:
                raise ValueError('Bild über 32 Megapixel.')
            image = ImageOps.exif_transpose(image).convert('RGB')
            options['image'] = ImageOps.fit(image, (512, 512), Image.Resampling.LANCZOS)
        options['strength'] = 0.62
        pipeline = StableDiffusionImg2ImgPipeline
    else:
        options.update(width=512, height=512)

    pipe = pipeline.from_pretrained(
        str(DEST), local_files_only=True, torch_dtype=torch.float16,
        variant='fp16', use_safetensors=True,
    ).to('cuda')
    pipe.set_progress_bar_config(disable=True)
    sequence = request.get('sequence') is True
    if sequence and source is None:
        raise ValueError('Für eine Sequenz ein Ausgangsbild verbinden.')
    frames = []
    with torch.inference_mode():
        for step in range(8 if sequence else 1):
            if sequence:
                # A repeatable img2img progression with a shared noise field.
                options['generator'] = torch.Generator(device='cuda').manual_seed(42)
                options['strength'] = (6 + step) / 24
            output = pipe(**options)
            if output.nsfw_content_detected != [False]:
                raise ValueError('Das Ergebnis wurde vom Sicherheitsfilter zurückgehalten.')
            data = io.BytesIO()
            output.images[0].save(data, format='PNG')
            frames.append('data:image/png;base64,' + base64.b64encode(data.getvalue()).decode('ascii'))
    return {'frames': frames} if sequence else {'src': frames[0]}


if __name__ == '__main__':
    try:
        sys.stderr.reconfigure(encoding='utf-8')
        data = sys.stdin.buffer.read(32 * 1024 * 1024 + 1)
        if len(data) > 32 * 1024 * 1024:
            raise ValueError('Anfrage größer als 32 MiB.')
        print(json.dumps(render(json.loads(data))))
    except Exception as exc:
        print(str(exc)[:800], file=sys.stderr)
        sys.exit(1)
