import * as PIXI from 'pixi.js';

/**
 * 🔲 Seleção em grupo (pedido do Mestre, estilo Owlbear Rodeo):
 *  - Arraste um retângulo (ferramenta "Grupo" ou Shift + arrastar no mapa) em volta dos personagens.
 *  - Depois arraste UM deles: todos andam juntos, mantendo a formação.
 *  - Esc, ou clicar no mapa vazio, limpa a seleção.
 * Só entram os tokens que você pode mover. Em combate cada um anda no seu turno (pág. 255),
 * então o grupo não anda junto se algum deles estiver na fila de iniciativa.
 */
export class Selecao {
  constructor(engine) {
    this.engine = engine;
    this.ids = new Set();
    this.arraste = null; // { inicio: {x,y}, membros: [{ token, x, y }] }
    this.layer = new PIXI.Graphics();
    this.layer.zIndex = 1e9 - 2;
    this.layer.eventMode = 'none';
    engine.viewport.addChild(this.layer);
    this.desenhar = this.desenhar.bind(this);
    engine.app.ticker.add(this.desenhar);
    this.onKey = (e) => { if (e.key === 'Escape') this.limpar(); };
    window.addEventListener('keydown', this.onKey);
  }

  destroy() {
    window.removeEventListener('keydown', this.onKey);
    this.engine.app?.ticker?.remove(this.desenhar);
    this.layer.destroy();
  }

  /** Tokens dentro do retângulo que eu posso mover (sem cenário e sem o que está escondido na névoa). */
  candidatos(r) {
    return Object.values(this.engine.tokens || {}).filter((t) => {
      if (!t?.container || t.container.destroyed || t.mode === 'prop') return false;
      if (this.engine.fog?.hidesToken?.(t)) return false;
      if (!this.engine.canMoveToken?.(t.data)) return false;
      const { x, y } = t.container;
      return x >= r.x1 && x <= r.x2 && y >= r.y1 && y <= r.y2;
    });
  }

  contar(r) { return this.candidatos(r).length; }

  definir(r) {
    this.ids = new Set(this.candidatos(r).map((t) => t.data.id));
    window.dispatchEvent(new CustomEvent('vtt:selecao', { detail: { quantos: this.ids.size } }));
  }

  limpar() {
    if (!this.ids.size && !this.arraste) return;
    this.ids.clear();
    this.arraste = null;
    window.dispatchEvent(new CustomEvent('vtt:selecao', { detail: { quantos: 0 } }));
  }

  get tamanho() { return this.ids.size; }

  /** Este token faz parte de um grupo selecionado (2 ou mais)? */
  temGrupo(token) { return this.ids.size > 1 && this.ids.has(token?.data?.id); }

  membros() {
    return [...this.ids].map((id) => this.engine.tokens?.[id]).filter((t) => t && !t.container.destroyed);
  }

  /** Motivo para NÃO andar em grupo (ou '' se pode). */
  motivoBloqueio() {
    const emCombate = this.engine.emCombate;
    if (emCombate?.size && this.membros().some((t) => t.data.character_id && emCombate.has(t.data.character_id))) {
      return 'Em combate cada um anda no seu turno: o grupo não anda junto.';
    }
    return '';
  }

  iniciar(ponto) {
    this.arraste = { inicio: ponto, membros: this.membros().map((t) => ({ token: t, x: t.container.x, y: t.container.y })) };
    this.arraste.membros.forEach(({ token }) => { token.isDragging = false; token.target = null; token.pathQueue = []; });
  }

  mover(ponto) {
    if (!this.arraste) return;
    const dx = ponto.x - this.arraste.inicio.x;
    const dy = ponto.y - this.arraste.inicio.y;
    this.arraste.membros.forEach(({ token, x, y }) => {
      token.container.x = x + dx;
      token.container.y = y + dy;
      token.updateDepth();
    });
  }

  soltar(ponto) {
    const a = this.arraste;
    this.arraste = null;
    if (!a) return;
    const dx = ponto.x - a.inicio.x;
    const dy = ponto.y - a.inicio.y;
    const g = this.engine.gridSize || 64;
    const andou = Math.hypot(dx, dy) > g * 0.4;
    a.membros.forEach(({ token, x, y }) => {
      if (token.container.destroyed) return;
      token.moveOrigin = { x, y };
      if (!andou) { token.container.position.set(x, y); token.updateDepth(); return; }
      // Mantém a formação: todos andam o mesmo número de blocos.
      const final = { x: token.snapToGrid(x + dx), y: token.snapToGrid(y + dy) };
      token.walkPath([final], { save: true });
    });
  }

  /** Anel azul em volta de quem está selecionado (acompanha quem anda). */
  desenhar() {
    const g = this.layer;
    g.clear();
    if (!this.ids.size) return;
    const r = (this.engine.gridSize || 64) * 0.42;
    this.membros().forEach((t) => {
      g.ellipse(t.container.x, t.container.y, r, r * 0.45).stroke({ width: 3, color: 0x38bdf8, alpha: 0.95 });
    });
  }
}
