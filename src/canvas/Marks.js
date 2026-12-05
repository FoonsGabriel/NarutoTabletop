import * as PIXI from 'pixi.js';
import { METROS_POR_BLOCO } from '../sistemas/shinobi/data/Armas';

// Acima de tudo no mapa (inclusive da névoa), abaixo dos menus da página.
const HUD_Z = 1e9;
const PING_MS = 2600;
const ARROW_MS = 4500;
const RULER_MS = 7000;

/**
 * Marcadores no mapa: ping (toque) e seta (arrastar), para o Mestre e os jogadores
 * mostrarem "aqui" / "vou por ali". Somem sozinhos.
 *
 * Leve: só desenha enquanto existe marcador na tela; sem marcador, não faz nada.
 * Quem marca avisa os outros pelo canal `marks_<sala>` (ligado no Room.jsx).
 */
const RULER_STYLE = {
  fontFamily: "'M PLUS Rounded 1c', Arial", fontSize: 16, fontWeight: '800', fill: 0xffffff,
  stroke: { color: 0x000000, width: 4 }, align: 'center',
};

export class Marks {
  constructor(engine) {
    this.engine = engine;
    this.layer = new PIXI.Container();
    this.layer.zIndex = HUD_Z + 1;
    this.layer.eventMode = 'none';
    engine.viewport.addChild(this.layer);
    this.items = [];
    this.mode = false;     // ferramenta ligada (📍 Marcar ou 📏 Régua)
    this.tipo = 'marcar';  // 'marcar': tocar = ping, arrastar = seta · 'regua': arrastar = medir
    this.drawing = null;   // seta sendo desenhada
    this.preview = new PIXI.Graphics();
    this.layer.addChild(this.preview);
    this.onMark = null;    // (mark) => void — o Room envia para os outros
    this.color = 0xff8a2b;
    this.name = '';
  }

  setMode(on, tipo = 'marcar') {
    this.mode = Boolean(on);
    this.tipo = tipo;
    this.drawing = null;
    this.preview.clear();
    if (this.previewText) this.previewText.visible = false;
    if (this.engine.app?.canvas) this.engine.app.canvas.style.cursor = this.mode ? 'crosshair' : '';
  }

  // ---------------- Toque do usuário ----------------

  begin(x, y) {
    this.drawing = { x, y, x2: x, y2: y };
  }

  move(x, y) {
    if (!this.drawing) return;
    this.drawing.x2 = x;
    this.drawing.y2 = y;
    this.preview.clear();
    if (this.tipo === 'regua') this.drawRuler(this.preview, this.drawing, this.color, 1);
    else if (this.tipo === 'limpar') this.drawLimpar(this.preview, this.drawing);
    else if (this.tipo === 'selecionar') this.drawSelecionar(this.preview, this.drawing);
    else this.drawArrow(this.preview, this.drawing, this.color, 0.6);
  }

  /** 🧹 Limpar (Mestre): retângulo vermelho; o que for item de cenário dentro dele some. */
  drawLimpar(g, d) {
    const x = Math.min(d.x, d.x2);
    const y = Math.min(d.y, d.y2);
    const w = Math.abs(d.x2 - d.x);
    const h = Math.abs(d.y2 - d.y);
    g.rect(x, y, w, h).fill({ color: 0xdc2626, alpha: 0.15 }).stroke({ width: 3, color: 0xef4444, alpha: 0.95 });
    const n = this.onContarLimpar?.({ x1: x, y1: y, x2: x + w, y2: y + h }) ?? 0;
    if (!this.previewText) {
      this.previewText = new PIXI.Text({ text: '', style: RULER_STYLE });
      this.previewText.anchor.set(0.5, 1.15);
      this.layer.addChild(this.previewText);
    }
    this.previewText.text = `🧹 ${n} ${n === 1 ? 'item' : 'itens'}`;
    this.previewText.position.set(x + w / 2, y);
    this.previewText.visible = true;
  }

  /** 🔲 Grupo: retângulo azul; quem estiver dentro (e você puder mover) entra na seleção. */
  drawSelecionar(g, d) {
    const x = Math.min(d.x, d.x2);
    const y = Math.min(d.y, d.y2);
    const w = Math.abs(d.x2 - d.x);
    const h = Math.abs(d.y2 - d.y);
    g.rect(x, y, w, h).fill({ color: 0x0ea5e9, alpha: 0.12 }).stroke({ width: 3, color: 0x38bdf8, alpha: 0.95 });
    const n = this.engine.selecao?.contar({ x1: x, y1: y, x2: x + w, y2: y + h }) ?? 0;
    if (!this.previewText) {
      this.previewText = new PIXI.Text({ text: '', style: RULER_STYLE });
      this.previewText.anchor.set(0.5, 1.15);
      this.layer.addChild(this.previewText);
    }
    this.previewText.text = `🔲 ${n} ${n === 1 ? 'personagem' : 'personagens'}`;
    this.previewText.position.set(x + w / 2, y);
    this.previewText.visible = true;
  }

  end() {
    if (!this.drawing) return;
    const d = this.drawing;
    this.drawing = null;
    this.preview.clear();
    if (this.previewText) this.previewText.visible = false;
    const long = Math.hypot(d.x2 - d.x, d.y2 - d.y) > this.engine.gridSize * 0.6;
    if (this.tipo === 'selecionar') {
      if (long) this.engine.selecao?.definir({ x1: Math.min(d.x, d.x2), y1: Math.min(d.y, d.y2), x2: Math.max(d.x, d.x2), y2: Math.max(d.y, d.y2) });
      return;
    }
    if (this.tipo === 'limpar') {
      if (long) this.onLimpar?.({ x1: Math.min(d.x, d.x2), y1: Math.min(d.y, d.y2), x2: Math.max(d.x, d.x2), y2: Math.max(d.y, d.y2) });
      return;
    }
    if (this.tipo === 'regua') {
      if (!long) return; // toque sem arrastar: não mede nada
      const mark = { type: 'ruler', x: d.x, y: d.y, x2: d.x2, y2: d.y2, color: this.color, name: this.name };
      this.add(mark);
      this.onMark?.(mark);
      return;
    }
    const mark = long
      ? { type: 'arrow', x: d.x, y: d.y, x2: d.x2, y2: d.y2, color: this.color, name: this.name }
      : { type: 'ping', x: d.x, y: d.y, color: this.color, name: this.name };
    this.add(mark);
    this.onMark?.(mark);
  }

  get isDrawing() {
    return Boolean(this.drawing);
  }

  // ---------------- Marcadores na tela ----------------

  add(mark) {
    const g = new PIXI.Graphics();
    this.layer.addChild(g);
    let label = null;
    if (mark.name && mark.type !== 'ruler') {
      label = new PIXI.Text({
        text: mark.name,
        style: { fontFamily: "'M PLUS Rounded 1c', Arial", fontSize: 13, fontWeight: '800', fill: 0xffffff, stroke: { color: 0x000000, width: 3 } },
      });
      label.anchor.set(0.5, 1);
      const at = mark.type === 'arrow' ? { x: mark.x2, y: mark.y2 } : mark;
      label.position.set(at.x, at.y - this.engine.gridSize * 0.55);
      this.layer.addChild(label);
    }
    if (mark.type === 'ruler') {
      // A régua mostra a distância no próprio desenho; o nome de quem mediu vai junto.
      const txt = new PIXI.Text({ text: '', style: RULER_STYLE });
      txt.anchor.set(0.5, 1.15);
      this.layer.addChild(txt);
      g.rulerText = txt;
    }
    this.items.push({ mark, g, label, t: 0, dur: mark.type === 'arrow' ? ARROW_MS : mark.type === 'ruler' ? RULER_MS : PING_MS });
    // Muitos marcadores ao mesmo tempo: some o mais antigo.
    if (this.items.length > 12) this.remove(this.items[0]);
  }

  remove(item) {
    item.g.rulerText?.destroy();
    item.g.destroy();
    item.label?.destroy();
    this.items = this.items.filter((i) => i !== item);
  }

  tick(deltaMS) {
    if (!this.items.length) return;
    [...this.items].forEach((item) => {
      item.t += deltaMS;
      const k = item.t / item.dur;
      if (k >= 1) { this.remove(item); return; }
      const fade = k > 0.75 ? 1 - (k - 0.75) / 0.25 : 1;
      item.g.clear();
      if (item.mark.type === 'arrow') this.drawArrow(item.g, item.mark, item.mark.color, fade);
      else if (item.mark.type === 'ruler') this.drawRuler(item.g, item.mark, item.mark.color, fade);
      else this.drawPing(item.g, item.mark, item.t, fade);
      if (item.label) item.label.alpha = fade;
    });
  }

  drawPing(g, { x, y, color }, t, fade) {
    const r = this.engine.gridSize;
    // Três ondas saindo do ponto + um alfinete no centro.
    for (let i = 0; i < 3; i += 1) {
      const p = ((t / 900) + i / 3) % 1;
      g.circle(x, y, r * (0.2 + p * 0.9)).stroke({ width: 3, color, alpha: (1 - p) * fade });
    }
    g.circle(x, y, r * 0.14).fill({ color, alpha: fade }).stroke({ width: 2, color: 0x000000, alpha: 0.6 * fade });
  }

  /** Distância pela regra do jogo: em blocos (diagonal também conta 1 bloco) e em metros. */
  medir({ x, y, x2, y2 }) {
    const gs = this.engine.gridSize;
    const blocos = Math.max(Math.abs(Math.floor(x2 / gs) - Math.floor(x / gs)), Math.abs(Math.floor(y2 / gs) - Math.floor(y / gs)));
    return { blocos, metros: blocos * METROS_POR_BLOCO };
  }

  /** Régua: linha tracejada de quadrado a quadrado, com a distância escrita no fim. */
  drawRuler(g, mark, color, alpha) {
    const gs = this.engine.gridSize;
    const centro = (v) => (Math.floor(v / gs) + 0.5) * gs;
    const a = { x: centro(mark.x), y: centro(mark.y) };
    const b = { x: centro(mark.x2), y: centro(mark.y2) };
    // Quadrado de saída e de chegada marcados.
    [a, b].forEach((p) => g.rect(p.x - gs / 2, p.y - gs / 2, gs, gs).fill({ color, alpha: 0.18 * alpha }).stroke({ width: 2, color, alpha: 0.8 * alpha }));
    // Tracejado.
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const passo = Math.max(8, gs * 0.22);
    for (let s = 0; s < dist; s += passo * 2) {
      const k1 = s / dist;
      const k2 = Math.min(1, (s + passo) / dist);
      g.moveTo(a.x + (b.x - a.x) * k1, a.y + (b.y - a.y) * k1)
        .lineTo(a.x + (b.x - a.x) * k2, a.y + (b.y - a.y) * k2)
        .stroke({ width: 4, color, alpha, cap: 'round' });
    }
    const { blocos, metros } = this.medir(mark);
    const texto = `📏 ${blocos} ${blocos === 1 ? 'bloco' : 'blocos'} · ${String(metros).replace('.', ',')} m${mark.name ? `\n${mark.name}` : ''}`;
    let txt = g.rulerText;
    if (!txt) {
      // Prévia de quem está medindo: um texto só, reaproveitado.
      if (!this.previewText) {
        this.previewText = new PIXI.Text({ text: '', style: RULER_STYLE });
        this.previewText.anchor.set(0.5, 1.15);
        this.layer.addChild(this.previewText);
      }
      txt = g === this.preview ? this.previewText : null;
    }
    if (txt) {
      txt.text = texto;
      txt.position.set(b.x, b.y - gs * 0.5);
      txt.alpha = alpha;
      txt.visible = true;
    }
  }

  drawArrow(g, { x, y, x2, y2 }, color, alpha) {
    const ang = Math.atan2(y2 - y, x2 - x);
    const head = this.engine.gridSize * 0.45;
    const bx = x2 - Math.cos(ang) * head * 0.7;
    const by = y2 - Math.sin(ang) * head * 0.7;
    g.moveTo(x, y).lineTo(bx, by).stroke({ width: 9, color: 0x000000, alpha: 0.35 * alpha, cap: 'round' });
    g.moveTo(x, y).lineTo(bx, by).stroke({ width: 5, color, alpha, cap: 'round' });
    g.moveTo(x2, y2)
      .lineTo(x2 - Math.cos(ang - 0.45) * head, y2 - Math.sin(ang - 0.45) * head)
      .lineTo(x2 - Math.cos(ang + 0.45) * head, y2 - Math.sin(ang + 0.45) * head)
      .closePath()
      .fill({ color, alpha })
      .stroke({ width: 2, color: 0x000000, alpha: 0.5 * alpha });
    g.circle(x, y, 5).fill({ color, alpha });
  }

  destroy() {
    this.layer.destroy({ children: true });
  }
}
