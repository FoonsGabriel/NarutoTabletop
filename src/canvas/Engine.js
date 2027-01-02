import { tocarEfeito } from './EfeitosVisuais.js';
import * as PIXI from 'pixi.js';
import { Grid } from './Grid.js';
import { Token } from './Token.js';
import { TiledMap } from './TiledMap.js';
import { Atmosphere, parseColor } from './Atmosphere.js';
import { MovePlanner } from './MovePlanner.js';
import { Terrain } from './Terrain.js';
import { Fog } from './Fog.js';
import { Marks } from './Marks.js';
import { Selecao } from './Selecao.js';
import { playAttackSound } from '../services/Sfx';
import { mesclarFicha } from '../services/MesclarFicha';
import { DangerZone } from './DangerZone.js';
import { AttackFx } from './AttackFx.js';
import { Blood } from './Blood.js';
import { PropFx } from './PropFx.js';
import { CenaPecas } from './CenaPecas';
import { chaoRepetido } from '../data/Cenas3D';
import { groundLimit, isMobileDevice, loadGroundTexture, releaseGroundTexture } from './Textures.js';
import { TargetPicker } from './TargetPicker.js';
import { clearActiveEngine, lightOnMap, setActiveEngine, terrainFor } from './Spawn.js';

// zIndex do chão (mapa e grid): sempre atrás de tudo.
export const GROUND_Z = -1e9;
// zIndex da camada de HUD: sempre na frente de tudo.
export const HUD_Z = 1e9;

export class CanvasEngine {
  constructor(container) {
    this.app = null;
    this.container = container;
    this.viewport = null;
    this.grid = null;
    this.tokens = {};
    this.characters = {}; // fichas da sala, por id (fonte do HP dos tokens vinculados)
    this.tokenRows = {};  // todas as linhas de map_tokens (inclusive de outros mapas)
    this.activeMapId = null; // rooms.scene_env.active_map_id
    this.gridSize = 64;

    // Callback definido pelo Room.jsx: (tokenData, { x, y }) => void
    this.onTokenContextMenu = null;

    // Callback definido pelo Room.jsx: toque/clique num token (abre o card do personagem).
    this.onTokenTap = null;

    // Regra de permissão definida pelo Room.jsx: (tokenData) => boolean
    this.canMoveToken = () => true;

    // Destaque de turno no combate: token do combatente da vez.
    this.turnTarget = { characterId: null, tokenId: null };

    // HUD dos tokens: o Mestre escolhe o que os jogadores veem (rooms.hud_settings).
    this.hudSettings = { show_hp: true, show_names: true, show_chakra: false };
    this.isGM = false;
    this.playerId = null; // dono das fichas: sempre vê o HUD dos próprios personagens
    this.hudLocal = {};   // o que este aparelho escolheu esconder (só na própria tela)

    // Pontos de luz: o Mestre posiciona e arrasta (callbacks definidos pelo Room.jsx).
    this.lightEdit = { editing: false, placing: false };
    this.onPlaceLight = null;  // ({ x, y }) => void
    this.onMoveLight = null;   // (id, { x, y }) => void
    this.onSelectLight = null; // (id) => void
    this.lightMarkers = {};    // id → Container
    this.draggingLightId = null;

    // Movimento em blocos: regras definidas pelo Room.jsx (turno, blocos disponíveis).
    this.moveRules = null; // (tokenData) => null | { canMove, reason, remaining, strict, commit }
    this.planner = null;
    this.targeting = null; // mira de ataque (TargetPicker)
    this.terrain = null;    // terreno difícil (rooms.scene_env.terrain)
    this.dangerZone = null; // onde os inimigos alcançam no próximo turno
    this.onTerrainChange = null; // (cells) => void — o Mestre pintou terreno
    this.fog = null;        // névoa de guerra (rooms.scene_env.fog_maps)
    this.onFogChange = null; // (mapKey, cells) => void — salvar a névoa (só o Mestre)
    this.isVisionToken = () => false; // personagem de jogador (descobre a névoa)? definido pelo Room.jsx
    this.propsLocked = false; // cenário travado (rooms.scene_env.props_locked): não arrasta sem querer
    this.floaters = [];    // números de dano subindo

    // Modo leve (por aparelho): menos efeitos para máquinas fracas.
    this.lowPower = readLowPower();

    this.tickTokens = this.tickTokens.bind(this);
    this.fps = { frames: 0, time: 0, value: 60, slowSince: 0, warned: false };
    this.onSlow = null; // (fps) => void — o Room mostra a sugestão de modo leve

    // Estado do arraste da câmera
    this.isDragging = false;
    this.lastPos = null;

    // Controle de ciclo de vida (o React StrictMode monta/desmonta 2x em dev)
    this.isReady = false;
    this.isDestroyed = false;

    this.handleContextMenu = this.handleContextMenu.bind(this);
    this.handleWheel = this.handleWheel.bind(this);
  }

  async init(roomData) {
    const app = new PIXI.Application();
    this.app = app;

    // Celular: tela de densidade 3 = 9× mais pixels. Limitar a densidade é o que mais alivia.
    this.isMobile = isMobileDevice();
    await app.init({
      resizeTo: this.container, // acompanha o tamanho da div automaticamente
      background: 0x111111,
      backgroundAlpha: 0.99, // canvas com transparência (o mapa 3D usa); logo abaixo volta a ser opaco
      preference: 'webgl',
      antialias: !this.isMobile, // no celular o antialias custa caro e quase não se vê
      autoDensity: true,
      resolution: this.pickResolution(),
      powerPreference: 'high-performance',
    });

    // Se o componente foi desmontado enquanto o Pixi iniciava, descarta tudo.
    if (this.isDestroyed) {
      app.destroy(true, { children: true });
      return;
    }

    app.renderer.background.alpha = 1;
    const canvas = app.canvas;
    canvas.style.position = 'absolute';
    canvas.style.inset = '0';
    canvas.style.touchAction = 'none'; // evita scroll/zoom do navegador no celular
    canvas.style.userSelect = 'none';
    canvas.style.webkitUserSelect = 'none';
    canvas.style.webkitTouchCallout = 'none'; // sem o menu "salvar imagem" ao segurar o dedo
    this.container.appendChild(canvas);

    // Render group: mover/zoom da câmera vira uma única transformação na GPU (PixiJS v8).
    this.viewport = new PIXI.Container({ isRenderGroup: true });
    this.viewport.eventMode = 'static';
    this.viewport.hitArea = new PIXI.Rectangle(-200000, -200000, 400000, 400000);
    this.viewport.sortableChildren = true; // profundidade: zIndex = posição dos pés

    // Camada dos HUDs (nomes e barras): sempre por cima de personagens e cenário.
    this.hudLayer = new PIXI.Container();
    this.hudLayer.zIndex = HUD_Z;
    this.hudLayer.eventMode = 'none';
    this.viewport.addChild(this.hudLayer);
    app.stage.addChild(this.viewport);

    // Planejador de movimento (área alcançável, caminho, contador de blocos).
    this.planner = new MovePlanner(this);
    this.targeting = new TargetPicker(this);
    this.terrain = new Terrain(this);
    this.terrain.onChange = (cells) => this.onTerrainChange?.(cells);
    this.marks = new Marks(this); // ping e seta no mapa
    this.selecao = new Selecao(this); // 🔲 vários personagens andando juntos
    this.fog = new Fog(this);
    this.fog.onChange = (key, cells) => {
      this.onFogChange?.(key, cells);
      this.emitFlags();
    };
    this.dangerZone = new DangerZone(this);
    this.attackFx = new AttackFx(this);
    this.cena = new CenaPecas(this); // 🧱 peças do cenário (árvores, muros, casas…)
    this.propFx = new PropFx(this);
    this.blood = new Blood(this); // sangue dos golpes (gotas e manchas no chão)
    app.ticker.maxFPS = this.pickMaxFps();

    // Clima e horário (chuva, neve, noite…), entre os tokens e o HUD.
    this.atmosphere = new Atmosphere(this);
    this.atmosphere.setEnv(roomData?.scene_env);

    // Marcadores das luzes (só o Mestre vê, enquanto edita as luzes).
    this.lightMarkerLayer = new PIXI.Container();
    this.lightMarkerLayer.zIndex = HUD_Z + 1;
    this.lightMarkerLayer.visible = false;
    this.viewport.addChild(this.lightMarkerLayer);
    this.handleResize = () => this.atmosphere?.resize();
    app.renderer.on('resize', this.handleResize);

    this.gridSize = roomData?.grid_size || 64;
    this.activeMapId = roomData?.scene_env?.active_map_id || null;
    this.terrain.setCells(terrainFor(roomData?.scene_env, this.activeMapId));
    this.propsLocked = Boolean(roomData?.scene_env?.props_locked);
    this.fog.setMaps(roomData?.scene_env?.fog_maps);

    this.envCena = roomData?.scene_env || null;
    await this.loadGround(roomData);
    if (this.isDestroyed) return;

    this.setupCamera();
    canvas.addEventListener('contextmenu', this.handleContextMenu);
    app.ticker.add(this.tickTokens);

    this.isReady = true;
    setActiveEngine(this); // o que for adicionado aparece no meio desta tela
  }

  // ---------------------------------------------------------------
  // Chão: imagem única (rooms.map_url), mapa por pedaços (rooms.map_layout)
  // ou o tabuleiro padrão. Pode ser trocado sem recarregar a sala.
  // ---------------------------------------------------------------

  async loadGround(roomData) {
    this.blood?.clear(); // mapa novo, chão limpo
    // Só o pedido mais novo vale: trocar de mapa (ou 2D/3D) no meio do carregamento não deixa dois chãos.
    this.chaoVez = (this.chaoVez || 0) + 1;
    const vez = this.chaoVez;
    const velho = () => this.isDestroyed || vez !== this.chaoVez;
    this.chaoSala = { map_url: roomData?.map_url || null, map_layout: roomData?.map_layout || null };
    this.cena?.atualizar(this.envCena, this.activeMapId, this.chaoSala.map_url);
    const chaoUrl = this.urlDoChao();
    this.chaoUrl = chaoUrl;
    const layout = roomData?.map_layout;
    const hasTiles = layout && Object.keys(layout.tiles || {}).length > 0;

    if (hasTiles) {
      this.tiledMap = new TiledMap(this, layout, GROUND_Z);
      this.drawGrid(this.tiledMap.width, this.tiledMap.height);
      this.tiledMap.update(true); // carrega já o que está na tela
      return;
    }

    const repete = chaoRepetido(chaoUrl);
    if (repete) {
      try {
        const textura = await PIXI.Assets.load(repete.url);
        if (velho()) return;
        const [width, height] = [repete.cols * this.gridSize, repete.rows * this.gridSize];
        const chao = new PIXI.TilingSprite({ texture: textura, width, height });
        chao.zIndex = GROUND_Z;
        this.viewport.addChild(chao);
        this.groundSprite = chao;
        this.drawGrid(width, height);
        return;
      } catch (error) {
        console.warn('Chão que se repete não carregou:', error);
        if (velho()) return;
      }
    }

    if (chaoUrl && !repete) {
      // Imagem única: reduzida para o limite do aparelho (maior que isso fica PRETA no celular),
      // mas desenhada no tamanho original para os tokens continuarem no lugar.
      try {
        const maxSize = groundLimit(this.app.renderer, { lowPower: this.lowPower });
        const result = await loadGroundTexture(chaoUrl, { maxSize });
        if (velho()) { releaseGroundTexture(result.key); return; }
        const sprite = new PIXI.Sprite(result.texture);
        sprite.width = result.width;
        sprite.height = result.height;
        sprite.zIndex = GROUND_Z; // chão: sempre atrás de personagens e itens
        this.viewport.addChild(sprite);
        this.groundSprite = sprite;
        this.groundTextureKey = result.key;
        this.drawGrid(result.width, result.height);
        return;
      } catch (error) {
        console.warn('Mapa: usando o carregamento antigo.', error);
        if (velho()) return;
      }

      try {
        const texture = await PIXI.Assets.load(chaoUrl);
        if (velho()) return;

        const sprite = new PIXI.Sprite(texture);
        sprite.zIndex = GROUND_Z; // chão: sempre atrás de personagens e itens
        this.viewport.addChild(sprite);
        this.groundSprite = sprite;
        this.drawGrid(sprite.width, sprite.height);
        return;
      } catch (error) {
        console.warn('Erro ao carregar mapa:', error);
        if (velho()) return;
      }
    }

    this.drawDefaultBoard();
  }

  /** Endereço do chão: com as peças em pé, o desenho limpo (sem os objetos pintados). */
  urlDoChao() {
    const cena = this.cena?.atual;
    const limpo = cena?.chao && (!cena.pintada || this.vista3d);
    return limpo ? cena.chao : this.chaoSala?.map_url || null;
  }

  /** A cena mudou, ou entrou/saiu do 3D: refaz as peças e troca o chão se for outro desenho. */
  async atualizarCena(env = this.envCena, trocouVista = false) {
    this.envCena = env;
    if (!this.cena || !this.chaoSala) return;
    const mudou = this.cena.atualizar(env, this.activeMapId, this.chaoSala.map_url);
    if (trocouVista && !mudou) this.cena.desenhar2D();
    if (mudou) this.fog?.revealAroundPlayers(true);
    const temPedacos = Object.keys(this.chaoSala.map_layout?.tiles || {}).length > 0;
    if (temPedacos || this.urlDoChao() === this.chaoUrl) return;
    const antigo = { sprite: this.groundSprite, chave: this.groundTextureKey };
    this.groundSprite = null;
    this.groundTextureKey = null;
    await this.loadGround(this.chaoSala); // o antigo só sai quando o novo chegou: sem piscar
    antigo.sprite?.destroy();
    if (antigo.chave) releaseGroundTexture(antigo.chave);
  }

  /** O montador gravou: a cena da sala passa a ser a que já está na tela. */
  atualizarCenaMontada(env) {
    this.envCena = env;
    if (!this.montador) this.atualizarCena(env);
  }

  /** Troca o mapa ao vivo (o Mestre mudou o mapa). Tokens continuam no lugar. */
  async reloadGround(roomData) {
    if (!this.isReady) return;

    // Imagens que o mapa novo continua usando ficam na memória.
    const keepUrls = new Set(Object.values(roomData?.map_layout?.tiles || {}));
    if (roomData?.map_url) keepUrls.add(roomData.map_url);

    this.clearGround(keepUrls);
    await this.loadGround(roomData);
    this.mapaTrocadoEm = performance.now();
    this.focarMapa();
  }

  /**
   * Câmera ao abrir um mapa: no seu personagem (se ele estiver dentro do mapa); se não, no meio do mapa.
   * Antes a câmera ficava onde estava e era preciso caçar o mapa no preto.
   */
  focarMapa() {
    const size = this.groundSize;
    if (!size?.width || !size?.height) return;
    const dentro = (t) => t.container.x >= 0 && t.container.y >= 0 && t.container.x <= size.width && t.container.y <= size.height;
    const meu = Object.values(this.tokens).find((t) => {
      const owner = this.characters?.[t.data?.character_id]?.owner_id;
      return owner && this.playerId && owner === this.playerId && t.container.visible !== false && dentro(t);
    });
    if (meu) this.centerOn(meu.container.x, meu.container.y);
    else this.centerOn(size.width / 2, size.height / 2);
  }

  clearGround(keepUrls = null) {
    this.tiledMap?.destroy(keepUrls);
    this.tiledMap = null;
    this.groundSprite?.destroy();
    this.groundSprite = null;
    if (this.groundTextureKey) releaseGroundTexture(this.groundTextureKey);
    this.groundTextureKey = null;
    this.grid?.destroy();
  }

  drawGrid(width, height) {
    this.groundSize = { width, height }; // tamanho do mapa aberto (câmera ao trocar de mapa)
    if (!this.grid) this.grid = new Grid(this, this.gridSize);
    this.grid.draw(width, height);
    this.fog?.setBounds(width, height); // a névoa cobre o mapa inteiro
  }

  drawDefaultBoard() {
    const mapWidth = 3000;
    const mapHeight = 3000;

    const background = new PIXI.Graphics();
    background.rect(0, 0, mapWidth, mapHeight);
    background.fill(0x1a2e1a);
    background.stroke({ width: 4, color: 0xff0000, alpha: 0.5 });
    background.zIndex = GROUND_Z;
    this.viewport.addChild(background);
    this.groundSprite = background;

    this.drawGrid(mapWidth, mapHeight);
  }

  // ---------------------------------------------------------------
  // Identificação de token sob o cursor
  // ---------------------------------------------------------------

  /**
   * Usa o hit test do próprio PixiJS (o mesmo que faz o clique esquerdo
   * funcionar) para descobrir qual token está sob a posição da tela.
   */
  getTokenAt(clientX, clientY) {
    if (!this.isReady) return null;

    const point = new PIXI.Point();
    this.app.renderer.events.mapPositionToPoint(point, clientX, clientY);

    let target = this.app.renderer.events.rootBoundary.hitTest(point.x, point.y);

    // Sobe na árvore até achar o container marcado como token.
    while (target) {
      if (target.tokenId) return this.tokens[target.tokenId] ?? null;
      target = target.parent;
    }

    return null;
  }

  handleContextMenu(event) {
    this.lastContextMenuAt = performance.now(); // Android dispara isto ao segurar o dedo
    // Mira de ataque aberta: o clique direito cancela.
    if (this.targeting?.isActive) {
      event.preventDefault();
      this.targeting.cancel();
      return;
    }

    // Modo "caminho": o clique direito desfaz a última curva.
    if (this.planner?.isTapMode) {
      event.preventDefault();
      this.planner.undoWaypoint();
      return;
    }

    const token = this.getTokenAt(event.clientX, event.clientY);

    // Área vazia ou token sem permissão: menu normal do navegador.
    if (!token || !this.canMoveToken(token.data)) return;

    event.preventDefault();

    this.isDragging = false;
    this.lastPos = null;

    this.onTokenContextMenu?.(token.data, {
      x: event.clientX,
      y: event.clientY,
    });
  }

  // ---------------------------------------------------------------
  // Tokens
  // ---------------------------------------------------------------

  /**
   * Itens de cenário e NPCs pertencem a um mapa (sprite.mapId); só aparecem quando
   * esse mapa está em uso. Sem mapId (personagens dos jogadores, itens antigos):
   * aparecem em qualquer mapa.
   */
  onActiveMap(row) {
    const mapId = row?.sprite?.mapId;
    return !mapId || !this.activeMapId || mapId === this.activeMapId;
  }

  /** Troca o mapa em uso: mostra os tokens dele e esconde os dos outros. */
  setActiveMap(mapId) {
    const next = mapId || null;
    if (next === this.activeMapId) return;
    this.activeMapId = next;
    Object.values(this.tokenRows).forEach((row) => this.upsertToken(row));
    // Luzes e terreno também são de cada mapa.
    this.refreshLightMarkers?.();
    window.dispatchEvent(new CustomEvent('vtt:active-map', { detail: { id: next } }));
    if (this.atmosphere?.env) this.terrain?.setCells(terrainFor(this.atmosphere.env, next));
    this.fog?.load(true); // cada mapa tem a sua névoa
    this.emitFlags();
  }

  upsertToken(tokenData) {
    if (!this.viewport || !tokenData?.id) return;
    const eraOculto = Boolean(this.tokenRows[tokenData.id]?.is_hidden);
    this.tokenRows[tokenData.id] = tokenData;
    if (eraOculto !== Boolean(tokenData.is_hidden)) window.dispatchEvent(new CustomEvent('vtt:ocultos'));

    // Fora do mapa em uso, ou NPC oculto pelo Mestre (jogador não recebe nada).
    if (!this.onActiveMap(tokenData) || (tokenData.is_hidden && !this.isGM)) {
      this.destroyTokenVisual(tokenData.id);
      return;
    }

    const existing = this.tokens[tokenData.id];

    if (existing) {
      existing.updateData(tokenData);
      this.ajustarCliqueCenario(existing);
    } else {
      this.tokens[tokenData.id] = new Token(this, tokenData, this.gridSize);
      this.ajustarCliqueCenario(this.tokens[tokenData.id]);
      if (tokenData.character_id) window.dispatchEvent(new CustomEvent('vtt:character')); // retrato na barra
    }

    const token = this.tokens[tokenData.id];
    token.setTurnHighlight(this.isTurnToken(token));
    if (this.fog) token.hud.renderable = !this.fog.hidesToken(token); // nome/barra de quem está na névoa
  }

  // ---------------------------------------------------------------
  // Destaque de turno (combate)
  // ---------------------------------------------------------------

  /** target: { characterId, tokenId } do combatente da vez, ou null para apagar. */
  setTurnHighlight(target) {
    this.turnTarget = {
      characterId: target?.characterId || null,
      tokenId: target?.tokenId || null,
    };
    Object.values(this.tokens).forEach((token) => token.setTurnHighlight(this.isTurnToken(token)));
  }

  isTurnToken(token) {
    const { characterId, tokenId } = this.turnTarget;
    if (tokenId && token.data.id === tokenId) return true;
    // Os clones do dono da vez acendem junto: senão o destaque entregava quem é o original.
    const dono = characterId || this.tokens[tokenId]?.data?.character_id || this.tokenRows[tokenId]?.character_id;
    if (dono && token.data.sprite?.clone?.dono === dono) return true;
    return Boolean(characterId && token.data.character_id === characterId);
  }

  removeToken(tokenId) {
    const eraOculto = Boolean(this.tokenRows[tokenId]?.is_hidden);
    delete this.tokenRows[tokenId];
    if (eraOculto) window.dispatchEvent(new CustomEvent('vtt:ocultos'));
    this.destroyTokenVisual(tokenId);
  }

  destroyTokenVisual(tokenId) {
    const token = this.tokens[tokenId];
    if (!token) return;

    token.destroy();
    delete this.tokens[tokenId];
  }

  /** Animações (respirar, andar, vento, fogo) — roda a cada quadro. */
  tickTokens(ticker) {
    this.measureFps(ticker.deltaMS);
    const deltaMS = Math.min(ticker.deltaMS, 100); // evita "pulos" ao voltar de outra aba
    Object.values(this.tokens).forEach((token) => token.tick(deltaMS));
    this.tiledMap?.update(); // carrega/descarrega pedaços do mapa conforme a câmera
    this.atmosphere?.tick(deltaMS);
    this.tickFloaters(deltaMS);
    this.dangerZone?.tick(deltaMS);
    this.attackFx?.tick(deltaMS);
    this.propFx?.tick(deltaMS);
    this.blood?.tick(deltaMS);
    this.fog?.tick(deltaMS);
    this.marks?.tick(deltaMS);
  }

  // ---------------------------------------------------------------
  // Mira de ataque e números de dano
  // ---------------------------------------------------------------

  /** opts: { attackerTokenId, rangeBlocks, isValid, onPick, onCancel } */
  startTargeting(opts) {
    this.planner?.cancel();
    return this.targeting?.start(opts) ?? false;
  }

  cancelTargeting() {
    this.targeting?.clear();
  }

  /** Botão "Mover": abre o modo caminho (tocar nos blocos) sem precisar tocar no boneco. */
  planejarMovimento(tokenId) {
    const token = this.tokens[tokenId];
    if (!token || !this.planner || !this.canMoveToken(token.data)) return false;
    this.planner.cancel();
    token.moveOrigin = { x: token.container.x, y: token.container.y };
    if (!this.planner.start(token)) return false;
    this.planner.plan.tapMode = true;
    this.planner.draw();
    return true;
  }

  /** Texto que sobe em cima do token e some (ex.: "−9", "Esquivou!"). */
  /**
   * Genjutsu pegou no alvo: ondas roxas em volta dele para todos; se o alvo é o personagem
   * DESTE jogador, a tela dele treme, muda de cor e borra por ~2 s (a ilusão).
   */
  efeitoGenjutsu(tokenId) {
    const token = this.tokens[tokenId];
    if (token && this.attackFx?.ring) {
      const { x, y } = token.container;
      [0, 260, 520].forEach((atraso) => setTimeout(() => {
        if (this.vista3d) { const p = this.vista3d.golpes.ancora(tokenId); if (p) this.vista3d.golpes.anel(p, 0xa855f7, 1.6, { dur: 700, emPe: true }); return; }
        try { this.attackFx.ring(x, y - this.gridSize * 0.4, 0xa855f7, this.gridSize * 1.6, 700); } catch { /* sem efeito */ }
      }, atraso));
    }
    const ficha = token ? this.characters?.[token.data?.character_id] : null;
    if (!ficha || !this.playerId || ficha.owner_id !== this.playerId) return;
    const reduz = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const veu = document.createElement('div');
    veu.setAttribute('aria-hidden', 'true');
    Object.assign(veu.style, {
      position: 'fixed', inset: '0', zIndex: '9999', pointerEvents: 'none',
      background: 'radial-gradient(ellipse at center, rgba(168,85,247,0) 35%, rgba(88,28,135,0.55) 100%)',
      backdropFilter: 'hue-rotate(250deg) saturate(1.7)',
      WebkitBackdropFilter: 'hue-rotate(250deg) saturate(1.7)',
    });
    document.body.appendChild(veu);
    const quadros = reduz
      ? [{ opacity: 0 }, { opacity: 1 }, { opacity: 0 }]
      : [
        { opacity: 0, transform: 'scale(1) rotate(0deg)', backdropFilter: 'hue-rotate(0deg) blur(0px)' },
        { opacity: 1, transform: 'scale(1.03) rotate(-0.6deg)', backdropFilter: 'hue-rotate(250deg) blur(2px) saturate(1.7)', offset: 0.25 },
        { opacity: 1, transform: 'scale(0.99) rotate(0.6deg)', backdropFilter: 'hue-rotate(120deg) blur(3px) saturate(1.7)', offset: 0.55 },
        { opacity: 0, transform: 'scale(1) rotate(0deg)', backdropFilter: 'hue-rotate(0deg) blur(0px)' },
      ];
    const anim = veu.animate(quadros, { duration: reduz ? 900 : 2200, easing: 'ease-in-out' });
    const tirar = () => veu.remove();
    anim.onfinish = tirar;
    setTimeout(tirar, 3000);
    navigator.vibrate?.([40, 60, 40]);
  }

  /** Selo do clã (carimbo vermelho com o nome) em cima de quem usou uma técnica de clã. */
  mostrarSeloCla(tokenId, cla) {
    const token = this.tokens[tokenId];
    if (!token || !this.viewport || !cla) return;
    if (this.vista3d) { this.vista3d.selo(token, String(cla).toUpperCase()); return; }
    const g = this.gridSize;
    const selo = new PIXI.Container();
    const texto = new PIXI.Text({
      text: String(cla).toUpperCase(),
      style: { fontFamily: 'Shippori Mincho B1, Georgia, serif', fontSize: 16, fontWeight: '800', fill: 0xfbf4e4, letterSpacing: 1 },
      resolution: 2,
    });
    texto.anchor.set(0.5);
    const w = texto.width + 18;
    const h = texto.height + 10;
    const fundo = new PIXI.Graphics()
      .roundRect(-w / 2, -h / 2, w, h, 4).fill({ color: 0xb3261e, alpha: 0.95 })
      .roundRect(-w / 2 + 3, -h / 2 + 3, w - 6, h - 6, 3).stroke({ width: 1.5, color: 0xfbf4e4, alpha: 0.85 });
    selo.addChild(fundo, texto);
    selo.zIndex = 1e9 - 1;
    selo.eventMode = 'none';
    const topo = token.mode === 'disc' ? -g * 0.5 : (token.footY || 0) - (token.heightPx || g);
    selo.position.set(token.container.x, token.container.y + topo - g * 0.55);
    selo.rotation = -0.06;
    this.viewport.addChild(selo);
    const inicio = performance.now();
    const passo = () => {
      const t = performance.now() - inicio;
      if (selo.destroyed) return;
      // Carimbo: cai grande e assenta (0–220 ms), fica, e some subindo (1400–1900 ms).
      const s = t < 220 ? 2.2 - 1.2 * (t / 220) : 1;
      selo.scale.set(s);
      selo.alpha = t < 1400 ? 1 : Math.max(0, 1 - (t - 1400) / 500);
      if (t > 1400) selo.y -= 0.4;
      if (t >= 1900) { this.app.ticker.remove(passo); selo.destroy({ children: true }); }
    };
    this.app.ticker.add(passo);
  }

  /**
   * Kuchiyose (como no anime): círculo de selos no chão de quem invoca e um
   * "puff" de fumaça branca onde cada criatura aparece.
   */
  efeitoKuchiyose({ tokenId, pontos = [] } = {}) {
    if (!this.viewport || !this.app) return;
    const g = this.gridSize;
    const invocador = this.tokens[tokenId];
    const camada = new PIXI.Container();
    camada.zIndex = 1e9 - 2;
    camada.eventMode = 'none';
    this.viewport.addChild(camada);

    // Círculo de selos no chão (tinta preta com raios e kanji), embaixo de quem invoca.
    let circulo = null;
    if (invocador) {
      circulo = new PIXI.Container();
      const pe = invocador.mode === 'disc' ? 0 : invocador.footY || 0;
      circulo.position.set(invocador.container.x, invocador.container.y + pe);
      circulo.scale.set(1, this.vista3d ? 1 : 0.42); // no 3D quem achata é a câmera
      const tinta = new PIXI.Graphics()
        .circle(0, 0, g * 1.1).stroke({ width: 3, color: 0x111111, alpha: 0.85 })
        .circle(0, 0, g * 0.95).stroke({ width: 1.5, color: 0x111111, alpha: 0.7 })
        .circle(0, 0, g * 0.25).fill({ color: 0x111111, alpha: 0.75 });
      for (let i = 0; i < 12; i += 1) {
        const a = (i / 12) * Math.PI * 2;
        tinta.moveTo(Math.cos(a) * g * 0.3, Math.sin(a) * g * 0.3)
          .lineTo(Math.cos(a) * g * (i % 2 ? 1.5 : 1.85), Math.sin(a) * g * (i % 2 ? 1.5 : 1.85))
          .stroke({ width: i % 2 ? 2 : 3, color: 0x111111, alpha: 0.8 });
      }
      circulo.addChild(tinta);
      ['口', '寄', 'せ', '契', '約', '印'].forEach((k, i) => {
        const a = (i / 6) * Math.PI * 2;
        const t = new PIXI.Text({ text: k, style: { fontFamily: 'Shippori Mincho B1, Georgia, serif', fontSize: 15, fontWeight: '800', fill: 0x111111 }, resolution: 2 });
        t.anchor.set(0.5);
        t.position.set(Math.cos(a) * g * 0.66, Math.sin(a) * g * 0.66);
        circulo.addChild(t);
      });
      circulo.zIndex = (invocador.container.zIndex || 0) - 1;
      this.viewport.addChild(circulo);
    }

    // Fumaça: bolas brancas que crescem e somem.
    const nuvens = [];
    const lugares = pontos.length ? pontos : (invocador ? [{ x: invocador.container.x, y: invocador.container.y }] : []);
    const qtd = this.lowPower ? 9 : 18;
    if (this.vista3d) this.vista3d.golpes.puff(lugares);
    else lugares.forEach((p) => {
      for (let i = 0; i < qtd; i += 1) {
        const a = Math.random() * Math.PI * 2;
        const raio = g * (0.2 + Math.random() * 0.16);
        const bola = new PIXI.Graphics().circle(0, 0, raio)
          .fill({ color: i % 3 ? 0xf4f4f5 : 0xe4e4e7, alpha: 0.97 })
          .circle(0, 0, raio).stroke({ width: 2, color: 0xa1a1aa, alpha: 0.6 });
        const x0 = p.x + Math.cos(a) * g * 0.15;
        const y0 = p.y - g * 0.45 + Math.sin(a) * g * 0.1;
        bola.position.set(x0, y0);
        bola.scale.set(0.2);
        camada.addChild(bola);
        nuvens.push({ bola, x0, y0, vx: Math.cos(a) * g * (0.45 + Math.random() * 0.55), vy: Math.sin(a) * g * 0.35 - g * (0.15 + Math.random() * 0.35), atraso: Math.random() * 120 });
      }
    });

    const inicio = performance.now();
    const passo = () => {
      const t = performance.now() - inicio;
      nuvens.forEach((n) => {
        const u = Math.max(0, t - n.atraso) / 1000;
        const sai = 1 - Math.exp(-u * 4); // "puff": abre rápido e para
        n.bola.x = n.x0 + n.vx * sai;
        n.bola.y = n.y0 + n.vy * sai - u * g * 0.12;
        n.bola.scale.set(0.2 + sai * 1.3);
        n.bola.alpha = u < 1 ? 1 : Math.max(0, 1 - (u - 1) / 1);
      });
      if (circulo && !circulo.destroyed) {
        circulo.alpha = t < 250 ? t / 250 : t < 2300 ? 1 : Math.max(0, 1 - (t - 2300) / 700);
      }
      if (t >= 3100) {
        this.app.ticker.remove(passo);
        camada.destroy({ children: true });
        if (circulo && !circulo.destroyed) circulo.destroy({ children: true });
      }
    };
    this.app.ticker.add(passo);
  }

  /** Animação de jutsu que não é ataque (canvas/EfeitosVisuais.js). */
  efeitoVisual(visual, tokenId) {
    tocarEfeito(this, visual, tokenId);
  }

  /**
   * 🎬 Modo cinema (pedido do Gabriel, 05/12): enquanto grava, o mapa fica com cara de filme —
   * somem nomes, barras, quadrados de caminho/alcance, zona de perigo e avisos. Tudo continua
   * funcionando (só fica invisível); números de dano e efeitos continuam aparecendo.
   */
  /**
   * 🧊 Liga ou desliga o mapa em 3D (Vista3D.js, baixado só na primeira vez).
   * Se o aparelho recusar, o erro sobe e a mesa continua no 2D.
   */
  async setVista3D(ligar) {
    this.querVista3D = Boolean(ligar);
    if (!ligar) {
      const estava = Boolean(this.vista3d);
      this.vista3d?.destroy();
      if (estava) this.atualizarCena(this.envCena, true);
      if (this.app?.ticker) this.app.ticker.maxFPS = this.pickMaxFps();
      return;
    }
    if (this.vista3d) return;
    const { Vista3D } = await import('./Vista3D.js');
    // Enquanto baixava, a pessoa pode ter desligado ou saído da mesa.
    if (!this.querVista3D || this.vista3d || !this.isReady || this.isDestroyed) return;
    this.vista3d = new Vista3D(this);
    this.atualizarCena(this.envCena, true);
    this.app.ticker.maxFPS = this.pickMaxFps();
    this.fps.warned = false;
    this.fps.slowSince = 0;
  }

  setCinema(on) {
    const liga = Boolean(on);
    if (this.cinema === liga) return;
    this.cinema = liga;
    const camadas = [this.planner?.layer, this.planner?.labelLayer, this.targeting?.area, this.targeting?.arc, this.dangerZone?.layer];
    camadas.forEach((c) => { if (c && !c.destroyed) c.alpha = liga ? 0 : 1; });
    Object.values(this.tokens || {}).forEach((t) => t?.refreshHud?.());
  }

  showFloatingText(tokenId, text, color = 0xff4444) {
    const token = this.tokens[tokenId];
    if (!token || !this.hudLayer) return;
    if (this.vista3d) { this.vista3d.numero(token, text, color); return; }
    const label = new PIXI.Text({
      text,
      style: { fontSize: 26, fontWeight: '900', fill: color, stroke: { color: 0x000000, width: 5 } },
    });
    label.anchor.set(0.5, 1);
    label.position.set(token.container.x, token.container.y - token.heightPx * 0.9);
    this.hudLayer.addChild(label);
    this.floaters.push({ label, life: 0 });
  }

  tickFloaters(deltaMS) {
    if (!this.floaters.length) return;
    this.floaters = this.floaters.filter((f) => {
      f.life += deltaMS;
      f.label.y -= deltaMS * 0.04;
      f.label.alpha = Math.max(0, 1 - Math.max(0, f.life - 700) / 700);
      if (f.life < 1400) return true;
      f.label.destroy();
      return false;
    });
  }

  // ---------------------------------------------------------------
  // Clima e horário (rooms.scene_env)
  // ---------------------------------------------------------------

  setSceneEnv(env) {
    if (env && 'active_map_id' in env) this.setActiveMap(env.active_map_id);
    this.atmosphere?.setEnv(env);
    if (env && ('cenas3d' in env || 'saved_maps' in env) && !this.montador) this.atualizarCena(env);
    this.refreshLightMarkers();
    this.terrain?.setCells(terrainFor(env, this.activeMapId));
    this.applyFlags(env);
  }

  /**
   * Trava do cenário e névoa. Só mexe se o campo veio junto
   * (o painel de clima manda o scene_env sem estes campos).
   */
  /**
   * Itens de cenário (árvore, pedra…) só recebem clique quando o Mestre pode arrastá-los.
   * Travado (ou para jogadores), o clique atravessa o item e pega o personagem atrás dele.
   */
  ajustarCliqueCenario(apenas = null) {
    const lista = apenas ? [apenas] : Object.values(this.tokens || {});
    const livre = this.isGM && !this.propsLocked;
    lista.forEach((token) => {
      if (!token?.container || token.mode !== 'prop') return;
      token.container.eventMode = livre ? 'static' : 'none';
    });
  }

  applyFlags(env) {
    if (!env) return;
    if ('props_locked' in env) {
      this.propsLocked = Boolean(env.props_locked);
      this.ajustarCliqueCenario();
    }
    if ('fog_maps' in env) this.fog?.setMaps(env.fog_maps);
    if ('props_locked' in env || 'fog_maps' in env) this.emitFlags();
  }

  /** Avisa os painéis (trava do cenário, névoa) que algo mudou. */
  emitFlags() {
    window.dispatchEvent(new CustomEvent('vtt:scene-flags'));
  }

  /** Mestre pintando a névoa: { editing, mode: 'reveal' | 'hide', brush: 1 | 3 | 5 }. */
  setFogEditing(opts) {
    if (opts?.editing) this.terrain?.setEditing({ editing: false });
    this.fog?.setEditing(opts);
    if (this.app?.canvas) this.app.canvas.style.cursor = this.fog?.editing ? 'crosshair' : '';
  }

  // ---------------------------------------------------------------
  // Terreno difícil e zona de perigo
  // ---------------------------------------------------------------

  /** Mestre pintando terreno: { editing, mode: 'add' | 'erase' }. */
  setTerrainEditing(opts) {
    if (opts?.editing) this.fog?.setEditing({ editing: false });
    this.terrain?.setEditing(opts);
    if (this.app?.canvas) this.app.canvas.style.cursor = this.terrain?.editing ? 'cell' : '';
  }

  /** Animação de ataque: { from, to: [tokenIds], element, shape, hit: [bool] } (ver AttackFx.js). */
  playAttack(opts) {
    try { (this.vista3d?.golpes || this.attackFx)?.play(opts); } catch (error) { console.warn('Animação de ataque falhou:', error); }
    try { playAttackSound(opts); } catch { /* sem som neste aparelho */ }
  }

  setDangerZone(on) {
    this.dangerZone?.setEnabled(on);
  }

  // ---------------------------------------------------------------
  // Modo leve (salvo no aparelho, não na sala)
  // ---------------------------------------------------------------

  /**
   * Pausa o desenho do mapa enquanto algo cobre a tela inteira (ex.: ficha completa aberta).
   * Sem isso o mapa continua animando por trás e deixa a ficha e os catálogos pesados.
   * Vários motivos podem pausar ao mesmo tempo; volta quando não sobrar nenhum.
   */
  pausarDesenho(motivo, ligado) {
    this.pausas = this.pausas || new Set();
    if (ligado) this.pausas.add(motivo); else this.pausas.delete(motivo);
    if (!this.app?.ticker) return;
    if (this.pausas.size) this.app.ticker.stop(); else this.app.ticker.start();
  }

  setLowPower(on) {
    this.lowPower = Boolean(on);
    try { window.localStorage.setItem('vtt_modo_leve', this.lowPower ? '1' : '0'); } catch { /* sem localStorage */ }
    if (this.app) {
      this.app.ticker.maxFPS = this.pickMaxFps();
      // Densidade da tela também muda (modo leve = 1×).
      const resolution = this.pickResolution();
      if (this.vista3d) this.vista3d.ajustarTamanho();
      else if (this.app.renderer.resolution !== resolution) {
        this.app.renderer.resolution = resolution;
        this.app.resize();
      }
    }
    this.fps.slowSince = 0;
    this.atmosphere?.rebuildWeather();
  }

  /** Densidade de pixels: PC até 2×, celular até 1,5×, modo leve 1×. */
  pickResolution() {
    const dpr = window.devicePixelRatio || 1;
    if (this.lowPower) return 1;
    return Math.min(dpr, this.isMobile ? 1.5 : 2);
  }

  /** Quadros por segundo: PC livre (até a taxa da tela), celular 60, modo leve 30. */
  pickMaxFps() {
    return this.lowPower ? 31 : this.isMobile || this.vista3d ? 62 : 0; // 1 ou 2 a mais: em tela de 60 Hz, limite justo pula quadros
  }

  /**
   * Medidor de desempenho: se ficar abaixo de ~22 FPS por 6 s seguidos (fora do modo leve),
   * avisa o Room para sugerir o modo leve.
   */
  measureFps(deltaMS) {
    const fps = this.fps;
    fps.frames += 1;
    fps.time += deltaMS;
    if (fps.time < 1000) return;
    fps.value = Math.round((fps.frames * 1000) / fps.time);
    fps.frames = 0;
    fps.time = 0;
    if ((this.lowPower && !this.vista3d) || document.hidden) { fps.slowSince = 0; return; }
    // No 3D a nitidez baixa sozinha primeiro; só avisa se nem assim resolveu.
    if (this.vista3d && !this.vista3d.noMinimo) { fps.slowSince = 0; return; }
    const now = performance.now();
    if (fps.value < 22) {
      if (!fps.slowSince) fps.slowSince = now;
      else if (now - fps.slowSince > 6000 && !fps.warned) {
        fps.warned = true;
        this.onSlow?.(fps.value);
      }
    } else {
      fps.slowSince = 0;
    }
  }

  // ---------------------------------------------------------------
  // Pontos de luz (edição do Mestre)
  // ---------------------------------------------------------------

  /** editing: mostra os marcadores; placing: o próximo clique no mapa cria uma luz. */
  setLightEditing({ editing = false, placing = false } = {}) {
    this.lightEdit = { editing, placing: editing && placing };
    if (this.app?.canvas) this.app.canvas.style.cursor = this.lightEdit.placing ? 'crosshair' : '';
    this.refreshLightMarkers();
  }

  refreshLightMarkers() {
    if (!this.lightMarkerLayer) return;
    const lights = (this.atmosphere?.env.lights || []).filter((l) => lightOnMap(l, this.activeMapId));
    this.lightMarkerLayer.visible = this.lightEdit.editing;

    const seen = new Set();
    lights.forEach((light, index) => {
      seen.add(light.id);
      let marker = this.lightMarkers[light.id];
      if (!marker) {
        marker = this.createLightMarker(light.id);
        this.lightMarkers[light.id] = marker;
      }
      // Durante o arraste a posição local manda (evita "pular" com o eco do banco).
      if (this.draggingLightId !== light.id) marker.position.set(Number(light.x) || 0, Number(light.y) || 0);
      this.drawLightMarker(marker, light, index + 1);
    });

    Object.keys(this.lightMarkers).forEach((id) => {
      if (seen.has(id)) return;
      this.lightMarkers[id].destroy({ children: true });
      delete this.lightMarkers[id];
    });
  }

  createLightMarker(id) {
    const marker = new PIXI.Container();
    marker.eventMode = 'static';
    marker.cursor = 'grab';
    marker.lightId = id;
    marker.ring = new PIXI.Graphics();
    marker.dot = new PIXI.Graphics();
    marker.label = new PIXI.Text({ text: '', style: { fontSize: 13, fontWeight: 'bold', fill: 0x111111 } });
    marker.label.anchor.set(0.5);
    marker.ring.eventMode = 'none';
    marker.addChild(marker.ring, marker.dot, marker.label);
    marker.hitArea = new PIXI.Circle(0, 0, 16);

    marker.on('pointerdown', (event) => {
      if (event.button !== 0) return;
      event.stopPropagation(); // não arrasta a câmera
      this.draggingLightId = id;
      marker.cursor = 'grabbing';
      this.onSelectLight?.(id);
    });
    marker.on('globalpointermove', (event) => {
      if (this.draggingLightId !== id) return;
      const point = this.viewport.toLocal(event.global);
      marker.position.set(point.x, point.y);
    });
    const drop = () => {
      if (this.draggingLightId !== id) return;
      this.draggingLightId = null;
      marker.cursor = 'grab';
      const x = Math.round(marker.x);
      const y = Math.round(marker.y);
      // Mostra a luz no lugar novo na hora, antes do banco responder.
      const lights = this.atmosphere?.env.lights || [];
      const light = lights.find((l) => l.id === id);
      if (light) { light.x = x; light.y = y; }
      this.onMoveLight?.(id, { x, y });
    };
    marker.on('pointerup', drop);
    marker.on('pointerupoutside', drop);

    this.lightMarkerLayer.addChild(marker);
    return marker;
  }

  drawLightMarker(marker, light, number) {
    const color = parseColor(light.color);
    const radiusPx = (Number(light.radius) || 4) * this.gridSize;
    marker.ring.clear()
      .circle(0, 0, radiusPx)
      .stroke({ width: 2, color, alpha: 0.6 });
    marker.dot.clear()
      .circle(0, 0, 14)
      .fill({ color, alpha: 0.95 })
      .stroke({ width: 3, color: 0x111111, alpha: 0.9 });
    marker.label.text = String(number);
  }

  // ---------------------------------------------------------------
  // HUD: o que cada um vê acima dos tokens
  // ---------------------------------------------------------------

  setHud(settings, isGM = this.isGM) {
    this.hudSettings = { ...this.hudSettings, ...(settings || {}) };
    const mudouMestre = this.isGM !== isGM;
    this.isGM = isGM;
    if (mudouMestre) Object.values(this.tokenRows).forEach((row) => row.is_hidden && this.upsertToken(row));
    Object.values(this.tokens).forEach((token) => {
      token.refreshHud();
      // Marcador de efeito solto: só o Mestre vê.
      if (token.sprite.builtin === 'vazio' && token.visual) token.visual.alpha = isGM ? 0.45 : 0;
    });
    this.ajustarCliqueCenario();
    this.fog?.draw(); // Mestre vê a névoa translúcida; jogador, preta
  }

  /**
   * Regra da mesa: o Mestre vê tudo; o dono vê o próprio personagem; os outros veem
   * o que o Mestre liberou — primeiro a escolha para aquele personagem, depois o padrão da mesa.
   */
  hudPermitido(key, characterId = null) {
    if (this.isGM) return true;
    const character = characterId ? this.characters?.[characterId] : null;
    if (character && this.playerId && character.owner_id === this.playerId) return true;
    const escolha = characterId ? this.hudSettings.por_personagem?.[characterId]?.[key] : undefined;
    if (escolha !== undefined && escolha !== null) return Boolean(escolha);
    return Boolean(this.hudSettings[key]);
  }

  /** O que aparece acima do token: a regra da mesa menos o que este aparelho escondeu. */
  canSeeHud(key, characterId = null) {
    if (this.hudLocal[key] === false) return false;
    return this.hudPermitido(key, characterId);
  }

  /** Escolhas locais do jogador (só na tela dele). */
  setHudLocal(local) {
    this.hudLocal = { ...(local || {}) };
    Object.values(this.tokens).forEach((token) => token.refreshHud());
  }

  // ---------------------------------------------------------------
  // Fichas (characters) — quando uma ficha muda, os tokens dela redesenham
  // ---------------------------------------------------------------

  setCharacters(characterList) {
    this.characters = Object.fromEntries(
      (characterList || []).map((character) => [character.id, character])
    );
    Object.values(this.tokens).forEach((token) => {
      token.applyVisual();
      token.refreshHud();
    });
    window.dispatchEvent(new CustomEvent('vtt:character')); // barra de iniciativa
  }

  upsertCharacter(character) {
    if (!character?.id) return;
    this.characters[character.id] = mesclarFicha(this.characters[character.id], character); // o aviso pode vir sem os atributos
    this.refreshTokensOf(character.id);
    window.dispatchEvent(new CustomEvent('vtt:character', { detail: character.id })); // barra de iniciativa
  }

  removeCharacter(characterId) {
    delete this.characters[characterId];
    this.refreshTokensOf(characterId);
  }

  refreshTokensOf(characterId) {
    Object.values(this.tokens)
      .filter((token) => token.data.character_id === characterId)
      .forEach((token) => {
        token.applyVisual(); // o Tamanho pode ter mudado a altura da figura
        token.refreshHud();
      });
  }

  // ---------------------------------------------------------------
  // Câmera (pan com botão esquerdo no vazio + zoom na roda)
  // ---------------------------------------------------------------

  /** Até onde dá para afastar: 0,1 como antes, ou o suficiente para ver o mapa inteiro (mapas enormes). */
  zoomMinimo() {
    const g = this.groundSize;
    const tela = this.app?.screen;
    if (!g || !tela || !g.width || !g.height) return 0.1;
    const caber = Math.min(tela.width / g.width, tela.height / g.height) * 0.9;
    return Math.max(0.005, Math.min(0.1, caber));
  }

  handleWheel(event) {
    event.preventDefault();

    const direction = event.deltaY < 0 ? 1 : -1;
    if (this.vista3d) { this.vista3d.zoom(1 - 0.1 * direction); return; }
    const newScale = this.viewport.scale.x * (1 + 0.1 * direction);
    if (newScale < this.zoomMinimo() || newScale > 4) return;

    const mouseX = event.offsetX;
    const mouseY = event.offsetY;

    const worldX = (mouseX - this.viewport.x) / this.viewport.scale.x;
    const worldY = (mouseY - this.viewport.y) / this.viewport.scale.y;

    this.viewport.scale.set(newScale);
    this.viewport.x = mouseX - worldX * newScale;
    this.viewport.y = mouseY - worldY * newScale;
  }

  setupCamera() {
    this.app.canvas.addEventListener('wheel', this.handleWheel, { passive: false });
    this.setupTouch();

    this.viewport.on('pointerdown', (event) => {
      if (event.button !== 0 || this.montador) return; // montando o cenário: o clique é do Montador3D

      // Modo "colocar luz": o clique cria um ponto de luz em vez de mover a câmera.
      if (this.lightEdit.placing) {
        const point = this.viewport.toLocal(event.global);
        this.onPlaceLight?.({ x: Math.round(point.x), y: Math.round(point.y) });
        return;
      }

      // 🔲 Shift + arrastar no mapa: seleciona um grupo (sem precisar trocar de ferramenta).
      if (event.shiftKey && this.marks && !this.marks.mode && !this.fog?.editing && !this.terrain?.editing && !this.planner?.isTapMode) {
        const point = this.viewport.toLocal(event.global);
        this.marks.tipoAntes = this.marks.tipo;
        this.marks.tipo = 'selecionar';
        this.downPos = null;
        this.marks.begin(point.x, point.y);
        return;
      }

      // Marcar (📍): tocar = ping, arrastar = seta.
      if (this.marks?.mode) {
        const point = this.viewport.toLocal(event.global);
        this.marks.begin(point.x, point.y);
        return;
      }

      // Toque duplo no mapa: ping rápido (sem precisar ligar o 📍).
      const now = performance.now();
      const last = this.lastTap;
      this.lastTap = { t: now, x: event.global.x, y: event.global.y };
      if (last && now - last.t < 350 && Math.hypot(event.global.x - last.x, event.global.y - last.y) < 14
        && !this.fog?.editing && !this.terrain?.editing && !this.planner?.isTapMode && this.marks) {
        this.lastTap = null;
        const point = this.viewport.toLocal(event.global);
        this.marks.begin(point.x, point.y);
        this.marks.end();
        return;
      }

      // Pintando a névoa: arrastar revela (ou cobre) os blocos.
      if (this.fog?.editing) {
        const point = this.viewport.toLocal(event.global);
        this.fog.begin(point.x, point.y);
        return;
      }

      // Pintando terreno difícil: arrastar marca (ou apaga) os blocos.
      if (this.terrain?.editing) {
        const point = this.viewport.toLocal(event.global);
        this.terrain.begin(point.x, point.y);
        return;
      }

      this.isDragging = true;
      this.vista3d?.agarrar(event.client.x, event.client.y);
      this.lastPos = { x: event.global.x, y: event.global.y };
      this.downPos = { x: event.global.x, y: event.global.y };
    });

    // Modo "caminho": um toque (sem arrastar a câmera) marca o bloco.
    this.viewport.on('pointerup', (event) => {
      if (!this.planner?.isTapMode || !this.downPos || event.button !== 0) return;
      const moved = Math.hypot(event.global.x - this.downPos.x, event.global.y - this.downPos.y);
      this.downPos = null;
      if (moved > 6) return;
      const point = this.viewport.toLocal(event.global);
      this.planner.handleTap(point.x, point.y);
    });

    this.viewport.on('pointermove', (event) => {
      if (this.terrain?.isPainting) {
        const point = this.viewport.toLocal(event.global);
        this.terrain.paint(point.x, point.y);
        return;
      }
      if (this.fog?.isPainting) {
        const point = this.viewport.toLocal(event.global);
        this.fog.paint(point.x, point.y);
        return;
      }
      if (this.marks?.isDrawing) {
        const point = this.viewport.toLocal(event.global);
        this.marks.move(point.x, point.y);
        return;
      }
      if (this.planner?.isTapMode && !this.isDragging) {
        const point = this.viewport.toLocal(event.global);
        this.planner.preview(point.x, point.y);
      }
      if (!this.isDragging || !this.lastPos) return;
      if (this.vista3d) { this.vista3d.arrastar(event.client.x, event.client.y); return; }

      this.viewport.x += event.global.x - this.lastPos.x;
      this.viewport.y += event.global.y - this.lastPos.y;
      this.lastPos = { x: event.global.x, y: event.global.y };
    });

    // Clique no mapa vazio (sem arrastar a câmera): desfaz a seleção do grupo.
    this.viewport.on('pointerup', (event) => {
      if (!this.downPos || this.planner?.isTapMode || this.marks?.mode) return;
      if (Math.hypot(event.global.x - this.downPos.x, event.global.y - this.downPos.y) < 6) this.selecao?.limpar();
    });

    const stopDrag = () => {
      this.terrain?.end();
      this.fog?.end();
      this.marks?.end();
      if (this.marks?.tipoAntes) { this.marks.tipo = this.marks.tipoAntes; this.marks.tipoAntes = null; }
      this.isDragging = false;
      this.lastPos = null;
    };

    this.viewport.on('pointerup', stopDrag);
    this.viewport.on('pointerupoutside', stopDrag);
  }

  /** Põe o ponto (do mapa) no meio da tela. */
  centerOn(x, y) {
    if (!this.viewport || !this.app || !Number.isFinite(x) || !Number.isFinite(y)) return;
    if (this.vista3d) { this.vista3d.centrar(x, y); return; }
    const { width, height } = this.app.screen;
    this.viewport.x = width / 2 - x * this.viewport.scale.x;
    this.viewport.y = height / 2 - y * this.viewport.scale.y;
  }

  // ---------------------------------------------------------------
  // Toque (celular): zoom com dois dedos e segurar o dedo no token = menu
  // ---------------------------------------------------------------

  setupTouch() {
    const canvas = this.app.canvas;
    this.touches = new Map();
    this.pinch = null;
    this.longPress = null;

    const local = (e) => {
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };

    this.handleTouchDown = (e) => {
      if (e.pointerType !== 'touch') return;
      // Primeiro dedo de um toque novo: esquece dedos "fantasmas" (o soltar que não chegou,
      // por exemplo quando uma janela apareceu embaixo do dedo). Sem isso, um dedo só dava zoom.
      if (e.isPrimary) {
        this.touches.clear();
        this.pinch = null;
      }
      this.touches.set(e.pointerId, local(e));

      if (this.touches.size === 2) {
        // Dois dedos: começa o zoom e cancela qualquer arraste em andamento.
        this.cancelLongPress();
        this.abortDrags();
        const [a, b] = [...this.touches.values()];
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        this.pinch = {
          dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
          scale: this.viewport.scale.x,
          mid,
          angulo: Math.atan2(b.y - a.y, b.x - a.x),
          world: {
            x: (mid.x - this.viewport.x) / this.viewport.scale.x,
            y: (mid.y - this.viewport.y) / this.viewport.scale.y,
          },
        };
        return;
      }

      // Um dedo parado ~0,55 s em cima de um token abre o menu (no lugar do clique direito).
      if (this.touches.size === 1) {
        const start = { clientX: e.clientX, clientY: e.clientY, at: local(e) };
        this.cancelLongPress();
        this.longPress = {
          start,
          timer: setTimeout(() => this.fireLongPress(start), 550),
        };
      }
    };

    this.handleTouchMove = (e) => {
      if (!this.touches.has(e.pointerId)) return;
      const point = local(e);
      this.touches.set(e.pointerId, point);

      if (this.longPress && Math.hypot(point.x - this.longPress.start.at.x, point.y - this.longPress.start.at.y) > 10) {
        this.cancelLongPress();
      }

      if (this.pinch && this.touches.size >= 2) {
        const [a, b] = [...this.touches.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        if (this.vista3d) {
          // 3D: juntar/afastar = zoom; torcer = girar; os dois dedos para cima/baixo = inclinar.
          const angulo = Math.atan2(b.y - a.y, b.x - a.x);
          const torcao = Math.atan2(Math.sin(angulo - this.pinch.angulo), Math.cos(angulo - this.pinch.angulo));
          this.vista3d.zoom(this.pinch.dist / dist);
          this.vista3d.girar(torcao, (mid.y - this.pinch.mid.y) * 0.005);
          Object.assign(this.pinch, { dist, angulo, mid });
          this.isDragging = false;
          this.lastPos = null;
          return;
        }
        const scale = Math.min(4, Math.max(this.zoomMinimo(), this.pinch.scale * (dist / this.pinch.dist)));
        this.viewport.scale.set(scale);
        // O ponto do mapa entre os dedos continua entre os dedos (zoom + arrastar juntos).
        this.viewport.x = mid.x - this.pinch.world.x * scale;
        this.viewport.y = mid.y - this.pinch.world.y * scale;
        this.isDragging = false;
        this.lastPos = null;
      }
    };

    this.handleTouchUp = (e) => {
      this.touches.delete(e.pointerId);
      if (this.touches.size < 2) this.pinch = null;
      this.cancelLongPress();
    };

    canvas.addEventListener('pointerdown', this.handleTouchDown);
    canvas.addEventListener('pointermove', this.handleTouchMove);
    canvas.addEventListener('pointerup', this.handleTouchUp);
    canvas.addEventListener('pointercancel', this.handleTouchUp);
    // O dedo pode ser solto fora do mapa (em cima de um botão ou aviso): escuta a janela também.
    window.addEventListener('pointerup', this.handleTouchUp);
    window.addEventListener('pointercancel', this.handleTouchUp);
  }

  cancelLongPress() {
    if (this.longPress) clearTimeout(this.longPress.timer);
    this.longPress = null;
  }

  fireLongPress(start) {
    this.longPress = null;
    if (this.touches.size !== 1) return;
    // O Android já abre o menu sozinho (evento contextmenu): não abre duas vezes.
    if (performance.now() - (this.lastContextMenuAt || 0) < 800) return;
    if (this.targeting?.isActive || this.montador) return;

    const token = this.getTokenAt(start.clientX, start.clientY);
    if (!token || !this.canMoveToken(token.data)) return;
    this.abortDrags();
    navigator.vibrate?.(30);
    this.onTokenContextMenu?.(token.data, { x: start.clientX, y: start.clientY });
  }

  /** Cancela arrastes de token em andamento (o token volta para onde estava). */
  abortDrags() {
    Object.values(this.tokens).forEach((token) => {
      if (!token.isDragging) return;
      token.isDragging = false;
      token.dragOffset = null;
    });
    if (this.planner?.isPlanning) this.planner.cancel();
    this.isDragging = false;
    this.lastPos = null;
  }

  // ---------------------------------------------------------------

  destroy() {
    this.isDestroyed = true;
    clearActiveEngine(this);

    // Se o init ainda não terminou, ele mesmo descarta o app ao retomar.
    if (!this.isReady || !this.app) return;

    this.querVista3D = false;
    this.vista3d?.destroy();
    this.selecao?.destroy();
    this.app.canvas.removeEventListener('contextmenu', this.handleContextMenu);
    this.app.canvas.removeEventListener('wheel', this.handleWheel);
    this.app.canvas.removeEventListener('pointerdown', this.handleTouchDown);
    this.app.canvas.removeEventListener('pointermove', this.handleTouchMove);
    this.app.canvas.removeEventListener('pointerup', this.handleTouchUp);
    this.app.canvas.removeEventListener('pointercancel', this.handleTouchUp);
    window.removeEventListener('pointerup', this.handleTouchUp);
    window.removeEventListener('pointercancel', this.handleTouchUp);
    this.cancelLongPress();
    this.app.ticker.remove(this.tickTokens);
    this.app.renderer.off('resize', this.handleResize);
    this.planner?.destroy();
    this.planner = null;
    this.targeting?.destroy();
    this.targeting = null;
    this.terrain?.destroy();
    this.terrain = null;
    this.fog?.destroy();
    this.fog = null;
    this.marks?.destroy();
    this.marks = null;
    this.dangerZone?.destroy();
    this.dangerZone = null;
    this.attackFx?.destroy();
    this.attackFx = null;
    this.propFx?.destroy();
    this.cena?.destroy();
    this.blood?.destroy();
    this.propFx = null;
    this.clearGround();
    this.atmosphere?.destroy();
    this.atmosphere = null;

    try {
      this.app.destroy(true, { children: true });
    } catch (error) {
      console.warn('Erro ao destruir canvas:', error);
    }

    this.app = null;
    this.viewport = null;
    this.tokens = {};
    this.isReady = false;
  }
}

function readLowPower() {
  try { return window.localStorage.getItem('vtt_modo_leve') === '1'; } catch { return false; }
}
