import * as THREE from 'three';
import { modeloDoItem, PECA } from '../data/Pecas3D';
import { Pecas3D } from './Pecas3D.js';

/**
 * 🧱 O cenário com volume dentro do Vista3D: junta as peças do mapa (engine.cena) com os itens de
 * cenário que têm modelo, cuida da luz, da sombra no chão e de deixar vazado o que tapa alguém.
 */

const GRAU = Math.PI / 180;
const SOL = new THREE.Vector3(-0.55, 1, 0.5).normalize();

/** O risco da câmera até o personagem atravessa a caixa da peça? */
function tapa(p, cam, alvo) {
  const { def } = p;
  const folha = def.cat === 'natureza';
  const parte = def.cat === 'construcao' ? 1 : 0.6; // base larga com poste fino não conta como parede
  const meioW = (folha ? def.m * 0.75 : (def.w / 2) * parte) * p.t;
  const meioD = (folha ? def.m * 0.75 : (def.d / 2) * parte) * p.t;
  const c = Math.cos(p.g);
  const s = Math.sin(p.g);
  const local = (x, z) => [(x - p.x) * c - (z - p.z) * s, (x - p.x) * s + (z - p.z) * c];
  const [ax, az] = local(cam.x, cam.z);
  const [bx, bz] = local(alvo.x, alvo.z);
  let t0 = 0;
  let t1 = 0.96; // encostado no personagem não conta
  const eixos = [[ax, bx, -meioW, meioW], [az, bz, -meioD, meioD], [cam.y, alvo.y, p.y || 0, (p.y || 0) + def.alt * p.t]];
  for (const [a, b, min, max] of eixos) {
    const d = b - a;
    if (Math.abs(d) < 1e-6) { if (a < min || a > max) return false; continue; }
    const [u, v] = d > 0 ? [(min - a) / d, (max - a) / d] : [(max - a) / d, (min - a) / d];
    t0 = Math.max(t0, u);
    t1 = Math.min(t1, v);
    if (t0 > t1) return false;
  }
  return true;
}

const embaixo = (p, x, z) => {
  const c = Math.cos(p.g);
  const s = Math.sin(p.g);
  const a = (x - p.x) * c - (z - p.z) * s;
  const b = (x - p.x) * s + (z - p.z) * c;
  return Math.abs(a) < (p.def.w / 2 + 0.6) * p.t && Math.abs(b) < (p.def.d / 2 + 0.6) * p.t;
};

export class Cena3D {
  constructor(vista) {
    this.vista = vista;
    this.engine = vista.engine;
    const { lowPower, isMobile } = this.engine;
    this.leve = lowPower;
    this.comSombra = !lowPower && !isMobile;
    this.pecas = new Pecas3D(vista.cena, { leve: lowPower, celular: isMobile, renderer: vista.renderer });
    this.modelos = new Map(); // token → chave do modelo
    this.chave = '';
    this.quadro = 0;
    this.montarSombra();
  }

  montarSombra() {
    const { cena, renderer } = this.vista;
    const plano = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    if (this.comSombra) {
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFShadowMap;
      renderer.shadowMap.autoUpdate = false; // o cenário é parado: só refaz quando muda ou a câmera anda
      const { sol } = this.pecas;
      sol.castShadow = true;
      sol.shadow.mapSize.set(2048, 2048);
      sol.shadow.camera.near = 1;
      sol.shadow.camera.far = 120;
      sol.shadow.radius = 2;
      this.sombra = new THREE.Mesh(plano, new THREE.ShadowMaterial({ color: 0x0c1408, opacity: 0.36, depthWrite: false }));
      this.sombra.receiveShadow = true;
    } else {
      // Aparelho fraco ou celular: uma mancha escura embaixo de cada peça, sem conta de luz.
      const tela = document.createElement('canvas');
      tela.width = tela.height = 64;
      const c = tela.getContext('2d');
      const grad = c.createRadialGradient(32, 32, 6, 32, 32, 32);
      grad.addColorStop(0, 'rgba(8,14,4,.5)');
      grad.addColorStop(0.55, 'rgba(8,14,4,.3)');
      grad.addColorStop(1, 'rgba(8,14,4,0)');
      c.fillStyle = grad;
      c.fillRect(0, 0, 64, 64);
      this.mancha = new THREE.CanvasTexture(tela);
      this.formaMancha = plano;
      this.matMancha = new THREE.MeshBasicMaterial({ map: this.mancha, transparent: true, depthWrite: false });
    }
    if (this.sombra) {
      this.sombra.position.y = 0.012;
      this.sombra.renderOrder = 1;
      cena.add(this.sombra);
    }
  }

  /** Este item aparece como modelo 3D? (enquanto o modelo não chega, continua a carta) */
  usaModelo(token) {
    if (token.mode !== 'prop') return false;
    const k = modeloDoItem(token.sprite);
    if (!k || !PECA[k] || !this.pecas.tem(k)) { this.modelos.delete(token); return false; }
    this.modelos.set(token, k);
    return true;
  }

  esquecer(token) { this.modelos.delete(token); }

  juntar() {
    const { cena } = this.engine;
    const g = this.engine.gridSize;
    const lista = (cena?.pecas || []).map((p, indice) => ({
      k: p[0], def: PECA[p[0]], x: p[1], z: p[2], g: -(p[3] || 0) * GRAU, t: p[4] || 1, y: p[5] || 0, indice,
    }));
    this.modelos.forEach((k, token) => {
      const def = PECA[k];
      const { container: c } = token;
      const t = Math.min(1.6, token.heightPx / g / def.alt);
      lista.push({ k, def, token, x: c.x / g, z: c.y / g, g: token.sprite.flip ? Math.PI : 0, t, y: 0 });
    });
    const fantasma = this.vista.montador?.fantasma;
    if (fantasma) lista.push({ k: fantasma[0], def: PECA[fantasma[0]], x: fantasma[1], z: fantasma[2], g: -fantasma[3] * GRAU, t: fantasma[4], y: fantasma[5] || 0, fantasma: true });
    return lista;
  }

  atualizar(dt) {
    const { cena } = this.engine;
    this.pecas.uniformes.tempo.value += dt;
    this.pecas.uniformes.vento.value = this.leve ? 0 : 0.6 + 2 * Math.abs(this.engine.atmosphere?.windStrength ?? 0.1);
    let chave = `${cena?.versao}|${this.vista.montador?.fantasma?.join() || ''}`;
    this.modelos.forEach((k, t) => { chave += `|${k}${t.container.x | 0},${t.container.y | 0},${t.heightPx | 0}${t.sprite.flip ? 'v' : ''}`; });
    if (chave !== this.chave) {
      this.chave = chave;
      this.lista = this.juntar();
      this.pecas.definir(this.lista);
      this.manchar();
    }
    this.quadro += 1;
    if (this.quadro % 3 === 0 || this.pecas.mudou) this.pintar();
    if (this.comSombra) {
      this.sombra.visible = this.lista.length > 0; // mapa sem peças não paga pela sombra
      if (this.sombra.visible) this.moverSombra();
    }
    this.pecas.mudou = false;
  }

  /** Luz do horário em cada peça, e o quanto ela fica vazada (0 = inteira, 1 = some). */
  pintar() {
    const { engine, vista } = this;
    const { fog, tokens } = engine;
    const g = engine.gridSize;
    const cam = vista.camera.position;
    const neblina = Boolean(fog?.active) && !engine.isGM;
    const alvos = Object.values(tokens)
      .filter((t) => t.mode !== 'prop' && t.container.visible !== false && !fog?.hidesToken(t))
      .map((t) => ({ x: t.container.x / g, y: Math.min(1.1, (t.heightPx / g) * 0.6), z: t.container.y / g }));
    const foco = { x: vista.foco.x / g, z: vista.foco.y / g };
    const montando = Boolean(vista.montador);
    this.pecas.pintar((p, cor) => {
      vista.luzEm(cor, p.x * g, p.z * g);
      if (p.token && (!p.token.container.visible || fog?.hidesToken(p.token))) { p.some = 1; return 1; }
      if (p.fantasma) { p.some = 0.4; return 0.4; }
      if (neblina && !fog.isRevealedAt(p.x * g, p.z * g)) { p.some = 1; return 1; }
      let alvo = 0;
      if (p.def.teto && montando) alvo = vista.montador.semTeto ? 1 : 0;
      else if (p.def.teto && (embaixo(p, foco.x, foco.z) || alvos.some((a) => embaixo(p, a.x, a.z)))) alvo = 1;
      else if (!montando && p.def.alt * p.t > 1.3 && !p.def.chao && alvos.some((a) => tapa(p, cam, a))) alvo = 0.66;
      p.some = p.some === undefined || montando ? alvo : p.some + (alvo - p.some) * 0.35;
      if (Math.abs(alvo - p.some) < 0.02) p.some = alvo;
      return p.some;
    });
  }

  /** Manchas de contato (só sem sombra de verdade). */
  manchar() {
    if (this.comSombra) return;
    if (this.manchas) { this.vista.cena.remove(this.manchas); this.manchas.dispose(); this.manchas = null; }
    const lista = this.lista.filter((p) => !p.def.chao && !p.def.teto && !p.y);
    if (!lista.length) return;
    const malha = new THREE.InstancedMesh(this.formaMancha, this.matMancha, lista.length);
    const o = new THREE.Object3D();
    lista.forEach((p, i) => {
      o.position.set(p.x, 0.012, p.z);
      o.rotation.y = p.g;
      const folha = p.def.cat === 'natureza' && p.def.alto;
      o.scale.set((folha ? p.def.m * 1.7 : p.def.w * 1.25) * p.t, 1, (folha ? p.def.m * 1.7 : p.def.d * 1.35) * p.t);
      o.updateMatrix();
      malha.setMatrixAt(i, o.matrix);
    });
    malha.renderOrder = 1;
    malha.frustumCulled = false;
    this.manchas = malha;
    this.vista.cena.add(malha);
  }

  moverSombra() {
    const { foco, distancia, renderer } = this.vista;
    const mapa = this.engine.groundSize;
    const g = this.engine.gridSize;
    if (mapa) {
      this.sombra.scale.set(mapa.width / g, 1, mapa.height / g);
      this.sombra.position.x = mapa.width / g / 2;
      this.sombra.position.z = mapa.height / g / 2;
    }
    const { currentTint: c } = this.engine.atmosphere;
    this.sombra.material.opacity = 0.14 + 0.24 * ((c.r + c.g + c.b) / 765);
    const raio = Math.min(34, Math.max(12, distancia * 1.25));
    const [x, z] = [foco.x / g, foco.y / g];
    const antes = this.ondeSombra;
    if (!this.pecas.mudou && antes && Math.hypot(x - antes.x, z - antes.z) < raio * 0.2 && Math.abs(raio - antes.raio) < antes.raio * 0.15) return;
    this.ondeSombra = { x, z, raio };
    const { sol } = this.pecas;
    sol.target.position.set(x, 0, z);
    sol.position.copy(sol.target.position).addScaledVector(SOL, 60);
    sol.target.updateMatrixWorld();
    Object.assign(sol.shadow.camera, { left: -raio, right: raio, top: raio, bottom: -raio });
    sol.shadow.camera.updateProjectionMatrix();
    renderer.shadowMap.needsUpdate = true;
  }

  destroy() {
    if (this.sombra) { this.vista.cena.remove(this.sombra); this.sombra.geometry.dispose(); this.sombra.material.dispose(); }
    this.manchas?.dispose();
    this.formaMancha?.dispose();
    this.matMancha?.dispose();
    this.mancha?.dispose();
    this.pecas.destroy();
  }
}
