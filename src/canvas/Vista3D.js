import * as THREE from 'three';
import * as PIXI from 'pixi.js';
import { Golpes3D, Nuvem3D } from './Ar3D.js';
import { Cena3D } from './Cena3D.js';
import { materialCarta, Sombras3D } from './Cartas3D.js';
import { FAIXA, Folhas3D } from './Folhas3D.js';

/**
 * 🧊 Mapa em 3D (opção de cada aparelho; services/Mapa3D.js).
 *
 * O mapa 2D continua funcionando por baixo e vira o CHÃO da cena: ele desenha grade, névoa, terreno,
 * mira e caminho num quadrado em volta da câmera, e esse desenho é a textura do chão. Assim nenhuma
 * regra precisa de versão 3D. Em pé na cena ficam os personagens, como cartas, e o cenário com volume
 * (Cena3D.js). Item de cenário sem modelo também é carta.
 *
 * O clique faz o caminho contrário: o ponto da tela vira um ponto do chão (ou a carta tocada), e o
 * mapa 2D recebe esse ponto como se fosse o clique dele (mapPositionToPoint).
 *
 * O desenho do chão é o que mais pesa, então só é refeito quando a câmera sai da área desenhada ou quando
 * algo muda nele (ritmoDoChao). Entre um e outro, a câmera gira e anda sobre o desenho pronto.
 *
 * Unidades: 1 = 1 bloco. x do mapa → x; y do mapa → z; altura → y.
 */

const FOV = 38;
const INCLINACAO = { min: 0.42, max: 1.5, inicial: 0.9 }; // rad: quase rente ao chão … visto de cima
const DISTANCIA = { min: 4, max: 90 };
const LADO_CHAO = { leve: 1024, celular: 1536, pc: 2048 }; // px do desenho do chão
const FUNDO = 0x111111;
const TOMBO = 0.7; // quanto o personagem se inclina para a câmera (0 = reto, 1 = de frente para ela)
const SOBRA = 0.14; // folga do desenho do chão em volta do que a câmera vê
const CHAVE_NITIDEZ = 'vtt_3d_nitidez';
const limitar = (v, a, b) => Math.min(b, Math.max(a, v));

/** Nitidez que funcionou bem neste aparelho da última vez. */
function lerNitidez() {
  try { return Number(localStorage.getItem(CHAVE_NITIDEZ)) || 0; } catch { return 0; }
}

export class Vista3D {
  constructor(engine) {
    this.engine = engine;
    this.g = engine.gridSize;
    this.giro = 0; // 0 = mesmo lado do mapa 2D (norte em cima)
    this.inclinacao = INCLINACAO.inicial;
    this.cartas = new Map(); // token → { mesh, fonte }
    this.etiquetas = new Map(); // token → { el, chave }
    this.numeros = [];
    this.texturas = new Map(); // imagem → { textura, usos }: 30 pinheiros iguais usam uma só
    this.alvosClique = new WeakMap(); // token → área de clique original do 2D
    this.pegou = null; // { dx, dy } entre a carta tocada e o chão atrás dela
    this.raio = new THREE.Raycaster();
    this.v = new THREE.Vector3();

    const { app, viewport } = engine;
    const tela = app.screen;
    const s = viewport.scale.x;
    this.foco = { x: (tela.width / 2 - viewport.x) / s, y: (tela.height / 2 - viewport.y) / s };
    this.distancia = limitar(((tela.height / s) / this.g) / (2 * Math.tan((FOV * Math.PI) / 360)) * 0.85, 9, 24);
    this.antes2D = { resizeTo: app.resizeTo, escala: s };

    // Se a placa de vídeo recusar, o erro sobe e a mesa continua no 2D.
    this.renderer = new THREE.WebGLRenderer({ antialias: !engine.isMobile && (window.devicePixelRatio || 1) < 1.5, powerPreference: 'high-performance' });
    this.cena = new THREE.Scene();
    this.cena.background = new THREE.Color(FUNDO);
    this.cena.fog = new THREE.Fog(FUNDO, 30, 80);
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 400);

    this.chao = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial());
    this.cena.add(this.chao);
    // Borda do mapa, como a espessura de um tabuleiro.
    this.tabuleiro = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0x3b2a1c }));
    this.cena.add(this.tabuleiro);

    // Carta: âncora nos pés; a imagem não é virada (flipY), por isso o v invertido.
    this.formaCarta = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    const uv = this.formaCarta.attributes.uv;
    for (let i = 0; i < uv.count; i += 1) uv.setY(i, 1 - uv.getY(i));

    this.sombras = new Sombras3D(this);
    this.nuvem = new Nuvem3D(this.cena, engine.lowPower ? 700 : 1600);
    this.golpes = new Golpes3D(this);
    this.cenario = new Cena3D(this);
    this.textos = new Map(); // texto do PIXI → etiqueta em pé

    this.montarTela();
    this.montarControles();
    this.ajustarTamanho();
    this.folhas = new Folhas3D(this);
    app.ticker.remove(app.render, app); // quem manda desenhar o chão agora é o depois()
    app.ticker.add(this.antes, this, PIXI.UPDATE_PRIORITY.HIGH);
    app.ticker.add(this.depois, this, PIXI.UPDATE_PRIORITY.UTILITY); // logo depois do desenho 2D
    this.posicionarCamera();
  }

  // ---------------------------------------------------------------
  // Montagem
  // ---------------------------------------------------------------

  montarTela() {
    const { app, container } = this.engine;
    const canvas3d = this.renderer.domElement;
    canvas3d.style.cssText = 'position:absolute;inset:0;pointer-events:none';
    container.insertBefore(canvas3d, app.canvas);
    // O mapa 2D fica por cima e invisível: é ele que recebe o mouse e o dedo.
    app.canvas.style.opacity = '0';
    this.camadaNomes = document.createElement('div');
    this.camadaNomes.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:0;isolation:isolate'; // os nomes nunca passam por cima dos menus
    container.appendChild(this.camadaNomes);
    this.observador = new ResizeObserver(() => this.ajustarTamanho());
    this.observador.observe(container);
    app.resizeTo = null;
    this.engine.hudLayer.visible = false; // nomes e barras viram etiquetas em pé
    this.engine.atmosphere.particleLayer.visible = false; // chuva e neve caem de verdade (atualizarClima)
    // Golpes e sangue no ar têm versão 3D; no chão ficam só as manchas.
    this.engine.attackFx.layer.visible = false;
    this.engine.blood.dropLayer.visible = false;
    // O fundo do desenho fica transparente para as folhas (Folhas3D.js); o mapa é recortado para não invadi-las.
    app.renderer.background.alpha = 0;
    this.recorte = new PIXI.Graphics();
    this.recorte.eventMode = 'none';
    this.engine.viewport.addChild(this.recorte); // dentro do mapa: o desenho e o clique usam a mesma conta
    this.engine.viewport.mask = this.recorte;
  }

  ajustarTamanho() {
    const { app, container, lowPower, isMobile } = this.engine;
    this.largura = Math.max(1, container.clientWidth);
    this.altura = Math.max(1, container.clientHeight);
    this.tetoNitidez = lowPower ? 1 : Math.min(window.devicePixelRatio || 1, isMobile ? 1.5 : 2);
    this.nitidez = Math.min(this.tetoNitidez, this.nitidez || lerNitidez() || this.tetoNitidez);
    this.renderer.setPixelRatio(this.nitidez);
    this.renderer.setSize(this.largura, this.altura);
    this.camera.aspect = this.largura / this.altura;
    this.camera.updateProjectionMatrix();

    const lado = lowPower ? LADO_CHAO.leve : isMobile ? LADO_CHAO.celular : LADO_CHAO.pc;
    const alturaCanvas = lado + (this.comFaixa ? FAIXA : 0);
    if (this.lado !== lado || this.alturaCanvas !== alturaCanvas || app.renderer.resolution !== 1) {
      this.lado = lado;
      this.alturaCanvas = alturaCanvas;
      this.recorte.clear().rect(0, 0, lado, lado).fill(0xffffff);
      app.renderer.resolution = 1;
      app.renderer.resize(lado, alturaCanvas);
      this.chao.material.map?.dispose();
      const textura = new THREE.CanvasTexture(app.canvas);
      textura.colorSpace = THREE.SRGBColorSpace;
      textura.generateMipmaps = false;
      textura.minFilter = THREE.LinearFilter;
      textura.premultiplyAlpha = true; // como o PIXI desenha: bordas de aura sem contorno escuro
      this.textura = textura;
      this.chao.material.map = textura;
      this.chao.material.needsUpdate = true;
    }
    this.area = null; // o desenho do chão perdeu o conteúdo: refaz
    app.canvas.style.width = '100%';
    app.canvas.style.height = '100%';
  }

  /** Liga a faixa das folhas só enquanto existe alguma (desligar espera um pouco: auras piscam). */
  usarFaixa(sim) {
    clearTimeout(this.fecharFaixa);
    if (sim) { if (!this.comFaixa) { this.comFaixa = true; this.ajustarTamanho(); } return; }
    this.fecharFaixa = setTimeout(() => { if (!this.acabou) { this.comFaixa = false; this.ajustarTamanho(); } }, 4000);
  }

  montarControles() {
    const { app, container } = this.engine;
    const eventos = app.renderer.events;
    this.mapear2D = eventos.mapPositionToPoint;
    eventos.mapPositionToPoint = (ponto, clientX, clientY) => {
      const p = this.pontoDoMapa(clientX, clientY);
      const { viewport } = this.engine;
      ponto.x = viewport.x + p.x * viewport.scale.x;
      ponto.y = viewport.y + p.y * viewport.scale.y;
    };

    // Antes do 2D ver o toque: guarda a distância entre a carta e o chão atrás dela (arrastar sem pulo).
    this.aoApertar = (e) => {
      this.mexeuEm = performance.now();
      if (e.button === 2) { this.girando = { x: e.clientX, y: e.clientY, andou: 0 }; return; }
      if (this.montador) { this.montador.apertar(e); return; }
      const token = this.cartaEm(e.clientX, e.clientY);
      const chao = this.chaoEm(e.clientX, e.clientY);
      this.apertado = true;
      this.pegou = token && chao ? { dx: token.container.x - chao.x, dy: token.container.y - chao.y } : null;
    };
    this.aoMover = (e) => {
      if (this.apertado) this.mexeuEm = performance.now();
      if (!this.girando) return;
      const dx = e.clientX - this.girando.x;
      const dy = e.clientY - this.girando.y;
      this.girando = { x: e.clientX, y: e.clientY, andou: this.girando.andou + Math.abs(dx) + Math.abs(dy) };
      if (this.girando.andou > 5) this.girar(-dx * 0.006, dy * 0.005);
    };
    this.aoSoltar = () => {
      this.mexeuEm = performance.now();
      if (this.girando?.andou > 5) this.girouEm = performance.now();
      this.girando = null;
      setTimeout(() => { this.apertado = false; this.pegou = null; }, 0); // depois do 2D tratar o soltar
    };
    this.aoMenu = (e) => {
      // Terminou de girar, ou o botão direito caiu no chão: sem menu do navegador.
      const girou = this.girando?.andou > 5 || performance.now() - (this.girouEm || 0) < 250;
      if (girou || this.montador || !this.cartaEm(e.clientX, e.clientY)) e.preventDefault();
      if (girou || this.montador) e.stopImmediatePropagation();
    };
    container.addEventListener('pointerdown', this.aoApertar, true);
    container.addEventListener('contextmenu', this.aoMenu, true);
    window.addEventListener('pointermove', this.aoMover);
    window.addEventListener('pointerup', this.aoSoltar, true);
    window.addEventListener('pointercancel', this.aoSoltar, true);
  }

  // ---------------------------------------------------------------
  // Câmera
  // ---------------------------------------------------------------

  centrar(x, y) { this.foco = { x, y }; }

  /** Gira em volta do foco (rad) e inclina. */
  girar(giro, inclinar = 0) {
    this.giro += giro;
    this.inclinacao = limitar(this.inclinacao + inclinar, INCLINACAO.min, INCLINACAO.max);
  }

  zoom(fator) { this.distancia = limitar(this.distancia * fator, DISTANCIA.min, DISTANCIA.max); }

  /** Arrastar o chão: o ponto agarrado continua embaixo do mouse. */
  agarrar(clientX, clientY) { this.agarrado = this.chaoEm(clientX, clientY); }

  arrastar(clientX, clientY) {
    const p = this.chaoEm(clientX, clientY);
    if (!p || !this.agarrado) return;
    const limite = this.distancia * this.g; // perto do horizonte um pixel vale muito chão
    this.foco.x += limitar(this.agarrado.x - p.x, -limite, limite);
    this.foco.y += limitar(this.agarrado.y - p.y, -limite, limite);
    this.posicionarCamera();
  }

  posicionarCamera() {
    const mapa = this.engine.groundSize;
    this.tabuleiro.visible = Boolean(mapa);
    if (mapa) {
      const [l, a] = [mapa.width / this.g, mapa.height / this.g];
      this.tabuleiro.scale.set(l, 0.5, a);
      this.tabuleiro.position.set(l / 2, -0.27, a / 2);
      this.foco.x = limitar(this.foco.x, 0, mapa.width);
      this.foco.y = limitar(this.foco.y, 0, mapa.height);
    }
    const fx = this.foco.x / this.g;
    const fz = this.foco.y / this.g;
    this.tombo = this.inclinacao * TOMBO;
    const plano = Math.cos(this.inclinacao) * this.distancia;
    this.camera.position.set(fx + Math.sin(this.giro) * plano, Math.sin(this.inclinacao) * this.distancia, fz + Math.cos(this.giro) * plano);
    this.camera.lookAt(fx, 0, fz);
    this.camera.updateMatrixWorld();
    this.cena.fog.near = this.distancia * 1.6;
    this.cena.fog.far = this.distancia * 3.2;
    this.enquadrarChao();
  }

  /** O 2D desenha só o quadrado do mapa que a câmera vê: perto fica nítido, longe não pesa. */
  enquadrarChao() {
    const alcance = this.distancia * 2.6;
    const fx = this.foco.x / this.g;
    const fz = this.foco.y / this.g;
    let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const [nx, ny] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const d = this.v.set(nx, ny, 0.5).unproject(this.camera).sub(this.camera.position).normalize();
      // Canto acima do horizonte (ou longe demais): corta no alcance.
      const t = d.y < -0.001 ? Math.min(-this.camera.position.y / d.y, alcance) : alcance;
      const x = this.camera.position.x + d.x * t;
      const z = this.camera.position.z + d.z * t;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    }
    const mapa = this.engine.groundSize;
    if (mapa) {
      x0 = Math.max(x0, 0); z0 = Math.max(z0, 0);
      x1 = Math.min(x1, mapa.width / this.g); z1 = Math.min(z1, mapa.height / this.g);
    }
    if (!(x1 > x0) || !(z1 > z0)) { x0 = fx - 5; x1 = fx + 5; z0 = fz - 5; z1 = fz + 5; }
    // A câmera ainda está dentro do que já foi desenhado, e com nitidez parecida: aproveita.
    const a0 = this.area;
    const precisa = Math.max(x1 - x0, z1 - z0);
    if (a0 && a0.mapa === mapa && x0 >= a0.x0 - 0.01 && x1 <= a0.x1 + 0.01 && z0 >= a0.z0 - 0.01 && z1 <= a0.z1 + 0.01 && a0.lado < precisa * 1.7) return;
    const sobra = precisa * SOBRA;
    x0 -= sobra; x1 += sobra; z0 -= sobra; z1 += sobra;
    if (mapa) {
      x0 = Math.max(x0, 0); z0 = Math.max(z0, 0);
      x1 = Math.min(x1, mapa.width / this.g); z1 = Math.min(z1, mapa.height / this.g);
    }
    const lado = Math.max(x1 - x0, z1 - z0);
    this.area = { x0, x1, z0, z1, lado, mapa };
    this.chaoVelho = true;
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const { viewport } = this.engine;
    const escala = this.lado / (lado * this.g);
    viewport.scale.set(escala);
    viewport.position.set(this.lado / 2 - cx * this.g * escala, this.lado / 2 - cz * this.g * escala);
    // O recorte fica dentro do mapa: desfaz a câmera nele, para cobrir sempre o canvas inteiro
    // (sem isso, com a câmera longe ou no modo leve, metade do chão sumia).
    this.recorte.scale.set(1 / escala);
    this.recorte.position.set(-viewport.x / escala, -viewport.y / escala);
    this.chao.position.set(cx, 0, cz);
    // O desenho é quadrado, mas o chão mostra só a parte dentro do mapa (sem cobrir a borda do tabuleiro).
    const [l, a] = [(x1 - x0) / lado, (z1 - z0) / lado];
    this.chao.scale.set(x1 - x0, 1, z1 - z0);
    const parte = this.lado / this.alturaCanvas; // o chão ocupa o alto do canvas; a faixa das folhas, o pé
    const [u0, u1] = [(1 - l) / 2, (1 + l) / 2];
    const [v0, v1] = [1 - parte + ((1 - a) / 2) * parte, 1 - parte + ((1 + a) / 2) * parte];
    const uv = this.chao.geometry.attributes.uv; // na malha, e não na textura, que as folhas também usam
    uv.setXY(0, u0, v1); uv.setXY(1, u1, v1); uv.setXY(2, u0, v0); uv.setXY(3, u1, v0);
    uv.needsUpdate = true;
  }

  // ---------------------------------------------------------------
  // Da tela para o mapa
  // ---------------------------------------------------------------

  /** Aponta o raio da câmera para este ponto da tela. */
  mirar(clientX, clientY) {
    const r = this.engine.container.getBoundingClientRect();
    this.raio.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2), this.camera);
  }

  /** Ponto do chão (coordenadas do mapa) embaixo do mouse; null acima do horizonte. */
  chaoEm(clientX, clientY) {
    this.mirar(clientX, clientY);
    const { origin, direction } = this.raio.ray;
    if (direction.y > -0.001) return null;
    const t = -origin.y / direction.y;
    return { x: (origin.x + direction.x * t) * this.g, y: (origin.z + direction.z * t) * this.g };
  }

  /** Personagem ou item em pé embaixo do mouse (o mais perto da câmera). */
  cartaEm(clientX, clientY) {
    const r = this.engine.container.getBoundingClientRect();
    const px = clientX - r.left;
    const py = clientY - r.top;
    let melhor = null;
    this.cartas.forEach(({ mesh }, token) => {
      if (!mesh.visible || token.container.eventMode !== 'static') return;
      const pe = this.naTela(mesh.position.x, 0, mesh.position.z);
      const topo = this.naTela(mesh.position.x, token.heightPx / this.g, mesh.position.z, !token.comModelo);
      if (!pe || !topo || pe.longe > (melhor?.longe ?? Infinity)) return;
      const bloco = this.altura / (2 * Math.tan((FOV * Math.PI) / 360) * pe.longe); // px por bloco nesta distância
      const meia = Math.max(14, (Math.min(Math.abs(mesh.scale.x), token.mode === 'prop' ? 99 : 1.1) * bloco) / 2);
      if (Math.abs(px - pe.x) > meia || py < topo.y - 4 || py > pe.y + bloco * 0.2) return;
      melhor = { token, longe: pe.longe };
    });
    return melhor?.token || null;
  }

  /** naCarta: y é a altura no corpo do personagem, que se inclina para a câmera. */
  naTela(x, y, z, naCarta = false) {
    if (naCarta) {
      const recuo = y * Math.sin(this.tombo);
      x -= Math.sin(this.giro) * recuo;
      z -= Math.cos(this.giro) * recuo;
      y *= Math.cos(this.tombo);
    }
    const longe = this.v.set(x, y, z).distanceTo(this.camera.position);
    this.v.project(this.camera);
    if (this.v.z > 1) return null; // atrás da câmera
    return { x: ((this.v.x + 1) / 2) * this.largura, y: ((1 - this.v.y) / 2) * this.altura, longe };
  }

  /** Para que lado da tela vai quem anda de A para B (−1 esquerda, 1 direita). */
  ladoNaTela(a, b) { return Math.sign((b.x - a.x) * Math.cos(this.giro) - (b.z - a.z) * Math.sin(this.giro)) || 1; }

  pontoDoMapa(clientX, clientY) {
    if (!this.apertado) {
      const token = this.cartaEm(clientX, clientY);
      if (token) return { x: token.container.x, y: token.container.y };
    }
    const chao = this.chaoEm(clientX, clientY) || { x: -1e5, y: -1e5 };
    return this.pegou ? { x: chao.x + this.pegou.dx, y: chao.y + this.pegou.dy } : chao;
  }

  // ---------------------------------------------------------------
  // Quadro a quadro
  // ---------------------------------------------------------------

  antes() { this.posicionarCamera(); }

  /** Desenhos do chão por segundo: cheio quando alguém mexe nele, quase nada quando está parado. */
  ritmoDoChao(tokens) {
    const { planner, targeting, marks, fog, terrain, lightEdit, selecao, dangerZone, atmosphere, blood, cena } = this.engine;
    const mexendo = this.comFaixa || planner?.plan || targeting?.isActive || marks?.mode || marks?.items?.length || fog?.editing
      || terrain?.editing || lightEdit?.editing || selecao?.ids.size || performance.now() - (this.mexeuEm || 0) < 700
      || tokens.some((t) => t.target || t.isDragging || (t.downStage && t.fallProgress < 1));
    if (mexendo) return 30;
    const vivo = dangerZone?.layer?.visible || blood?.drops.length || atmosphere?.env.weather === 'fog' || atmosphere?.env.weather === 'storm'
      || (atmosphere?.darkness > 0.05 && atmosphere.sceneLights?.some((l) => l.flicker)) || this.versaoCena !== cena?.versao;
    this.versaoCena = cena?.versao;
    return vivo ? 10 : 4;
  }

  /** Nada andando nem brilhando: metade dos quadros basta (o vento nas folhas continua macio). */
  paradinho(tokens) {
    const c = this.camera.position;
    const camera = `${c.x.toFixed(3)},${c.y.toFixed(3)},${c.z.toFixed(3)}`;
    const mesma = camera === this.cameraAntes;
    this.cameraAntes = camera;
    return mesma && !this.engine.lowPower && !this.montador && !this.comFaixa && !this.numeros.length && !this.golpes.ocupado
      && performance.now() - (this.mexeuEm || 0) > 700 && !tokens.some((t) => t.target || t.isDragging);
  }

  /** Ajusta a nitidez à máquina: abaixo de ~40 quadros, menos pixels; sobrando folga, tenta subir uma vez. */
  cuidarDaNitidez(ms) {
    if (document.hidden || ms > 1500) { this.medida = null; return; }
    const m = this.medida || (this.medida = { t: 0, n: 0 });
    m.t += ms;
    m.n += 1;
    if (m.t < 2000) return;
    const quadros = (m.n * 1000) / m.t;
    this.medida = null;
    this.medidas = (this.medidas || 0) + 1;
    if (this.medidas < 3) return; // abrindo: ainda está carregando
    const meta = this.engine.lowPower ? 22 : 40;
    let nova = this.nitidez;
    const piso = quadros < 25 ? 0.8 : 1; // abaixo de 1 fica borrado: só se estiver travando mesmo
    this.noMinimo = quadros < meta && this.nitidez <= piso + 0.02;
    if (quadros < meta) {
      nova = Math.max(Math.min(piso, this.nitidez), this.nitidez * (quadros < meta / 2 ? 0.7 : 0.85));
      if (nova < this.nitidez) this.tetoNitidez = nova * 1.02;
      this.folga = 0;
    } else if (quadros > 55 && this.nitidez < this.tetoNitidez) {
      this.folga = (this.folga || 0) + 1;
      if (this.folga > 4) { nova = Math.min(this.tetoNitidez, this.nitidez * 1.2); this.folga = 0; }
    }
    if (Math.abs(nova - this.nitidez) < 0.03) return;
    this.nitidez = nova;
    this.renderer.setPixelRatio(nova);
    try { localStorage.setItem(CHAVE_NITIDEZ, nova.toFixed(2)); } catch { /* só não lembra */ }
  }

  depois(ticker) {
    const tokens = Object.values(this.engine.tokens);
    this.cuidarDaNitidez(ticker.elapsedMS);
    this.guardado = (this.guardado || 0) + ticker.deltaMS;
    this.meio = !this.meio;
    if (this.meio && !this.chaoVelho && this.paradinho(tokens)) return;
    const passou = this.guardado;
    this.guardado = 0;
    const vivos = new Set(tokens);
    for (const token of [...this.cartas.keys()]) if (!vivos.has(token)) this.tirar(token);
    this.cenario.modelos.forEach((k, token) => { if (!vivos.has(token)) this.cenario.esquecer(token); });
    this.nuvem.limpar();
    tokens.forEach((token) => { this.atualizarCarta(token); this.atualizarEtiqueta(token); });
    this.cenario.atualizar(Math.min(passou, 100) / 1000);
    this.golpes.tick(Math.min(passou, 100));
    this.particulasDoMapa();
    this.nuvem.enviar((this.altura * this.renderer.getPixelRatio()) / (2 * Math.tan((FOV * Math.PI) / 360)));
    this.folhas.atualizarEfeitos();
    this.atualizarTextos();
    this.atualizarNumeros(passou);
    this.atualizarClima(Math.min(passou, 100) / 1000);
    const agora = performance.now();
    if (this.chaoVelho || agora - (this.desenhouEm || 0) > 1000 / this.ritmoDoChao(tokens) - 8) {
      this.chaoVelho = false;
      this.desenhouEm = agora;
      this.engine.app.render();
      this.chao.material.map.needsUpdate = true; // copiar o desenho tem de ser logo depois dele
    }
    this.renderer.render(this.cena, this.camera);
  }

  /** Fogo, fumaça e folhas dos itens, e sangue no ar: as partículas do 2D, postas em pé. */
  particulasDoMapa() {
    const { propFx, blood, tokens, cena } = this.engine;
    const pecas = new Map((cena?.efeitos || []).map((t) => [t.data.id, t]));
    const g = this.g;
    const [dx, dz] = [Math.cos(this.giro), -Math.sin(this.giro)]; // "para o lado" na tela
    const donos = new Map();
    Object.entries(propFx.emitters).forEach(([id, e]) => {
      e.container.renderable = false; // o desenho 2D ficaria deitado no chão
      const t = tokens[id] || pecas.get(id);
      if (t && !this.engine.fog?.hidesToken(t)) donos.set(e.container, { x: t.container.x, pe: t.container.y + t.footY });
      if (donos.has(e.container) && e.glow?.visible) this.bolinha(e.glow, donos.get(e.container), 64, dx, dz, true);
    });
    propFx.particles.forEach((p) => {
      const d = !p.sprite.destroyed && donos.get(p.sprite.parent);
      if (d) this.bolinha(p.sprite, d, p.sprite.texture.width, dx, dz, p.sprite.blendMode === 'add');
    });
    blood.drops.forEach((d) => this.nuvem.por(d.x / g, d.z / g, d.y / g, d.sprite.tint, (d.size / g) * 1.3, 1, false));
  }

  bolinha(s, dono, tex, dx, dz, brilha) {
    const g = this.g;
    const lado = (s.x - dono.x) / g;
    // Um pouco à frente do item: a chama não some atrás da própria lenha.
    this.nuvem.por(dono.x / g + dx * lado + Math.sin(this.giro) * 0.12, Math.max(0.02, (dono.pe - s.y) / g), dono.pe / g + dz * lado + Math.cos(this.giro) * 0.12,
      s.tint, (tex * s.scale.x) / g, s.alpha, brilha);
  }

  /** Textos que o 2D escreve no mapa (distância do caminho, régua, nome do ping): legíveis de qualquer lado. */
  atualizarTextos() {
    const { planner, marks } = this.engine;
    const lista = [planner?.label, marks?.previewText, ...(marks?.items || []).map((i) => i.label)];
    const vivos = new Set();
    lista.forEach((t) => {
      if (!t || t.destroyed) return;
      t.renderable = false;
      if (!t.text || t.visible === false) return;
      vivos.add(t);
      let el = this.textos.get(t);
      if (!el) {
        el = document.createElement('div');
        el.style.cssText = 'position:absolute;left:0;top:0;z-index:15000;font:bold 15px Arial,sans-serif;white-space:pre;text-align:center;-webkit-text-stroke:4px #000;paint-order:stroke fill';
        this.camadaNomes.appendChild(el);
        this.textos.set(t, el);
      }
      const p = this.naTela(t.x / this.g, 0.25, t.y / this.g);
      if (el.textContent !== t.text) el.textContent = t.text;
      el.style.color = new THREE.Color(new PIXI.Color(t.style.fill ?? 0xffffff).toNumber()).getStyle();
      el.style.opacity = String(t.alpha);
      el.style.display = p ? '' : 'none';
      if (p) el.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px) translate(-50%,-100%)`;
    });
    this.textos.forEach((el, t) => { if (!vivos.has(t)) { el.remove(); this.textos.delete(t); } });
  }

  atualizarCarta(token) {
    const { body, container } = token;
    const escondido = Boolean(this.engine.fog?.hidesToken(token));
    if (token.mode !== 'prop') this.folhas.atualizarAura(token, !escondido && container.visible);
    const deitado = Boolean(token.downStage) && token.mode === 'figure';
    const imagem = token.mode === 'disc' ? token.visual?.children?.[0] : token.visual;
    const fonte = imagem?.texture?.source?.resource || null;
    body.visible = deitado || !fonte; // quem caiu fica deitado no chão, como no 2D

    // No 2D a área de clique sobe pelo corpo; aqui quem acha o corpo é a carta. Fica só o bloco.
    if (!deitado && container.hitArea !== this.alvosClique.get(token)?.novo) {
      const meio = this.g * 0.45 * Math.max(1, token.sizeScale || 1);
      this.alvosClique.set(token, { antigo: container.hitArea, novo: new PIXI.Rectangle(-meio, -meio, meio * 2, meio * 2) });
      container.hitArea = this.alvosClique.get(token).novo;
    } else if (deitado) this.devolverClique(token);

    let carta = this.cartas.get(token);
    if (this.cenario.usaModelo(token)) {
      // Item com volume: quem desenha é a Cena3D; aqui fica só o que o clique precisa saber.
      if (carta?.fonte !== 'modelo') {
        if (carta) this.tirarCarta(token);
        carta = { fonte: 'modelo', mesh: { visible: true, position: new THREE.Vector3(), scale: new THREE.Vector3(1, 1, 1) } };
        this.cartas.set(token, carta);
      }
      body.visible = false;
      token.shadow.visible = false; // a sombra é a do modelo
      token.comModelo = true;
      carta.mesh.visible = !escondido && container.visible;
      carta.mesh.position.set(container.x / this.g, 0, container.y / this.g);
      return;
    }
    if (!fonte) { if (carta) this.tirarCarta(token); return; }
    if (!carta || carta.fonte !== fonte) {
      if (carta) this.tirarCarta(token);
      const textura = this.pegarTextura(fonte);
      const mesh = new THREE.Mesh(this.formaCarta, materialCarta(textura));
      this.cena.add(mesh);
      const figura = token.mode !== 'disc' && token.sprite.builtin !== 'vazio';
      carta = { mesh, fonte, sombra: figura || token.mode === 'disc' ? this.sombras.criar(textura, figura && !this.engine.lowPower) : null };
      this.cartas.set(token, carta);
    }

    const { mesh } = carta;
    mesh.visible = !escondido && !deitado && container.visible;
    this.sombra2D(token, deitado);
    if (!mesh.visible) { if (carta.sombra) this.sombras.esconder(carta.sombra); return; }
    const g = this.g;
    const alto = token.heightPx / g;
    const largo = (alto * imagem.texture.width) / imagem.texture.height;
    const passo = (token.footY - body.y) / g; // sobe e desce ao andar
    const folga = token.mode === 'disc' ? 0 : (imagem.y || 0) / g; // borda transparente embaixo da imagem
    const visto = Math.cos(this.giro) < 0 ? -1 : 1; // câmera do outro lado: o lado para onde ele olha inverte na tela
    // pivot = avanço, tremida e esquiva do golpe (AttackFx.motion).
    const [x, z] = [(container.x - container.pivot.x) / g, (container.y - container.pivot.y) / g];
    const subida = passo - folga;
    mesh.position.set(x - Math.sin(this.giro) * Math.sin(this.tombo) * subida, Math.cos(this.tombo) * subida, z - Math.cos(this.giro) * Math.sin(this.tombo) * subida);
    mesh.renderOrder = 2;
    mesh.scale.set(largo * body.scale.x * visto, alto * body.scale.y, 1);
    mesh.rotation.set(-this.tombo, this.giro, -body.rotation * visto + body.skew.x, 'YXZ');
    mesh.material.opacity = container.alpha * (imagem.alpha ?? 1) * (body.alpha ?? 1);
    this.iluminar(mesh.material.color, token, imagem.tint ?? 0xffffff);
    if (carta.sombra) {
      const base = limitar(((token.baseWidth || g * 0.7) / g) * 1.5, 0.55, 4);
      this.sombras.atualizar(carta.sombra, { x, z, alto, largo: largo * Math.sign(body.scale.x || 1), base, folga, passo: Math.max(0, passo), alfa: mesh.material.opacity });
    }
  }

  pegarTextura(fonte) {
    let t = this.texturas.get(fonte);
    if (!t) {
      const textura = new THREE.Texture(fonte);
      textura.flipY = false;
      textura.colorSpace = THREE.SRGBColorSpace;
      textura.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
      textura.needsUpdate = true;
      t = { textura, usos: 0 };
      this.texturas.set(fonte, t);
    }
    t.usos += 1;
    return t.textura;
  }

  soltarTextura(fonte) {
    const t = this.texturas.get(fonte);
    if (!t) return;
    t.usos -= 1;
    if (t.usos > 0) return;
    t.textura.dispose();
    this.texturas.delete(fonte);
  }

  /** As sombras do 2D (mancha e silhueta) só valem para quem caiu; em pé, a sombra é a do 3D. */
  sombra2D(token, mostra) {
    if (token.comSombra2D === mostra && (!token.castShadow || token.castShadow.renderable === mostra)) return;
    token.comSombra2D = mostra;
    if (!token.shadow.destroyed) token.shadow.visible = mostra;
    if (token.castShadow) token.castShadow.renderable = mostra;
  }

  /** Mesma luz do chão: a cor do horário, clareada pelas luzes perto. */
  iluminar(cor, token, tint) {
    this.luzEm(cor, token.container.x, token.container.y, tint);
  }

  /** Cor da luz num ponto do mapa (px). */
  luzEm(cor, x, y, tint = 0xffffff) {
    const { currentTint: c, sceneLights = [] } = this.engine.atmosphere;
    let luz = 0;
    if (c.r + c.g + c.b < 740) {
      sceneLights.forEach((l) => {
        const alcance = (Number(l.radius) || 3) * this.g;
        const d = Math.hypot(l.x - x, l.y - y);
        luz += Math.max(0, 1 - d / alcance);
      });
    }
    const k = Math.min(1, luz);
    const tom = (v) => (v + (255 - v) * k) / 255;
    cor.setRGB((((tint >> 16) & 255) / 255) * tom(c.r), (((tint >> 8) & 255) / 255) * tom(c.g), ((tint & 255) / 255) * tom(c.b), THREE.SRGBColorSpace);
  }

  devolverClique(token) {
    const area = this.alvosClique.get(token);
    if (area && !token.container.destroyed && token.container.hitArea === area.novo) token.container.hitArea = area.antigo;
    this.alvosClique.delete(token);
  }

  tirarCarta(token) {
    const carta = this.cartas.get(token);
    if (!carta) return;
    if (carta.fonte === 'modelo') {
      token.comModelo = false;
      if (!token.shadow.destroyed) token.shadow.visible = true;
      this.cartas.delete(token); this.cenario.esquecer(token); return; }
    this.cena.remove(carta.mesh);
    if (carta.sombra) this.sombras.tirar(carta.sombra);
    this.soltarTextura(carta.fonte);
    carta.mesh.material.dispose();
    this.cartas.delete(token);
  }

  tirar(token) {
    this.folhas.devolverAura(token);
    this.tirarCarta(token);
    this.etiquetas.get(token)?.el.remove();
    this.etiquetas.delete(token);
  }

  // ---------------------------------------------------------------
  // Nomes, barras e números de dano (texto normal da página: sempre nítido)
  // ---------------------------------------------------------------

  atualizarEtiqueta(token) {
    if (token.mode === 'prop') return;
    let e = this.etiquetas.get(token);
    if (!e) {
      const el = document.createElement('div');
      el.style.cssText = 'position:absolute;left:0;top:0;display:flex;flex-direction:column;align-items:center;gap:2px;font:bold 11px "Atkinson Hyperlegible",Arial,sans-serif;white-space:nowrap;will-change:transform';
      this.camadaNomes.appendChild(el);
      e = { el, chave: '' };
      this.etiquetas.set(token, e);
    }
    const { hud, nameText, iconesText, hpBar, chakraBar } = token;
    const topo = token.downStage && token.mode === 'figure' ? 0.5 : token.heightPx / this.g;
    const { container: c } = token;
    const p = this.naTela((c.x - c.pivot.x) / this.g, topo + 0.08, (c.y - c.pivot.y) / this.g, !token.downStage);
    const aparece = hud.visible && hud.renderable !== false && p && p.longe < this.cena.fog.far * 0.8;
    e.el.style.display = aparece ? 'flex' : 'none';
    if (!aparece) return;
    e.el.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px) translate(-50%,-100%)`;
    e.el.style.zIndex = String(10000 - Math.round(p.longe * 10)); // quem está perto fica na frente

    const ficha = token.getCharacter();
    const hp = token.getHp();
    const chakra = ficha ? { current: Number(ficha.chakra_current ?? 0), max: Number(ficha.chakra_max ?? 1) } : null;
    const dados = [nameText.visible && nameText.text, iconesText.visible && iconesText.text, token.isTurn,
      hpBar.visible && [hp.current, hp.max], chakraBar.visible && chakra && [chakra.current, chakra.max]];
    const chave = JSON.stringify(dados);
    if (chave === e.chave) return;
    e.chave = chave;
    e.el.replaceChildren();
    const por = (css, texto = '') => {
      const d = document.createElement('div');
      d.style.cssText = css;
      d.textContent = texto;
      e.el.appendChild(d);
      return d;
    };
    if (dados[1]) por('font-size:17px;line-height:1', dados[1]);
    if (dados[0]) por(`padding:1px 6px;border-radius:3px;border:1px solid ${token.isTurn ? '#7d1a14' : '#6b4a2e'};background:${token.isTurn ? '#b3261e' : '#fbf4e4'};color:${token.isTurn ? '#fbf4e4' : '#1e1a17'}`, dados[0]);
    const barra = (v, cor) => {
      const parte = limitar(v[0] / Math.max(1, v[1]), 0, 1);
      const fora = por('width:60px;height:5px;background:#000;border:1px solid rgba(255,255,255,.7)');
      const dentro = document.createElement('div');
      dentro.style.cssText = `height:100%;width:${parte * 100}%;background:${typeof cor === 'function' ? cor(parte) : cor}`;
      fora.appendChild(dentro);
    };
    if (dados[3]) barra(dados[3], (r) => (r < 0.2 ? '#ef4444' : r < 0.5 ? '#eab308' : '#22c55e'));
    if (dados[4]) barra(dados[4], '#38bdf8');
  }

  /** Número de dano subindo de quem levou o golpe. */
  numero(token, texto, cor) {
    const el = document.createElement('div');
    el.textContent = texto;
    el.style.cssText = `position:absolute;left:0;top:0;z-index:20000;font:900 26px Arial,sans-serif;color:#${cor.toString(16).padStart(6, '0')};-webkit-text-stroke:5px #000;paint-order:stroke fill;white-space:nowrap`;
    this.camadaNomes.appendChild(el);
    this.numeros.push({ el, vida: 0, x: token.container.x / this.g, y: (token.heightPx * 0.9) / this.g, z: token.container.y / this.g, naCarta: !token.downStage });
  }

  /** Carimbo vermelho com o nome do clã, em cima de quem usou a técnica. */
  selo(token, texto) {
    const el = document.createElement('div');
    el.textContent = texto;
    el.style.cssText = 'position:absolute;left:0;top:0;z-index:20000;padding:3px 9px;border-radius:4px;background:#b3261e;color:#fbf4e4;border:1.5px solid #fbf4e4;font:800 16px "Shippori Mincho B1",Georgia,serif;letter-spacing:1px;white-space:nowrap';
    this.camadaNomes.appendChild(el);
    this.numeros.push({ el, vida: -500, x: token.container.x / this.g, y: token.heightPx / this.g + 0.5, z: token.container.y / this.g, naCarta: true });
  }

  atualizarNumeros(deltaMS) {
    this.numeros = this.numeros.filter((n) => {
      n.vida += deltaMS;
      if (n.vida > 1400) { n.el.remove(); return false; }
      const p = this.naTela(n.x, n.y, n.z, n.naCarta);
      n.el.style.display = p ? '' : 'none';
      if (p) n.el.style.transform = `translate(${p.x}px,${p.y - Math.max(0, n.vida) * 0.04}px) translate(-50%,-100%)`;
      n.el.style.opacity = String(Math.max(0, 1 - Math.max(0, n.vida - 700) / 700));
      return true;
    });
  }

  // ---------------------------------------------------------------
  // Chuva e neve
  // ---------------------------------------------------------------

  atualizarClima(dt) {
    const { env, windDir, currentTint: c } = this.engine.atmosphere;
    const { red: r, green: g, blue: b } = new PIXI.Color(this.engine.cena?.atual?.fundo || FUNDO);
    this.cena.background.setRGB((r * c.r) / 255, (g * c.g) / 255, (b * c.b) / 255, THREE.SRGBColorSpace);
    this.cena.fog.color.copy(this.cena.background);

    const tipo = ['rain', 'storm', 'snow'].includes(env.weather) ? env.weather : null;
    const quantos = tipo ? Math.round((tipo === 'storm' ? 900 : 550) * env.intensity * (this.engine.lowPower ? 0.35 : 1)) : 0;
    if (this.chuva?.tipo !== tipo || this.chuva?.quantos !== quantos) {
      if (this.chuva?.obj) { this.cena.remove(this.chuva.obj); this.chuva.obj.geometry.dispose(); this.chuva.obj.material.dispose(); }
      this.chuva = { tipo, quantos, obj: null };
      if (tipo) {
        const neve = tipo === 'snow';
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(quantos * (neve ? 3 : 6)), 3));
        this.chuva.gotas = Array.from({ length: quantos }, () => [Math.random() - 0.5, Math.random(), Math.random() - 0.5]);
        this.chuva.obj = neve
          ? new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 3, sizeAttenuation: false, transparent: true, opacity: 0.85, depthWrite: false }))
          : new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xc8dcff, transparent: true, opacity: 0.4, depthWrite: false }));
        this.chuva.obj.frustumCulled = false;
        this.cena.add(this.chuva.obj);
      }
    }
    if (!this.chuva.obj) return;
    const neve = tipo === 'snow';
    const lado = this.distancia * 2.2;
    const alto = this.distancia * 1.1;
    const fx = this.foco.x / this.g;
    const fz = this.foco.y / this.g;
    const queda = (neve ? 0.12 : 1.5) * dt;
    const vento = windDir * (neve ? 0.03 : tipo === 'storm' ? 0.3 : 0.12);
    const pos = this.chuva.obj.geometry.attributes.position;
    this.chuva.gotas.forEach((p, i) => {
      p[1] -= queda;
      if (p[1] < 0) { p[0] = Math.random() - 0.5; p[1] += 1; p[2] = Math.random() - 0.5; }
      const x = fx + p[0] * lado + vento * (1 - p[1]) * alto;
      const y = p[1] * alto;
      const z = fz + p[2] * lado;
      if (neve) { pos.setXYZ(i, x + Math.sin(p[1] * 20 + i) * 0.15, y, z); return; }
      pos.setXYZ(i * 2, x, y, z);
      pos.setXYZ(i * 2 + 1, x - vento * 0.7, y + 0.7, z);
    });
    pos.needsUpdate = true;
  }

  // ---------------------------------------------------------------

  /** Volta ao 2D, olhando para o mesmo lugar. */
  destroy() {
    this.acabou = true;
    this.montador?.destroy();
    clearTimeout(this.fecharFaixa);
    const { app, container, viewport } = this.engine;
    app?.ticker.remove(this.antes, this);
    app?.ticker.remove(this.depois, this);
    container.removeEventListener('pointerdown', this.aoApertar, true);
    container.removeEventListener('contextmenu', this.aoMenu, true);
    window.removeEventListener('pointermove', this.aoMover);
    window.removeEventListener('pointerup', this.aoSoltar, true);
    window.removeEventListener('pointercancel', this.aoSoltar, true);
    this.observador.disconnect();
    Object.values(this.engine.tokens).forEach((t) => { this.devolverClique(t); if (!t.container.destroyed) { t.body.visible = true; this.sombra2D(t, true); } });
    [...this.cartas.keys()].forEach((t) => this.tirar(t));
    this.cenario.destroy();
    this.folhas.destroy();
    this.golpes.destroy();
    this.nuvem.destroy();
    this.textos.forEach((el, t) => { if (!t.destroyed) t.renderable = true; });
    const { planner, marks, propFx, attackFx, blood } = this.engine;
    [planner?.label, marks?.previewText, ...(marks?.items || []).map((i) => i.label)].forEach((t) => { if (t && !t.destroyed) t.renderable = true; });
    Object.values(propFx?.emitters || {}).forEach((e) => { e.container.renderable = true; });
    if (attackFx) attackFx.layer.visible = true;
    if (blood) blood.dropLayer.visible = true;
    if (this.chuva?.obj) { this.chuva.obj.geometry.dispose(); this.chuva.obj.material.dispose(); }
    this.sombras.destroy();
    this.formaCarta.dispose();
    this.chao.geometry.dispose();
    this.tabuleiro.geometry.dispose();
    this.tabuleiro.material.dispose();
    this.chao.material.map?.dispose();
    this.chao.material.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
    this.camadaNomes.remove();
    if (!app?.renderer || !viewport) return;
    app.ticker.add(app.render, app, PIXI.UPDATE_PRIORITY.LOW);
    app.renderer.events.mapPositionToPoint = this.mapear2D;
    app.canvas.style.opacity = '';
    app.renderer.background.alpha = 1;
    viewport.mask = null;
    this.recorte.destroy();
    this.engine.hudLayer.visible = true;
    if (this.engine.atmosphere) this.engine.atmosphere.particleLayer.visible = true;
    app.renderer.resolution = this.engine.pickResolution();
    app.resizeTo = this.antes2D.resizeTo;
    app.resize();
    viewport.scale.set(this.antes2D.escala);
    this.engine.vista3d = null;
    this.engine.centerOn(this.foco.x, this.foco.y);
  }
}
