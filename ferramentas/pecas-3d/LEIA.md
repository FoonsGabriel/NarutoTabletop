# Peças 3D do cenário: como foram feitas

O site não usa esta pasta. Ela serve para criar ou mudar peças. Rodar tudo de dentro dela.

Precisa de: `pip install bpy pillow numpy scipy opencv-python playwright` (o `bpy` é o Blender sem janela) e Google Chrome.

1. `python3 atlas.py`: desenha as texturas (`atlas.png`).
2. `python3 gera.py [peça ...]`: modela, grava `out/pecas/*.glb` e atualiza `src/data/Pecas3D.js`.
   Peça nova: uma função com `@peca(...)` no `pecas.py`.
3. `bash ver/b.sh`, depois `python3 ver/grade.py vila`: foto das peças em `/tmp/g.png`.
4. `python3 ver/fotos.py`: ícones do montador e fotos de cima usadas no 2D (`public/pecas/icones` e `2d`).
5. Copiar `out/pecas/*.glb` e `ver/pecas/atlas*.webp` para `public/pecas/`.

Mapas prontos: `interiores.py` monta as cinco casas e salas (chão em `public/mapas/chao`, peças em `out/*.json`, que vão para
`src/data/cenas`). `patio.py` limpa o desenho do Pátio, e `chaos.py` gera os chãos que se repetem.
`node bfs.mjs` mostra se ficou alguma sala sem passagem.
