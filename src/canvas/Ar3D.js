import * as THREE from 'three';
import { PALETAS } from './AttackFx.js';

/**
 * O que voa na cena 3D: partículas (fogo, fumaça, sangue, faíscas) e os golpes.
 * Posições em blocos: x e z no chão, y para cima. Ver Vista3D.js.
 */

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (lista) => lista[Math.floor(Math.random() * lista.length)];
const CIMA = new THREE.Vector3(0, 1, 0);

const VERT = `
attribute vec3 cor; attribute float tam; attribute float alfa; uniform float pxPorBloco; varying vec4 vCor;
void main() {
  vec4 p = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * p;
  gl_PointSize = min(tam * pxPorBloco / -p.z, 400.0);
  vCor = vec4(cor, alfa);
}`;
const FRAG = `
varying vec4 vCor;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = (1.0 - smoothstep(0.35, 1.0, d)) * vCor.a;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vCor.rgb, a);
}`;

/** Muitas bolinhas de borda suave em duas chamadas de desenho: as que brilham (somam luz) e as opacas. */
export class Nuvem3D {
  constructor(cena, max = 1600) {
    this.cena = cena;
    this.max = max;
    this.grupos = [true, false].map((brilha) => {
      const geo = new THREE.BufferGeometry();
      const novo = (n) => new THREE.BufferAttribute(new Float32Array(max * n), n).setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('position', novo(3));
      geo.setAttribute('cor', novo(3));
      geo.setAttribute('tam', novo(1));
      geo.setAttribute('alfa', novo(1));
      const mat = new THREE.ShaderMaterial({
        vertexShader: VERT, fragmentShader: FRAG, uniforms: { pxPorBloco: { value: 1 } },
        transparent: true, depthWrite: false, blending: brilha ? THREE.AdditiveBlending : THREE.NormalBlending,
      });
      const obj = new THREE.Points(geo, mat);
      obj.frustumCulled = false;
      obj.renderOrder = brilha ? 6 : 5; // depois das cartas
      cena.add(obj);
      return { obj, n: 0 };
    });
  }

  limpar() { this.grupos.forEach((g) => { g.n = 0; }); }

  /** tam = diâmetro em blocos; cor = 0xRRGGBB. */
  por(x, y, z, cor, tam, alfa, brilha) {
    const g = this.grupos[brilha ? 0 : 1];
    if (g.n >= this.max || alfa <= 0.004 || tam <= 0) return;
    const a = g.obj.geometry.attributes;
    a.position.setXYZ(g.n, x, y, z);
    a.cor.setXYZ(g.n, ((cor >> 16) & 255) / 255, ((cor >> 8) & 255) / 255, (cor & 255) / 255);
    a.tam.setX(g.n, tam);
    a.alfa.setX(g.n, alfa);
    g.n += 1;
  }

  enviar(pxPorBloco) {
    this.grupos.forEach(({ obj, n }) => {
      obj.visible = n > 0;
      obj.geometry.setDrawRange(0, n);
      if (!n) return;
      obj.material.uniforms.pxPorBloco.value = pxPorBloco;
      Object.values(obj.geometry.attributes).forEach((a) => { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; });
    });
  }

  destroy() {
    this.grupos.forEach(({ obj }) => { this.cena.remove(obj); obj.geometry.dispose(); obj.material.dispose(); });
  }
}

/** Golpes e jutsus de ataque: mesmos nomes, cores e tempos do AttackFx (2D), com altura de verdade. */
export class Golpes3D {
  constructor(vista) {
    this.vista = vista;
    this.soltas = [];  // partículas com física
    this.tarefas = []; // animações em andamento
  }

  get fx2d() { return this.vista.engine.attackFx; } // avanço, tremida e esquiva do corpo são as do 2D

  get ocupado() { return this.soltas.length > 0 || this.tarefas.length > 0; }

  get quanto() { return this.vista.engine.lowPower ? 0.35 : 1; }

  /** Peito do token. */
  ancora(id) {
    const t = this.vista.engine.tokens[id];
    if (!t) return null;
    const g = this.vista.g;
    const alto = ((t.heightPx || g) / g) * 0.55;
    const { giro, tombo } = this.vista; // o corpo se inclina para a câmera: o golpe acerta onde ele aparece
    const recuo = alto * Math.sin(tombo);
    return new THREE.Vector3(t.container.x / g - Math.sin(giro) * recuo, alto * Math.cos(tombo), t.container.y / g - Math.cos(giro) * recuo);
  }

  tarefa(dur, tick, done = () => {}) { this.tarefas.push({ t: 0, dur, tick, done }); }

  soltar(p, o) {
    if (this.soltas.length > 900) return;
    this.soltas.push({ x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, vida: 0, max: 500, tam: 0.5, tamFim: 0, alfa: 1, brilha: true, g: 0, freio: 0.96, ...o });
  }

  explosao(p, pal, { count = 26, speed = 4, life = 550, size = 0.6, ring = true } = {}) {
    const n = Math.max(4, Math.round(count * this.quanto));
    for (let i = 0; i < n; i += 1) {
      const d = new THREE.Vector3(rand(-1, 1), rand(-0.6, 1), rand(-1, 1)).normalize().multiplyScalar(rand(speed * 0.3, speed));
      this.soltar(p, { cor: pick(pal.parts), vx: d.x, vy: d.y + (pal.gravity ? 1.2 : 0), vz: d.z, max: rand(life * 0.6, life), tam: size * pal.size * rand(0.6, 1.2), tamFim: 0.05, brilha: pal.add, g: (pal.gravity || 0) * 14, freio: 0.93 });
    }
    this.soltar(p, { cor: pal.core, max: 220, tam: 1.5 * pal.size * Math.min(1, size * 1.7), tamFim: 2.4 * pal.size * Math.min(1, size * 1.7), alfa: 0.85 });
    if (ring) this.anel(p, pal.glow, 0.9, { emPe: true });
  }

  malha(geo, cor, { soma = true } = {}) {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: cor, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: soma ? THREE.AdditiveBlending : THREE.NormalBlending }));
    m.renderOrder = 6;
    this.vista.cena.add(m);
    return m;
  }

  tirar(m) { this.vista.cena.remove(m); m.geometry.dispose(); m.material.dispose(); }

  /** Anel que abre: deitado no chão ou virado para a câmera. */
  anel(p, cor, raio, { dur = 380, emPe = false } = {}) {
    const m = this.malha(new THREE.RingGeometry(0.88, 1, 40), cor);
    m.position.copy(p);
    if (!emPe) { m.rotation.x = -Math.PI / 2; m.position.y = 0.04; }
    m.scale.setScalar(0.01);
    this.tarefa(dur, (k) => {
      if (emPe) m.quaternion.copy(this.vista.camera.quaternion);
      m.scale.setScalar(raio * (0.2 + k));
      m.material.opacity = 1 - k;
    }, () => this.tirar(m));
  }

  /** Risco de luz entre dois pontos (fita virada para a câmera). */
  risco(pontos, cor, largura, alfa) {
    const pos = [];
    const olho = this.vista.camera.position;
    for (let i = 0; i < pontos.length - 1; i += 1) {
      const [a, b] = [pontos[i], pontos[i + 1]];
      const lado = b.clone().sub(a).cross(olho.clone().sub(a)).normalize().multiplyScalar(largura / 2);
      const [a1, a2, b1, b2] = [a.clone().add(lado), a.clone().sub(lado), b.clone().add(lado), b.clone().sub(lado)];
      [a1, a2, b1, b1, a2, b2].forEach((v) => pos.push(v.x, v.y, v.z));
    }
    const m = this.malha(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), cor);
    m.frustumCulled = false;
    m.material.opacity = alfa;
    return m;
  }

  // ---------------- Formatos ----------------

  projetil(de, ate, pal, acertou, aoChegar) {
    const dist = de.distanceTo(ate);
    const fim = acertou ? ate : ate.clone().add(ate.clone().sub(de).multiplyScalar(0.35)).add(new THREE.Vector3(rand(-0.6, 0.6), rand(-0.3, 0.3), rand(-0.6, 0.6)));
    const arco = Math.min(1.2, dist * 0.14);
    const p = new THREE.Vector3();
    let giro = 0;
    this.tarefa(Math.max(220, Math.min(650, dist * 46)), (k, dt) => {
      p.lerpVectors(de, fim, k);
      p.y += Math.sin(Math.PI * k) * arco;
      giro += dt * 0.02;
      const n = this.vista.nuvem;
      n.por(p.x, p.y, p.z, pal.glow, 1.7 * pal.size, pal.add ? 0.8 : 0.35, true);
      n.por(p.x, p.y, p.z, pal.core, 0.85 * pal.size, 1, pal.add);
      for (let i = Math.round(3 * this.quanto + 0.4); i > 0; i -= 1) {
        const r = pal.swirl ? 0.25 : 0.06;
        this.soltar({ x: p.x + Math.cos(giro + i * 2) * r, y: p.y + Math.sin(giro + i * 2) * r, z: p.z + rand(-r, r) }, {
          cor: pick(pal.parts), vx: rand(-0.5, 0.5), vy: rand(-0.3, 0.6), vz: rand(-0.5, 0.5), max: rand(260, 460), tam: 0.5 * pal.size, tamFim: 0.02, brilha: pal.add, g: (pal.gravity || 0) * 6 });
      }
    }, () => (acertou ? aoChegar(fim) : this.explosao(fim, pal, { count: 6, speed: 1.5, life: 300, size: 0.35, ring: false })));
  }

  raio(de, ate, pal, acertou, aoChegar) {
    const fim = acertou ? ate : ate.clone().add(new THREE.Vector3(rand(-0.8, 0.8), 0, rand(-0.8, 0.8)));
    let fitas = [];
    let desde = 99;
    let chegou = false;
    const apagar = () => { fitas.forEach((m) => this.tirar(m)); fitas = []; };
    this.tarefa(360, (k, dt, t) => {
      desde += dt;
      if (desde > 55) {
        desde = 0;
        apagar();
        const pts = Array.from({ length: 10 }, (_, i) => {
          const q = de.clone().lerp(fim, i / 9);
          return i && i < 9 ? q.add(new THREE.Vector3(rand(-0.3, 0.3), rand(-0.3, 0.3), rand(-0.3, 0.3))) : q;
        });
        fitas = [[0.16, pal.glow, 0.4], [0.07, pal.glow, 0.8], [0.03, pal.core, 1]].map(([l, c, a]) => this.risco(pts, c, l, a));
      }
      if (t > 220) fitas.forEach((m) => { m.material.opacity *= 0.8; });
      if (!chegou && t > 60) { chegou = true; if (acertou) aoChegar(fim); }
    }, apagar);
  }

  /** Arco de lâmina na frente do alvo, virado para a câmera. */
  corte(de, ate, pal, acertou, aoChegar) {
    const p = acertou ? ate : ate.clone().add(new THREE.Vector3(rand(-0.4, 0.4), 0, rand(-0.4, 0.4)));
    const arcos = [[0.72, 0.95, pal.glow, 0.45], [0.8, 0.9, pal.core, 1]].map(([r0, r1, cor, alfa]) => {
      const m = this.malha(new THREE.RingGeometry(r0, r1, 32, 1, 0, 2.2), cor);
      m.position.copy(p).lerp(this.vista.camera.position, 0.5 / Math.max(1, p.distanceTo(this.vista.camera.position)));
      m.userData.alfa = alfa;
      return m;
    });
    const vira = rand(-0.5, 0.5) + (this.vista.ladoNaTela(de, ate) < 0 ? Math.PI * 0.65 : -0.35);
    let chegou = false;
    this.tarefa(280, (k) => {
      arcos.forEach((m) => {
        m.quaternion.copy(this.vista.camera.quaternion);
        m.rotateZ(vira - k * 1.3);
        m.geometry.setDrawRange(0, Math.ceil(32 * Math.min(1, k * 2)) * 6);
        m.material.opacity = m.userData.alfa * (1 - k * k);
      });
      if (!chegou && k > 0.45) { chegou = true; if (acertou) aoChegar?.(p); }
    }, () => arcos.forEach((m) => this.tirar(m)));
  }

  cone(de, alvos, pal, acertos, aoChegar) {
    const meio = alvos.reduce((a, p) => a.add(p.clone().divideScalar(alvos.length)), new THREE.Vector3());
    const rumo = meio.clone().sub(de);
    const dist = Math.max(2, rumo.length() * 1.1);
    rumo.normalize();
    this.tarefa(520, () => {
      for (let i = Math.round(6 * this.quanto + 1); i > 0; i -= 1) {
        const v = rumo.clone().applyAxisAngle(CIMA, rand(-0.36, 0.36)).multiplyScalar(dist * rand(1.9, 2.6));
        this.soltar(de, { cor: pick(pal.parts.slice(0, 2)), vx: v.x, vy: v.y + rand(-0.5, 0.9), vz: v.z, max: rand(380, 560), tam: 0.3 * pal.size, tamFim: 1.1 * pal.size, alfa: pal.add ? 0.42 : 0.75, brilha: pal.add, freio: 0.985, g: (pal.gravity || 0) * 3 });
      }
    });
    alvos.forEach((p, i) => setTimeout(() => { if (acertos[i]) aoChegar(p); }, 380));
  }

  pilar(alvos, pal, acertos, aoChegar) {
    alvos.forEach((p, i) => {
      const chao = new THREE.Vector3(p.x, 0, p.z);
      this.anel(chao, pal.glow, 0.9, { dur: 420 });
      const colunas = [[0.34, pal.glow, 0.5], [0.18, pal.core, 0.6]].map(([r, cor, alfa]) => {
        const m = this.malha(new THREE.CylinderGeometry(r * 0.85, r, 1, 16, 1, true).translate(0, 0.5, 0), cor, { soma: pal.add });
        m.position.copy(chao);
        m.userData.alfa = alfa;
        return m;
      });
      this.tarefa(560, (k) => {
        colunas.forEach((m) => { m.scale.set(1, 2.2 * Math.min(1, k / 0.35) + 0.01, 1); m.material.opacity = m.userData.alfa * (k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4); });
        for (let j = Math.round(4 * this.quanto + 1); j > 0; j -= 1) {
          this.soltar({ x: chao.x + rand(-0.35, 0.35), y: 0.1, z: chao.z + rand(-0.35, 0.35) }, { cor: pick(pal.parts), vx: rand(-0.6, 0.6), vy: rand(3, 7), vz: rand(-0.6, 0.6), max: rand(300, 520), tam: rand(0.25, 0.5) * pal.size, tamFim: 0.04, brilha: pal.add, g: pal.add ? 0 : 9 });
        }
      }, () => colunas.forEach((m) => this.tirar(m)));
      setTimeout(() => { if (acertos[i]) aoChegar(p); }, 260);
    });
  }

  nova(de, alvos, pal, acertos, aoChegar) {
    const raio = Math.max(2, ...alvos.map((p) => p.distanceTo(de))) * 1.15;
    this.anel(de, pal.glow, raio, { dur: 520 });
    this.anel(de, pal.core, raio * 0.8, { dur: 440 });
    const n = Math.round(60 * this.quanto);
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2;
      const v = raio * rand(1.3, 2.2);
      this.soltar({ x: de.x, y: 0.4, z: de.z }, { cor: pick(pal.parts), vx: Math.cos(a) * v, vy: rand(0, 1.2), vz: Math.sin(a) * v, max: rand(400, 560), tam: rand(0.35, 0.65) * pal.size, tamFim: 0.05, alfa: 0.8, brilha: pal.add, freio: 0.99 });
    }
    alvos.forEach((p, i) => setTimeout(() => { if (acertos[i]) aoChegar(p); }, (p.distanceTo(de) / raio) * 420));
  }

  enxame(de, ate, pal, acertou, aoChegar) {
    const bichos = Array.from({ length: Math.max(14, Math.round(55 * this.quanto)) }, () => ({ f: rand(0, 6.28), atraso: rand(0, 0.25), r: rand(0.2, 0.6), cor: pick(pal.parts), tam: rand(0.1, 0.18) }));
    const fim = acertou ? ate : de.clone().lerp(ate, 1.3);
    const viagem = Math.max(380, Math.min(900, de.distanceTo(ate) * 58));
    const dur = viagem + (acertou ? 650 : 250);
    let chegou = false;
    const p = new THREE.Vector3();
    this.tarefa(dur, (k, dt, t) => {
      const some = t > dur - 250 ? (dur - t) / 250 : 1;
      bichos.forEach((b) => {
        p.lerpVectors(de, fim, Math.max(0, Math.min(1, (t / viagem - b.atraso) / (1 - b.atraso))));
        const w = t * 0.012 + b.f;
        this.vista.nuvem.por(p.x + Math.cos(w) * b.r, p.y + Math.sin(w * 1.3) * b.r * 0.8, p.z + Math.sin(w) * b.r, b.cor, b.tam, some, false);
      });
      if (!chegou && t > viagem) { chegou = true; if (acertou) aoChegar(fim, true); }
    });
  }

  /** O que voa quando se arremessa: peça 3D simples, girando ou apontada para onde vai. */
  arma(tipo) {
    const cor = (c) => new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide });
    const grupo = new THREE.Group();
    const por = (geo, c, ajustar) => { const m = new THREE.Mesh(geo, cor(c)); ajustar?.(m); grupo.add(m); };
    if (tipo === 'shuriken' || tipo === 'fuuma') {
      const r = tipo === 'fuuma' ? 0.42 : 0.24;
      const forma = new THREE.Shape();
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * Math.PI * 2;
        const q = i % 2 ? r * 0.3 : r;
        forma[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q);
      }
      por(new THREE.ShapeGeometry(forma), 0xc9d1dc, (m) => { m.rotation.x = -Math.PI / 2 + 0.5; });
      por(new THREE.CircleGeometry(r * 0.16, 12), 0x2a2e35, (m) => { m.rotation.x = -Math.PI / 2 + 0.5; m.position.y = 0.01; });
      grupo.userData.gira = tipo === 'fuuma' ? 0.025 : 0.045;
      return grupo;
    }
    // Apontam para +z (lookAt).
    const deitar = (z) => (m) => { m.rotation.x = Math.PI / 2; m.position.z = z; };
    if (tipo === 'senbon') por(new THREE.CylinderGeometry(0.012, 0.012, 0.36, 5), 0xe8eef5, deitar(0));
    else if (tipo === 'flecha') {
      por(new THREE.CylinderGeometry(0.018, 0.018, 0.7, 6), 0x8b5a2b, deitar(0));
      por(new THREE.ConeGeometry(0.05, 0.14, 6), 0xc9d1dc, deitar(0.4));
      por(new THREE.ConeGeometry(0.06, 0.14, 4), 0xeeeeee, deitar(-0.33));
    } else { // kunai
      por(new THREE.ConeGeometry(0.075, 0.3, 4), 0xc9d1dc, deitar(0.15));
      por(new THREE.CylinderGeometry(0.022, 0.022, 0.18, 6), 0x2a2e35, deitar(-0.08));
      por(new THREE.TorusGeometry(0.045, 0.014, 6, 12), 0x2a2e35, (m) => { m.position.z = -0.21; m.rotation.y = Math.PI / 2; });
    }
    return grupo;
  }

  arremesso(de, id, ate, acertou, tipo, explode) {
    const fim = acertou ? ate : ate.clone().add(ate.clone().sub(de).multiplyScalar(0.4)).add(new THREE.Vector3(rand(-0.5, 0.5), -ate.y * 0.6, rand(-0.5, 0.5)));
    const dist = de.distanceTo(fim);
    const arco = tipo === 'flecha' ? Math.min(1, dist * 0.1) : Math.min(0.6, dist * 0.06);
    const peca = this.arma(tipo);
    this.vista.cena.add(peca);
    const p = new THREE.Vector3();
    const ponto = (k, v) => { v.lerpVectors(de, fim, k); v.y += Math.sin(Math.PI * k) * arco; return v; };
    const frente = new THREE.Vector3();
    this.tarefa(Math.max(200, Math.min(560, dist * (tipo === 'flecha' ? 30 : 42))), (k, dt) => {
      peca.position.copy(ponto(k, p));
      if (peca.userData.gira) peca.rotation.y += dt * peca.userData.gira;
      else peca.lookAt(ponto(Math.min(1.05, k + 0.05), frente));
      if (Math.random() < 0.7 * this.quanto) this.soltar(p, { cor: 0xffffff, max: 140, tam: 0.18, tamFim: 0.02, alfa: 0.6 });
    }, () => {
      this.vista.cena.remove(peca);
      peca.children.forEach((m) => { m.geometry.dispose(); m.material.dispose(); });
      if (explode) {
        this.explosao(fim, PALETAS.katon, { count: 40, speed: 5, size: 0.8 });
        this.anel(fim, 0xff7a1a, 1.6, { dur: 460 });
        if (acertou) this.fx2d.shake(id, 1.4, 320);
      } else if (acertou) {
        this.explosao(fim, PALETAS.arma, { count: 8, speed: 2.6, size: 0.28, ring: false });
        this.fx2d.shake(id, 0.6, 160);
      } else {
        this.fx2d.dodge(id, this.chao2D(de), 360);
        this.explosao(fim, PALETAS.poeira, { count: 5, speed: 1.2, size: 0.3, ring: false });
      }
    });
  }

  chao2D(p) { return { x: p.x * this.vista.g, y: p.z * this.vista.g }; }

  /** Linhas de impacto estilo mangá, viradas para a câmera. */
  estrela(p, cor = 0xffffff, tamanho = 1, linhas = 10) {
    const pos = [];
    for (let i = 0; i < linhas; i += 1) {
      const a = (i / linhas) * Math.PI * 2;
      const l = (i % 2 ? 0.75 : 1) * 0.75;
      const w = 0.035;
      pos.push(Math.cos(a) * 0.25 - Math.sin(a) * w, Math.sin(a) * 0.25 + Math.cos(a) * w, 0, Math.cos(a) * 0.25 + Math.sin(a) * w, Math.sin(a) * 0.25 - Math.cos(a) * w, 0, Math.cos(a) * l, Math.sin(a) * l, 0);
    }
    const m = this.malha(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), cor);
    m.position.copy(p).lerp(this.vista.camera.position, 0.4 / Math.max(1, p.distanceTo(this.vista.camera.position)));
    const giro = rand(0, Math.PI);
    this.tarefa(240, (k) => {
      m.quaternion.copy(this.vista.camera.quaternion);
      m.rotateZ(giro);
      m.scale.setScalar(tamanho * (0.6 + k * 0.9));
      m.material.opacity = 1 - k;
    }, () => this.tirar(m));
  }

  /** Corpo a corpo: avança e bate. */
  corpoACorpo(shape, de, id, origem, ate, acertou, pal, rasengan) {
    const fx = this.fx2d;
    const alvo2d = fx.anchor(id);
    if (!alvo2d) return;
    const ajuste = { golpe: { reach: 0.6, dur: 560 }, corte: { reach: 0.5, dur: 460 }, estocada: { reach: 0.45, dur: 380 }, pancada: { reach: 0.55, dur: 620, windup: 160 } }[shape];
    const chega = fx.lunge(de, alvo2d, ajuste);
    if (!acertou) {
      setTimeout(() => {
        fx.dodge(id, this.chao2D(origem));
        if (shape === 'corte') this.corte(origem, ate, PALETAS.arma, false);
        if (shape === 'pancada') this.explosao(new THREE.Vector3(ate.x + rand(-0.4, 0.4), 0.1, ate.z), PALETAS.poeira, { count: 10, speed: 2, size: 0.5, ring: false });
      }, chega * 0.6);
      return;
    }
    if (shape === 'corte') {
      setTimeout(() => this.corte(origem, ate, PALETAS.arma, true, (p) => {
        this.explosao(p, PALETAS.arma, { count: 12, speed: 3.2, size: 0.32 });
        fx.shake(id, 0.9);
      }), chega * 0.7);
      return;
    }
    setTimeout(() => {
      if (shape === 'estocada') {
        const m = this.risco([origem.clone().lerp(ate, 0.35), ate.clone().lerp(origem, -0.25)], 0xffffff, 0.07, 1);
        this.tarefa(200, (k) => { m.material.opacity = 1 - k; }, () => this.tirar(m));
        this.estrela(ate, 0xffffff, 0.7, 6);
        this.explosao(ate, PALETAS.arma, { count: 8, speed: 3, size: 0.28, ring: false });
        fx.shake(id, 0.8, 200);
      } else if (shape === 'pancada') {
        const chao = new THREE.Vector3(ate.x, 0.1, ate.z);
        this.estrela(ate, 0xffd27a, 1.3, 12);
        this.explosao(ate, PALETAS.impacto, { count: 14, speed: 4, size: 0.45 });
        this.anel(chao, 0xd8c3a0, 1.1, { dur: 420 });
        this.explosao(chao, PALETAS.poeira, { count: 12, speed: 2.4, size: 0.55, ring: false });
        fx.shake(id, 1.6, 340);
      } else if (rasengan) {
        this.estrela(ate, pal.core, 1.6, 14);
        this.anel(ate, pal.glow, 1.4, { dur: 460, emPe: true });
        this.explosao(ate, pal, { count: 40, speed: 5.5, life: 520, size: 0.7 });
        fx.shake(id, 1.8, 380);
      } else {
        [0, 95, 190].forEach((espera, i) => setTimeout(() => {
          const ult = i === 2;
          const p = ate.clone().add(new THREE.Vector3(rand(-0.25, 0.25), rand(-0.2, 0.3), rand(-0.1, 0.1)));
          this.estrela(p, ult ? 0xffd27a : 0xffffff, ult ? 1.15 : 0.7);
          this.explosao(p, pal, { count: ult ? 16 : 6, speed: ult ? 4 : 2.2, life: 320, size: ult ? 0.45 : 0.28, ring: ult });
          fx.shake(id, ult ? 1.3 : 0.6, ult ? 280 : 120);
        }, espera));
      }
    }, chega);
  }

  play({ from, to = [], element = 'chakra', shape = 'projetil', hit = [], weapon = 'kunai' }) {
    const origem = this.ancora(from);
    const alvos = to.map((id) => this.ancora(id));
    if (!origem || alvos.some((p) => !p)) return;
    const pal = PALETAS[element] || PALETAS.chakra;
    const acertos = to.map((_, i) => hit[i] !== false);
    const vivo = (fn) => () => { if (!this.acabou) fn(); }; // a pessoa pode voltar ao 2D no meio do golpe
    const aoChegar = (p, leve) => this.explosao(p, pal, leve ? { count: 10, speed: 1.6, life: 380, size: 0.3, ring: false }
      : { count: element === 'arma' ? 10 : 26, speed: element === 'arma' ? 3 : 4.5, size: element === 'arma' ? 0.35 : 0.6 });

    if (shape === 'cone') { this.cone(origem, alvos, pal, acertos, aoChegar); return; }
    if (shape === 'pilar') { this.pilar(alvos, pal, acertos, aoChegar); return; }
    if (shape === 'nova') { this.nova(origem, alvos, pal, acertos, aoChegar); return; }
    alvos.forEach((p, i) => setTimeout(vivo(() => {
      const ok = acertos[i];
      if (['golpe', 'corte', 'estocada', 'pancada'].includes(shape)) this.corpoACorpo(shape, from, to[i], origem, p, ok, element === 'arma' ? PALETAS.impacto : pal, weapon === 'rasengan');
      else if (shape === 'explosao' || shape === 'flecha' || (shape === 'arremesso' && element === 'arma')) this.arremesso(origem, to[i], p, ok, shape === 'flecha' ? 'flecha' : weapon, shape === 'explosao');
      else if (shape === 'raio') this.raio(i === 0 ? origem : alvos[i - 1], p, pal, ok, aoChegar);
      else if (shape === 'corte_jutsu') this.corte(origem, p, pal, ok, aoChegar);
      else if (shape === 'enxame') this.enxame(origem, p, pal, ok, aoChegar);
      else this.projetil(origem, p, pal, ok, aoChegar);
    }), i * 160));
  }

  /** "Puff" branco (Kuchiyose) nos pontos do mapa 2D. */
  puff(pontos) {
    const n = this.vista.engine.lowPower ? 9 : 18;
    pontos.forEach((q) => {
      for (let i = 0; i < n; i += 1) {
        const a = rand(0, 6.28);
        const v = rand(1, 2.4);
        this.soltar({ x: q.x / this.vista.g, y: 0.5, z: q.y / this.vista.g }, { cor: i % 3 ? 0xf4f4f5 : 0xd4d4d8, vx: Math.cos(a) * v, vy: rand(0.2, 1.6), vz: Math.sin(a) * v, max: rand(1300, 2100), tam: 0.4, tamFim: 1.5, alfa: 0.9, brilha: false, freio: 0.9 });
      }
    });
  }

  tick(deltaMS) {
    const correndo = this.tarefas;
    this.tarefas = [];
    const ficam = correndo.filter((t) => {
      t.t += deltaMS;
      if (t.t >= t.dur) { t.done(); return false; }
      t.tick(t.t / t.dur, deltaMS, t.t);
      return true;
    });
    this.tarefas = ficam.concat(this.tarefas); // uma que acaba pode criar outra
    const dt = deltaMS / 1000;
    const passos = deltaMS / 16.67;
    this.soltas = this.soltas.filter((p) => {
      p.vida += deltaMS;
      if (p.vida >= p.max) return false;
      const k = p.vida / p.max;
      const f = p.freio ** passos;
      p.vx *= f; p.vz *= f; p.vy = p.vy * f - p.g * dt;
      p.x += p.vx * dt; p.y = Math.max(0.02, p.y + p.vy * dt); p.z += p.vz * dt;
      this.vista.nuvem.por(p.x, p.y, p.z, p.cor, p.tam + (p.tamFim - p.tam) * k, p.alfa * (1 - k * k), p.brilha);
      return true;
    });
  }

  destroy() {
    this.acabou = true;
    const t = this.tarefas;
    this.tarefas = [];
    t.forEach((x) => { try { x.done(); } catch { /* fechando */ } });
    // O que o "done" acabou de criar (anéis, estrelas).
    this.tarefas.forEach((x) => { try { x.done(); } catch { /* fechando */ } });
    this.tarefas = [];
    this.soltas = [];
  }
}
