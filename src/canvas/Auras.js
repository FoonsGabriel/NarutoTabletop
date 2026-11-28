import * as PIXI from 'pixi.js';
import { corDoPoder } from './EfeitosVisuais.js';

/**
 * Visual dos modos ativos no boneco (todos na mesa veem, porque vem dos
 * active_modes da ficha, que já sincronizam em tempo real).
 *
 *   sharingan  · contorno vermelho + olho com tomoe girando em cima da cabeça
 *   byakugan   · contorno claro + olho branco com veias
 *   areia      · grãos girando em volta (ferro escuro no Jiton, areia bege no resto)
 *   kikaichuu  · nuvem de insetos zumbindo em volta
 *   hachimon   · contorno verde + faíscas subindo
 *   senjutsu   · contorno laranja
 *   bijuu      · manto de chakra + caudas balançando (uma por cauda liberada)
 */

// Cor do chakra de cada Bijuu (manto e caudas).
const COR_BIJUU = {
  ichibi: 0xc9a46a, nibi: 0x3b82f6, sanbi: 0x2dd4bf, yonbi: 0xe2531f, gobi: 0xe5e7eb,
  rokubi: 0x93c5fd, nanabi: 0x84cc16, hachibi: 0xb45309, kyuubi: 0xf97316,
};
const COR_CONTORNO = {
  sharingan: 0xdc2626, byakugan: 0xe9d5ff, hachimon: 0x22c55e, senjutsu: 0xf59e0b,
};

const normal = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Bijuu e nível do poder Jinchuuriki da ficha (para a cor e o número de caudas). */
function jinchuuriki(character) {
  const poderes = character?.attributes?.powers_list || [];
  const p = poderes.find((x) => String(x?.id || '').startsWith('jinchuuriki_'));
  if (!p) return { bijuu: 'kyuubi', nivel: 2 };
  return { bijuu: String(p.id).replace('jinchuuriki_', ''), nivel: Number(p.level || 2) };
}

const CAUDAS_MAX = { ichibi: 1, nibi: 2, sanbi: 3, yonbi: 4, gobi: 5, rokubi: 6, nanabi: 7, hachibi: 8, kyuubi: 9 };

/** Quais auras o personagem tem agora, pelos modos ativos. */
export function aurasDe(character) {
  const modos = Array.isArray(character?.active_modes) ? character.active_modes : [];
  const nomes = modos.map((m) => normal(m?.name));
  const tem = (re) => nomes.some((n) => re.test(n));
  const lista = {};
  if (modos.some((m) => m?.sharingan) || tem(/sharingan|kamui|susanoo/)) lista.sharingan = true;
  if (modos.some((m) => m?.byakugan) || tem(/byakugan/)) lista.byakugan = true;
  if (tem(/hachimon/)) lista.hachimon = true;
  if (modos.some((m) => m?.modoEremita) || tem(/senjutsu|senninka|modo eremita/)) lista.senjutsu = true;
  if (tem(/kikai|kikaichuu/)) lista.kikaichuu = true;
  if (tem(/areia|satetsu/)) {
    const poderes = character?.attributes?.powers_list || [];
    const ferro = tem(/ferro|satetsu|jiton/) || poderes.some((p) => /satetsu|jiton/.test(String(p?.id)));
    lista.areia = ferro ? 'ferro' : 'areia';
  }
  if (tem(/pele de pedra/)) lista.pedra = true;
  if (tem(/imergir/)) lista.imergir = true;
  if (tem(/areia suspensa/)) lista.suspensa = true;
  if (tem(/terceiro olho/)) lista.olhoAreia = true;
  // Arma carregada de chakra (Energizar, Afiar, Arma Elétrica, Criar Arma): faíscas na mão, na cor do elemento.
  const armaModo = modos.find((m) => /energizar|afiar|arma eletrica|arma elétrica|criar arma/i.test(m?.name || ''));
  if (armaModo) lista.armaCor = corDoPoder(armaModo.name);
  if (tem(/jinchuuriki: (manto|modo)|modo kurama|manto bijuu|modo bijuu/)) {
    const { bijuu, nivel } = jinchuuriki(character);
    const max = CAUDAS_MAX[bijuu] || 1;
    // Manto (pág. 215): a força vem das caudas liberadas — Nv 2 = 1 cauda, Nv 3 = 2…
    const caudas = tem(/modo bijuu|modo kurama/) ? max : Math.max(1, Math.min(max, nivel - 1));
    lista.bijuu = { cor: COR_BIJUU[bijuu] || 0xf97316, caudas, kurama: tem(/modo kurama/) };
  } else if (tem(/jinchuuriki: presenca/)) {
    const { bijuu } = jinchuuriki(character);
    lista.presenca = COR_BIJUU[bijuu] || 0xf97316;
  }
  return lista;
}

/** Filtro que pinta a figura de uma cor só (silhueta), para o contorno brilhante. */
function filtroSilhueta(cor) {
  const f = new PIXI.ColorMatrixFilter();
  const r = ((cor >> 16) & 255) / 255;
  const g = ((cor >> 8) & 255) / 255;
  const b = (cor & 255) / 255;
  f.matrix = [0, 0, 0, 0, r, 0, 0, 0, 0, g, 0, 0, 0, 0, b, 0, 0, 0, 1, 0];
  return f;
}

export class AurasToken {
  constructor(token) {
    this.token = token;
    this.tras = new PIXI.Graphics();   // atrás do corpo (caudas, metade de trás da areia)
    this.frente = new PIXI.Graphics(); // na frente do corpo (metade da frente da areia)
    this.topo = new PIXI.Container();  // olhos em cima da cabeça (camada do HUD)
    this.contorno = null;
    this.contornoDe = null;
    this.ativas = {};
    this.chave = '';
    this.t = Math.random() * 10;
    this.particulas = [];
    token.container.addChildAt(this.tras, token.container.getChildIndex(token.body));
    token.container.addChild(this.frente);
    token.hud.addChild(this.topo);
    this.tras.eventMode = 'none';
    this.frente.eventMode = 'none';
  }

  get leve() { return Boolean(this.token.engine?.lowPower); }

  /** Chamado quando a ficha muda (modos ligados/desligados). */
  atualizar(character) {
    const novas = aurasDe(character);
    const chave = JSON.stringify(novas);
    if (chave === this.chave && this.contornoDe === this.token.visual) return;
    const antes = this.ativas;
    if (antes.imergir && !novas.imergir && this.token.body && !this.token.body.destroyed) this.token.body.alpha = 1;
    this.chave = chave;
    this.ativas = novas;
    this.montarContorno();
    this.montarTopo();
    this.montarParticulas();
    // Acabou de ligar: um "pulso" de chakra para chamar atenção.
    const ligou = Object.keys(novas).some((k) => !antes[k]);
    if (ligou) this.pulso = 1;
  }

  vazio() { return !Object.keys(this.ativas).length; }

  corContorno() {
    const a = this.ativas;
    if (a.bijuu) return a.bijuu.cor;
    if (a.sharingan) return COR_CONTORNO.sharingan;
    if (a.hachimon) return COR_CONTORNO.hachimon;
    if (a.senjutsu) return COR_CONTORNO.senjutsu;
    if (a.byakugan) return COR_CONTORNO.byakugan;
    if (a.presenca) return a.presenca;
    if (a.pedra) return 0x78716c;
    return null;
  }

  montarContorno() {
    const token = this.token;
    if (this.contorno && !this.contorno.destroyed) this.contorno.destroy();
    this.contorno = null;
    this.contornoDe = token.visual;
    const cor = this.corContorno();
    if (cor == null || !token.visual || token.visual.destroyed) return;
    if (token.mode === 'figure' && token.visual instanceof PIXI.Sprite) {
      const v = token.visual;
      const s = new PIXI.Sprite(v.texture);
      s.anchor.copyFrom(v.anchor);
      s.position.copyFrom(v.position);
      s.scale.set(v.scale.x * 1.1, v.scale.y * 1.05);
      s.filters = this.leve ? [filtroSilhueta(cor)] : [filtroSilhueta(cor), new PIXI.BlurFilter({ strength: 4, quality: 3 })];
      s.eventMode = 'none';
      token.body.addChildAt(s, 0);
      this.contorno = s;
    } else {
      // Retrato redondo: anel brilhante em volta.
      const r = token.gridSize / 2;
      const g = new PIXI.Graphics()
        .circle(0, 0, r + 3).stroke({ width: 6, color: cor, alpha: 0.35 })
        .circle(0, 0, r + 1).stroke({ width: 3, color: cor, alpha: 0.9 });
      g.eventMode = 'none';
      token.body.addChildAt(g, 0);
      this.contorno = g;
    }
  }

  montarTopo() {
    this.topo.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.olhos = [];
    if (this.ativas.sharingan) this.olhos.push(this.olho('sharingan'));
    if (this.ativas.byakugan) this.olhos.push(this.olho('byakugan'));
    if (this.ativas.olhoAreia) this.olhos.push(this.olho('areia'));
    const passo = 34;
    this.olhos.forEach((o, i) => {
      o.x = (i - (this.olhos.length - 1) / 2) * passo * 1.25;
      o.y = -40;
      this.topo.addChild(o);
    });
  }

  /** Olho desenhado: amêndoa clara, íris e (no Sharingan) três tomoe que giram. */
  olho(tipo) {
    const c = new PIXI.Container();
    const brilho = new PIXI.Graphics().ellipse(0, 0, 19, 11).fill({ color: tipo === 'sharingan' ? 0xdc2626 : 0xe9d5ff, alpha: 0.25 });
    const branco = new PIXI.Graphics()
      .moveTo(-15, 0).quadraticCurveTo(0, -11, 15, 0).quadraticCurveTo(0, 11, -15, 0)
      .fill(0xfbf4e4).stroke({ width: 1.6, color: 0x1e1a17 });
    c.addChild(brilho, branco);
    if (tipo === 'sharingan') {
      const iris = new PIXI.Graphics().circle(0, 0, 7.5).fill(0xc81e1e).stroke({ width: 1, color: 0x4a0b0b })
        .circle(0, 0, 4.2).stroke({ width: 0.8, color: 0x4a0b0b, alpha: 0.8 })
        .circle(0, 0, 1.8).fill(0x111111);
      const tomoe = new PIXI.Graphics();
      for (let i = 0; i < 3; i += 1) {
        const a = (i / 3) * Math.PI * 2;
        const x = Math.cos(a) * 4.2;
        const y = Math.sin(a) * 4.2;
        tomoe.circle(x, y, 1.5).fill(0x111111);
        tomoe.moveTo(x, y).quadraticCurveTo(x + Math.cos(a + 1.9) * 2.6, y + Math.sin(a + 1.9) * 2.6, x + Math.cos(a + 2.6) * 3.2, y + Math.sin(a + 2.6) * 3.2)
          .stroke({ width: 1, color: 0x111111 });
      }
      c.addChild(iris, tomoe);
      c.girar = tomoe;
    } else if (tipo === 'areia') {
      // Terceiro Olho (Hijutsus pág. 33): olho de areia flutuando.
      branco.tint = 0xe9d3a6;
      const iris = new PIXI.Graphics().circle(0, 0, 7).fill(0xb8925a).stroke({ width: 1, color: 0x6b4f2a })
        .circle(0, 0, 2.6).fill(0x3b2a14);
      const graos = new PIXI.Graphics();
      for (let i = 0; i < 14; i += 1) graos.circle(Math.cos(i * 0.9) * (16 + (i % 3) * 2), Math.sin(i * 0.9) * (9 + (i % 2) * 2), 1.2).fill(0xb8925a);
      c.addChild(graos, iris);
    } else {
      const iris = new PIXI.Graphics().circle(0, 0, 7).fill(0xf5f3ff).stroke({ width: 1, color: 0xa78bfa, alpha: 0.9 });
      const veias = new PIXI.Graphics();
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * Math.PI * 2 + 0.3;
        veias.moveTo(Math.cos(a) * 9, Math.sin(a) * 6).lineTo(Math.cos(a) * 16, Math.sin(a) * 9).stroke({ width: 1, color: 0x7c3aed, alpha: 0.7 });
      }
      c.addChild(veias, iris);
    }
    c.eventMode = 'none';
    return c;
  }

  montarParticulas() {
    const a = this.ativas;
    const lista = [];
    const n = (x) => (this.leve ? Math.ceil(x / 2) : x);
    if (a.areia) {
      for (let i = 0; i < n(130); i += 1) {
        lista.push({ tipo: 'areia', ang: Math.random() * Math.PI * 2, vel: 1.4 + Math.random() * 1.2, alt: Math.random(), fase: Math.random() * 6, raio: 0.8 + Math.random() * 0.3, tam: 1.1 + Math.random() * 1.9 });
      }
    }
    if (a.kikaichuu) {
      for (let i = 0; i < n(26); i += 1) {
        lista.push({ tipo: 'inseto', ang: Math.random() * Math.PI * 2, vel: 2.5 + Math.random() * 2.5, alt: 0.2 + Math.random() * 0.7, fase: Math.random() * 6, raio: 0.6 + Math.random() * 0.5, tam: 1 + Math.random() * 0.8 });
      }
    }
    if (a.hachimon || a.bijuu) {
      for (let i = 0; i < n(18); i += 1) lista.push({ tipo: 'faisca', vida: Math.random(), x: (Math.random() - 0.5), vel: 0.5 + Math.random() * 0.6 });
    }
    this.particulas = lista;
  }

  /** A cada quadro. */
  tick(dt) {
    const token = this.token;
    if (token.container.destroyed) return;
    if (this.contornoDe !== token.visual) this.montarContorno();
    this.t += dt;
    this.tras.clear();
    this.frente.clear();
    if (this.vazio()) { this.topo.visible = false; return; }
    this.topo.visible = token.hud.visible !== false;

    const g = token.gridSize;
    const disc = token.mode !== 'figure';
    const altura = disc ? g : token.heightPx;
    const pe = disc ? g * 0.45 : token.footY;
    const deitado = Boolean(token.downStage);

    // Contorno pulsando (bijuu tremula como fogo).
    if (this.contorno && !this.contorno.destroyed) {
      const p = this.pulso || 0;
      const base = this.ativas.bijuu ? 0.85 + Math.sin(this.t * 11) * 0.07 + Math.sin(this.t * 4.3) * 0.08 : 0.75 + Math.sin(this.t * 3) * 0.25;
      this.contorno.alpha = Math.min(1, base + p * 0.4);
    }
    if (this.pulso) this.pulso = Math.max(0, this.pulso - dt * 1.2);

    // Olhos: tomoe girando e um leve sobe-e-desce.
    (this.olhos || []).forEach((o, i) => {
      if (o.girar) o.girar.rotation += dt * 2.4;
      o.y = -40 + Math.sin(this.t * 2 + i) * 1.5;
      const s = 1.25 + (this.pulso || 0) * 0.6;
      o.scale.set(s);
    });

    if (deitado) return;

    // Imergir (pág. 103): fundido ao chão — quase some, com um anel de poeira.
    if (this.ativas.imergir) {
      if (token.body && !token.body.destroyed) token.body.alpha = 0.28 + Math.sin(this.t * 2) * 0.05;
      this.frente.ellipse(0, pe, g * 0.5, g * 0.16).stroke({ width: 3, color: 0x78716c, alpha: 0.7 });
      this.frente.ellipse(0, pe, g * 0.34, g * 0.1).fill({ color: 0x44403c, alpha: 0.35 });
    }
    // Areia Suspensa (Hijutsus pág. 34): plataforma de areia embaixo dos pés.
    if (this.ativas.suspensa) {
      this.tras.ellipse(0, pe + 3, g * 0.55, g * 0.17).fill({ color: 0xc8a165, alpha: 0.85 }).stroke({ width: 2, color: 0x8a6a3a, alpha: 0.9 });
      for (let i = 0; i < 12; i += 1) {
        const ang = this.t * 1.5 + i * 0.52;
        this.frente.circle(Math.cos(ang) * g * 0.5, pe + 8 + Math.sin(ang) * g * 0.06 + (i % 3) * 3, 1.4).fill({ color: 0xb8925a, alpha: 0.8 });
      }
    }
    // Arma carregada de chakra: brilho e faíscas na mão.
    if (this.ativas.armaCor != null) {
      const mx = disc ? g * 0.32 : g * 0.28;
      const my = pe - altura * 0.42;
      const cor = this.ativas.armaCor;
      this.frente.circle(mx, my, 7 + Math.sin(this.t * 9) * 2).fill({ color: cor, alpha: 0.3 });
      for (let i = 0; i < (this.leve ? 3 : 6); i += 1) {
        const f = (this.t * 1.6 + i / 6) % 1;
        const ang = i * 1.7 + this.t;
        this.frente.circle(mx + Math.cos(ang) * 8 * f, my - f * 16 + Math.sin(ang) * 3, 1.8 * (1 - f)).fill({ color: cor, alpha: 0.9 * (1 - f) });
      }
      if (cor === 0xfde047) { // raiton: raiozinho
        const j = () => (Math.random() - 0.5) * 8;
        this.frente.moveTo(mx, my).lineTo(mx + 6 + j(), my - 6 + j()).lineTo(mx + 12 + j(), my - 4 + j()).stroke({ width: 1.5, color: 0xfffbeb, alpha: 0.9 });
      }
    }

    // Caudas da Bijuu: saem das costas e balançam.
    if (this.ativas.bijuu) this.desenharCaudas(this.ativas.bijuu, pe, altura, g);

    // Partículas.
    const corAreia = this.ativas.areia === 'ferro' ? [0x1f2024, 0x3f4148, 0x9aa1ad] : [0xb8925a, 0xd9b77e, 0xf2dfb4];
    for (const p of this.particulas) {
      if (p.tipo === 'faisca') {
        p.vida += dt * p.vel;
        if (p.vida > 1) { p.vida = 0; p.x = Math.random() - 0.5; }
        const cor = this.ativas.bijuu ? this.ativas.bijuu.cor : 0x4ade80;
        const x = p.x * g * 0.7 + Math.sin(this.t * 5 + p.x * 9) * 3;
        const y = pe - p.vida * altura * 1.05;
        this.frente.circle(x, y, 2.2 * (1 - p.vida)).fill({ color: cor, alpha: 0.8 * (1 - p.vida) });
        continue;
      }
      p.ang += dt * p.vel * (p.tipo === 'inseto' ? (Math.sin(this.t + p.fase) > 0 ? 1 : 0.6) : 1);
      const subida = p.tipo === 'areia' ? 0.5 + 0.5 * Math.sin(this.t * 0.9 + p.fase) : p.alt;
      const h = (p.tipo === 'areia' ? 0.08 + subida * 0.72 : p.alt) * altura;
      const rx = g * 0.62 * p.raio * (p.tipo === 'areia' ? 1 - subida * 0.25 : 1);
      const ry = g * 0.2 * p.raio;
      const jit = p.tipo === 'inseto' ? Math.sin(this.t * 23 + p.fase * 7) * 2.5 : 0;
      const x = Math.cos(p.ang) * rx + jit;
      const y = pe - h + Math.sin(p.ang) * ry + (p.tipo === 'inseto' ? Math.cos(this.t * 19 + p.fase) * 2 : 0);
      const frente = Math.sin(p.ang) > 0;
      const alvo = frente ? this.frente : this.tras;
      if (p.tipo === 'areia') {
        const cor = corAreia[Math.floor(p.fase) % 3];
        alvo.circle(x, y, p.tam).fill({ color: cor, alpha: frente ? 0.95 : 0.6 });
      } else {
        alvo.ellipse(x, y, p.tam * 1.6, p.tam).fill({ color: 0x0b0b0b, alpha: frente ? 0.95 : 0.65 });
        if (!this.leve) alvo.ellipse(x - 1, y - 1.3, p.tam * 1.1, p.tam * 0.5).fill({ color: 0xd4d4d8, alpha: 0.35 });
      }
    }
  }

  desenharCaudas({ cor, caudas, kurama }, pe, altura, g) {
    // Saem do quadril, abrem para os lados e se curvam para cima (como no anime).
    const baseY = pe - altura * 0.22;
    const comp = g * (kurama ? 1.6 : 1.3);
    const passos = this.leve ? 8 : 13;
    for (let i = 0; i < caudas; i += 1) {
      const d = caudas === 1 ? 0.35 : (i / (caudas - 1)) * 2 - 1; // −1 (esquerda) … 1 (direita)
      let ang = -Math.PI / 2 + d * 1.45;
      let x = 0;
      let y = baseY;
      for (let k = 0; k <= passos; k += 1) {
        const f = k / passos;
        const r = g * 0.15 * (1 - f * 0.72);
        this.tras.circle(x, y, r * 1.5).fill({ color: cor, alpha: 0.2 });
        this.tras.circle(x, y, r).fill({ color: cor, alpha: 0.78 });
        if (!this.leve) this.tras.circle(x - r * 0.3, y - r * 0.35, r * 0.45).fill({ color: 0xffffff, alpha: 0.22 });
        // Curva para cima (e para dentro) + balanço.
        const alvo = -Math.PI / 2 - d * 0.5;
        ang += (alvo - ang) * (0.05 + f * 0.17) + Math.sin(this.t * 2.4 + i * 1.7 + f * 4) * 0.09;
        x += Math.cos(ang) * (comp / passos);
        y += Math.sin(ang) * (comp / passos);
      }
    }
  }

  destroy() {
    if (this.contorno && !this.contorno.destroyed) this.contorno.destroy();
    [this.tras, this.frente, this.topo].forEach((c) => { if (!c.destroyed) c.destroy({ children: true }); });
  }
}
