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
 *   kujaku     · Kujaku Myoho (Hoshigakure): dragão oriental de chakra roxo enrolado no corpo
 *                no combate (pedido do Gabriel; no anime o chakra da estrela vira um dragão); com Criar Arma, foice de chakra roxo na mão direita
 *                (o braço vai corroendo: faíscas e rachaduras roxas).
 *                A mão vem de attributes.figure.mao = { x, y } (0–1 na imagem).
 */

const ROXO = 0xa855f7;
const ROXO_CLARO = 0xe9d5ff;
const ROXO_ESCURO = 0x6b21a8;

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
  const temKujaku = (character?.attributes?.powers_list || []).some((p) => p?.id === 'kujaku_myoho');
  if (armaModo && temKujaku && /criar arma/i.test(armaModo.name || '')) lista.foice = true; // foice de chakra roxo
  else if (armaModo) lista.armaCor = corDoPoder(armaModo.name);
  // O dono pode desligar a animação do dragão no combate (ficha → quadro do Kujaku). Vale para todos.
  if (temKujaku && !character?.attributes?.kujaku_animacao_off) lista.kujaku = true;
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
    const mao = character?.attributes?.figure?.mao;
    this.mao = mao && Number.isFinite(Number(mao.x)) ? { x: Number(mao.x), y: Number(mao.y) } : { x: 0.25, y: 0.55 };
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

  /** Kujaku Myoho aceso: no combate (o Mestre pôs na iniciativa) ou com a foice. */
  kujakuAceso() {
    if (!this.ativas.kujaku) return false;
    if (this.ativas.foice) return true;
    // Clone usa o combate do dono (senão só o original acendia e entregava quem é quem).
    const cid = this.token.data.character_id || this.token.data.sprite?.clone?.dono;
    return Boolean(cid && this.token.engine?.emCombate?.has(cid));
  }

  vazio() {
    const k = Object.keys(this.ativas).filter((x) => x !== 'kujaku');
    return !k.length && !this.kujakuAceso();
  }

  corContorno() {
    const a = this.ativas;
    if (a.bijuu) return a.bijuu.cor;
    if (this.kujakuAceso()) return ROXO;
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
    // Entrou/saiu do combate: o Kujaku acende ou apaga (contorno roxo + leque abrindo).
    const aceso = this.kujakuAceso();
    if (aceso !== this.acesoAntes) {
      this.acesoAntes = aceso;
      this.montarContorno();
      if (aceso) { this.pulso = 1; this.leque = 0; }
    }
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

    // Kujaku Myoho: leque de penas atrás (abre devagar) e a foice na mão.
    if (aceso) {
      this.leque = Math.min(1, (this.leque ?? 1) + dt * 1.2);
      this.desenharDragao(pe, altura, g);
    }
    if (this.ativas.foice) this.desenharFoice(pe, altura, g, disc);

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

  /**
   * Dragão oriental de chakra roxo enrolado no corpo: o corpo sobe em espiral do chão
   * até acima da cabeça (passa na frente e atrás do boneco) e a cabeça olha para fora.
   * Ao entrar no combate ele "nasce" do chão e cresce até o tamanho todo.
   */
  desenharDragao(pe, altura, g) {
    const cresce = 1 - (1 - this.leque) ** 3;
    const passos = this.leve ? 30 : 56;
    const rx = g * 0.74;
    const ry = g * 0.22;
    const topo = altura * 0.98;
    const giro = this.t * 0.8;
    const pontos = [];
    for (let k = 0; k <= passos; k += 1) {
      const sPos = k / passos;                // 0 = cabeça, 1 = cauda
      const sReal = 1 - (1 - sPos) * cresce;   // enquanto nasce, só a parte de baixo aparece
      const ang = giro + sReal * Math.PI * 2.3;
      const h = (1 - sReal) * topo + Math.sin(this.t * 2 + sReal * 6) * g * 0.04;
      pontos.push({
        x: Math.cos(ang) * rx * (0.8 + 0.2 * sReal),
        y: pe - h * 0.95 - g * 0.04 + Math.sin(ang) * ry,
        frente: Math.sin(ang) > 0,
        r: g * (0.025 + 0.05 * Math.sin(Math.min(1, sPos * 1.1 + 0.1) * Math.PI) * (1 - sPos * 0.4)),
      });
    }
    // Corpo contínuo (da cauda para a cabeça): meio transparente na frente para não tapar o ninja.
    for (let k = pontos.length - 1; k > 0; k -= 1) {
      const p = pontos[k];
      const q = pontos[k - 1];
      const frente = p.frente && q.frente;
      const alvo = frente ? this.frente : this.tras;
      const a = frente ? 0.5 : 0.75;
      alvo.moveTo(p.x, p.y).lineTo(q.x, q.y).stroke({ width: p.r * 4.2, color: ROXO, alpha: 0.1 * a, cap: 'round' });
      alvo.moveTo(p.x, p.y).lineTo(q.x, q.y).stroke({ width: p.r * 2, color: ROXO, alpha: 0.75 * a, cap: 'round' });
      if (!this.leve) alvo.moveTo(p.x, p.y - p.r * 0.45).lineTo(q.x, q.y - q.r * 0.45).stroke({ width: p.r * 0.55, color: ROXO_CLARO, alpha: 0.6 * a, cap: 'round' });
      if (k % 6 === 0 && k > 4 && k < passos - 4) { // crina em espinhos
        alvo.moveTo(p.x - p.r * 0.6, p.y - p.r * 0.9).lineTo(p.x, p.y - p.r * 2.4).lineTo(p.x + p.r * 0.6, p.y - p.r * 0.9)
          .fill({ color: ROXO_CLARO, alpha: 0.55 * a });
      }
    }
    if (cresce < 0.35) return; // a cabeça só aparece quando ele já subiu
    // Cabeça: no topo, virada para fora, com chifres, olho e bigodes balançando.
    const c0 = pontos[0];
    const c1 = pontos[2];
    const dx = c0.x - c1.x;
    const dir = dx >= 0 ? 1 : -1;
    const hx = c0.x;
    const hy = c0.y;
    const R = g * 0.13;
    const alvo = this.frente; // a cabeça sempre por cima, para aparecer
    const al = (c0.frente ? 1 : 0.7) * Math.min(1, (cresce - 0.35) / 0.4);
    alvo.ellipse(hx + dir * R * 0.3, hy, R * 1.25, R * 0.85).fill({ color: ROXO, alpha: 0.85 * al });           // crânio
    alvo.ellipse(hx + dir * R * 1.35, hy + R * 0.15, R * 0.8, R * 0.48).fill({ color: ROXO, alpha: 0.85 * al }); // focinho
    alvo.moveTo(hx + dir * R * 0.9, hy + R * 0.42).lineTo(hx + dir * R * 2.05, hy + R * 0.32)                     // boca
      .stroke({ width: 1.4, color: ROXO_ESCURO, alpha: 0.9 * al });
    alvo.moveTo(hx - dir * R * 0.1, hy - R * 0.55).quadraticCurveTo(hx - dir * R * 0.9, hy - R * 1.6, hx - dir * R * 1.6, hy - R * 1.9) // chifres
      .stroke({ width: 2.4, color: ROXO_CLARO, alpha: 0.9 * al });
    alvo.moveTo(hx + dir * R * 0.3, hy - R * 0.6).quadraticCurveTo(hx - dir * R * 0.2, hy - R * 1.7, hx - dir * R * 0.9, hy - R * 2.2)
      .stroke({ width: 2, color: ROXO_CLARO, alpha: 0.8 * al });
    alvo.ellipse(hx + dir * R * 0.55, hy - R * 0.2, R * 0.26, R * 0.16).fill({ color: 0xffffff, alpha: 0.95 * al }); // olho
    alvo.circle(hx + dir * R * 0.6, hy - R * 0.2, R * 0.09).fill({ color: ROXO_ESCURO, alpha: al });
    for (let i = 0; i < 2; i += 1) { // bigodes de dragão
      const onda = Math.sin(this.t * 3 + i * 1.3) * R * 0.5;
      const bx = hx + dir * R * 1.8;
      const by = hy + R * (0.1 + i * 0.35);
      alvo.moveTo(bx, by).quadraticCurveTo(bx + dir * R * 1.2, by + onda, bx + dir * R * 2.4, by - R * 0.4 + onda * 1.6)
        .stroke({ width: 1.3, color: ROXO_CLARO, alpha: 0.75 * al });
    }
    // Brilho roxo em volta do corpo.
    this.tras.ellipse(0, pe - altura * 0.45, g * 0.42, altura * 0.55).fill({ color: ROXO, alpha: 0.07 + 0.03 * Math.sin(this.t * 2.2) });
  }

  /** Ponto da mão direita no espaço do token (segue o lado para onde ele olha e o andar). */
  pontoDaMao(pe, altura, g, disc) {
    const token = this.token;
    const body = token.body;
    const vis = token.visual;
    if (disc || !vis || vis.destroyed || !body) return { x: g * 0.32, y: pe - altura * 0.42, lado: 1 };
    const lx = (this.mao.x - 0.5) * vis.width;
    const ly = vis.y - (1 - this.mao.y) * vis.height;
    const sx = body.scale.x || 1;
    return { x: body.x + lx * sx, y: body.y + ly * (body.scale.y || 1), lado: Math.sign(sx) || 1 };
  }

  /** Foice de chakra roxo (Criar Arma do Kujaku Myoho) com o braço corroendo. */
  desenharFoice(pe, altura, g, disc) {
    const { x: hx, y: hy, lado } = this.pontoDaMao(pe, altura, g, disc);
    const esc = disc ? g * 0.9 : altura;
    const balanco = Math.sin(this.t * 1.6) * 0.04;
    // Cabo: atravessa o punho, quase em pé, inclinado para fora.
    const ang = -Math.PI / 2 - lado * (0.32 + balanco);
    const cx = Math.cos(ang);
    const cy = Math.sin(ang);
    const topoX = hx + cx * esc * 0.55;
    const topoY = hy + cy * esc * 0.55;
    const baseX = hx - cx * esc * 0.28;
    const baseY = hy - cy * esc * 0.28;
    const brilho = 0.75 + Math.sin(this.t * 6) * 0.15;
    this.frente.moveTo(baseX, baseY).lineTo(topoX, topoY).stroke({ width: 7, color: ROXO, alpha: 0.25 });
    this.frente.moveTo(baseX, baseY).lineTo(topoX, topoY).stroke({ width: 2.6, color: ROXO_CLARO, alpha: 0.9 });
    // Lâmina: meia-lua saindo do topo para trás (lado contrário ao que ele olha).
    const tras = -lado;
    const comp = esc * 0.42;
    const pontaX = topoX + tras * comp * 0.95;
    const pontaY = topoY + esc * 0.12;
    const c1x = topoX + tras * comp * 0.55;
    const c1y = topoY - esc * 0.17;
    const c2x = topoX + tras * comp * 0.5;
    const c2y = topoY - esc * 0.04;
    this.frente.moveTo(topoX, topoY - esc * 0.02)
      .quadraticCurveTo(c1x, c1y, pontaX, pontaY)
      .quadraticCurveTo(c2x, c2y, topoX, topoY + esc * 0.05).closePath()
      .fill({ color: ROXO, alpha: 0.35 * brilho + 0.2 });
    this.frente.moveTo(topoX, topoY - esc * 0.02).quadraticCurveTo(c1x, c1y, pontaX, pontaY)
      .stroke({ width: 2, color: ROXO_CLARO, alpha: 0.95 });
    this.frente.circle(topoX, topoY, 3.2).fill({ color: ROXO_CLARO, alpha: 0.9 });
    // Chakra pingando do fio da lâmina.
    const gotas = this.leve ? 3 : 6;
    for (let i = 0; i < gotas; i += 1) {
      const f = (this.t * 0.7 + i / gotas) % 1;
      const u = 0.35 + (i / gotas) * 0.6; // ponto ao longo do fio
      const bx = (1 - u) * (1 - u) * topoX + 2 * (1 - u) * u * c2x + u * u * pontaX;
      const by = (1 - u) * (1 - u) * (topoY + esc * 0.05) + 2 * (1 - u) * u * c2y + u * u * pontaY;
      this.frente.circle(bx, by + f * esc * 0.3, 2.2 * (1 - f * 0.6)).fill({ color: ROXO, alpha: 0.85 * (1 - f) });
    }
    // Braço corroendo: faíscas roxas subindo da mão e rachaduras que piscam.
    const faiscas = this.leve ? 4 : 9;
    for (let i = 0; i < faiscas; i += 1) {
      const f = (this.t * 1.1 + i / faiscas) % 1;
      const x = hx + Math.sin(this.t * 4 + i * 2.1) * 4 - lado * f * 3;
      const y = hy - f * esc * 0.24;
      this.frente.circle(x, y, 2 * (1 - f)).fill({ color: i % 3 ? ROXO : ROXO_CLARO, alpha: 0.9 * (1 - f) });
    }
    if (!disc) {
      for (let i = 0; i < 3; i += 1) {
        const a = 0.35 + 0.35 * Math.sin(this.t * (5 + i * 1.7) + i);
        if (a < 0.25) continue;
        const y0 = hy - esc * (0.03 + i * 0.05);
        this.frente.moveTo(hx - 3, y0).lineTo(hx + 1, y0 - 5).lineTo(hx - 1, y0 - 9).lineTo(hx + 3, y0 - 13)
          .stroke({ width: 1.3, color: ROXO, alpha: a });
      }
      this.frente.circle(hx, hy, 7 + Math.sin(this.t * 9) * 2).fill({ color: ROXO, alpha: 0.3 });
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
