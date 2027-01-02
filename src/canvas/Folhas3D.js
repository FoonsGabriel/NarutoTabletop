import * as THREE from 'three';
import * as PIXI from 'pixi.js';

/**
 * Auras e jutsus que o 2D desenha em volta de um boneco, em pé na cena 3D.
 *
 * O desenho continua sendo o do PIXI: em vez de ir para o chão, ele vai para um quadro de uma faixa
 * embaixo do desenho do chão (mesmo canvas), e cada quadro vira uma folha transparente virada para a
 * câmera. A faixa só existe enquanto há alguma folha.
 */

const QUADRO = 256;
export const FAIXA = QUADRO * 2; // altura da faixa (px)

export class Folhas3D {
  constructor(vista) {
    this.vista = vista;
    this.palco = new PIXI.Container(); // os quadros, em coordenadas do canvas
    this.palco.eventMode = 'none';
    vista.engine.app.stage.addChild(this.palco);
    this.ocupados = new Set();
    this.auras = new Map();  // token → { tras, frente, corpo }
    this.efeitos = [];       // camadas de EfeitosVisuais.js
    this.forma = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  }

  /** Reserva n × n quadros e devolve a folha; null se a faixa está cheia (o efeito só não aparece). */
  criar(n, blocos) {
    const colunas = Math.floor(this.vista.lado / QUADRO);
    for (let l = 0; l + n <= 2; l += 1) {
      for (let c = 0; c + n <= colunas; c += 1) {
        const ids = [];
        for (let i = 0; i < n; i += 1) for (let j = 0; j < n; j += 1) ids.push((l + i) * 100 + c + j);
        if (ids.some((id) => this.ocupados.has(id))) continue;
        ids.forEach((id) => this.ocupados.add(id));
        const px = QUADRO * n;
        const quadro = new PIXI.Container();
        const recorte = new PIXI.Graphics().rect(c * QUADRO + 1, this.vista.lado + l * QUADRO + 1, px - 2, px - 2).fill(0xffffff);
        const dentro = new PIXI.Container();
        quadro.addChild(recorte, dentro);
        quadro.mask = recorte;
        this.palco.addChild(quadro);
        const mesh = new THREE.Mesh(this.forma.clone(), new THREE.MeshBasicMaterial({ transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.DoubleSide }));
        mesh.scale.set(blocos, blocos, 1);
        this.vista.cena.add(mesh);
        this.vista.usarFaixa(true);
        return { ids, c, l, px, blocos, quadro, dentro, mesh };
      }
    }
    return null;
  }

  tirar(f) {
    f.ids.forEach((id) => this.ocupados.delete(id));
    f.quadro.destroy({ children: true });
    this.vista.cena.remove(f.mesh);
    f.mesh.geometry.dispose();
    f.mesh.material.dispose();
    if (!this.ocupados.size) this.vista.usarFaixa(false);
  }

  /** O ponto (x, pe) do desenho 2D cai no pé da folha: 15% da altura fica abaixo dele. */
  enquadrar(f, x, pe) {
    const escala = f.px / (f.blocos * this.vista.g);
    f.dentro.scale.set(escala);
    f.dentro.position.set((f.c * QUADRO) + f.px / 2 - x * escala, this.vista.lado + f.l * QUADRO + f.px * 0.85 - pe * escala);
  }

  /** Textura e lugar na cena. `frente` > 0 aproxima da câmera (em blocos). */
  posicionar(f, x, z, frente, ordem) {
    const { lado, giro, textura, alturaCanvas } = this.vista;
    const uv = f.mesh.geometry.attributes.uv;
    const u0 = (f.c * QUADRO) / lado;
    const u1 = u0 + f.px / lado;
    const v1 = 1 - (lado + f.l * QUADRO) / alturaCanvas;
    const v0 = v1 - f.px / alturaCanvas;
    uv.setXY(0, u0, v1); uv.setXY(1, u1, v1); uv.setXY(2, u0, v0); uv.setXY(3, u1, v0);
    uv.needsUpdate = true;
    if (f.mesh.material.map !== textura) { f.mesh.material.map = textura; f.mesh.material.needsUpdate = true; }
    f.mesh.renderOrder = ordem;
    f.mesh.rotation.y = giro;
    f.mesh.position.set(x + Math.sin(giro) * frente, -f.blocos * 0.15, z + Math.cos(giro) * frente);
  }

  // ---------------- Auras dos personagens ----------------

  atualizarAura(token, visivel) {
    const a = token.auras;
    if (!a) return;
    const quer = visivel && !a.vazio() && !token.downStage;
    let e = this.auras.get(token);
    if (!quer) { if (e) this.devolverAura(token); return; }
    if (!e) {
      const blocos = Math.max(3.4, (token.heightPx / this.vista.g) * 1.7);
      const tras = this.criar(1, blocos);
      const frente = tras && this.criar(1, blocos);
      if (!frente) { if (tras) this.tirar(tras); return; }
      e = { tras, frente, corpo: new PIXI.Container() };
      tras.dentro.addChild(a.tras, e.corpo);
      frente.dentro.addChild(a.frente, a.topo);
      this.auras.set(token, e);
    }
    // O contorno brilhante é refeito quando a aura muda: traz para cá e acompanha o corpo.
    if (a.contorno && !a.contorno.destroyed && a.contorno.parent !== e.corpo) e.corpo.addChild(a.contorno);
    const { body } = token;
    const visto = Math.cos(this.vista.giro) < 0 ? -1 : 1;
    e.corpo.position.set(body.x, body.y);
    e.corpo.scale.set(body.scale.x * visto, body.scale.y);
    e.corpo.rotation = body.rotation * visto;
    a.topo.position.set(0, token.hudOffsetY);
    const pe = token.mode === 'figure' ? token.footY : this.vista.g * 0.45;
    const { container: c } = token;
    const [x, z] = [(c.x - c.pivot.x) / this.vista.g, (c.y - c.pivot.y) / this.vista.g]; // pivot: avanço do golpe
    [[e.tras, -0.06, 1], [e.frente, 0.06, 3]].forEach(([f, d, ordem]) => {
      this.enquadrar(f, 0, pe);
      this.posicionar(f, x, z, d, ordem);
      f.mesh.material.opacity = token.container.alpha;
    });
  }

  devolverAura(token) {
    const e = this.auras.get(token);
    if (!e) return;
    this.auras.delete(token);
    const a = token.auras;
    if (!token.container.destroyed) {
      token.container.addChildAt(a.tras, token.container.getChildIndex(token.body));
      token.container.addChild(a.frente);
      token.hud.addChild(a.topo);
      a.topo.position.set(0, 0);
      if (a.contorno && !a.contorno.destroyed) token.body.addChildAt(a.contorno, 0);
    }
    this.tirar(e.tras);
    this.tirar(e.frente);
  }

  // ---------------- Jutsus que não são ataque ----------------

  /** Leva a camada de um efeito (coordenadas do mapa) para uma folha em pé no ponto `em` = { x, pe }. */
  erguer(camada, em) {
    const f = em && this.criar(2, 6);
    if (!f) return;
    f.dentro.addChild(camada);
    this.enquadrar(f, em.x, em.pe);
    this.efeitos.push({ f, camada, em });
  }

  atualizarEfeitos() {
    const g = this.vista.g;
    this.efeitos = this.efeitos.filter(({ f, camada, em }) => {
      if (camada.destroyed) { this.tirar(f); return false; }
      this.posicionar(f, em.x / g, em.pe / g, 0.1, 4);
      return true;
    });
  }

  destroy() {
    [...this.auras.keys()].forEach((t) => this.devolverAura(t));
    this.efeitos.forEach(({ f, camada }) => {
      if (!camada.destroyed) this.vista.engine.viewport?.addChild(camada);
      this.tirar(f);
    });
    this.efeitos = [];
    this.palco.destroy({ children: true });
    this.forma.dispose();
  }
}
