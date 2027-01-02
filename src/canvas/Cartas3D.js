import * as THREE from 'three';

/**
 * 🧍 Personagens como cartas em pé no 3D: o corpo inclinado para a câmera, nítido, e a sombra no chão.
 */

const SOL = { x: 0.55, z: -0.5 }; // quanto a sombra anda no chão por bloco de altura (o mesmo sol do Cena3D.js)
const COMPRIMENTO = Math.hypot(SOL.x, SOL.z);

/**
 * Inclinada para a câmera, a carta atravessaria a parede atrás dela. A profundidade continua sendo a
 * da carta em pé, então ela fica na frente e atrás das coisas certas. O ponto de origem é o pé.
 */
function profundidadeEmPe(s) {
  s.vertexShader = s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
    vec4 emPe = projectionMatrix * viewMatrix * vec4(modelMatrix[3].xyz + modelMatrix[0].xyz * position.x
      + vec3(0.0, position.y * length(modelMatrix[1].xyz), 0.0), 1.0);
    gl_Position.z = emPe.z / emPe.w * gl_Position.w;`);
}

/** nitidez < 0 usa a versão maior da imagem (mais nítida); > 0, a menor (borrada). */
const lerImagem = (nitidez) => (s) => {
  s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `diffuseColor *= texture2D(map, vMapUv, ${nitidez.toFixed(1)});`);
};

export function materialCarta(textura) {
  const m = new THREE.MeshBasicMaterial({ map: textura, transparent: true, alphaTest: 0.06, side: THREE.DoubleSide });
  const ler = lerImagem(-0.7);
  m.onBeforeCompile = (s) => { profundidadeEmPe(s); ler(s); };
  m.customProgramCacheKey = () => 'carta';
  return m;
}

/** Folhas de aura (Folhas3D.js) acompanham a carta. */
export function materialFolha() {
  const m = new THREE.MeshBasicMaterial({ transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.DoubleSide });
  m.onBeforeCompile = profundidadeEmPe;
  m.customProgramCacheKey = () => 'folha-aura';
  return m;
}

export class Sombras3D {
  constructor(vista) {
    this.vista = vista;
    this.deitada = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const tela = document.createElement('canvas');
    tela.width = tela.height = 64;
    const c = tela.getContext('2d');
    const grad = c.createRadialGradient(32, 32, 2, 32, 32, 32);
    grad.addColorStop(0, 'rgba(0,0,0,.62)');
    grad.addColorStop(0.5, 'rgba(0,0,0,.34)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = grad;
    c.fillRect(0, 0, 64, 64);
    this.mancha = new THREE.CanvasTexture(tela);
    this.x = new THREE.Vector3();
    this.y = new THREE.Vector3();
    this.z = new THREE.Vector3(0, 1, 0);
  }

  criar(textura, comSol) {
    const pe = new THREE.Mesh(this.deitada, new THREE.MeshBasicMaterial({ map: this.mancha, transparent: true, depthWrite: false }));
    pe.renderOrder = 1;
    this.vista.cena.add(pe);
    let sol = null;
    if (comSol) {
      const m = new THREE.MeshBasicMaterial({ map: textura, color: 0x0a0f06, transparent: true, depthWrite: false, side: THREE.DoubleSide });
      const ler = lerImagem(2.5); // borda macia
      m.onBeforeCompile = (x) => {
        ler(x);
        // A imagem borrada vaza até a beirada do quadro: apaga antes, para não ficar um corte reto.
        x.fragmentShader = x.fragmentShader.replace('#include <alphatest_fragment>', `
          vec2 beira = min(vMapUv, 1.0 - vMapUv);
          diffuseColor.a *= smoothstep(0.0, 0.09, beira.x) * smoothstep(0.0, 0.05, vMapUv.y);`);
      };
      m.customProgramCacheKey = () => 'sombra-carta';
      sol = new THREE.Mesh(this.vista.formaCarta, m);
      sol.matrixAutoUpdate = false;
      sol.frustumCulled = false;
      sol.renderOrder = 1;
      this.vista.cena.add(sol);
    }
    return { pe, sol };
  }

  /** x e z: onde estão os pés; folga: borda vazia embaixo da imagem; no ar (passo), a mancha encolhe. */
  atualizar({ pe, sol }, { x, z, alto, largo, base, folga, passo, alfa }) {
    pe.visible = true;
    pe.position.set(x, 0.022, z);
    const r = base * (1 - Math.min(0.5, passo * 2));
    pe.scale.set(r, 1, r);
    pe.material.opacity = alfa;
    if (!sol) return;
    const claro = 1 - (this.vista.engine.atmosphere?.darkness ?? 0);
    sol.visible = claro > 0.05;
    if (!sol.visible) return;
    sol.material.opacity = 0.34 * claro * alfa;
    const d = alto * COMPRIMENTO;
    const [dx, dz] = [SOL.x / COMPRIMENTO, SOL.z / COMPRIMENTO];
    this.x.set(-dz * largo, 0, dx * largo);
    this.y.set(dx * d, 0, dz * d);
    const volta = -folga * COMPRIMENTO;
    sol.matrix.makeBasis(this.x, this.y, this.z).setPosition(x + dx * volta, 0.02, z + dz * volta);
    sol.matrixWorldNeedsUpdate = true;
  }

  esconder({ pe, sol }) { pe.visible = false; if (sol) sol.visible = false; }

  tirar({ pe, sol }) {
    [pe, sol].forEach((m) => { if (m) { this.vista.cena.remove(m); m.material.dispose(); } });
  }

  destroy() { this.deitada.dispose(); this.mancha.dispose(); }
}
