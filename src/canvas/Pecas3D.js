import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * 🧱 Peças do cenário com volume (árvores, muros, casas…), feitas no Blender.
 *
 * Cada modelo fica em public/pecas/<chave>.glb e só é baixado quando o mapa usa. Peças iguais são
 * desenhadas de uma vez (InstancedMesh). Todas usam o mesmo desenho, pecas/atlas.webp.
 *
 * O que vem dentro do modelo, além da forma:
 *   uv1 e uv2 → distância até as 4 bordas da face: é onde o traço de tinta é desenhado
 *   alfa da cor → 1: peça redonda, com contorno · 0,5: brilha no escuro (papel de lanterna)
 *
 * Posições em blocos, como no Vista3D.js.
 */

const PASTA = '/pecas';
const moldes = new Map(); // chave → Promise<{ partes: [{ forma, folha }], caixa }>
const carregador = new GLTFLoader();

function molde(chave) {
  if (!moldes.has(chave)) {
    moldes.set(chave, carregador.loadAsync(`${PASTA}/${chave}.glb`).then(({ scene }) => {
      const partes = [];
      const caixa = new THREE.Box3();
      scene.traverse((o) => {
        if (!o.isMesh) return;
        o.geometry.computeBoundingBox();
        caixa.union(o.geometry.boundingBox);
        partes.push({ forma: o.geometry, folha: o.material.name === 'folha' });
      });
      return { partes, caixa };
    }).catch((erro) => { moldes.delete(chave); throw erro; }));
  }
  return moldes.get(chave);
}

const VERTICE = /* glsl */`
  attribute vec2 uv1;
  attribute vec2 uv2;
  attribute float some;
  varying vec4 vBorda;
  varying float vTipo;
  varying float vSome;
  varying vec3 vOlho;
  uniform float tempo;
  uniform float vento;
`;

const FRAGMENTO = /* glsl */`
  varying vec4 vBorda;
  varying float vTipo;
  varying float vSome;
  varying vec3 vOlho;
  float grade(vec2 p) { // pontilhado 4×4: a peça na frente do personagem fica vazada
    vec2 a = mod(floor(p), 2.0); vec2 b = mod(floor(p * 0.5), 2.0);
    return (mod(a.x * 2.0 + a.y * 3.0, 4.0) * 4.0 + mod(b.x * 2.0 + b.y * 3.0, 4.0) + 0.5) / 16.0;
  }
`;

function criarMaterial(mapa, folha, uniformes) {
  const m = new THREE.MeshLambertMaterial({ map: mapa, vertexColors: true, side: folha ? THREE.DoubleSide : THREE.FrontSide, alphaTest: folha ? 0.45 : 0 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniformes);
    s.vertexShader = VERTICE + s.vertexShader
      .replace('#include <color_vertex>', `#include <color_vertex>
        vTipo = color.a; vColor.a = 1.0; vSome = some;
        if (vTipo > 0.3 && vTipo < 0.7) vColor.rgb = color.rgb * 1.12;
        vBorda = vec4(uv1.x, 1.0 - uv1.y, uv2.x, 1.0 - uv2.y);`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${folha ? 'transformed.xz += vec2(0.7, 0.3) * sin(tempo + instanceMatrix[3].x * 1.7 + instanceMatrix[3].z + position.y * 1.3 + position.x) * 0.022 * position.y * vento;' : ''}`)
      .replace('#include <project_vertex>', '#include <project_vertex>\n vOlho = -mvPosition.xyz;');
    s.fragmentShader = FRAGMENTO + s.fragmentShader
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n if (vSome > grade(gl_FragCoord.xy)) discard;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${folha ? '' : `
        float perto = min(min(vBorda.x, vBorda.y), min(vBorda.z, vBorda.w));
        float px = max(fwidth(vOlho.x), fwidth(vOlho.y)) + 1e-5;
        float tinta = (1.0 - smoothstep(0.009, 0.009 + px * 1.2, perto)) * clamp(0.03 / px, 0.0, 1.0);
        if (vTipo > 0.8) {
          float vira = abs(dot(normalize(vNormal), normalize(vOlho)));
          tinta = max(tinta, (1.0 - smoothstep(0.1, 0.3, vira)) * 0.8);
        }
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.20, 0.13, 0.10), tinta * 0.85);`}`)
      // Cacho de folhas visto de lado viraria um risco: some antes disso.
      .replace('#include <alphatest_fragment>', `${folha ? 'diffuseColor.a *= smoothstep(0.08, 0.36, abs(dot(normalize(cross(dFdx(vOlho), dFdy(vOlho))), normalize(vOlho))));' : ''}
        #include <alphatest_fragment>`)
      // Folha vista por trás usa a mesma luz da frente: a copa é uma massa só.
      .replace('#include <normal_fragment_begin>', folha ? 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal; float faceDirection = 1.0;' : '#include <normal_fragment_begin>');
  };
  m.customProgramCacheKey = () => `peca-${folha}`;
  return m;
}

export class Pecas3D {
  constructor(cena, { leve = false, celular = false, renderer = null } = {}) {
    this.cena = cena;
    this.grupo = new THREE.Group();
    cena.add(this.grupo);
    this.uniformes = { tempo: { value: 0 }, vento: { value: leve ? 0 : 1 } };
    this.mapa = new THREE.TextureLoader().load(`${PASTA}/${leve || celular ? 'atlas-leve' : 'atlas'}.webp`);
    this.mapa.colorSpace = THREE.SRGBColorSpace;
    this.mapa.flipY = false;
    this.mapa.anisotropy = leve ? 1 : Math.min(4, renderer?.capabilities.getMaxAnisotropy() || 1);
    this.materiais = [criarMaterial(this.mapa, false, this.uniformes), criarMaterial(this.mapa, true, this.uniformes)];
    this.lotes = new Map(); // chave → { malhas, itens }
    this.lista = [];
    this.caixas = new Map(); // chave → THREE.Box3 (tamanho do modelo)
    this.pedidos = new Set();
    this.versao = 0;
    this.aux = new THREE.Object3D();
    this.cor = new THREE.Color();

    // Só as peças usam estas luzes (o chão e as cartas têm a própria conta de luz).
    this.ceu = new THREE.HemisphereLight(0xffffff, 0xa89c94, 2.35);
    this.sol = new THREE.DirectionalLight(0xfff4e0, 1.8);
    this.sol.position.set(-0.55, 1, 0.5);
    cena.add(this.ceu, this.sol, this.sol.target);
  }

  /** O modelo já chegou? Se não, começa a baixar. */
  tem(k) {
    if (this.caixas.has(k)) return true;
    if (!this.pedidos.has(k)) {
      this.pedidos.add(k);
      molde(k).then((m) => this.caixas.set(k, m.caixa), () => { /* fica a carta */ });
    }
    return false;
  }

  /**
   * Troca a lista inteira. Cada peça: { k: chave, x, z, y?, g: giro (rad), t: tamanho, dono? }.
   * Os modelos que faltam são baixados; enquanto isso as outras já aparecem.
   */
  definir(lista) {
    this.lista = lista;
    this.versao += 1;
    const versao = this.versao;
    const porChave = new Map();
    lista.forEach((p, i) => { if (!porChave.has(p.k)) porChave.set(p.k, []); porChave.get(p.k).push(i); });
    [...this.lotes.keys()].forEach((k) => { if (!porChave.has(k)) this.tirarLote(k); });
    const espera = [];
    porChave.forEach((indices, k) => {
      const pronto = this.lotes.get(k);
      if (pronto && pronto.cabe >= indices.length) { this.encher(k, indices); return; }
      espera.push(molde(k).then((m) => {
        if (this.acabou || versao !== this.versao) return;
        this.caixas.set(k, m.caixa);
        this.criarLote(k, m, indices.length);
        this.encher(k, indices);
        this.mudou = true;
      }, () => { /* modelo que não veio: o mapa continua sem ele */ }));
    });
    this.mudou = true;
    return Promise.all(espera);
  }

  criarLote(k, { partes }, n) {
    this.tirarLote(k);
    const cabe = n < 4 ? n : Math.ceil(n * 1.5);
    const some = new THREE.InstancedBufferAttribute(new Float32Array(cabe), 1).setUsage(THREE.DynamicDrawUsage);
    const malhas = partes.map(({ forma, folha }) => {
      const propria = new THREE.BufferGeometry();
      propria.setIndex(forma.index);
      Object.entries(forma.attributes).forEach(([nome, a]) => propria.setAttribute(nome, a));
      propria.setAttribute('some', some);
      const malha = new THREE.InstancedMesh(propria, this.materiais[folha ? 1 : 0], cabe);
      malha.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cabe * 3).fill(1), 3);
      malha.castShadow = true;
      malha.userData.chave = k;
      this.grupo.add(malha);
      return malha;
    });
    this.lotes.set(k, { malhas, cabe, some, itens: [] });
  }

  encher(k, indices) {
    const lote = this.lotes.get(k);
    lote.itens = indices;
    lote.antes = [];
    indices.forEach((i, n) => {
      const p = this.lista[i];
      this.aux.position.set(p.x, p.y || 0, p.z);
      this.aux.rotation.set(0, p.g || 0, 0);
      this.aux.scale.setScalar(p.t || 1);
      this.aux.updateMatrix();
      lote.malhas.forEach((m) => m.setMatrixAt(n, this.aux.matrix));
    });
    lote.malhas.forEach((m) => { m.count = indices.length; m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); });
  }

  /** Cor de cada peça (luz do horário) e quanto ela some: pintar(peça, cor) devolve 0…1. */
  pintar(fn) {
    this.lotes.forEach((lote) => {
      let mudou = false; // só manda para a placa de vídeo o que mudou
      lote.itens.forEach((i, n) => {
        const p = this.lista[i];
        if (!p) return;
        const some = fn(p, this.cor.setRGB(1, 1, 1));
        const { r, g, b } = this.cor;
        const antes = lote.antes[n];
        if (antes && antes[0] === some && antes[1] === r && antes[2] === g && antes[3] === b) return;
        lote.antes[n] = [some, r, g, b];
        mudou = true;
        lote.some.setX(n, some);
        lote.malhas.forEach((m) => m.instanceColor.setXYZ(n, r, g, b));
      });
      if (!mudou) return;
      lote.some.needsUpdate = true;
      lote.malhas.forEach((m) => { m.instanceColor.needsUpdate = true; });
    });
  }

  /** Peça mais perto atingida pelo raio (que passe em `vale`), ou null. */
  acertar(raio, vale = () => true) {
    for (const batida of raio.intersectObjects(this.grupo.children, false)) {
      const indice = this.lotes.get(batida.object.userData.chave).itens[batida.instanceId];
      if (vale(indice)) return { indice, distancia: batida.distance };
    }
    return null;
  }

  tirarLote(k) {
    const lote = this.lotes.get(k);
    if (!lote) return;
    lote.malhas.forEach((m) => { this.grupo.remove(m); m.geometry.dispose(); m.dispose(); });
    this.lotes.delete(k);
  }

  destroy() {
    this.acabou = true;
    [...this.lotes.keys()].forEach((k) => this.tirarLote(k));
    this.materiais.forEach((m) => m.dispose());
    this.mapa.dispose();
    this.sol.dispose();
    this.ceu.dispose();
    this.cena.remove(this.grupo, this.ceu, this.sol, this.sol.target);
  }
}
