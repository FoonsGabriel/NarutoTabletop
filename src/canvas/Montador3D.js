import * as THREE from 'three';
import { PECA } from '../data/Pecas3D';

/**
 * 🧱 Montador do cenário (só o Mestre, com o 3D ligado): coloca, arrasta, gira e apaga peças.
 * A tela com os botões é o components/Montador.jsx. Aqui ficam o mouse, o dedo e a lista de peças.
 *
 * Peça: [modelo, x, y, giro em graus, tamanho, altura] (ver data/Cenas3D.js).
 */

const LIMITE = 800;
const GRAU = Math.PI / 180;
const arredondar = (v, passo) => Math.round(v / passo) * passo;
const limpo = (v) => Number(v.toFixed(2));

/** Encaixe: a peça cobre blocos inteiros. Natureza fica solta, para não parecer plantação. */
export function encaixar(k, x, y, giro, livre = false) {
  const def = PECA[k];
  if (livre || def.cat === 'natureza') return [limpo(x), limpo(y)];
  if (giro % 90 !== 0) return [limpo(arredondar(x, 0.25)), limpo(arredondar(y, 0.25))];
  const [w, d] = giro % 180 === 0 ? [def.w, def.d] : [def.d, def.w];
  const eixo = (v, n) => (n % 2 ? Math.floor(v) + 0.5 : Math.round(v));
  return [eixo(x, w), eixo(y, d)];
}

export class Montador3D {
  constructor(vista, { aoMudar, aoEstado, aoFechar } = {}) {
    this.vista = vista;
    this.engine = vista.engine;
    this.aoMudar = aoMudar;
    this.aoEstado = aoEstado;
    this.aoFechar = aoFechar;
    this.armada = null; // modelo escolhido na lista, esperando o clique no chão
    this.giro = 0;
    this.sel = null; // posição na lista
    this.semTeto = false;
    this.fantasma = null;
    this.antes = []; // para desfazer
    this.pecas = this.engine.cena.pecas.map((p) => [...p]);

    const quadro = new THREE.BufferGeometry().setFromPoints([[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].map(([x, z]) => new THREE.Vector3(x, 0, z)));
    this.moldura = new THREE.LineLoop(quadro, new THREE.LineBasicMaterial({ color: 0xffe14a, depthTest: false }));
    this.moldura.renderOrder = 50;
    this.moldura.visible = false;
    vista.cena.add(this.moldura);

    vista.montador = this;
    this.engine.montador = this;
    this.engine.viewport.interactiveChildren = false; // bonecos parados enquanto monta
    this.mover = this.mover.bind(this);
    this.soltar = this.soltar.bind(this);
    this.tecla = this.tecla.bind(this);
    window.addEventListener('pointermove', this.mover);
    window.addEventListener('pointerup', this.soltar);
    window.addEventListener('pointercancel', this.soltar);
    window.addEventListener('keydown', this.tecla);
  }

  avisar() {
    this.desenharMoldura();
    this.aoEstado?.({
      armada: this.armada, semTeto: this.semTeto, total: this.pecas.length, desfazer: this.antes.length > 0,
      sel: this.sel === null ? null : { nome: PECA[this.pecas[this.sel][0]].nome, giro: this.pecas[this.sel][3] || 0, tamanho: this.pecas[this.sel][4] || 1, altura: this.pecas[this.sel][5] || 0 },
    });
  }

  /** Guarda como estava, aplica a mudança e mostra na hora. */
  mudar(fn) {
    this.antes.push(this.pecas.map((p) => [...p]));
    if (this.antes.length > 60) this.antes.shift();
    fn();
    this.mostrar();
    this.aoMudar?.(this.pecas);
  }

  mostrar() {
    this.engine.cena.usar(this.pecas.map((p) => [...p]));
    this.avisar();
  }

  // ---------------- Botões ----------------

  armar(k) {
    this.armada = this.armada === k ? null : k;
    this.sel = null;
    this.fantasma = null;
    this.sortear();
    this.avisar();
  }

  /** Árvores e pedras saem cada uma virada para um lado. */
  sortear() {
    if (this.armada && PECA[this.armada].cat === 'natureza') this.giro = Math.floor(Math.random() * 360);
    else this.giro = arredondar(this.giro, 45) % 360;
  }

  girar(graus) {
    if (this.sel === null) { this.giro = (this.giro + graus + 360) % 360; this.refazerFantasma(); return; }
    this.mudar(() => {
      const p = this.pecas[this.sel];
      p[3] = (arredondar(p[3] || 0, 45) + graus + 360) % 360;
      [p[1], p[2]] = encaixar(p[0], p[1], p[2], p[3]);
    });
  }

  tamanho(dif) { this.ajustar(4, (v) => Math.min(3, Math.max(0.3, limpo((v ?? 1) + dif)))); }

  altura(dif) { this.ajustar(5, (v) => Math.min(8, Math.max(0, limpo((v || 0) + dif)))); }

  ajustar(campo, fn) {
    if (this.sel === null) return;
    this.mudar(() => {
      const p = this.pecas[this.sel];
      while (p.length <= campo) p.push(p.length === 4 ? 1 : 0);
      p[campo] = fn(p[campo]);
    });
  }

  duplicar() {
    if (this.sel === null || this.pecas.length >= LIMITE) return;
    this.mudar(() => {
      const copia = [...this.pecas[this.sel]];
      copia[1] = limpo(copia[1] + Math.max(1, PECA[copia[0]].w));
      this.pecas.push(copia);
      this.sel = this.pecas.length - 1;
    });
  }

  apagar() {
    if (this.sel === null) return;
    this.mudar(() => { this.pecas.splice(this.sel, 1); this.sel = null; });
  }

  apagarTudo() { this.mudar(() => { this.pecas = []; this.sel = null; }); }

  desfazer() {
    const volta = this.antes.pop();
    if (!volta) return;
    this.pecas = volta;
    this.sel = null;
    this.mostrar();
    this.aoMudar?.(this.pecas);
  }

  esconderTeto(sim) { this.semTeto = sim; this.avisar(); }

  largar() { this.armada = null; this.sel = null; this.fantasma = null; this.avisar(); }

  // ---------------- Mouse e dedo ----------------

  /** Peça embaixo do mouse (posição na lista), ou null. */
  pecaEm(clientX, clientY) {
    const { vista } = this;
    vista.mirar(clientX, clientY);
    const { lista, pecas } = vista.cenario;
    const achou = pecas.acertar(vista.raio, (i) => lista[i]?.indice !== undefined && lista[i].some !== 1);
    return achou ? lista[achou.indice].indice : null;
  }

  apertar(e) {
    if (e.button !== 0) return;
    const indice = this.armada ? null : this.pecaEm(e.clientX, e.clientY);
    const chao = this.chao(e);
    this.toque = { x: e.clientX, y: e.clientY, id: e.pointerId, indice, chao, andou: false };
    if (indice !== null) {
      const p = this.pecas[indice];
      this.toque.folga = chao ? [p[1] - chao.x, p[2] - chao.y] : [0, 0];
      this.sel = indice;
      this.avisar();
    } else this.vista.agarrar(e.clientX, e.clientY);
  }

  chao(e) {
    const p = this.vista.chaoEm(e.clientX, e.clientY);
    return p ? { x: p.x / this.vista.g, y: p.y / this.vista.g } : null;
  }

  mover(e) {
    const t = this.toque;
    if (this.engine.pinch) { this.toque = null; return; } // dois dedos: é a câmera
    if (!t) {
      if (this.armada && e.pointerType !== 'touch' && this.engine.container.contains(e.target)) { this.ultimo = { clientX: e.clientX, clientY: e.clientY, altKey: e.altKey }; this.refazerFantasma(); }
      else if (this.fantasma) this.fantasma = null;
      return;
    }
    if (e.pointerId !== t.id) return;
    if (!t.andou && Math.hypot(e.clientX - t.x, e.clientY - t.y) < 6) return;
    if (t.indice === null) { t.andou = true; this.vista.arrastar(e.clientX, e.clientY); return; }
    const c = this.chao(e);
    if (!c) return;
    if (!t.andou) { t.andou = true; t.original = this.pecas.map((p) => [...p]); }
    const p = this.pecas[t.indice];
    const [x, y] = encaixar(p[0], c.x + t.folga[0], c.y + t.folga[1], p[3] || 0, e.altKey);
    if (x === p[1] && y === p[2]) return;
    p[1] = x;
    p[2] = y;
    this.mostrar();
  }

  soltar(e) {
    const t = this.toque;
    if (!t || e.pointerId !== t.id) return;
    this.toque = null;
    if (e.type === 'pointercancel') return;
    if (t.original) { this.antes.push(t.original); this.avisar(); this.aoMudar?.(this.pecas); return; }
    if (t.andou) return;
    if (this.armada && t.chao) this.colocar(t.chao, e.altKey);
    else if (t.indice === null && this.sel !== null) { this.sel = null; this.avisar(); }
  }

  colocar({ x, y }, livre) {
    if (this.pecas.length >= LIMITE || !this.dentro(x, y)) return;
    const k = this.armada;
    const natureza = PECA[k].cat === 'natureza';
    this.mudar(() => this.pecas.push([k, ...encaixar(k, x, y, this.giro, livre), this.giro, natureza ? limpo(0.9 + Math.random() * 0.25) : 1]));
    this.sortear();
    this.refazerFantasma();
  }

  dentro(x, y) {
    const m = this.engine.groundSize;
    return !m || (x >= 0 && y >= 0 && x <= m.width / this.vista.g && y <= m.height / this.vista.g);
  }

  refazerFantasma() {
    if (!this.armada || !this.ultimo) { this.fantasma = null; return; }
    const c = this.chao(this.ultimo);
    this.fantasma = c && this.dentro(c.x, c.y) ? [this.armada, ...encaixar(this.armada, c.x, c.y, this.giro, this.ultimo.altKey), this.giro, 1, 0] : null;
  }

  desenharMoldura() {
    const p = this.sel === null ? null : this.pecas[this.sel];
    this.moldura.visible = Boolean(p);
    if (!p) return;
    const def = PECA[p[0]];
    this.moldura.position.set(p[1], (p[5] || 0) + 0.06, p[2]);
    this.moldura.rotation.y = -(p[3] || 0) * GRAU;
    this.moldura.scale.set(def.w * (p[4] || 1), 1, def.d * (p[4] || 1));
  }

  tecla(e) {
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '')) return;
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); this.desfazer(); return; }
    if (e.ctrlKey || e.metaKey) return;
    if (k === 'q') this.girar(-45);
    else if (k === 'e') this.girar(45);
    else if (k === 'delete' || k === 'backspace') this.apagar();
    else if (k === 'escape') this.largar();
  }

  destroy() {
    if (this.acabou) return;
    this.acabou = true;
    window.removeEventListener('pointermove', this.mover);
    window.removeEventListener('pointerup', this.soltar);
    window.removeEventListener('pointercancel', this.soltar);
    window.removeEventListener('keydown', this.tecla);
    this.vista.cena.remove(this.moldura);
    this.moldura.geometry.dispose();
    this.moldura.material.dispose();
    this.vista.montador = null;
    this.engine.montador = null;
    if (this.engine.viewport && !this.engine.viewport.destroyed) this.engine.viewport.interactiveChildren = true;
    this.aoFechar?.();
  }
}
