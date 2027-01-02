import * as PIXI from 'pixi.js';
import { cellKey } from '../sistemas/shinobi/services/Movement';

// Mesmo valor de HUD_Z do Engine.js: a névoa fica por cima de personagens, cenário,
// clima e luz, mas abaixo dos nomes/barras (que a gente esconde quando estão na névoa).
const HUD_Z = 1e9;
const PX_PER_CELL = 2;      // 2 pixels por bloco: a borda fica suave sem pesar
const VISION_EVERY_MS = 250;

/** Chave do mapa em scene_env.fog_maps (sem mapa definido = '_'). */
export const fogKey = (mapId) => mapId || '_';

/**
 * Névoa de guerra (rooms.scene_env.fog_maps[mapa] = { on, auto, vision, cells }).
 *
 *  - cells: blocos já descobertos ("col,row"). O resto fica coberto.
 *  - auto: os personagens dos jogadores descobrem o que está a `vision` blocos deles.
 *  - Jogador: a névoa é preta e esconde tokens, nomes e barras.
 *  - Mestre: a névoa é translúcida (ele vê tudo e sabe o que está coberto).
 *
 * Desenho: uma imagem minúscula (2 px por bloco) esticada no mapa. O filtro linear
 * da placa de vídeo deixa a borda suave de graça, e só redesenha quando muda.
 */
export class Fog {
  constructor(engine) {
    this.engine = engine;
    this.maps = {};           // scene_env.fog_maps
    this.cells = new Set();   // blocos descobertos do mapa em uso
    this.pending = false;     // o Mestre tem mudança ainda não salva
    this.version = 0;         // muda a cada alteração (a zona de perigo usa)
    this.bounds = { width: 3000, height: 3000 };
    this.editing = false;
    this.mode = 'reveal';     // 'reveal' | 'hide'
    this.brush = 1;           // 1, 3 ou 5 blocos
    this.painting = false;
    this.elapsed = 0;
    this.lastCells = {};      // último bloco de cada personagem (só recalcula se mudou)
    this.onChange = null;     // (key, cells[]) => void — o Room salva (só o Mestre)

    this.canvas = document.createElement('canvas');
    this.canvas.width = 2;
    this.canvas.height = 2;
    this.ctx = this.canvas.getContext('2d');
    this.texture = PIXI.Texture.from(this.canvas);
    this.texture.source.scaleMode = 'linear';

    this.sprite = new PIXI.Sprite(this.texture);
    this.sprite.zIndex = HUD_Z - 3;
    this.sprite.eventMode = 'none';
    this.sprite.visible = false;
    engine.viewport.addChild(this.sprite);

    // Fumaça: duas camadas de nuvem se mexendo devagar, só onde está coberto.
    // A máscara é uma cópia da névoa em branco (a máscara do Pixi lê o branco).
    this.maskCanvas = document.createElement('canvas');
    this.maskCanvas.width = 2;
    this.maskCanvas.height = 2;
    this.maskCtx = this.maskCanvas.getContext('2d');
    this.maskTexture = PIXI.Texture.from(this.maskCanvas);
    this.maskTexture.source.scaleMode = 'linear';
    this.maskSprite = new PIXI.Sprite(this.maskTexture);
    this.maskSprite.eventMode = 'none';
    this.smoke = new PIXI.Container();
    this.smoke.zIndex = HUD_Z - 2.9;
    this.smoke.eventMode = 'none';
    this.smoke.visible = false;
    const nuvem = texturaDeNuvem();
    this.smokeA = new PIXI.TilingSprite({ texture: nuvem, width: 10, height: 10 });
    this.smokeB = new PIXI.TilingSprite({ texture: nuvem, width: 10, height: 10 });
    this.smokeA.tileScale.set(3.2);
    this.smokeB.tileScale.set(2.1);
    this.smokeB.alpha = 0.7;
    this.smoke.addChild(this.smokeA, this.smokeB, this.maskSprite);
    this.smoke.mask = this.maskSprite;
    // 26/11: a fumaça animada com máscara derrubou o FPS em mapa grande. Fica desligada (não entra na tela).
    this.fumacaLigada = false;
    if (this.fumacaLigada) engine.viewport.addChild(this.smoke);

    // Limpar por quarteirão (pedaço do mapa): um clique revela/cobre o pedaço inteiro.
    this.porQuarteirao = false;
  }

  get g() {
    return this.engine.gridSize;
  }

  get key() {
    return fogKey(this.engine.activeMapId);
  }

  get config() {
    return this.maps[this.key] || {};
  }

  /** Névoa ligada no mapa em uso? */
  get active() {
    return Boolean(this.config.on);
  }

  // ---------------- Dados ----------------

  setMaps(maps) {
    const wasActive = this.active;
    this.maps = maps && typeof maps === 'object' ? maps : {};
    // Jogador: soma de novo o que o próprio personagem enxerga agora (sem piscar).
    // Mestre: respeita o que ele cobriu com o pincel; só recalcula quando a névoa liga.
    this.load(!this.engine.isGM || (!wasActive && this.active));
  }

  /** Lê os blocos do mapa em uso (ao trocar de mapa ou ao chegar dado novo). */
  load(force = true) {
    if (this.pending || this.painting) return; // mudança do Mestre ainda não salva: não sobrescreve
    this.cells = new Set(Array.isArray(this.config.cells) ? this.config.cells : []);
    if (force) {
      this.lastCells = {};
      this.revealAroundPlayers(true);
    }
    this.draw();
  }

  setBounds(width, height) {
    this.bounds = { width: Math.max(1, width), height: Math.max(1, height) };
    this.draw();
  }

  get cols() {
    return Math.ceil(this.bounds.width / this.g);
  }

  get rows() {
    return Math.ceil(this.bounds.height / this.g);
  }

  /** Todos os blocos do mapa (para "Revelar tudo"). */
  allCells() {
    const list = [];
    for (let row = 0; row < this.rows; row += 1) for (let col = 0; col < this.cols; col += 1) list.push(`${col},${row}`);
    return list;
  }

  isRevealedAt(x, y) {
    if (!this.active) return true;
    return this.cells.has(cellKey({ col: Math.floor(x / this.g), row: Math.floor(y / this.g) }));
  }

  /** O jogador não deve ver este token (está na névoa)? O Mestre sempre vê. */
  hidesToken(token) {
    if (!this.active || this.engine.isGM) return false;
    return !this.isRevealedAt(token.container.x, token.container.y);
  }

  // ---------------- Visão dos personagens ----------------

  tick(deltaMS) {
    if (!this.active) return;
    // Fumaça andando devagar (parada no modo leve).
    if (this.fumacaLigada && this.smoke.visible && !this.engine.lowPower) {
      this.smokeA.tilePosition.x += deltaMS * 0.012;
      this.smokeA.tilePosition.y += deltaMS * 0.004;
      this.smokeB.tilePosition.x -= deltaMS * 0.008;
      this.smokeB.tilePosition.y += deltaMS * 0.006;
    }
    this.elapsed += deltaMS;
    if (this.elapsed < VISION_EVERY_MS) return;
    this.elapsed = 0;
    this.revealAroundPlayers();
    this.applyTokenVisibility();
  }

  /**
   * Blocos que tapam a visão: itens de cenário altos (árvore, casa, muro, pedra grande)
   * que bloqueiam passagem. Fogueira, lanterna e itens baixos não tapam.
   */
  sightBlockers() {
    const set = new Set(this.engine.cena?.altos || []);
    Object.values(this.engine.tokens).forEach((token) => {
      if (token.mode !== 'prop') return;
      const sprite = token.sprite || {};
      if (sprite.blocks === false || sprite.builtin) return;
      if (Number(sprite.heightCells || 2) < 1.5) return;
      set.add(`${Math.floor(token.container.x / this.g)},${Math.floor(token.container.y / this.g)}`);
    });
    return set;
  }

  /** Linha reta (Bresenham) do personagem até o bloco: algo alto no meio tapa a visão. */
  canSee(c0, r0, c1, r1, blockers) {
    if (!blockers.size) return true;
    let x = c0;
    let y = r0;
    const dx = Math.abs(c1 - c0);
    const dy = -Math.abs(r1 - r0);
    const sx = c0 < c1 ? 1 : -1;
    const sy = r0 < r1 ? 1 : -1;
    let err = dx + dy;
    while (!(x === c1 && y === r1)) {
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x += sx; }
      if (e2 <= dx) { err += dx; y += sy; }
      if (x === c1 && y === r1) break; // o próprio bloco do alvo aparece (você vê a árvore)
      if (blockers.has(`${x},${y}`)) return false;
    }
    return true;
  }

  /** Descobre os blocos em volta dos personagens dos jogadores (círculo de `vision` blocos). */
  revealAroundPlayers(force = false) {
    if (!this.active || this.config.auto === false || this.painting) return;
    const radius = Math.max(1, Number(this.config.vision) || 6);
    const blockers = this.config.walls === false ? new Set() : this.sightBlockers();
    let added = 0;

    Object.values(this.engine.tokens).forEach((token) => {
      if (!this.engine.isVisionToken?.(token.data)) return;
      // Enquanto o boneco está sendo arrastado (dedo ou mouse), não descobre nada:
      // só conta depois de soltar, quando ele anda de verdade até o destino.
      if (token.isDragging) return;
      const col = Math.floor(token.container.x / this.g);
      const row = Math.floor(token.container.y / this.g);
      const here = `${col},${row}`;
      if (!force && this.lastCells[token.data.id] === here) return;
      this.lastCells[token.data.id] = here;

      for (let dr = -radius; dr <= radius; dr += 1) {
        for (let dc = -radius; dc <= radius; dc += 1) {
          if (dc * dc + dr * dr > radius * radius + radius) continue; // círculo
          const key = `${col + dc},${row + dr}`;
          if (this.cells.has(key)) continue;
          if (!this.canSee(col, row, col + dc, row + dr, blockers)) continue;
          this.cells.add(key);
          added += 1;
        }
      }
    });

    if (!added) return;
    this.draw();
    // Só o Mestre grava (evita várias pessoas salvando ao mesmo tempo).
    if (this.engine.isGM) this.scheduleSave();
  }

  scheduleSave() {
    this.pending = true;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.pending = false;
      this.onChange?.(this.key, [...this.cells]);
    }, 1200);
  }

  /** Esconde nomes e barras de quem está na névoa (o corpo já fica coberto pela névoa). */
  applyTokenVisibility() {
    Object.values(this.engine.tokens).forEach((token) => {
      if (token.hud) token.hud.renderable = !this.hidesToken(token);
    });
  }

  // ---------------- Pincel do Mestre ----------------

  setEditing({ editing = false, mode = 'reveal', brush = 1, quarteirao = false } = {}) {
    this.editing = Boolean(editing);
    this.porQuarteirao = Boolean(quarteirao);
    this.mode = mode === 'hide' ? 'hide' : 'reveal';
    this.brush = [1, 3, 5].includes(Number(brush)) ? Number(brush) : 1;
    if (!this.editing) this.painting = false;
    this.draw();
  }

  begin(x, y) {
    if (this.porQuarteirao) {
      this.pintarQuarteirao(x, y);
      return;
    }
    this.painting = true;
    this.paint(x, y);
  }

  /** Quarteirão = pedaço do mapa em pedaços; em mapa de imagem única, um quadrado de 10×10 blocos. */
  quarteiraoEm(x, y) {
    const tiled = this.engine.tiledMap;
    if (tiled && tiled.step) {
      const passo = tiled.step * tiled.scale;
      const col = Math.max(0, Math.min(tiled.cols - 1, Math.floor(x / passo)));
      const row = Math.max(0, Math.min(tiled.rows - 1, Math.floor(y / passo)));
      return tiled.tileRect(col, row);
    }
    const lado = this.g * 10;
    return { x: Math.floor(x / lado) * lado, y: Math.floor(y / lado) * lado, width: lado, height: lado };
  }

  pintarQuarteirao(x, y) {
    const r = this.quarteiraoEm(x, y);
    const c0 = Math.floor(r.x / this.g);
    const r0 = Math.floor(r.y / this.g);
    const c1 = Math.ceil((r.x + r.width) / this.g) - 1;
    const r1 = Math.ceil((r.y + r.height) / this.g) - 1;
    for (let row = r0; row <= r1; row += 1) {
      for (let col = c0; col <= c1; col += 1) {
        const key = `${col},${row}`;
        if (this.mode === 'reveal') this.cells.add(key); else this.cells.delete(key);
      }
    }
    this.draw();
    this.pending = false;
    clearTimeout(this.saveTimer);
    this.onChange?.(this.key, [...this.cells]);
  }

  paint(x, y) {
    if (!this.painting) return;
    const col = Math.floor(x / this.g);
    const row = Math.floor(y / this.g);
    const half = Math.floor(this.brush / 2);
    let changed = false;
    for (let dr = -half; dr <= half; dr += 1) {
      for (let dc = -half; dc <= half; dc += 1) {
        const key = `${col + dc},${row + dr}`;
        if (this.mode === 'reveal' && !this.cells.has(key)) { this.cells.add(key); changed = true; }
        if (this.mode === 'hide' && this.cells.has(key)) { this.cells.delete(key); changed = true; }
      }
    }
    if (changed) this.draw();
  }

  end() {
    if (!this.painting) return;
    this.painting = false;
    this.pending = false;
    clearTimeout(this.saveTimer);
    this.onChange?.(this.key, [...this.cells]);
  }

  get isPainting() {
    return this.painting;
  }

  // ---------------- Desenho ----------------

  draw() {
    this.version += 1;
    if (!this.active) {
      this.sprite.visible = false;
      this.smoke.visible = false;
      this.applyTokenVisibility();
      return;
    }

    const cols = this.cols;
    const rows = this.rows;
    const w = cols * PX_PER_CELL;
    const h = rows * PX_PER_CELL;
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.texture.source.resize(w, h);
      this.maskCanvas.width = w;
      this.maskCanvas.height = h;
      this.maskTexture.source.resize(w, h);
    }

    const ctx = this.ctx;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#14171d'; // cinza-fumaça escuro (cobre tudo para o jogador)
    ctx.fillRect(0, 0, w, h);
    const mctx = this.fumacaLigada ? this.maskCtx : null; // máscara só serve para a fumaça animada (desligada)
    if (mctx) {
      mctx.clearRect(0, 0, w, h);
      mctx.fillStyle = '#ffffff';
      mctx.fillRect(0, 0, w, h);
    }
    this.cells.forEach((key) => {
      const [col, row] = key.split(',').map(Number);
      if (col < 0 || row < 0 || col >= cols || row >= rows) return;
      ctx.clearRect(col * PX_PER_CELL, row * PX_PER_CELL, PX_PER_CELL, PX_PER_CELL);
      mctx?.clearRect(col * PX_PER_CELL, row * PX_PER_CELL, PX_PER_CELL, PX_PER_CELL);
    });
    // Fumaça parada (leve): nuvens claras desenhadas por cima, só onde está coberto.
    // As nuvens ficam guardadas numa imagem do mesmo tamanho; só refaz quando o mapa muda de tamanho.
    ctx.globalCompositeOperation = 'source-atop';
    ctx.drawImage(this.nuvensDoTamanho(w, h), 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    this.texture.source.update();
    if (this.fumacaLigada) this.maskTexture.source.update();

    // Mestre: vê através (mais forte enquanto pinta, para enxergar o que está coberto).
    this.sprite.alpha = this.engine.isGM ? (this.editing ? 0.6 : 0.45) : 1;
    this.sprite.position.set(0, 0);
    this.sprite.width = cols * this.g;
    this.sprite.height = rows * this.g;
    this.sprite.visible = true;

    const W = cols * this.g;
    const H = rows * this.g;
    this.maskSprite.width = W;
    this.maskSprite.height = H;
    this.smokeA.width = W; this.smokeA.height = H;
    this.smokeB.width = W; this.smokeB.height = H;
    this.smoke.alpha = this.engine.isGM ? (this.editing ? 0.35 : 0.3) : 0.9;
    this.smoke.visible = this.fumacaLigada;
    this.applyTokenVisibility();
  }

  /** Nuvens suaves e sempre iguais (sorteio fixo) do tamanho da névoa. */
  nuvensDoTamanho(w, h) {
    if (this.nuvens && this.nuvens.width === w && this.nuvens.height === h) return this.nuvens;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    let seed = 11;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const total = Math.min(2500, Math.max(40, Math.round((w * h) / 90)));
    for (let i = 0; i < total; i += 1) {
      const x = rnd() * w;
      const y = rnd() * h;
      const r = (2 + rnd() * 6) * PX_PER_CELL;
      const a = 0.08 + rnd() * 0.2;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(190, 196, 206, ${a})`);
      g.addColorStop(1, 'rgba(190, 196, 206, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    this.nuvens = c;
    return c;
  }

  destroy() {
    clearTimeout(this.saveTimer);
    this.sprite.destroy();
    this.texture.destroy(true);
    this.smoke.destroy({ children: true });
    this.maskTexture.destroy(true);
  }
}

/** Textura de nuvem que se repete sem emenda (bolhas suaves desenhadas uma vez). */
let nuvemPronta = null;
function texturaDeNuvem() {
  if (nuvemPronta) return nuvemPronta;
  const N = 256;
  const c = document.createElement('canvas');
  c.width = N;
  c.height = N;
  const ctx = c.getContext('2d');
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 70; i += 1) {
    const x = rnd() * N;
    const y = rnd() * N;
    const r = 20 + rnd() * 60;
    const a = 0.05 + rnd() * 0.12;
    // Desenha também do outro lado das bordas: a textura emenda com ela mesma.
    for (const ox of [-N, 0, N]) {
      for (const oy of [-N, 0, N]) {
        const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        g.addColorStop(0, `rgba(210, 214, 222, ${a})`);
        g.addColorStop(1, 'rgba(210, 214, 222, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
    }
  }
  nuvemPronta = PIXI.Texture.from(c);
  nuvemPronta.source.addressMode = 'repeat';
  return nuvemPronta;
}
