import * as PIXI from 'pixi.js';

/**
 * Animações dos jutsus que não são ataque (Criar Arma, Barreira, Tremor, Nuvem,
 * prisões, cura, clones, Kawarimi, Henge, Shunshin…). Chegam para todos pelo
 * canal de efeitos do combate: fx { tokenId, visual: { tipo, alvoId, cor, raio, variante, pontos } }.
 * Desenho só com PIXI.Graphics (sem imagens), na cor do elemento do poder.
 */

const COR_ELEMENTO = [
  [/katon|fogo|youton|lava|shakuton/, 0xf97316],
  [/suiton|agua|água/, 0x3b82f6],
  [/fuuton|vento/, 0xa7f3d0],
  [/raiton|raio|eletric|elétric/, 0xfde047],
  [/doton|terra|pedra|golem/, 0xa16207],
  [/jiton|satetsu|ferro/, 0x52525b],
  [/hyouton|gelo/, 0xbae6fd],
  [/mokuton|madeira/, 0x65a30d],
  [/areia|suna|sabaku/, 0xd6b37a],
  [/iryou|cura|medic/, 0x4ade80],
  [/kikai|inseto/, 0x27272a],
  [/kujaku|pavao|pavão/, 0xa855f7],
  [/futton|vapor/, 0xe2e8f0],
  [/ranton|tempestade/, 0x38bdf8],
  [/shouton|cristal/, 0xf472b6],
  [/kami|papel/, 0xfafaf9],
  [/doku|veneno/, 0x9333ea],
  [/sumi|tinta/, 0x18181b],
  [/ototon|som\b/, 0xa5b4fc],
  [/nendo|argila/, 0xfb923c],
  [/kumo|aranha|teia/, 0xe5e7eb],
  [/hebi|cobra/, 0x65a30d],
  [/sennin|senjutsu/, 0xea580c],
];

/** Cor do elemento pelo nome do poder/técnica (padrão: chakra azul). */
export function corDoPoder(nome = '') {
  const n = String(nome).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  return COR_ELEMENTO.find(([re]) => re.test(n))?.[1] ?? 0x60a5fa;
}

/** Roda `passo(t, g, u)` a cada quadro por `ms` (u = 0…1), numa camada por cima do mapa. */
function animar(engine, ms, passo, { abaixo = false } = {}) {
  if (!engine?.viewport || !engine.app) return;
  const camada = new PIXI.Container();
  camada.eventMode = 'none';
  camada.zIndex = abaixo ? -1 : 1e9 - 3;
  const g = new PIXI.Graphics();
  camada.addChild(g);
  engine.viewport.addChild(camada);
  if (!abaixo) engine.vista3d?.folhas.erguer(camada, engine.ancoraEfeito); // no 3D o desenho fica em pé
  const inicio = performance.now();
  const tick = () => {
    const t = performance.now() - inicio;
    g.clear();
    if (t >= ms || camada.destroyed) {
      engine.app.ticker.remove(tick);
      if (!camada.destroyed) camada.destroy({ children: true });
      return;
    }
    passo(t, g, t / ms, camada);
  };
  engine.app.ticker.add(tick);
}

const some = (u, entra = 0.1, sai = 0.25) => (u < entra ? u / entra : u > 1 - sai ? Math.max(0, (1 - u) / sai) : 1);

/** Posição do token: centro, pés e altura. */
function lugar(engine, tokenId) {
  const tk = engine.tokens?.[tokenId];
  if (!tk) return null;
  const g = engine.gridSize;
  const figura = tk.mode === 'figure';
  const altura = figura ? tk.heightPx : g;
  const pe = tk.container.y + (figura ? tk.footY : g * 0.45);
  return { x: tk.container.x, pe, meio: pe - altura * 0.5, topo: pe - altura, altura, g };
}

// ---------------------------------------------------------------- efeitos

/** Criar Arma: o chakra do elemento se junta na mão e a arma "acende". */
function arma(engine, { tokenId, cor }) {
  const p = lugar(engine, tokenId);
  if (!p) return;
  const mao = { x: p.x + p.g * 0.28, y: p.pe - p.altura * 0.42 };
  const parts = Array.from({ length: 22 }, () => ({ a: Math.random() * Math.PI * 2, r: p.g * (0.8 + Math.random() * 0.7), v: 0.6 + Math.random() * 0.8 }));
  animar(engine, 1500, (t, g, u) => {
    const junta = Math.min(1, u / 0.6);
    parts.forEach((q) => {
      const r = q.r * (1 - junta);
      const a = q.a + u * 6 * q.v;
      g.circle(mao.x + Math.cos(a) * r, mao.y + Math.sin(a) * r * 0.7, 2.5 * (1 - junta * 0.5)).fill({ color: cor, alpha: 0.9 });
    });
    if (u > 0.55) {
      const f = (u - 0.55) / 0.45;
      const brilho = Math.sin(Math.min(1, f) * Math.PI);
      g.circle(mao.x, mao.y, p.g * 0.15 + f * p.g * 0.35).stroke({ width: 3, color: cor, alpha: 1 - f });
      // Lâmina de luz saindo da mão.
      g.moveTo(mao.x, mao.y).lineTo(mao.x + p.g * 0.55, mao.y - p.g * 0.55).stroke({ width: 5, color: cor, alpha: 0.85 * brilho });
      g.moveTo(mao.x, mao.y).lineTo(mao.x + p.g * 0.55, mao.y - p.g * 0.55).stroke({ width: 2, color: 0xffffff, alpha: brilho });
      for (let i = 0; i < 4; i += 1) {
        const a = i * Math.PI / 2 + f;
        g.moveTo(mao.x, mao.y).lineTo(mao.x + Math.cos(a) * p.g * 0.3 * brilho, mao.y + Math.sin(a) * p.g * 0.3 * brilho).stroke({ width: 2, color: 0xffffff, alpha: brilho });
      }
    }
  });
}

/** Explosão de chakra em volta (Energizar, Pele de Pedra, modos que ligam…). */
function energia(engine, { tokenId, cor }) {
  const p = lugar(engine, tokenId);
  if (!p) return;
  const parts = Array.from({ length: 26 }, () => ({ a: Math.random() * Math.PI * 2, v: 0.5 + Math.random(), h: Math.random() }));
  animar(engine, 1300, (t, g, u) => {
    const s = 1 - u;
    g.ellipse(p.x, p.pe, p.g * (0.3 + u * 0.9), p.g * (0.1 + u * 0.3)).stroke({ width: 3, color: cor, alpha: s });
    g.ellipse(p.x, p.meio, p.g * (0.2 + u * 0.7), p.altura * (0.3 + u * 0.4)).stroke({ width: 2, color: cor, alpha: s * 0.6 });
    parts.forEach((q) => {
      const r = p.g * (0.2 + u * 0.9 * q.v);
      g.circle(p.x + Math.cos(q.a) * r, p.pe - q.h * p.altura - u * p.g * 0.6, 2.4 * s).fill({ color: cor, alpha: s });
    });
  });
}

/** Barreira: muro/redoma do elemento que sobe do chão e fica alguns segundos. */
function barreira(engine, { tokenId, cor }) {
  const p = lugar(engine, tokenId);
  if (!p) return;
  const rx = p.g * 0.95;
  const ry = p.g * 0.32;
  const alto = p.altura * 1.15;
  animar(engine, 7000, (t, g, u) => {
    const sobe = Math.min(1, t / 450);
    const a = some(u, 0.06, 0.12);
    const h = alto * sobe;
    // Redoma: contorno + faixas horizontais (tijolos/camadas do elemento).
    g.moveTo(p.x - rx, p.pe).bezierCurveTo(p.x - rx, p.pe - h * 1.25, p.x + rx, p.pe - h * 1.25, p.x + rx, p.pe)
      .fill({ color: cor, alpha: 0.16 * a }).stroke({ width: 4, color: cor, alpha: 0.85 * a });
    g.ellipse(p.x, p.pe, rx, ry).stroke({ width: 3, color: cor, alpha: 0.7 * a });
    for (let i = 1; i <= 4; i += 1) {
      const y = p.pe - (h * i) / 5;
      const largura = rx * Math.sqrt(Math.max(0, 1 - ((p.pe - y) / (h * 0.95)) ** 2));
      g.moveTo(p.x - largura, y).lineTo(p.x + largura, y).stroke({ width: 1.5, color: cor, alpha: 0.45 * a });
    }
    // Brilho correndo pela superfície.
    const fase = (t / 900) % 1;
    g.circle(p.x + Math.cos(fase * Math.PI) * rx * -0.9, p.pe - h * Math.sin(fase * Math.PI) * 0.9, 4).fill({ color: 0xffffff, alpha: 0.6 * a });
  });
}

/** Tremor: ondas de choque no chão, rachaduras e a câmera chacoalha. */
function tremor(engine, { alvoId, tokenId, cor, raio = 1 }) {
  const p = lugar(engine, alvoId || tokenId);
  if (!p) return;
  const r = p.g * Math.max(1, raio);
  const rachas = Array.from({ length: 9 }, (_, i) => ({ a: (i / 9) * Math.PI * 2 + Math.random() * 0.4, l: 0.6 + Math.random() * 0.5 }));
  const vp = engine.viewport;
  const x0 = vp.x;
  const y0 = vp.y;
  animar(engine, 1800, (t, g, u) => {
    for (let i = 0; i < 3; i += 1) {
      const k = Math.max(0, u * 1.6 - i * 0.25);
      if (k <= 0 || k > 1) continue;
      g.ellipse(p.x, p.pe, r * k * 1.4, r * k * 0.5).stroke({ width: 4 - i, color: cor, alpha: 1 - k });
    }
    const a = some(u, 0.05, 0.4);
    rachas.forEach((q) => {
      const l = r * q.l * Math.min(1, u * 4);
      const mx = p.x + Math.cos(q.a) * l * 0.5 + Math.sin(q.a * 3) * 5;
      const my = p.pe + Math.sin(q.a) * l * 0.18;
      g.moveTo(p.x, p.pe).lineTo(mx, my).lineTo(p.x + Math.cos(q.a) * l, p.pe + Math.sin(q.a) * l * 0.36)
        .stroke({ width: 2.5, color: 0x1c1917, alpha: 0.8 * a });
    });
    // Câmera chacoalhando nos primeiros 0,6 s (volta ao lugar no fim).
    if (t < 600) {
      const f = (1 - t / 600) * 6;
      vp.x = x0 + (Math.random() - 0.5) * f;
      vp.y = y0 + (Math.random() - 0.5) * f;
    } else if (vp.x !== x0 || vp.y !== y0) {
      vp.x = x0;
      vp.y = y0;
    }
  }, { abaixo: false });
}

/** Nuvem (Nuvem, Névoa, Venenoso, Inflamável…): bolas de fumaça na área que ficam um tempo. */
function nuvem(engine, { alvoId, tokenId, cor, raio = 2 }) {
  const p = lugar(engine, alvoId || tokenId);
  if (!p) return;
  const r = p.g * Math.max(1.2, raio);
  const leve = engine.lowPower;
  const bolas = Array.from({ length: leve ? 16 : 34 }, () => {
    const a = Math.random() * Math.PI * 2;
    const d = Math.sqrt(Math.random()) * r;
    return { x: p.x + Math.cos(a) * d, y: p.pe - p.g * 0.3 + Math.sin(a) * d * 0.55, rr: p.g * (0.35 + Math.random() * 0.4), fase: Math.random() * 6, atraso: Math.random() * 0.15 };
  });
  animar(engine, 10000, (t, g, u) => {
    const s = t / 1000;
    bolas.forEach((b) => {
      const k = Math.min(1, Math.max(0, (u - b.atraso * 0.2) / 0.06));
      const a = some(u, 0.06, 0.18) * k;
      const x = b.x + Math.sin(s * 0.6 + b.fase) * 6;
      const y = b.y + Math.cos(s * 0.5 + b.fase) * 3;
      g.circle(x, y, b.rr * (0.6 + k * 0.4)).fill({ color: cor, alpha: 0.42 * a });
      g.circle(x - b.rr * 0.25, y - b.rr * 0.25, b.rr * 0.45).fill({ color: 0xffffff, alpha: 0.12 * a });
    });
  });
}

/** Prisões: bolha d'água, casca de areia ou correntes de chakra em volta do alvo. */
function prisao(engine, { alvoId, tokenId, cor, variante = 'correntes' }) {
  const p = lugar(engine, alvoId || tokenId);
  if (!p) return;
  const R = Math.max(p.g * 0.7, p.altura * 0.6);
  const graos = Array.from({ length: 60 }, () => ({ a: Math.random() * Math.PI * 2, r: Math.sqrt(Math.random()) }));
  animar(engine, 6500, (t, g, u) => {
    const a = some(u, 0.06, 0.12);
    const s = t / 1000;
    if (variante === 'agua') {
      const w = 1 + Math.sin(s * 3) * 0.03;
      g.ellipse(p.x, p.meio, R * w, R * 1.05 / w).fill({ color: 0x3b82f6, alpha: 0.22 * a }).stroke({ width: 3, color: 0x93c5fd, alpha: 0.9 * a });
      g.ellipse(p.x - R * 0.35, p.meio - R * 0.45, R * 0.22, R * 0.1).fill({ color: 0xffffff, alpha: 0.5 * a });
      for (let i = 0; i < 5; i += 1) {
        const y = p.meio + R * 0.8 - ((s * 30 + i * 37) % (R * 1.6));
        g.circle(p.x + Math.sin(i * 2 + s) * R * 0.5, y, 2 + (i % 3)).stroke({ width: 1, color: 0xffffff, alpha: 0.6 * a });
      }
    } else if (variante === 'areia') {
      const fecha = Math.min(1, t / 700);
      g.ellipse(p.x, p.meio + R * (1 - fecha) * 0.6, R * 0.9, R * 1.05 * fecha).fill({ color: cor, alpha: 0.6 * a }).stroke({ width: 2, color: 0x8a6a3a, alpha: 0.8 * a });
      graos.forEach((q) => {
        const ang = q.a + s * 0.8;
        g.circle(p.x + Math.cos(ang) * q.r * R * 0.85, p.meio + Math.sin(ang) * q.r * R * fecha, 1.4).fill({ color: 0x8a6a3a, alpha: 0.7 * a });
      });
    } else {
      // Correntes/anéis de chakra girando em 3 alturas.
      [0.25, 0.5, 0.75].forEach((h, i) => {
        const y = p.pe - p.altura * h;
        const rx = p.g * 0.55;
        const ry = p.g * 0.16;
        const giro = s * (i % 2 ? -2 : 2);
        for (let k = 0; k < 10; k += 1) {
          const ang = giro + (k / 10) * Math.PI * 2;
          const x = p.x + Math.cos(ang) * rx;
          const yy = y + Math.sin(ang) * ry;
          g.ellipse(x, yy, 5, 3).stroke({ width: 2, color: cor, alpha: (Math.sin(ang) > 0 ? 0.95 : 0.45) * a });
        }
      });
    }
  });
}

/** Cura: brilho verde e cruzinhas subindo. */
function cura(engine, { alvoId, tokenId }) {
  const p = lugar(engine, alvoId || tokenId);
  if (!p) return;
  const cruzes = Array.from({ length: 10 }, () => ({ x: (Math.random() - 0.5) * p.g, d: Math.random() * 0.5, v: 0.7 + Math.random() * 0.5 }));
  animar(engine, 2400, (t, g, u) => {
    const a = some(u, 0.15, 0.3);
    g.ellipse(p.x, p.meio, p.g * 0.55, p.altura * 0.6).fill({ color: 0x4ade80, alpha: 0.18 * a });
    g.ellipse(p.x, p.pe, p.g * 0.6, p.g * 0.2).stroke({ width: 3, color: 0x4ade80, alpha: 0.8 * a });
    cruzes.forEach((c) => {
      const k = Math.max(0, Math.min(1, (u - c.d) * 1.8 * c.v));
      if (k <= 0 || k >= 1) return;
      const x = p.x + c.x;
      const y = p.pe - k * p.altura * 1.2;
      const s = 5;
      g.rect(x - s, y - 1.6, s * 2, 3.2).fill({ color: 0x86efac, alpha: 1 - k });
      g.rect(x - 1.6, y - s, 3.2, s * 2).fill({ color: 0x86efac, alpha: 1 - k });
    });
  });
}

/** Puff de fumaça branca (Bunshin, Henge, Shunshin, Kawarimi) em um ou mais pontos. */
function fumaca(engine, { tokenId, pontos = [], variante = '' }) {
  const p = lugar(engine, tokenId);
  const g0 = engine.gridSize;
  const lugares = pontos.length ? pontos.map((q) => ({ x: q.x, y: q.y - g0 * 0.4 })) : p ? [{ x: p.x, y: p.meio }] : [];
  const bolas = [];
  lugares.forEach((l) => {
    for (let i = 0; i < (engine.lowPower ? 7 : 14); i += 1) {
      const a = Math.random() * Math.PI * 2;
      bolas.push({ x: l.x, y: l.y, vx: Math.cos(a) * g0 * (0.3 + Math.random() * 0.5), vy: Math.sin(a) * g0 * 0.3 - g0 * 0.2, rr: g0 * (0.16 + Math.random() * 0.14), cinza: i % 3 === 0 });
    }
  });
  // Shunshin: folhas girando junto.
  const folhas = variante === 'folhas' && p ? Array.from({ length: 10 }, () => ({ a: Math.random() * 6, r: Math.random() })) : [];
  // Kawarimi: o tronco que fica no lugar.
  const tronco = variante === 'tronco' && p;
  animar(engine, 1900, (t, g, u) => {
    const sai = 1 - Math.exp(-(t / 1000) * 4.5);
    const a = u < 0.55 ? 1 : Math.max(0, 1 - (u - 0.55) / 0.45);
    if (tronco) {
      const ta = u < 0.15 ? u / 0.15 : u > 0.8 ? (1 - u) / 0.2 : 1;
      g.roundRect(p.x - g0 * 0.14, p.pe - p.altura * 0.75, g0 * 0.28, p.altura * 0.72, 6).fill({ color: 0x7c4a21, alpha: ta }).stroke({ width: 2, color: 0x3f2410, alpha: ta });
      g.ellipse(p.x, p.pe - p.altura * 0.75, g0 * 0.14, g0 * 0.05).fill({ color: 0xc08a52, alpha: ta });
      g.moveTo(p.x - g0 * 0.06, p.pe - p.altura * 0.55).lineTo(p.x - g0 * 0.02, p.pe - p.altura * 0.3).stroke({ width: 1.5, color: 0x3f2410, alpha: ta });
    }
    bolas.forEach((b) => {
      g.circle(b.x + b.vx * sai, b.y + b.vy * sai - u * g0 * 0.15, b.rr * (0.3 + sai * 1.1))
        .fill({ color: b.cinza ? 0xe4e4e7 : 0xf8fafc, alpha: 0.95 * a }).stroke({ width: 1.5, color: 0xa1a1aa, alpha: 0.5 * a });
    });
    folhas.forEach((f) => {
      const ang = f.a + u * 9;
      const r = g0 * (0.3 + f.r * 0.6) * (0.5 + u);
      g.ellipse(p.x + Math.cos(ang) * r, p.meio + Math.sin(ang) * r * 0.6, 5, 2.4).fill({ color: 0x4d7c0f, alpha: a });
    });
  });
}

/** Kai: onda que "quebra" a ilusão. */
function kai(engine, { alvoId, tokenId }) {
  const p = lugar(engine, alvoId || tokenId);
  if (!p) return;
  animar(engine, 1100, (t, g, u) => {
    for (let i = 0; i < 3; i += 1) {
      const k = Math.max(0, u * 1.5 - i * 0.2);
      if (k <= 0 || k > 1) continue;
      g.circle(p.x, p.meio, p.g * (0.3 + k * 1.2)).stroke({ width: 3, color: 0xc4b5fd, alpha: 1 - k });
    }
  });
}

const EFEITOS = { arma, energia, barreira, tremor, nuvem, prisao, cura, fumaca, kai };

/** Toca a animação pedida (chamado pelo Engine). */
export function tocarEfeito(engine, visual = {}, tokenId) {
  const fn = EFEITOS[visual.tipo];
  if (!fn) return;
  try {
    engine.ancoraEfeito = lugar(engine, visual.alvoId || visual.tokenId || tokenId);
    fn(engine, { ...visual, tokenId: visual.tokenId || tokenId, cor: visual.cor ?? 0x60a5fa });
  } catch (e) {
    console.warn('Animação do jutsu falhou:', e);
  }
}
