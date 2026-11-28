"""Teste do FLUX.1 Kontext [dev] no quarteirão do estádio de Konoha (pedido do Gabriel, 25/11).

O Kontext EDITA uma imagem pronta a partir de um pedido em texto, mantendo o resto igual.
Versão reduzida GGUF Q4_K_S (~6,8 GB) para caber nos 8 GB da RTX 5060.

O KONTEXT.bat faz tudo:
  1) python Kontext.py --preparar  -> instala o nó ComfyUI-GGUF e baixa os modelos (~12 GB, só na 1ª vez)
  2) abre o ComfyUI (se estiver fechado)
  3) python Kontext.py             -> roda os testes no estádio e monta a comparação

Saída: imagens\\Konoha\\lugares\\arena\\kontext\\ (o versao3.png original não é mexido).
"""
import io
import json
import os
import random
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
import zipfile

AQUI = os.path.dirname(os.path.abspath(__file__))
COMFY_DIR = os.path.normpath(os.path.join(AQUI, '..', 'ComfyUI', 'ComfyUI_windows_portable', 'ComfyUI'))
MODELOS = os.path.join(COMFY_DIR, 'models')
NOS = os.path.join(COMFY_DIR, 'custom_nodes')
COMFY = 'http://127.0.0.1:8188'

ARENA = os.path.join(AQUI, 'Konoha', 'lugares', 'arena', 'versao3.png')   # versão colada no mapão
SAIDA = os.path.join(AQUI, 'Konoha', 'lugares', 'arena', 'kontext')

MODELO = 'flux1-kontext-dev-Q4_K_S.gguf'
CLIP_L = 'clip_l.safetensors'
T5 = 't5xxl_fp8_e4m3fn.safetensors'
VAE = 'ae.safetensors'
HF = 'https://huggingface.co'
ARQUIVOS = [  # (pasta em models, nome, endereço)
    ('unet', MODELO, f'{HF}/QuantStack/FLUX.1-Kontext-dev-GGUF/resolve/main/{MODELO}'),
    ('text_encoders', CLIP_L, f'{HF}/comfyanonymous/flux_text_encoders/resolve/main/{CLIP_L}'),
    ('text_encoders', T5, f'{HF}/comfyanonymous/flux_text_encoders/resolve/main/{T5}'),
    ('vae', VAE, f'{HF}/Comfy-Org/Lumina_Image_2.0_Repackaged/resolve/main/split_files/vae/{VAE}'),
]
NO_GGUF_ZIP = 'https://github.com/city96/ComfyUI-GGUF/archive/refs/heads/main.zip'

MANTER = ('Keep the exact same 3/4 top-down camera angle, the same painted anime art style, colors and lighting, '
          'and keep the houses, dirt roads, grass and trees outside the wall exactly the same. '
          'No people, no characters, no text.')
TESTES = [  # (nome do arquivo, pedido)
    ('1-estadio-chunin',
     'Transform the round wooden arena into the Chunin Exam stadium of the hidden leaf village: build tiered stone '
     'spectator stands with rows of wooden benches all around the inside of the red wooden wall, add a covered '
     'balcony for the Hokage with a red tiled roof on the far side of the stands, keep the open sandy combat floor '
     'in the center and remove the trees inside the arena. ' + MANTER),
    ('2-estadio-chunin-outra-semente', None),  # mesmo pedido do 1, outra semente
    ('3-so-tirar-arvores',
     'Remove the trees inside the round arena so the whole inner floor is open packed dirt with a few small grass '
     'patches, ready for battle. Keep the red wooden wall exactly as it is. ' + MANTER),
]
PASSOS = 20
GUIA = 2.5


# ---------- preparar (antes de abrir o ComfyUI) ----------

def baixar(url, destino):
    parcial = destino + '.part'
    req = urllib.request.Request(url, headers={'User-Agent': 'SessaoZero-Kontext'})
    with urllib.request.urlopen(req, timeout=60) as r, open(parcial, 'wb') as f:
        total = int(r.headers.get('Content-Length') or 0)
        feito, ultimo, inicio = 0, -1, time.time()
        while True:
            bloco = r.read(8 * 1024 * 1024)
            if not bloco:
                break
            f.write(bloco)
            feito += len(bloco)
            if total:
                pct = feito * 100 // total
                if pct != ultimo and pct % 5 == 0:
                    vel = feito / max(1, time.time() - inicio) / 1e6
                    print(f'   {pct:3d}%  ({feito / 1e9:.1f} de {total / 1e9:.1f} GB, {vel:.0f} MB/s)', flush=True)
                    ultimo = pct
    os.replace(parcial, destino)


def preparar():
    # 1) nó que lê modelos GGUF
    pasta_no = os.path.join(NOS, 'ComfyUI-GGUF')
    if not os.path.isdir(pasta_no):
        print('Instalando o nó ComfyUI-GGUF (lê o modelo reduzido)...')
        req = urllib.request.Request(NO_GGUF_ZIP, headers={'User-Agent': 'SessaoZero-Kontext'})
        with urllib.request.urlopen(req, timeout=120) as r:
            dados = r.read()
        with zipfile.ZipFile(io.BytesIO(dados)) as z:
            raiz = z.namelist()[0].split('/')[0]
            z.extractall(NOS)
        shutil.move(os.path.join(NOS, raiz), pasta_no)
        print('   nó instalado.')
    print('Conferindo a biblioteca gguf...')
    subprocess.run([sys.executable, '-s', '-m', 'pip', 'install', '--quiet', 'gguf>=0.13.0'], check=False)

    # 2) modelos
    for pasta, nome, url in ARQUIVOS:
        destino = os.path.join(MODELOS, pasta, nome)
        if os.path.isfile(destino):
            print(f'OK: models\\{pasta}\\{nome}')
            continue
        os.makedirs(os.path.dirname(destino), exist_ok=True)
        print(f'Baixando models\\{pasta}\\{nome} ...')
        try:
            baixar(url, destino)
        except urllib.error.HTTPError as e:
            print(f'   Erro {e.code} ao baixar {nome}. Tente de novo mais tarde.')
            sys.exit(1)
    print('Tudo pronto para o Kontext.\n')


# ---------- conversa com o ComfyUI ----------

def pedir(caminho, dados=None, tempo=30):
    req = urllib.request.Request(f'{COMFY}{caminho}', data=json.dumps(dados).encode() if dados is not None else None,
                                 headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=tempo) as r:
        return json.loads(r.read() or b'{}')


def esperar_comfy():
    for tentativa in range(120):
        try:
            pedir('/system_stats', tempo=5)
            return
        except (urllib.error.URLError, OSError):
            if tentativa == 0:
                print('Esperando o ComfyUI abrir...')
            time.sleep(2)
    print('O ComfyUI não abriu. Abra o run_nvidia_gpu.bat (pasta ComfyUI) e rode o KONTEXT.bat de novo.')
    sys.exit(1)


def enviar_imagem(dados_png, nome):
    fronteira = uuid.uuid4().hex
    corpo = (f'--{fronteira}\r\nContent-Disposition: form-data; name="image"; filename="{nome}"\r\n'
             'Content-Type: image/png\r\n\r\n').encode() + dados_png + (
        f'\r\n--{fronteira}\r\nContent-Disposition: form-data; name="overwrite"\r\n\r\ntrue\r\n--{fronteira}--\r\n').encode()
    req = urllib.request.Request(f'{COMFY}/upload/image', data=corpo,
                                 headers={'Content-Type': f'multipart/form-data; boundary={fronteira}'})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read())['name']


def baixar_saida(arq):
    q = urllib.parse.urlencode({'filename': arq['filename'], 'subfolder': arq.get('subfolder', ''), 'type': 'output'})
    with urllib.request.urlopen(f'{COMFY}/view?{q}', timeout=60) as r:
        return r.read()


def fluxo(imagem, texto, semente, prefixo):
    """Mesmo fluxo do modelo oficial "Flux.1 Kontext Dev" do ComfyUI, com o carregador GGUF."""
    return {
        '1': {'class_type': 'UnetLoaderGGUF', 'inputs': {'unet_name': MODELO}},
        '2': {'class_type': 'DualCLIPLoader', 'inputs': {'clip_name1': CLIP_L, 'clip_name2': T5, 'type': 'flux', 'device': 'default'}},
        '3': {'class_type': 'VAELoader', 'inputs': {'vae_name': VAE}},
        '4': {'class_type': 'LoadImage', 'inputs': {'image': imagem}},
        '5': {'class_type': 'FluxKontextImageScale', 'inputs': {'image': ['4', 0]}},
        '6': {'class_type': 'VAEEncode', 'inputs': {'pixels': ['5', 0], 'vae': ['3', 0]}},
        '7': {'class_type': 'CLIPTextEncode', 'inputs': {'text': texto, 'clip': ['2', 0]}},
        '8': {'class_type': 'ReferenceLatent', 'inputs': {'conditioning': ['7', 0], 'latent': ['6', 0]}},
        '9': {'class_type': 'FluxGuidance', 'inputs': {'conditioning': ['8', 0], 'guidance': GUIA}},
        '10': {'class_type': 'ConditioningZeroOut', 'inputs': {'conditioning': ['7', 0]}},
        '11': {'class_type': 'KSampler', 'inputs': {
            'model': ['1', 0], 'seed': semente, 'steps': PASSOS, 'cfg': 1.0, 'sampler_name': 'euler',
            'scheduler': 'simple', 'positive': ['9', 0], 'negative': ['10', 0], 'latent_image': ['6', 0], 'denoise': 1.0}},
        '12': {'class_type': 'VAEDecode', 'inputs': {'samples': ['11', 0], 'vae': ['3', 0]}},
        '13': {'class_type': 'SaveImage', 'inputs': {'images': ['12', 0], 'filename_prefix': prefixo}},
    }


def executar(grafo):
    resposta = pedir('/prompt', {'prompt': grafo, 'client_id': str(uuid.uuid4())})
    if resposta.get('error') or resposta.get('node_errors'):
        raise RuntimeError(json.dumps(resposta.get('error') or resposta.get('node_errors'), ensure_ascii=False)[:600])
    pid, inicio = resposta['prompt_id'], time.time()
    while time.time() - inicio < 1800:
        hist = pedir(f'/history/{pid}')
        if pid in hist:
            item = hist[pid]
            if item.get('status', {}).get('status_str') == 'error':
                raise RuntimeError(json.dumps(item['status'].get('messages', []), ensure_ascii=False)[:600])
            arquivos = [img for s in item.get('outputs', {}).values() for img in s.get('images', [])]
            if arquivos:
                return arquivos[0], time.time() - inicio
        time.sleep(2)
    raise TimeoutError('O ComfyUI demorou mais de 30 minutos.')


def comparar(caminhos, destino):
    from PIL import Image, ImageDraw
    lado = 640
    imgs = [('antes (versão 3)', ARENA)] + caminhos
    folha = Image.new('RGB', (lado * len(imgs), lado + 44), (24, 22, 20))
    d = ImageDraw.Draw(folha)
    for i, (rotulo, arq) in enumerate(imgs):
        folha.paste(Image.open(arq).convert('RGB').resize((lado, lado)), (i * lado, 44))
        d.text((i * lado + 12, 14), rotulo, fill=(240, 230, 210))
    folha.save(destino, quality=90)


def testar():
    esperar_comfy()
    info = pedir('/object_info')
    if 'UnetLoaderGGUF' not in info:
        print('O ComfyUI aberto ainda não carregou o nó GGUF (foi instalado agora).')
        print('Feche a janela do ComfyUI e rode o KONTEXT.bat de novo.')
        sys.exit(1)
    if not os.path.isfile(ARENA):
        print(f'Não achei o estádio: {ARENA}')
        sys.exit(1)
    os.makedirs(SAIDA, exist_ok=True)
    with open(ARENA, 'rb') as f:
        nome = enviar_imagem(f.read(), 'kontext_arena_v3.png')

    feitos, pedido_anterior = [], ''
    for n, (rotulo, pedido) in enumerate(TESTES, 1):
        pedido = pedido or pedido_anterior
        pedido_anterior = pedido
        semente = random.randint(1, 2**48)
        print(f'[{n}/{len(TESTES)}] {rotulo} (semente {semente})... a 1ª demora mais (carrega o modelo)', flush=True)
        try:
            arq, seg = executar(fluxo(nome, pedido, semente, 'SessaoZero/Kontext/arena'))
        except Exception as e:  # noqa: BLE001
            print(f'   Erro: {e}')
            continue
        destino = os.path.join(SAIDA, f'{rotulo}.png')
        with open(destino, 'wb') as f:
            f.write(baixar_saida(arq))
        feitos.append((rotulo, destino))
        with open(os.path.join(SAIDA, 'Pedidos.txt'), 'a', encoding='utf-8') as f:
            f.write(f'{rotulo} | semente {semente} | {seg:.0f} s\n{pedido}\n\n')
        print(f'   pronto em {seg:.0f} s: {destino}', flush=True)

    if feitos:
        comparar(feitos, os.path.join(SAIDA, 'Comparar.jpg'))
        print(f'\nComparação: {os.path.join(SAIDA, "Comparar.jpg")}')


if __name__ == '__main__':
    if '--preparar' in sys.argv:
        preparar()
    else:
        testar()
