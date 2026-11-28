"""Mapão de Konoha — fase 2: níveis de detalhe (PLANEJAMENTO, Fase 7, 22/11).

Cada nível tem o DOBRO (ou 4×) de pedaços do anterior. Cada pedaço novo recebe como REFERÊNCIA o mesmo lugar do
nível anterior ampliado (mantém ruas, cores e prédios no lugar) e um pedido com o estilo de Konoha, só com o que
existe ali (pela planta simplificada) e com os lugares importantes que caem nele.

  nível 4  (mapa geral, Konoha.py)  → ~300 m por pedaço
  nível 16                           → ~80 m por pedaço  (Konoha de ~500 m com ~50 px por bloco de 2 m)
  nível 32                           → ~40 m por pedaço  (Konoha de 1 km)
  nível 64                           → ~20 m por pedaço  (Konoha de 2 km)

Uso (o KONOHA.bat chama isto):
  python KonohaDetalhe.py noite          gera o nível 16 e depois o 32 (o que faltar), exporta e faz a prévia
  python KonohaDetalhe.py nivel 16       só um nível (o anterior precisa estar completo)
  python KonohaDetalhe.py exportar 32    pedaços sem sobra (1024 px, .webp) para o site + manifesto
  python KonohaDetalhe.py previa 32      imagem pequena do nível inteiro
Pode parar e rodar de novo: continua de onde parou.
"""
import argparse
import io
import json
import math
import os
import sys
import subprocess
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import Gerar  # noqa: E402
import Konoha  # noqa: E402
from Konoha import KONOHA, SOBRA, T, grade  # noqa: E402

FONTE = {16: 4, 32: 16, 64: 32}
METROS = {16: 80, 32: 40, 64: 20}
SEMENTE = 777


VERSAO = 'v3'  # 23/11: emendas contínuas (cada pedaço continua a beirada dos vizinhos prontos). v2 em nivel16v2/nivel32v2


def pasta(n):
    return Konoha.GERAL if n == 4 else os.path.join(KONOHA, f'nivel{n}{VERSAO}')


def peso(i, j, n):
    """Como o Konoha.peso, mas mistura numa faixa mais estreita (64 px): a de 128 deixava partes embaçadas."""
    import numpy as np
    rampa = np.clip((np.arange(SOBRA, dtype=np.float32) - SOBRA * 3 / 8) / (SOBRA / 4), 0, 1)
    wx = np.ones(T, np.float32)
    wy = np.ones(T, np.float32)
    if i > 0:
        wx[:SOBRA] = rampa
    if i < n - 1:
        wx[-SOBRA:] = rampa[::-1]
    if j > 0:
        wy[:SOBRA] = rampa
    if j < n - 1:
        wy[-SOBRA:] = rampa[::-1]
    return np.maximum(wy[:, None] * wx[None, :], 1e-4)


def arq(n, i, j):
    return os.path.join(pasta(n), f'pedaco_{i}_{j}.png')


def caixa_norm(n, i, j):
    passo, lado = grade(n)
    return (i * passo / lado, j * passo / lado, (i * passo + T) / lado, (j * passo + T) / lado)


_CACHE = {}


def _pedaco(n, i, j):
    from PIL import Image
    import numpy as np
    k = (n, i, j)
    if k not in _CACHE:
        if len(_CACHE) > 48:
            _CACHE.pop(next(iter(_CACHE)))
        _CACHE[k] = np.asarray(Image.open(arq(n, i, j)).convert('RGB'), np.float32)
    return _CACHE[k]


def recorte(n, caixa, tam):
    """Imagem (tam×tam ou (w,h)) do trecho `caixa` (0–1) do nível n, misturando os pedaços que cobrem o trecho."""
    import numpy as np
    from PIL import Image
    passo, lado = grade(n)
    X0, Y0 = int(math.floor(caixa[0] * lado)), int(math.floor(caixa[1] * lado))
    X1, Y1 = int(math.ceil(caixa[2] * lado)), int(math.ceil(caixa[3] * lado))
    X1, Y1 = min(X1, lado), min(Y1, lado)
    W, H = X1 - X0, Y1 - Y0
    soma = np.zeros((H, W, 3), np.float32)
    pesos = np.zeros((H, W), np.float32)
    for j in range(max(0, (Y0 - T) // passo), min(n, Y1 // passo + 1)):
        for i in range(max(0, (X0 - T) // passo), min(n, X1 // passo + 1)):
            tx, ty = i * passo, j * passo
            ax0, ay0, ax1, ay1 = max(X0, tx), max(Y0, ty), min(X1, tx + T), min(Y1, ty + T)
            if ax0 >= ax1 or ay0 >= ay1:
                continue
            if not os.path.isfile(arq(n, i, j)):
                raise FileNotFoundError(f'falta o pedaço {i},{j} do nível {n}')
            p = _pedaco(n, i, j)[ay0 - ty:ay1 - ty, ax0 - tx:ax1 - tx]
            w = peso(i, j, n)[ay0 - ty:ay1 - ty, ax0 - tx:ax1 - tx]
            soma[ay0 - Y0:ay1 - Y0, ax0 - X0:ax1 - X0] += p * w[..., None]
            pesos[ay0 - Y0:ay1 - Y0, ax0 - X0:ax1 - X0] += w
    img = Image.fromarray((soma / np.maximum(pesos, 1e-6)[..., None]).clip(0, 255).astype(np.uint8))
    return img.resize(tam if isinstance(tam, tuple) else (tam, tam), Image.LANCZOS)


# ------------------------------------------------------------------ estilo de Konoha (das imagens do Gabriel, 22/11)
ESTILO = {
    'rua': 'pale packed-earth streets and small stone-paved plazas',
    'cidade': ('town blocks packed with Konoha-style ninja village buildings: two- and three-story houses and shops with '
               'plaster walls in warm pastel colors (cream, beige, pink, mint green), small tiled roofs in red, green, '
               'blue or orange, flat rooftops with round metal water tanks and pipes, cloth awnings, paper lanterns, '
               'wooden utility poles with wires, small yards with round trees'),
    'floresta': 'dense forest of lush round bright-green tree canopies',
    'campo': 'open grass fields and parks with a few round trees and dirt paths',
    'agua': 'rivers and ponds with stone banks (water ONLY where the reference shows water)',
    'pedra': 'a huge rocky mountain cliff of solid tan-grey rock',
    'muro': ('the tall village wall: a thick tan plaster wall with a tiled roof cap on top and large metal pipes '
             'running along it'),
}

# Lugares importantes (planta sem legenda, 1200×1214; posições conferidas com a legenda da planta).
# 23/11: descrições caprichadas a partir das imagens do Gabriel (estádio do exame chunin, rostos dos Hokages,
# casas Uchiha e Uzumaki). Clãs com símbolo: o símbolo aparece repetido no bairro (paredes, cortinas, lanternas).
# UNICOS (nome, x, y, raio, descrição, símbolo): o pedaço mais perto recebe a descrição inteira e é desenhado em várias
# versões (CANDIDATOS) para escolher depois; os pedaços em volta (dentro do raio) recebem "continue a parte que já
# existe"; os demais recebem "NÃO tem isso aqui".
LEQUE = ('the Uchiha clan emblem: a round paper fan shape, red on top and white on the bottom, with a short handle')
ESPIRAL = 'the Uzumaki clan emblem: a bold red spiral swirl'
PRESAS = 'the Inuzuka clan emblem: two long red fang marks side by side'
UNICOS = [
    ('portao', 1172, 612, 25, 'the main village gate: ONE huge pair of tall green wooden gate doors standing open, set '
                              'in the tall tan plaster village wall, with a small dark tiled roof over the gate, two '
                              'small guard booths beside it and a wide dirt road going through it', None),
    ('rostos', 45, 430, 60, 'the Hokage Monument: the edge of a huge sandy tan rock mountain whose cliff is carved with '
                            'a row of GIANT STONE HEADS of the village leaders side by side, each head as tall as a '
                            'four-story building, clearly sculpted with spiky carved hair, forehead protectors, strong '
                            'brows, eyes, noses and closed mouths, seen from slightly above', None),
    ('rostos', 45, 520, 60, 'the Hokage Monument: the edge of a huge sandy tan rock mountain whose cliff is carved with '
                            'a row of GIANT STONE HEADS of the village leaders side by side, each head as tall as a '
                            'four-story building, clearly sculpted with spiky carved hair, forehead protectors, strong '
                            'brows, eyes, noses and closed mouths, seen from slightly above, with stone stairs climbing '
                            'the mountain beside them', None),
    ('hokage', 150, 612, 25, 'the Hokage building: ONE large round cylindrical building with cream-red walls, a wide '
                             'round red-orange tiled roof and a smaller round tower on top, in front of a round stone '
                             'plaza at the end of the main avenue', None),
    ('academia', 200, 564, 30, 'the ninja academy: ONE long three-story school building with red-orange roofs and a '
                               'round blue-roofed tower, a big dirt schoolyard with training posts and a big tree with '
                               'a rope swing', None),
    ('arena', 575, 780, 35, 'the chunin exam stadium: ONE huge circular arena seen from above like a giant round '
                            'drum: a thick round outer wall made of dark red-brown wooden planks with tall vertical '
                            'wooden pillars and a white stripe near the top, a very tall smooth light grey inner wall '
                            'all around, and inside a wide open battle field of grass and bare dirt with a few clusters '
                            'of bushy trees; on one side of the rim stands a group of traditional buildings with '
                            'golden-yellow curved tiled roofs (the spectator halls)', None),
    ('hospital', 600, 710, 25, 'ONE large white multi-story hospital building with a flat roof', None),
    ('cemiterio', 756, 426, 30, 'a small quiet cemetery with rows of stone graves among trees', None),
    ('memorial', 90, 250, 20, 'a small round stone memorial plaza with a memorial stone in a clearing', None),
    ('uchiha', 740, 860, 30, 'the Uchiha clan main house: ONE large traditional mansion with white plaster walls, dark '
                             'wooden lower walls and dark grey tiled roofs, inside a white walled courtyard entered by a '
                             'gate with a tiled roof and a dark blue cloth curtain; the red and white fan emblem is painted '
                             'big on the gate curtain and on the walls', LEQUE),
    ('uzumaki', 680, 940, 25, 'the Uzumaki clan house: ONE round cylindrical two-story house with cream walls, a wide '
                              'round red-orange metal roof and a smaller round upper floor, with a little garden, flower '
                              'pots and a stone path; the red spiral emblem is painted on its walls', ESPIRAL),
    ('hyuga', 350, 840, 30, 'the Hyuga clan main house: ONE grand traditional Japanese mansion with white walls, dark '
                            'tiled roofs with curved eaves, wooden verandas around a raked zen garden and a koi pond, '
                            'inside a high white wall', None),
    ('inuzuka', 984, 440, 30, 'the Inuzuka clan house: ONE large wooden house with a big fenced yard full of small dog '
                              'kennels; the red fang emblem is painted on the walls and kennels', PRESAS),
]
NAO_TEM = {'rostos': 'NO carved stone faces and NO statues anywhere', 'arena': 'NO round arenas or stadiums',
           'hokage': 'NO big round cylindrical red-orange buildings'}
CANDIDATOS = {16: 4, 32: 3}  # quantas versões de cada lugar importante (a 1ª entra no mapa; as outras ficam guardadas)
# AREAS (x, y, raio, descrição, símbolo): todo pedaço dentro do raio recebe (textura de bairro).
AREAS = [
    (730, 1086, 90, 'the hot spring district: steaming hot spring pools, wooden bathhouses with tiled roofs, stone paths '
                    'and red arched wooden bridges with red railings', None),
    (730, 870, 60, 'the Uchiha clan district: traditional houses with white plaster walls, dark wooden lower walls and '
                   'dark grey tiled roofs, white walls along the streets, paper lanterns and cloth banners showing the '
                   'red and white fan emblem again and again', LEQUE),
    (680, 940, 35, 'the Uzumaki clan quarter: cozy houses with cream walls and red-orange roofs, with the red spiral emblem on '
                   'walls and lanterns', ESPIRAL),
    (350, 840, 80, 'the Hyuga clan estate: large walled traditional houses with courtyards, zen gardens and koi ponds',
     None),
    (984, 440, 45, 'the Inuzuka clan quarter: wooden houses with fenced yards and dog kennels, with the red fang emblem on '
                   'walls', PRESAS),
    (830, 160, 150, 'a dense dark old forest with huge ancient trees and tangled roots', None),
] + [(x, 612, 45, 'the main avenue: a wide busy shopping street lined with small shops and food stands with colorful '
                  'awnings, hanging red paper lanterns and street stalls', None) for x in range(250, 1160, 80)]


def dono(n, x, y, pw, ph):
    passo, lado = grade(n)
    gx, gy = x / pw * lado, y / ph * lado
    return (min(n - 1, max(0, round((gx - T / 2) / passo))), min(n - 1, max(0, round((gy - T / 2) / passo))))


def classes_em(ref):
    import numpy as np
    a = np.asarray(ref.resize((128, 128), 0), np.int32)  # 0 = NEAREST: sem cores misturadas
    cores = np.array(list(Konoha.CORES.values()), np.int32)
    perto = ((a[:, :, None, :] - cores[None, None]) ** 2).sum(-1).argmin(-1)
    nomes = list(Konoha.CORES)
    minimo = {'cidade': 0.08}  # a planta tem pontinhos cor de cidade fora da muralha
    return {nomes[k] for k in np.unique(perto) if (perto == k).mean() > minimo.get(nomes[k], 0.02)}


def lugares_em(n, i, j, caixa, planta_wh):
    """(lugares deste pedaço, partes de lugares vizinhos que continuam aqui, nomes por perto, símbolos de clã aqui)."""
    pw, ph = planta_wh
    seus, partes, perto, simbolos = [], [], set(), []
    for nome, x, y, r, texto, simbolo in UNICOS:
        nx, ny, rx, ry = x / pw, y / ph, r / pw, r / ph
        dentro = caixa[0] - rx <= nx <= caixa[2] + rx and caixa[1] - ry <= ny <= caixa[3] + ry
        if dono(n, x, y, pw, ph) == (i, j):
            seus.append(texto)
        elif dentro:
            # vizinho do lugar: sem descrição (no 16 e no 32 cada vizinho com "continue a parte" desenhava outro
            # estádio/rostos); só não recebe o "NÃO tem" para não apagar a parte que a referência já mostra
            pass
        else:
            continue
        perto.add(nome)
        if simbolo and simbolo not in simbolos:
            simbolos.append(simbolo)
    for x, y, r, texto, simbolo in AREAS:
        nx, ny, rx, ry = x / pw, y / ph, r / pw, r / ph
        if caixa[0] - rx <= nx <= caixa[2] + rx and caixa[1] - ry <= ny <= caixa[3] + ry and texto not in partes:
            partes.append(texto)
            if simbolo and simbolo not in simbolos:
                simbolos.append(simbolo)
    return seus, partes, perto, simbolos


def pedido_detalhe(n, tem, seus, partes, perto, simbolos=(), lados=()):
    itens = [ESTILO[c] for c in ('rua', 'cidade', 'floresta', 'campo', 'agua', 'pedra', 'muro') if c in tem]
    extra = []
    if 'cidade' not in tem:
        extra.append('This piece is OUTSIDE the village: there are NO buildings, NO houses, NO roofs and NO streets here, '
                     'only nature (trees, grass, dirt paths)')
    if 'muro' in tem:
        extra.append('The village wall is ONE continuous curved wall; outside the wall there are NO houses and NO '
                     'streets, only forest, grass and dirt paths')
    else:
        extra.append('There is NO village wall and NO long walls in this piece')
    if 'agua' not in tem:
        extra.append('There is NO water anywhere in this piece')
    if 'pedra' not in tem:
        extra.append('There are NO rock cliffs, NO mountains, NO boulders and NO dark rocks in this piece: where the '
                     'reference shows grey or dark smudges, draw the ground, streets or houses around them instead')
    extra += [frase for nome, frase in NAO_TEM.items() if nome not in perto]
    lugares = seus + partes
    inicio = ''
    if lados:
        bordas = ' and '.join(f'the {x} edge strip' for x in lados)
        verbo = 'are' if len(lados) > 1 else 'is'
        inicio = (f'IMPORTANT: {bordas} of the reference (about one quarter of the image from that edge) {verbo} already '
                  'finished final artwork of the neighboring piece: copy it exactly as it is and continue every street, '
                  'house, tree, wall and river from it seamlessly into the rest of the image, with the same colors and '
                  'the same scale. ')
    return (
        inicio + 'Redraw this piece of a ninja village map as a much more detailed close-up RPG battle map in 3/4 '
        'top-down view like classic JRPG maps (the ground seen from above; buildings, trees and posts drawn slightly '
        'from the front so their walls and trunks are visible). The reference image is a blurry zoomed-in piece of the '
        'same map: keep the same layout, positions and shapes of streets, buildings, water and trees, but redraw it with '
        f'crisp clean detail. This image shows an area about {METROS[n]} meters across. It is only ONE PIECE of a much '
        'larger map: everything continues past the edges, so never draw frames, borders, fences or walls along the edges '
        'of the image. What is here: ' + '; '.join(itens) + '. '
        + ('Landmarks in this piece: ' + '; '.join(lugares) + '. ' if lugares else '')
        + '. '.join(extra) + '. '
        + ('Clan emblems to show clearly, drawn simply and boldly: ' + '; '.join(simbolos)
           + '. No text, letters, writing on signs, numbers or logos, and no other symbols. ' if simbolos else
           'No text, letters, writing on signs, numbers, logos or symbols. ')
        + 'No people, no characters, no animals. Bright '
        'sunny anime colors, painted cel-shaded style with clean lines and soft shadows, the ground fills the entire '
        'image edge to edge.'
    )


def limpar_referencia(ref, plano):
    """Pinta por cima das manchas cinzentas (pedra/sombra das emendas do mapa geral) onde a planta NÃO tem pedra."""
    import numpy as np
    from PIL import Image, ImageFilter
    a = np.asarray(ref, np.float32)
    mx, mn = a.max(-1), a.min(-1)
    sat = (mx - mn) / np.maximum(mx, 1)
    azul = a[..., 2] > a[..., 0] + 6  # telhados escuros são azulados; pedra é cinza neutro/amarronzado
    cinza = (sat < 0.14) & (mx < 175) & (mx > 35) & ~azul
    # só manchas GRANDES (as faixas das emendas): abre a máscara para sumir com telhado, sombra e muro pequeno
    g = Image.fromarray((cinza * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(31)).filter(ImageFilter.MaxFilter(31))
    cinza = np.asarray(g) > 0
    p = np.asarray(plano.resize(ref.size, Image.NEAREST), np.int32)
    cores = np.array(list(Konoha.CORES.values()), np.int32)
    perto = ((p[:, :, None, :] - cores[None, None]) ** 2).sum(-1).argmin(-1)
    nomes = list(Konoha.CORES)
    pode = ~np.isin(perto, [nomes.index('pedra'), nomes.index('muro')])
    m = cinza & pode
    if m.mean() < 0.002:
        return ref
    mascara = Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(6))
    pinta = Image.fromarray(cores[perto].astype(np.uint8)).filter(ImageFilter.GaussianBlur(4))
    return Image.composite(pinta, ref, mascara)


QUENTE, FRIO = 83, 70  # °C da placa de vídeo: passou de QUENTE, espera esfriar até FRIO


def temperatura():
    try:
        r = subprocess.run(['nvidia-smi', '--query-gpu=temperature.gpu', '--format=csv,noheader,nounits'],
                           capture_output=True, text=True, timeout=10)
        return max(int(x) for x in r.stdout.split())
    except Exception:  # noqa: BLE001
        return None


def esfriar():
    t = temperatura()
    if t is None or t < QUENTE:
        return
    print(f'Placa de vídeo a {t} °C: pausando até esfriar ({FRIO} °C)...', flush=True)
    while t is not None and t > FRIO:
        time.sleep(30)
        t = temperatura()
    print(f'Esfriou ({t} °C). Continuando.', flush=True)


def recuperar_geral():
    """Se a pasta dos 16 pedaços do mapa geral sumiu, recorta eles de novo do Konoha-geral.png montado."""
    from PIL import Image
    if all(os.path.isfile(arq(4, i, j)) for j in range(4) for i in range(4)):
        return
    montado = os.path.join(KONOHA, 'Konoha-geral.png')
    passo, lado = grade(4)
    if not os.path.isfile(montado):
        return
    img = Image.open(montado).convert('RGB')
    if img.size != (lado, lado):
        print(f'Konoha-geral.png tem {img.size}, esperava {lado}x{lado}: não dá para recortar.')
        return
    os.makedirs(pasta(4), exist_ok=True)
    for j in range(4):
        for i in range(4):
            if not os.path.isfile(arq(4, i, j)):
                img.crop((i * passo, j * passo, i * passo + T, j * passo + T)).save(arq(4, i, j))
    print('Pedaços do mapa geral recortados de novo a partir do Konoha-geral.png.')


VARIANTES = {  # qualidade: passos do gerador e tamanho em que ele desenha (depois reduz para 1024 = mais nítido)
    'A': {'passos': 4, 'tam': 1024, 'nome': 'atual (4 passos, 1024)'},
    'B': {'passos': 8, 'tam': 1024, 'nome': '8 passos, 1024'},
    'C': {'passos': 4, 'tam': 1536, 'nome': '4 passos, desenha em 1536'},
    'D': {'passos': 8, 'tam': 1536, 'nome': '8 passos, desenha em 1536'},
}


def qualidade():
    """Variante escolhida no teste (Konoha/Qualidade.json); sem teste = A."""
    try:
        with open(os.path.join(KONOHA, 'Qualidade.json'), encoding='utf-8') as f:
            return json.load(f)['variante']
    except Exception:  # noqa: BLE001
        return 'A'


INTEIRO, ATE = 160, 224  # na faixa dividida com um vizinho pronto: até 160 px fica o vizinho, de 160 a 224 mistura
LADOS = {  # lado: (vizinho di, dj)
    'top': (0, -1), 'left': (-1, 0), 'bottom': (0, 1), 'right': (1, 0)}


def faixa(lado):
    """Fatia (linhas, colunas) da faixa dividida, neste pedaço e no vizinho daquele lado."""
    passo = T - SOBRA
    aqui = {'top': (slice(0, SOBRA), slice(None)), 'bottom': (slice(passo, T), slice(None)),
            'left': (slice(None), slice(0, SOBRA)), 'right': (slice(None), slice(passo, T))}
    oposto = {'top': 'bottom', 'bottom': 'top', 'left': 'right', 'right': 'left'}
    return aqui[lado], aqui[oposto[lado]]


def bordas_prontas(n, i, j):
    """Beiradas já desenhadas pelos vizinhos prontos (normalmente esquerda e cima; ao refazer, os 4 lados)."""
    import numpy as np
    tela = np.zeros((T, T, 3), np.float32)
    tem = np.zeros((T, T), bool)
    lados = []
    for lado, (di, dj) in LADOS.items():
        vi, vj = i + di, j + dj
        if 0 <= vi < n and 0 <= vj < n and os.path.isfile(arq(n, vi, vj)):
            aqui, la = faixa(lado)
            tela[aqui] = _pedaco(n, vi, vj)[la]
            tem[aqui] = True
            lados.append(lado)
    return tela, tem, lados


def costurar(img, ref, tela, lados):
    """Iguala as cores com o nível de baixo (não acumula desbotado) e deixa as faixas divididas iguais às dos vizinhos."""
    import numpy as np
    from PIL import Image
    img = Gerar.igualar_cores(img, img, ref)
    if not lados:
        return img
    perfil = np.clip((ATE - np.arange(T, dtype=np.float32)) / (ATE - INTEIRO), 0, 1)
    m = np.zeros((T, T), np.float32)
    for lado in lados:
        p = perfil if lado in ('left', 'top') else perfil[::-1]
        m = np.maximum(m, p[None, :] if lado in ('left', 'right') else p[:, None])
    a = np.asarray(img, np.float32)
    return Image.fromarray((tela * m[..., None] + a * (1 - m[..., None])).clip(0, 255).astype(np.uint8))


COMFY_BAT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'ComfyUI', 'ComfyUI_windows_portable',
                         'run_nvidia_gpu.bat')


def comfy_vivo():
    try:
        Gerar.pedir('/system_stats', tempo=5)
        return True
    except Exception:  # noqa: BLE001
        return False


def garantir_comfy():
    """Se o ComfyUI caiu no meio da noite: espera 1 min, e se não voltar, abre ele de novo (Windows)."""
    for _ in range(12):
        if comfy_vivo():
            return True
        time.sleep(5)
    if os.name == 'nt' and os.path.isfile(COMFY_BAT):
        print('O ComfyUI parou de responder: abrindo ele de novo...', flush=True)
        subprocess.Popen(f'start "ComfyUI" /D "{os.path.dirname(os.path.abspath(COMFY_BAT))}" cmd /c run_nvidia_gpu.bat',
                         shell=True)  # igual ao KONOHA.bat
    for _ in range(72):
        if comfy_vivo():
            time.sleep(10)
            return True
        time.sleep(5)
    return False


def registrar_pedido(n, i, j, semente, texto):
    with open(os.path.join(pasta(n), 'Pedidos.jsonl'), 'a', encoding='utf-8') as f:
        f.write(json.dumps({'i': i, 'j': j, 'semente': semente, 'quando': time.strftime('%d/%m %H:%M'),
                            'pedido': texto}, ensure_ascii=False) + '\n')


# 24/11: cada pedaço tem um pedido diferente, e o leitor de texto não cabe na placa de vídeo junto com o desenhista:
# o ComfyUI trocava um pelo outro a cada pedaço (~100 s; com o mesmo pedido, 14 s). Lendo o pedido no processador,
# o desenhista fica sempre na placa. Se der qualquer erro, volta para o jeito antigo sozinho.
TEXTO_NA_CPU = [True]


def desenhar(n, i, j, planta_simples, semente, variante=None):
    """Desenha um pedaço (até 3 tentativas) e devolve (imagem 1024 já costurada, segundos, pedido). Não salva."""
    import numpy as np
    from PIL import Image
    q = VARIANTES[variante or qualidade()]
    pw, ph = planta_simples.size
    caixa = caixa_norm(n, i, j)
    ref = recorte(FONTE[n], caixa, T)
    plano = planta_simples.crop((round(caixa[0] * pw), round(caixa[1] * ph), round(caixa[2] * pw), round(caixa[3] * ph)))
    seus, partes, perto, simbolos = lugares_em(n, i, j, caixa, (pw, ph))
    tela, tem_borda, lados = bordas_prontas(n, i, j)
    texto = pedido_detalhe(n, classes_em(plano), seus, partes, perto, simbolos, lados)
    if seus:
        print(f'   pedaço {i},{j} é o dono de: {seus[0][:70]}...', flush=True)
    entrada = ref
    if lados:
        r = np.asarray(ref, np.float32).copy()
        r[tem_borda] = tela[tem_borda]
        entrada = Image.fromarray(r.astype(np.uint8))
    if q['tam'] != T:
        entrada = entrada.resize((q['tam'], q['tam']), Image.LANCZOS)
    buf = io.BytesIO()
    entrada.save(buf, 'PNG')
    erro = None
    for tentativa in range(3):
        try:
            nome = Gerar.enviar_imagem(buf.getvalue(), f'konoha_n{n}_{i}_{j}.png')
            grafo = Gerar.fluxo_continuar(texto, nome, semente, f'SessaoZero/Konoha/n{n}_{i}_{j}', tam=q['tam'])
            grafo['9']['inputs']['steps'] = q['passos']
            if TEXTO_NA_CPU[0]:
                grafo['2']['inputs']['device'] = 'cpu'
            arquivos, seg = Gerar.executar(grafo)
            img = Image.open(io.BytesIO(Gerar.baixar_imagem(arquivos[0]))).convert('RGB').resize((T, T), Image.LANCZOS)
            return costurar(img, ref, tela, lados), seg, texto
        except Exception as e:  # noqa: BLE001
            erro = e
            print(f'   tentativa {tentativa + 1} do pedaço {i},{j} falhou: {e}', flush=True)
            if TEXTO_NA_CPU[0]:
                TEXTO_NA_CPU[0] = False
                print('   (voltando a ler o pedido na placa de vídeo, como antes)', flush=True)
            if not garantir_comfy():
                break
    raise erro


def gerar_um(n, i, j, planta_simples, semente):
    """Desenha e salva um pedaço. Devolve os segundos gastos ou levanta o último erro."""
    img, seg, texto = desenhar(n, i, j, planta_simples, semente)
    temp = arq(n, i, j) + '.tmp.png'
    img.save(temp)
    os.replace(temp, arq(n, i, j))  # nunca fica pedaço pela metade se o PC desligar na hora de salvar
    _CACHE.pop((n, i, j), None)
    registrar_pedido(n, i, j, semente, texto)
    return seg


TESTE = [(9, 8), (7, 10)]  # nível 16: avenida principal no centro / estádio


def teste_qualidade(planta_simples):
    """Gera os mesmos pedaços nas 4 variantes, monta comparações lado a lado e pergunta qual ficou melhor."""
    from PIL import Image, ImageDraw
    destino = os.path.join(KONOHA, 'teste-qualidade')
    os.makedirs(destino, exist_ok=True)
    tempos = {v: [] for v in VARIANTES}
    for i, j in TESTE:
        imgs = {}
        for v, q in VARIANTES.items():
            esfriar()
            print(f'Pedaço {i},{j} variante {v} ({q["nome"]})...', flush=True)
            imgs[v], seg, _ = desenhar(16, i, j, planta_simples, SEMENTE + 16 * 10000 + j * 100 + i, v)
            imgs[v].save(os.path.join(destino, f'pedaco_{i}_{j}_{v}.png'))
            tempos[v].append(seg)
            print(f'   {seg:.0f} s', flush=True)
        # comparação: 4 inteiros em cima, o miolo ampliado 2x embaixo (para ver o detalhe)
        L = 512
        comp = Image.new('RGB', (L * 4, L * 2 + 40), (20, 20, 20))
        d = ImageDraw.Draw(comp)
        for k, (v, img) in enumerate(imgs.items()):
            comp.paste(img.resize((L, L), Image.LANCZOS), (k * L, 40))
            comp.paste(img.crop((384, 384, 640, 640)).resize((L, L), Image.LANCZOS), (k * L, 40 + L))
            d.text((k * L + 10, 12), f'{v}: {VARIANTES[v]["nome"]}', fill=(255, 255, 255))
        comp.save(os.path.join(destino, f'Comparar_{i}_{j}.jpg'), quality=92)
    print('\nTempo médio por pedaço e quanto levaria a noite (16 + 32 = 1280 pedaços):')
    for v, ts in tempos.items():
        media = sum(ts) / len(ts)
        print(f'  {v}: {VARIANTES[v]["nome"]:28s} {media:5.0f} s  ->  ~{media * 1280 / 3600:.0f} h')
    print(f'\nAbra as imagens Comparar_*.jpg em {destino}')
    print('(em cima: o pedaço inteiro; embaixo: o miolo ampliado para ver os detalhes)')
    escolha = input('Qual ficou melhor? Digite A, B, C ou D (Enter = não mudar): ').strip().upper()
    if escolha in VARIANTES:
        with open(os.path.join(KONOHA, 'Qualidade.json'), 'w', encoding='utf-8') as f:
            json.dump({'variante': escolha, 'escolhida_em': time.strftime('%d/%m/%Y %H:%M')}, f)
        print(f'Combinado: a geração vai usar {escolha} ({VARIANTES[escolha]["nome"]}).')
    else:
        print(f'Nada mudou: continua {qualidade()} ({VARIANTES[qualidade()]["nome"]}).')


def lugares_do_pedaco(n, i, j, planta_wh):
    pw, ph = planta_wh
    return [nome for nome, x, y, r, t, sb in UNICOS if dono(n, x, y, pw, ph) == (i, j)]


def pasta_candidatos(n):
    return os.path.join(pasta(n), 'candidatos')


def arq_candidato(n, i, j, v):
    return os.path.join(pasta_candidatos(n), f'pedaco_{i}_{j}_versao{v}.png')


def folha_candidatos(n, i, j):
    """Junta as versões lado a lado, numeradas, em candidatos/Escolher_i_j.jpg."""
    from PIL import Image, ImageDraw
    k = CANDIDATOS[n]
    L = 768
    folha = Image.new('RGB', (L * k, L + 50), (20, 20, 20))
    d = ImageDraw.Draw(folha)
    for v in range(1, k + 1):
        if os.path.isfile(arq_candidato(n, i, j, v)):
            folha.paste(Image.open(arq_candidato(n, i, j, v)).convert('RGB').resize((L, L), Image.LANCZOS), ((v - 1) * L, 50))
            d.text(((v - 1) * L + 12, 14), f'VERSAO {v}' + ('  (a que esta no mapa agora)' if v == 1 else ''),
                   fill=(255, 255, 255))
    destino = os.path.join(pasta_candidatos(n), f'Escolher_{i}_{j}.jpg')
    folha.save(destino, quality=90)
    return destino


def gerar_candidatos(n, planta_simples):
    """Para cada lugar importante deste nível: guarda o pedaço atual como versão 1 e desenha as outras."""
    import shutil
    os.makedirs(pasta_candidatos(n), exist_ok=True)
    for nome, x, y, r, t, sb in UNICOS:
        i, j = dono(n, x, y, *planta_simples.size)
        if not os.path.isfile(arq(n, i, j)):
            continue
        if not os.path.isfile(arq_candidato(n, i, j, 1)):
            shutil.copyfile(arq(n, i, j), arq_candidato(n, i, j, 1))
        novas = False
        for v in range(2, CANDIDATOS[n] + 1):
            if os.path.isfile(arq_candidato(n, i, j, v)):
                continue
            esfriar()
            try:
                img, seg, _ = desenhar(n, i, j, planta_simples, SEMENTE + n * 10000 + j * 100 + i + v * 7919)
                img.save(arq_candidato(n, i, j, v))
                novas = True
                print(f'   {nome}: versão {v} do pedaço {i},{j} pronta em {seg:.0f} s', flush=True)
            except Exception as e:  # noqa: BLE001
                print(f'   {nome}: versão {v} do pedaço {i},{j}: ERRO: {e}', flush=True)
        if novas or not os.path.isfile(os.path.join(pasta_candidatos(n), f'Escolher_{i}_{j}.jpg')):
            folha_candidatos(n, i, j)


def descartar_filhos(n, i, j):
    """Pedaços do nível de cima feitos em cima deste vão para descartados (a NOITE refaz eles já encaixados)."""
    filho = {16: 32, 32: 64}.get(n)
    if not filho or not os.path.isdir(pasta(filho)):
        return
    c = caixa_norm(n, i, j)
    tirados = []
    for fj in range(filho):
        for fi in range(filho):
            f = caixa_norm(filho, fi, fj)
            if f[0] < c[2] and f[2] > c[0] and f[1] < c[3] and f[3] > c[1] and descartar(filho, fi, fj):
                tirados.append(f'{fi},{fj}')
    if tirados:
        print(f'Pedaços do nível {filho} em cima dele foram para descartados ({len(tirados)}): {" ".join(tirados)}')
        print('Rode a opção 4 para refazer eles já encaixados.')


def escolher():
    """Menu: troca o pedaço de um lugar importante por outra versão (encaixada nos 4 vizinhos)."""
    from PIL import Image
    plano = planta_simples()
    opcoes = []
    for n in (16, 32):
        for nome, x, y, r, t, sb in UNICOS:
            i, j = dono(n, x, y, *plano.size)
            versoes = [v for v in range(1, CANDIDATOS[n] + 1) if os.path.isfile(arq_candidato(n, i, j, v))]
            if len(versoes) > 1 and (n, i, j) not in [(o[0], o[1], o[2]) for o in opcoes]:
                opcoes.append((n, i, j, nome, versoes))
    if not opcoes:
        print('Ainda não tem versões para escolher (elas são feitas no fim de cada nível da opção 4).')
        return
    print('\nLugares importantes com versões para escolher:')
    for k, (n, i, j, nome, versoes) in enumerate(opcoes, 1):
        print(f'  {k:2d}) nível {n}  pedaço {i},{j}  {nome:10s} ({len(versoes)} versões)  ->  '
              f'{os.path.join(pasta_candidatos(n), f"Escolher_{i}_{j}.jpg")}')
    try:
        n, i, j, nome, versoes = opcoes[int(input('Número do lugar (Enter = sair): ')) - 1]
    except (ValueError, IndexError):
        return
    print(f'Abra candidatos\\Escolher_{i}_{j}.jpg do nível {n} e veja as versões.')
    try:
        v = int(input(f'Qual versão vai para o mapa ({min(versoes)}-{max(versoes)}, Enter = nenhuma): '))
        assert v in versoes
    except (ValueError, AssertionError):
        print('Nada mudou.')
        return
    caixa = caixa_norm(n, i, j)
    ref = recorte(FONTE[n], caixa, T)
    _CACHE.pop((n, i, j), None)
    tela, tem, lados = bordas_prontas(n, i, j)
    img = costurar(Image.open(arq_candidato(n, i, j, v)).convert('RGB'), ref, tela, lados)
    temp = arq(n, i, j) + '.tmp.png'
    img.save(temp)
    os.replace(temp, arq(n, i, j))
    _CACHE.pop((n, i, j), None)
    print(f'Pronto: a versão {v} de {nome} está no mapa (nível {n}, pedaço {i},{j}), encaixada nos vizinhos.')
    descartar_filhos(n, i, j)
    print(f'Prévia: {previa(n)}')


def gerar_nivel(n, planta_simples):
    fonte = FONTE[n]
    if fonte == 4:
        recuperar_geral()
    os.makedirs(pasta(n), exist_ok=True)
    faltam_fonte = [(i, j) for j in range(fonte) for i in range(fonte) if not os.path.isfile(arq(fonte, i, j))]
    if faltam_fonte:
        print(f'O nível {fonte} ainda não está completo (faltam {len(faltam_fonte)} pedaços). Gere ele antes.')
        return False
    lista = [(i, j) for j in range(n) for i in range(n) if not os.path.isfile(arq(n, i, j))]
    print(f'\nNível {n} ({n}x{n}, ~{METROS[n]} m por pedaço): faltam {len(lista)} de {n * n}.  {time.strftime("%d/%m %H:%M")}')
    inicio = time.time()
    seguidos = 0
    for k, (i, j) in enumerate(lista, 1):
        esfriar()
        time.sleep(2)
        try:
            seg = gerar_um(n, i, j, planta_simples, SEMENTE + n * 10000 + j * 100 + i)
            seguidos = 0
            resta = (time.time() - inicio) / k * (len(lista) - k)
            print(f'[{k}/{len(lista)}] nível {n} pedaço {i},{j} pronto em {seg:.0f} s  (falta ~{resta / 60:.0f} min)', flush=True)
        except Exception as e:  # noqa: BLE001
            seguidos += 1
            print(f'[{k}/{len(lista)}] nível {n} pedaço {i},{j}: ERRO: {e}', flush=True)
            if seguidos >= 5:
                print('5 erros seguidos: parando para não estragar o resto. Me mande o registro.txt.', flush=True)
                return False
    completo = all(os.path.isfile(arq(n, i, j)) for j in range(n) for i in range(n))
    if completo and n in CANDIDATOS:
        print(f'\nLugares importantes do nível {n}: desenhando as outras versões para você escolher depois...', flush=True)
        gerar_candidatos(n, planta_simples)
    return completo


def descartar(n, i, j):
    """Move um pedaço para a pasta descartados (não apaga nada)."""
    origem = arq(n, i, j)
    if not os.path.isfile(origem):
        return False
    destino = os.path.join(pasta(n), 'descartados')
    os.makedirs(destino, exist_ok=True)
    quando = time.strftime("%d-%m_%Hh%M")
    os.replace(origem, os.path.join(destino, f'pedaco_{i}_{j}_{quando}.png'))
    for v in range(1, 9):  # versões guardadas desse pedaço ficaram velhas também
        if os.path.isfile(arq_candidato(n, i, j, v)):
            os.replace(arq_candidato(n, i, j, v), os.path.join(destino, f'pedaco_{i}_{j}_versao{v}_{quando}.png'))
    _CACHE.pop((n, i, j), None)
    return True


def refazer(n, i, j, planta_simples):
    """Refaz um pedaço com outra semente, usando as beiradas dos vizinhos dos 4 lados. Se for do nível 16, descarta
    os pedaços do 32 feitos em cima dele (o modo noite refaz eles depois, já encaixados)."""
    import random
    descartar(n, i, j)
    print(f'Refazendo o pedaço {i},{j} do nível {n}...', flush=True)
    seg = gerar_um(n, i, j, planta_simples, random.randint(1, 2 ** 31))
    print(f'Pronto em {seg:.0f} s.')
    descartar_filhos(n, i, j)


def refazer_varios(n, pedacos, planta_simples):
    """Descarta todos primeiro e refaz em ordem: assim cada um continua os vizinhos novos, não os velhos."""
    import random
    for i, j in pedacos:
        descartar(n, i, j)
    print(f'Refazendo {len(pedacos)} pedaço(s) do nível {n}...', flush=True)
    for k, (i, j) in enumerate(pedacos, 1):
        esfriar()
        seg = gerar_um(n, i, j, planta_simples, random.randint(1, 2 ** 31))
        print(f'[{k}/{len(pedacos)}] pedaço {i},{j} pronto em {seg:.0f} s', flush=True)
    for i, j in pedacos:
        descartar_filhos(n, i, j)
    if n in CANDIDATOS:
        gerar_candidatos(n, planta_simples)


# ---------------------------------------------------------------- lugares desenhados SOZINHOS e colados no mapa (25/11)
# O modelo desenha mal um lugar grande espremido num pedaço de 40 m; sozinho na imagem ele desenha bem.
# Aqui: gera várias versões do lugar inteiro, você escolhe, e ele é colado no nível 32 no lugar e tamanho certos.
# Cada lugar: centro na planta (px), largura colada no nível 32 (px; ~25 px por metro), tamanho em que o modelo
# desenha (largura, altura) e a descrição. O lugar sozinho na imagem sai muito melhor do que espremido num pedaço.
CERCA = ('. Around it, near the edges of the image: grass, pale dirt paths, a few round trees and small Konoha houses '
         'with pastel plaster walls and colorful tiled roofs')
SOLOS = {
    'arena': {
        'centro': (575, 780), 'largura_px': 2300, 'gen': (1024, 1024),
        'texto': ('the chunin exam stadium of a ninja village, centered and filling most of the image: ONE huge '
                  'circular arena seen from above like a giant round drum: a thick round outer wall made of dark '
                  'red-brown wooden planks with tall vertical wooden pillars and a white stripe near the top, a very '
                  'tall smooth light grey inner wall all around, and inside a wide open battle field of grass and bare '
                  'dirt with a few clusters of bushy trees; on one side of the rim stands a group of traditional '
                  'buildings with golden-yellow curved tiled roofs (the spectator halls). Around the stadium, near the '
                  'edges of the image: grass, pale dirt paths and a few round trees'),
    },
    'rostos': {
        'centro': (55, 470), 'largura_px': 1700, 'gen': (832, 1216),  # a versão 9 (GPT/Gemini) é 2:3
        'texto': ('the Hokage Monument of a ninja village: a huge sandy tan rock mountain filling the left part of the '
                  'image from top to bottom, its steep cliff face turned toward the right and carved with a vertical row '
                  'of SIX GIANT STONE HEADS of the village leaders, one above the other, each head as big as a building, '
                  'clearly sculpted with spiky carved hair, forehead protectors, strong brows, eyes, noses and closed '
                  'mouths; stone stairs climb the mountain beside the heads; at the foot of the cliff on the right side: '
                  'a strip of grass, trees and a dirt road'),
    },
    'portao': {
        'centro': (1172, 612), 'largura_px': 1300, 'gen': (1024, 1024),
        'texto': ('the main gate of a ninja village: the tall thick village wall of tan plaster with a dark tiled roof '
                  'cap runs straight from the top of the image to the bottom through the middle, and in it stands ONE '
                  'huge gate with a pair of tall green wooden doors standing open and a small dark tiled roof over the '
                  'gate; a wide pale dirt road runs from the left edge to the right edge through the open gate; two '
                  'small wooden guard booths stand beside the gate on the left (inside the village); left of the wall: '
                  'village houses; right of the wall: grass and forest'),
    },
    'hokage': {
        'centro': (150, 612), 'largura_px': 1150, 'gen': (1024, 1024),
        'texto': ('the Hokage building of a ninja village, centered: ONE large round cylindrical three-story building '
                  'with cream-red walls, rows of windows, a wide round red-orange tiled roof and a smaller round tower on '
                  'top, standing in front of a round stone plaza where a wide avenue begins' + CERCA),
    },
    'academia': {
        'centro': (200, 564), 'largura_px': 1300, 'gen': (1024, 1024),
        'texto': ('the ninja academy, centered: ONE long three-story school building with cream walls and red-orange '
                  'tiled roofs, a round tower with a blue cone-shaped roof, a big dirt schoolyard with wooden training '
                  'posts and targets, and a big old tree with a rope swing' + CERCA),
    },
    'hospital': {
        'centro': (600, 700), 'largura_px': 1100, 'gen': (1024, 1024),
        'texto': ('the village hospital, centered: ONE large white multi-story hospital building with a flat roof, '
                  'many windows, roof water tanks and a small front courtyard' + CERCA),
    },
    'uchiha': {
        'centro': (740, 860), 'largura_px': 1350, 'gen': (1024, 1024),
        'texto': ('the Uchiha clan main house, centered: ONE large traditional Japanese mansion with white plaster '
                  'walls, dark wooden lower walls and dark grey tiled roofs, inside a white walled courtyard entered by '
                  'a gate with a small tiled roof and a dark blue cloth curtain; the Uchiha clan emblem (a round paper '
                  'fan shape, red on top and white on the bottom, with a short handle) is painted big on the gate '
                  'curtain and on the walls; around it: more traditional houses with white walls and dark roofs'),
    },
    'uzumaki': {
        'centro': (680, 940), 'largura_px': 950, 'gen': (1024, 1024),
        'texto': ('the Uzumaki clan house, centered: ONE round cylindrical two-story house with cream walls, a wide '
                  'round red-orange metal roof and a smaller round upper floor, a little garden with flower pots and a '
                  'stone path; the Uzumaki clan emblem (a bold red spiral swirl) is painted on its walls' + CERCA),
    },
    'hyuga': {
        'centro': (350, 840), 'largura_px': 1500, 'gen': (1024, 1024),
        'texto': ('the Hyuga clan main house, centered: ONE grand traditional Japanese mansion with white walls, dark '
                  'tiled roofs with curved eaves, wooden verandas around a raked zen garden and a koi pond, inside a high '
                  'white wall with a wooden gate; around it: more elegant traditional houses'),
    },
    'inuzuka': {
        'centro': (984, 440), 'largura_px': 1150, 'gen': (1024, 1024),
        'texto': ('the Inuzuka clan house, centered: ONE large wooden house with a big fenced yard full of small dog '
                  'kennels; the Inuzuka clan emblem (two long red fang marks side by side) is painted on the walls and '
                  'kennels' + CERCA),
    },
}
ORDEM_COLAR = ['rostos', 'hokage', 'academia', 'portao', 'hospital', 'uchiha', 'uzumaki', 'hyuga', 'inuzuka', 'arena']
VERSOES_SOLO = 8


def pasta_solo(nome):
    return os.path.join(KONOHA, 'lugares', nome)


def pedido_solo(nome):
    return (SOLOS[nome]['texto'] + '. RPG battle map illustration in 3/4 top-down view like classic JRPG maps (the '
            'ground seen from above; buildings, walls and trees drawn slightly from the front so their sides are '
            'visible), no horizon, no sky. No text, letters, numbers or logos. No people, no characters, no animals. '
            'Bright sunny anime colors, painted cel-shaded style with clean lines and soft shadows, the ground fills '
            'the entire image edge to edge.')


def gerar_solo(nome):
    """Gera VERSOES_SOLO versões do lugar sozinho e uma folha numerada para escolher."""
    from PIL import Image, ImageDraw
    destino = pasta_solo(nome)
    os.makedirs(destino, exist_ok=True)
    texto = pedido_solo(nome)
    w, h = SOLOS[nome]['gen']
    for v in range(1, VERSOES_SOLO + 1):
        arquivo = os.path.join(destino, f'versao{v}.png')
        if os.path.isfile(arquivo):
            continue
        esfriar()
        for tentativa in range(3):
            try:
                grafo = Gerar.fluxo(texto, w, h, SEMENTE + 555 * v, f'SessaoZero/Konoha/solo_{nome}_{v}')
                grafo['9']['inputs']['steps'] = VARIANTES[qualidade()]['passos']
                if TEXTO_NA_CPU[0]:
                    grafo['2']['inputs']['device'] = 'cpu'
                arquivos, seg = Gerar.executar(grafo)
                Image.open(io.BytesIO(Gerar.baixar_imagem(arquivos[0]))).convert('RGB').save(arquivo)
                print(f'{nome}: versão {v} pronta em {seg:.0f} s', flush=True)
                break
            except Exception as e:  # noqa: BLE001
                print(f'{nome}: versão {v}, tentativa {tentativa + 1} falhou: {e}', flush=True)
                TEXTO_NA_CPU[0] = False
                if not garantir_comfy():
                    break
    L = 512
    lh = round(L * h / w)
    folha = Image.new('RGB', (L * 4, (lh + 40) * 2), (20, 20, 20))
    d = ImageDraw.Draw(folha)
    for v in range(1, VERSOES_SOLO + 1):
        arquivo = os.path.join(destino, f'versao{v}.png')
        x, y = ((v - 1) % 4) * L, ((v - 1) // 4) * (lh + 40)
        d.text((x + 10, y + 12), f'VERSAO {v}', fill=(255, 255, 255))
        if os.path.isfile(arquivo):
            folha.paste(Image.open(arquivo).convert('RGB').resize((L, lh), Image.LANCZOS), (x, y + 40))
    folha.save(os.path.join(destino, 'Escolher.jpg'), quality=90)
    print(f'{nome}: versões em {os.path.join(destino, "Escolher.jpg")}', flush=True)


def _tiles_na_caixa(n, X0, Y0, X1, Y1):
    passo, _ = grade(n)
    for j in range(n):
        for i in range(n):
            tx, ty = i * passo, j * passo
            if tx < X1 and tx + T > X0 and ty < Y1 and ty + T > Y0:
                yield i, j, tx, ty


def guardar_original(n, i, j):
    """Cópia do pedaço como estava antes de qualquer colagem/costura (só a primeira vez)."""
    import shutil
    antes = os.path.join(KONOHA, 'lugares', 'antes')
    os.makedirs(antes, exist_ok=True)
    copia = os.path.join(antes, f'pedaco_{i}_{j}.png')
    if not os.path.isfile(copia):
        velho = os.path.join(pasta_solo('arena'), 'antes', f'pedaco_{i}_{j}.png')  # original da 1ª colagem do estádio
        shutil.copyfile(velho if os.path.isfile(velho) else arq(n, i, j), copia)


def colar_no_mapa(n, X0, Y0, patch, m):
    """Mistura `patch` (array HxWx3) com peso `m` (HxW, 0-1) no nível n a partir de (X0, Y0), em todos os pedaços
    que cobrem a área (as sobras ficam iguais em todos, então a montagem não cria fantasma)."""
    import numpy as np
    from PIL import Image
    H, W = m.shape
    X1, Y1 = X0 + W, Y0 + H
    for i, j, tx, ty in _tiles_na_caixa(n, X0, Y0, X1, Y1):
        guardar_original(n, i, j)
        a = np.asarray(Image.open(arq(n, i, j)).convert('RGB'), np.float32).copy()
        ax0, ay0, ax1, ay1 = max(X0, tx), max(Y0, ty), min(X1, tx + T), min(Y1, ty + T)
        mm = m[ay0 - Y0:ay1 - Y0, ax0 - X0:ax1 - X0, None]
        bloco = a[ay0 - ty:ay1 - ty, ax0 - tx:ax1 - tx]
        a[ay0 - ty:ay1 - ty, ax0 - tx:ax1 - tx] = patch[ay0 - Y0:ay1 - Y0, ax0 - X0:ax1 - X0] * mm + bloco * (1 - mm)
        temp = arq(n, i, j) + '.tmp.png'
        Image.fromarray(a.clip(0, 255).astype(np.uint8)).save(temp)
        os.replace(temp, arq(n, i, j))
        _CACHE.pop((n, i, j), None)


def caixa_solo(nome, versao=None):
    """(X0, Y0, X1, Y1) da imagem colada no nível 32, recortada na borda do mapa, e o canto (ox, oy) sem recorte."""
    n = 32
    _, lado = grade(n)
    pw, ph = planta_simples().size
    x, y = SOLOS[nome]['centro']
    gw, gh = SOLOS[nome]['gen']
    v = versao or colados().get(nome) or escolhidos().get(nome)
    feita = os.path.join(pasta_solo(nome), f'versao{v}.png') if v else ''
    if feita and os.path.isfile(feita):  # imagem feita fora (GPT/Gemini) pode ter outro formato: respeita o dela
        from PIL import Image
        gw, gh = Image.open(feita).size
    W = SOLOS[nome]['largura_px']
    H = round(W * gh / gw)
    cx, cy = round(x / pw * lado), round(y / ph * lado)
    ox, oy = cx - W // 2, cy - H // 2
    return (max(0, ox), max(0, oy), min(lado, ox + W), min(lado, oy + H)), (ox, oy, W, H)


def colar_solo(nome, v):
    """Cola a versão v no nível 32 por cima do mapa atual: imagem inteira, borda misturada (7%) e cores igualadas."""
    import numpy as np
    from PIL import Image
    n = 32
    origem = os.path.join(pasta_solo(nome), f'versao{v}.png')
    if not os.path.isfile(origem):
        print(f'Não existe a versão {v} de {nome}.')
        return False
    _, lado = grade(n)
    (X0, Y0, X1, Y1), (ox, oy, W, H) = caixa_solo(nome, v)
    img = Image.open(origem).convert('RGB').resize((W, H), Image.LANCZOS).crop((X0 - ox, Y0 - oy, X1 - ox, Y1 - oy))
    ao_redor = recorte(n, (X0 / lado, Y0 / lado, X1 / lado, Y1 / lado), img.size)
    img = Gerar.igualar_cores(img, img, ao_redor)
    yy, xx = np.mgrid[Y0:Y1, X0:X1].astype(np.float32)
    borda = np.minimum(np.minimum(xx - ox, ox + W - 1 - xx), np.minimum(yy - oy, oy + H - 1 - yy))
    m = np.clip(borda / (0.07 * min(W, H)), 0, 1)
    m = m * m * (3 - 2 * m)
    colar_no_mapa(n, X0, Y0, np.asarray(img, np.float32), m)
    print(f'{nome}: versão {v} colada.', flush=True)
    return True


def escolhidos():
    try:
        with open(os.path.join(KONOHA, 'lugares', 'Escolhas.json'), encoding='utf-8') as f:
            return json.load(f)
    except Exception:  # noqa: BLE001
        return {}


def colados():
    arquivo = os.path.join(KONOHA, 'lugares', 'Colados.json')
    try:
        with open(arquivo, encoding='utf-8') as f:
            return json.load(f)
    except Exception:  # noqa: BLE001
        velho = os.path.join(pasta_solo('arena'), 'Colado.json')  # 1ª colagem do estádio (25/11)
        if os.path.isfile(velho):
            with open(velho, encoding='utf-8') as f:
                return {'arena': json.load(f)['versao']}
        return {}


def salvar_colados(feitos):
    with open(os.path.join(KONOHA, 'lugares', 'Colados.json'), 'w', encoding='utf-8') as f:
        json.dump(feitos, f)


def desfazer_lugares(nomes):
    """Volta ao original os pedaços dos lugares `nomes` e cola de novo os outros lugares que encostavam neles."""
    import shutil
    n = 32
    feitos = colados()
    tiles = set()
    for nome in nomes:
        (X0, Y0, X1, Y1), _ = caixa_solo(nome, feitos.get(nome))
        tiles |= {(i, j) for i, j, tx, ty in _tiles_na_caixa(n, X0, Y0, X1, Y1)}
    antes = os.path.join(KONOHA, 'lugares', 'antes')
    for i, j in tiles:
        copia = os.path.join(antes, f'pedaco_{i}_{j}.png')
        if os.path.isfile(copia):
            shutil.copyfile(copia, arq(n, i, j))
            _CACHE.pop((n, i, j), None)
    for nome in nomes:
        feitos.pop(nome, None)
        print(f'{nome}: tirado do mapa.', flush=True)
    passo, _ = grade(n)
    for nome, v in list(feitos.items()):  # quem encostava nesses pedaços perdeu um pedaço da colagem: cola de novo
        (X0, Y0, X1, Y1), _ = caixa_solo(nome, v)
        if any(i * passo < X1 and i * passo + T > X0 and j * passo < Y1 and j * passo + T > Y0 for i, j in tiles):
            colar_solo(nome, v)
    salvar_colados(feitos)


def colar_escolhidos():
    """Deixa o mapa igual a lugares/Escolhas.json: tira o que saiu ou mudou de versão e cola o que falta."""
    with open(os.path.join(KONOHA, 'lugares', 'Escolhas.json'), encoding='utf-8') as f:
        escolhas = json.load(f)
    tirar = [nome for nome, v in colados().items() if escolhas.get(nome) != v]
    if tirar:
        desfazer_lugares(tirar)
    feitos = colados()
    for nome in ORDEM_COLAR:
        v = escolhas.get(nome)
        if not v or feitos.get(nome) == v:
            continue
        if colar_solo(nome, v):
            feitos[nome] = v
            with open(os.path.join(KONOHA, 'lugares', 'Colados.json'), 'w', encoding='utf-8') as f:
                json.dump(feitos, f)


# ---------------------------------------------------------------- costura das emendas (25/11)
# Nas emendas entre pedaços ainda há cortes secos (telhado meio azul meio verde, árvore cortada). Para cada canto
# onde 4 pedaços se encontram: recorta 1024x1024 do mapa centrado no canto, borra só a cruz das emendas, pede ao
# modelo para redesenhar igual porém contínuo, e devolve só a cruz (com borda suave). Lugares colados ficam de fora.
CRUZ, CRUZ_SUAVE = 104, 56  # meia-largura da faixa trocada (px) e quanto ela leva para sumir


def cantos_costura(n=32):
    passo, _ = grade(n)
    meio = SOBRA * 5 // 8  # onde fica a emenda dentro da sobra (costurar: 160 de 256)
    return [(i, j, (i + 1) * passo + meio, (j + 1) * passo + meio) for j in range(n - 1) for i in range(n - 1)]


def perto_de_lugar_colado(cx, cy):
    for nome in colados():
        (X0, Y0, X1, Y1), _ = caixa_solo(nome)
        if X0 - 512 < cx < X1 + 512 and Y0 - 512 < cy < Y1 + 512:
            return nome
    return None


def costurar_canto(n, cx, cy, planta_simples, aplicar=True):
    """Devolve (antes, depois) 1024x1024 e, se aplicar, já grava a cruz no mapa."""
    import numpy as np
    from PIL import Image, ImageFilter
    _, lado = grade(n)
    X0, Y0 = min(max(0, cx - T // 2), lado - T), min(max(0, cy - T // 2), lado - T)
    antes = recorte(n, (X0 / lado, Y0 / lado, (X0 + T) / lado, (Y0 + T) / lado), T)
    yy, xx = np.mgrid[Y0:Y0 + T, X0:X0 + T].astype(np.float32)
    dist = np.minimum(np.abs(xx - cx), np.abs(yy - cy))
    ponta = np.clip((T // 2 - np.maximum(np.abs(xx - cx), np.abs(yy - cy))) / 64, 0, 1)  # some perto da borda do recorte
    borrar = (dist < CRUZ).astype(np.float32)
    ref = Image.composite(antes.filter(ImageFilter.GaussianBlur(5)), antes,
                          Image.fromarray((borrar * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(8)))
    pw, ph = planta_simples.size
    caixa = (X0 / lado, Y0 / lado, (X0 + T) / lado, (Y0 + T) / lado)
    plano = planta_simples.crop((round(caixa[0] * pw), round(caixa[1] * ph), round(caixa[2] * pw), round(caixa[3] * ph)))
    perto = {nome for nome, x, y, r, t, sb in UNICOS}  # sem "NÃO tem": só redesenhar o que já existe
    texto = ('IMPORTANT: this image is already finished map artwork, except for a cross-shaped blurry band through the '
             'middle where four pieces were joined and things are cut, doubled or misaligned. Keep everything outside '
             'that band exactly as it is, and redraw the band so every roof, house, wall, tree, road and river crosses '
             'it naturally and continuously, as ONE seamless map with no straight cut lines. '
             + pedido_detalhe(n, classes_em(plano), [], [], perto, []))
    buf = io.BytesIO()
    ref.save(buf, 'PNG')
    erro = None
    for tentativa in range(3):
        try:
            nome = Gerar.enviar_imagem(buf.getvalue(), f'costura_{cx}_{cy}.png')
            grafo = Gerar.fluxo_continuar(texto, nome, SEMENTE + cx * 7 + cy, f'SessaoZero/Konoha/costura')
            grafo['9']['inputs']['steps'] = VARIANTES[qualidade()]['passos']
            if TEXTO_NA_CPU[0]:
                grafo['2']['inputs']['device'] = 'cpu'
            arquivos, seg = Gerar.executar(grafo)
            depois = Image.open(io.BytesIO(Gerar.baixar_imagem(arquivos[0]))).convert('RGB').resize((T, T), Image.LANCZOS)
            depois = Gerar.igualar_cores(depois, depois, antes)
            m = np.clip((CRUZ - dist) / CRUZ_SUAVE, 0, 1) * ponta  # inteiro até CRUZ-CRUZ_SUAVE, some em CRUZ
            m = m * m * (3 - 2 * m)
            final = np.asarray(depois, np.float32) * m[..., None] + np.asarray(antes, np.float32) * (1 - m[..., None])
            if aplicar:
                colar_no_mapa(n, X0, Y0, np.asarray(depois, np.float32), m)
            return antes, Image.fromarray(final.clip(0, 255).astype(np.uint8)), seg
        except Exception as e:  # noqa: BLE001
            erro = e
            print(f'   costura ({cx},{cy}) tentativa {tentativa + 1} falhou: {e}', flush=True)
            TEXTO_NA_CPU[0] = False
            if not garantir_comfy():
                break
    raise erro


TESTE_CANTOS = [(13, 6), (16, 11), (6, 15), (21, 20), (10, 25), (25, 9)]


def teste_costura(planta_simples):
    """Costura 6 cantos SEM mexer no mapa e monta antes/depois em lugares/Costura-teste.jpg."""
    from PIL import Image, ImageDraw
    todos = {(i, j): (cx, cy) for i, j, cx, cy in cantos_costura()}
    L = 512
    folha = Image.new('RGB', (L * 2, (L + 30) * len(TESTE_CANTOS)), (20, 20, 20))
    d = ImageDraw.Draw(folha)
    for k, ij in enumerate(TESTE_CANTOS):
        cx, cy = todos[ij]
        antes, depois, seg = costurar_canto(32, cx, cy, planta_simples, aplicar=False)
        y = k * (L + 30)
        d.text((10, y + 8), f'canto {ij}: ANTES', fill=(255, 255, 255))
        d.text((L + 10, y + 8), 'DEPOIS', fill=(255, 255, 255))
        folha.paste(antes.resize((L, L), Image.LANCZOS), (0, y + 30))
        folha.paste(depois.resize((L, L), Image.LANCZOS), (L, y + 30))
        print(f'teste de costura {k + 1}/{len(TESTE_CANTOS)} pronto em {seg:.0f} s', flush=True)
    destino = os.path.join(KONOHA, 'lugares', 'Costura-teste.jpg')
    folha.save(destino, quality=90)
    print(f'Antes/depois: {destino}')


def costura_completa(planta_simples):
    """Todos os cantos (retoma de onde parou: lugares/Costura-feitos.json)."""
    feitos_arq = os.path.join(KONOHA, 'lugares', 'Costura-feitos.json')
    try:
        with open(feitos_arq, encoding='utf-8') as f:
            feitos = set(tuple(x) for x in json.load(f))
    except Exception:  # noqa: BLE001
        feitos = set()
    lista = [c for c in cantos_costura() if (c[0], c[1]) not in feitos]
    print(f'\nCostura: faltam {len(lista)} de {len(cantos_costura())} cantos.  {time.strftime("%d/%m %H:%M")}', flush=True)
    inicio = time.time()
    for k, (i, j, cx, cy) in enumerate(lista, 1):
        lugar = perto_de_lugar_colado(cx, cy)
        if not lugar:
            esfriar()
            try:
                _, _, seg = costurar_canto(32, cx, cy, planta_simples)
            except Exception as e:  # noqa: BLE001
                print(f'[{k}/{len(lista)}] canto {i},{j}: ERRO: {e}', flush=True)
                continue
        feitos.add((i, j))
        with open(feitos_arq, 'w', encoding='utf-8') as f:
            json.dump(sorted(feitos), f)
        if k % 10 == 0 or k == len(lista):
            resta = (time.time() - inicio) / k * (len(lista) - k)
            print(f'[{k}/{len(lista)}] costura até o canto {i},{j}  (falta ~{resta / 60:.0f} min)', flush=True)


def lugares_menu():
    """LUGARES.bat: 1 = gerar versões de todos + teste de costura; 2 = colar escolhidos + costura completa + site."""
    print('  1 - Gerar as versões de todos os lugares + teste de costura (uns 20-30 min, não mexe no mapa)')
    print('  2 - Colar os lugares escolhidos + atualizar o site (uns 15 minutos)')
    o = input('Escolha: ').strip()
    Gerar.esperar_comfy()
    plano = planta_simples()
    if o == '1':
        for nome in SOLOS:
            if nome != 'arena':
                gerar_solo(nome)
        teste_costura(plano)
        print('\nPronto! Avise o Claude para ele olhar as versões e o teste de costura.')
    elif o == '2':
        colar_escolhidos()
        # costura_completa(plano)  # 25/11: no teste consertou umas emendas e borrou outras; fica desligada
        print(f'Prévia: {previa(32)}')
        print(f'Site atualizado: {exportar(32)}')
        print(f'Terminou: {time.strftime("%d/%m %H:%M")}')


# Lista "Ir para" do VTT (posição na planta sem legenda, 1200x1214).
LUGARES_VTT = [
    ('Portão principal', 1172, 612), ('Monte Hokage', 55, 470), ('Prédio do Hokage', 150, 612),
    ('Academia ninja', 200, 564), ('Avenida principal', 650, 612), ('Estádio (exame chūnin)', 575, 780),
    ('Hospital', 600, 700), ('Bairro Uchiha', 740, 860), ('Casa Uzumaki', 680, 940), ('Clã Hyuuga', 350, 840),
    ('Clã Inuzuka', 984, 440), ('Cemitério', 756, 426), ('Pedra memorial', 90, 250), ('Termas', 730, 1086),
    ('Floresta da Morte', 830, 160),
]


def manifesto(n, tam=1024):
    _, lado = grade(n)
    cols = math.ceil(lado / tam)
    return {'nivel': n, 'lado_px': lado, 'pedaco_px': tam, 'colunas': cols, 'linhas': cols,
            'metros_por_pedaco_gerado': METROS[n], 'px_por_metro': round(T / METROS[n], 2), 'arquivo': '{x}_{y}.webp',
            'lugares': [{'nome': nome, 'x': round(x / 1200 * lado), 'y': round(y / 1214 * lado)}
                        for nome, x, y in LUGARES_VTT]}


def exportar(n, tam=1024):
    """Pedaços sem sobra para o site (.webp) + manifesto. Cada um é recortado do nível já misturado."""
    passo, lado = grade(n)
    destino = os.path.join(KONOHA, f'site{n}')
    os.makedirs(destino, exist_ok=True)
    cols = math.ceil(lado / tam)
    print(f'\nExportando nível {n}: {cols}x{cols} pedaços de {tam} px para {destino}')
    for cy in range(cols):
        for cx in range(cols):
            x0, y0 = cx * tam, cy * tam
            x1, y1 = min(lado, x0 + tam), min(lado, y0 + tam)
            img = recorte(n, (x0 / lado, y0 / lado, x1 / lado, y1 / lado), (x1 - x0, y1 - y0))
            img.save(os.path.join(destino, f'{cx}_{cy}.webp'), quality=85, method=6)
        print(f'  linha {cy + 1}/{cols}', flush=True)
    with open(os.path.join(destino, 'Manifesto.json'), 'w', encoding='utf-8') as f:
        json.dump(manifesto(n, tam), f, ensure_ascii=False, indent=1)
    return destino


def previa(n, lado_max=4096):
    import numpy as np
    from PIL import Image
    passo, lado = grade(n)
    f = min(1.0, lado_max / lado)
    L = round(lado * f)
    soma = np.zeros((L, L, 3), np.float32)
    pesos = np.zeros((L, L), np.float32)
    t = max(1, round(T * f))
    for j in range(n):
        for i in range(n):
            if not os.path.isfile(arq(n, i, j)):
                continue
            p = np.asarray(Image.open(arq(n, i, j)).convert('RGB').resize((t, t), Image.LANCZOS), np.float32)
            w = np.asarray(Image.fromarray((peso(i, j, n) * 255).astype(np.uint8)).resize((t, t)), np.float32) / 255 + 1e-4
            x, y = round(i * passo * f), round(j * passo * f)
            hx, hy = min(t, L - x), min(t, L - y)
            soma[y:y + hy, x:x + hx] += p[:hy, :hx] * w[:hy, :hx, None]
            pesos[y:y + hy, x:x + hx] += w[:hy, :hx]
    destino = os.path.join(KONOHA, f'Konoha-nivel{n}-previa.jpg')
    img = Image.fromarray((soma / np.maximum(pesos, 1e-6)[..., None]).clip(0, 255).astype(np.uint8))
    img.save(destino, quality=88)
    grade_numerada(img, n, f, passo).save(os.path.join(KONOHA, f'Konoha-nivel{n}-grade.jpg'), quality=85)
    return destino


def grade_numerada(img, n, f, passo):
    """Cópia da prévia com o centro de cada pedaço marcado 'coluna,linha' (para dizer qual refazer)."""
    from PIL import ImageDraw, ImageFont
    img = img.copy()
    d = ImageDraw.Draw(img)
    try:
        fonte = ImageFont.load_default(size=max(10, round(img.width / n / 4)))
    except TypeError:
        fonte = ImageFont.load_default()
    for j in range(n):
        for i in range(n):
            x0, y0 = (i * passo + SOBRA / 2) * f, (j * passo + SOBRA / 2) * f
            x1, y1 = (i * passo + T - SOBRA / 2) * f, (j * passo + T - SOBRA / 2) * f
            d.rectangle((x0, y0, x1, y1), outline=(255, 0, 0), width=1)
            d.text(((x0 + x1) / 2, (y0 + y1) / 2), f'{i},{j}', fill=(255, 255, 255), font=fonte, anchor='mm',
                   stroke_width=2, stroke_fill=(0, 0, 0))
    return img


def planta_simples():
    from PIL import Image
    if os.path.isfile(Konoha.SIMPLES):
        return Image.open(Konoha.SIMPLES).convert('RGB')
    p = Image.open(Konoha.PLANTA).convert('RGB')
    s = Konoha.simplificar(p.crop((0, Konoha.LEGENDA, p.width, p.height)))
    s.save(Konoha.SIMPLES)
    return s


class Registro:
    """Mostra na tela E grava em imagens/Konoha/registro.txt (para ver o que aconteceu enquanto você estava fora)."""
    def __init__(self, tela):
        self.tela = tela
        self.arquivo = open(os.path.join(KONOHA, 'registro.txt'), 'a', encoding='utf-8')

    def write(self, texto):
        self.tela.write(texto)
        self.arquivo.write(texto)
        self.arquivo.flush()

    def flush(self):
        self.tela.flush()


def main():
    p = argparse.ArgumentParser(description='Mapão de Konoha: níveis de detalhe.')
    p.add_argument('acao', choices=['noite', 'nivel', 'exportar', 'previa', 'refazer', 'teste', 'escolher', 'lugar'])
    p.add_argument('n', nargs='?', type=int, choices=[16, 32, 64])
    p.add_argument('pedaco', nargs='*', help='coluna,linha (só para refazer; pode ser vários: 7,9 8,9)')
    a = p.parse_args()
    if a.acao not in ('noite', 'teste', 'escolher', 'lugar') and not a.n:
        p.error('diga o nível: 16, 32 ou 64')
    if a.acao == 'lugar':
        sys.stdout = Registro(sys.stdout)
        print(f'\n===== lugares  {time.strftime("%d/%m/%Y %H:%M")} =====')
        lugares_menu()
        return
    if a.acao == 'escolher':
        sys.stdout = Registro(sys.stdout)
        escolher()
        return
    if a.acao in ('noite', 'nivel', 'refazer', 'teste'):
        sys.stdout = Registro(sys.stdout)
        print(f'\n===== {a.acao} {a.n or ""} {" ".join(a.pedaco or [])}  {time.strftime("%d/%m/%Y %H:%M")} =====')
        if os.name == 'nt':  # não deixa o Windows dormir enquanto isto roda (volta ao normal quando fechar)
            import ctypes
            ctypes.windll.kernel32.SetThreadExecutionState(0x80000000 | 0x00000001)
        Gerar.esperar_comfy()
        plano = planta_simples()
        if a.acao == 'teste':
            recuperar_geral()
            teste_qualidade(plano)
            return
        print(f'Qualidade em uso: {qualidade()} ({VARIANTES[qualidade()]["nome"]})')
        if a.acao == 'refazer':
            pedacos = []
            try:
                for txt in ' '.join(a.pedaco).replace(';', ' ').split():
                    col, lin = txt.split(',')
                    faixa_i = [int(x) for x in col.split('-')]
                    faixa_j = [int(x) for x in lin.split('-')]
                    for j in range(faixa_j[0], faixa_j[-1] + 1):
                        for i in range(faixa_i[0], faixa_i[-1] + 1):
                            assert 0 <= i < a.n and 0 <= j < a.n
                            if (i, j) not in pedacos:
                                pedacos.append((i, j))
                assert pedacos
            except Exception:  # noqa: BLE001
                p.error(f'pedaço = coluna,linha de 0 a {a.n - 1} (ex.: 12,7), vários (7,9 8,9) ou bloco (13-17,18-22)')
            refazer_varios(a.n, sorted(pedacos, key=lambda t: (t[1], t[0])), plano)
            if a.n == 32 and os.path.isdir(os.path.join(KONOHA, 'site32')):
                print(f'Site atualizado: {exportar(32)}')
            print(f'Prévia: {previa(a.n)}  (e a grade numerada ao lado)')
            return
        niveis = [16, 32] if a.acao == 'noite' else [a.n]  # 64 só à parte: ~50 h
        for n in niveis:
            completo = gerar_nivel(n, plano)
            print(f'Prévia do nível {n}: {previa(n)}  (e a grade numerada ao lado)')
            if not completo:
                print(f'O nível {n} ficou incompleto (algum erro acima). Rode de novo: ele continua de onde parou.')
                return
            if a.acao == 'noite' and n >= 32:
                print(f'Nível {n} pronto para o site: {exportar(n)}')
        print(f'Terminou: {time.strftime("%d/%m %H:%M")}')
    elif a.acao == 'exportar':
        print(f'Pronto: {exportar(a.n)}')
    else:
        print(f'Prévia: {previa(a.n)}')


if __name__ == '__main__':
    main()
