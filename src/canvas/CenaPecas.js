import * as PIXI from 'pixi.js';
import { cenaDoMapa } from '../data/Cenas3D';
import { PECA } from '../data/Pecas3D';

const GROUND_Z = -1e9; // mesmo valor do Engine.js (evita import circular)
const GRAU = Math.PI / 180;

/** Blocos que a peça ocupa: todo bloco tocado pelo retângulo dela (com uma folga nas beiradas). */
export function blocosDaPeca([k, x, y, giro = 0, tam = 1]) {
  const def = PECA[k];
  if (!def) return [];
  const meioW = Math.max(0.05, (def.w * tam) / 2 - 0.3);
  const parede = def.cat === 'construcao' && def.d === 1; // fina: só a linha de blocos onde ela está
  const meioD = parede ? 0.08 : Math.max(0.05, (def.d * tam) / 2 - 0.3);
  const c = Math.cos(giro * GRAU);
  const s = Math.sin(giro * GRAU);
  const set = new Set();
  const nw = Math.max(1, Math.ceil(meioW * 2 / 0.4));
  const nd = Math.max(1, Math.ceil(meioD * 2 / 0.4));
  for (let i = 0; i <= nw; i += 1) {
    for (let j = 0; j <= nd; j += 1) {
      const a = -meioW + (2 * meioW * i) / nw;
      const b = -meioD + (2 * meioD * j) / nd;
      set.add(`${Math.floor(x + a * c - b * s)},${Math.floor(y + a * s + b * c)}`);
    }
  }
  return [...set];
}

/**
 * Peças do cenário no motor 2D: onde bloqueiam, o que tapa a visão, luz e fogo, e o desenho visto de
 * cima. Vale igual para quem está no 2D e no 3D; no 3D quem desenha é o Pecas3D.js.
 */
export class CenaPecas {
  constructor(engine) {
    this.engine = engine;
    this.atual = null;
    this.pecas = [];
    this.bloqueios = new Set();
    this.altos = new Set();
    this.efeitos = []; // o que solta fogo, fumaça ou folhas, no formato que o PropFx entende
    this.luzes = [];
    this.versao = 0;
    this.chave = '';
    this.camada = new PIXI.Container();
    this.camada.zIndex = GROUND_Z + 1.5;
    this.camada.eventMode = 'none';
    engine.viewport.addChild(this.camada);
  }

  /** Relê a cena do mapa em uso. Devolve true se algo mudou. */
  atualizar(env, mapId, mapUrl) {
    const cena = cenaDoMapa(env, mapId, mapUrl);
    const chave = cena ? JSON.stringify([cena.pintada ? 1 : 0, cena.chao, cena.fundo, cena.pecas]) : '';
    if (chave === this.chave) return false;
    this.chave = chave;
    this.atual = cena;
    this.usar(cena?.pecas || []);
    return true;
  }

  /** Troca a lista de peças (também usado pelo montador, antes de gravar). */
  usar(pecas) {
    const { gridSize: g } = this.engine;
    this.pecas = pecas.filter((p) => PECA[p[0]]);
    this.versao += 1;
    this.bloqueios = new Set();
    this.altos = new Set();
    this.efeitos = [];
    this.luzes = [];
    this.pecas.forEach((p, i) => {
      const def = PECA[p[0]];
      const [, x, y, , tam = 1, alto = 0] = p;
      if (def.bloqueia && alto < 1.5) {
        const blocos = blocosDaPeca(p);
        blocos.forEach((b) => this.bloqueios.add(b));
        if (def.alto) blocos.forEach((b) => this.altos.add(b));
      }
      if (!def.fx && !def.luz) return;
      const falso = {
        mode: 'prop',
        data: { id: `peca-${i}` },
        sprite: { fx: def.fx || 'nenhum', ...(def.luz ? { light: { radius: def.luz[0], color: def.luz[1] } } : {}) },
        container: { x: x * g, y: y * g, zIndex: y * g, visible: true, destroyed: false },
        footY: 0,
        heightPx: (def.alt * tam + alto) * g,
        visual: { width: Math.max(1, def.m * 1.4) * tam * g },
        time: i * 1.7,
      };
      if (def.fx) this.efeitos.push(falso);
      if (def.luz) this.luzes.push(falso);
    });
    this.desenhar2D();
  }

  /** Visto de cima, no 2D: uma foto de cada peça, girada no lugar. */
  desenhar2D() {
    const vez = this.versao;
    this.camada.removeChildren().forEach((s) => s.destroy());
    const mostra = !this.engine.vista3d && !this.atual?.pintada;
    this.camada.visible = mostra;
    if (!mostra) return;
    const g = this.engine.gridSize;
    // De baixo para cima: piso, móveis, árvores, telhados.
    [...this.pecas].sort((a, b) => (PECA[a[0]].alt + (a[5] || 0)) - (PECA[b[0]].alt + (b[5] || 0))).forEach((p) => {
      const def = PECA[p[0]];
      const s = new PIXI.Sprite(PIXI.Texture.EMPTY);
      s.anchor.set(0.5);
      s.position.set(p[1] * g, p[2] * g);
      s.angle = p[3] || 0;
      if (def.teto) s.alpha = 0.55; // dá para ver quem está embaixo
      this.camada.addChild(s);
      PIXI.Assets.load(`/pecas/2d/${def.key}.webp`).then((textura) => {
        if (s.destroyed || vez !== this.versao || !textura) return;
        s.texture = textura;
        s.width = s.height = def.m * 2 * (p[4] || 1) * g;
      }).catch(() => { /* sem a foto, a peça só não aparece no 2D */ });
    });
  }

  destroy() {
    if (!this.camada.destroyed) this.camada.destroy({ children: true });
  }
}
