import * as PIXI from 'pixi.js';
import { groundLimit, loadGroundTexture, releaseGroundTexture } from './Textures.js';

/**
 * Mapa montado por pedaços (rooms.map_layout):
 *   { cols, rows, tileSize, overlap, tiles: { "col,row": url } }
 * ou, para mapas grandes enviados como pasta (ex.: Konoha, 625 pedaços), só o endereço e o padrão do nome:
 *   { cols, rows, tileSize, overlap: 0, width, height, base, pattern: '{x}_{y}.webp', tiles: { "0,0": url } }
 *   (os links são montados aqui; assim o banco não guarda 625 links). width/height: tamanho real do mapa,
 *   os pedaços da última coluna/linha podem ser menores que tileSize.
 *
 * - Cada pedaço é uma imagem separada (qualidade alta e sem passar do limite
 *   de textura dos celulares, ~4096 px).
 * - Pedaços vizinhos se sobrepõem `overlap` px; a borda do de cima ganha um
 *   degradê suave para esconder a emenda.
 * - Só os pedaços perto da câmera ficam carregados na memória de vídeo.
 */

const CHECK_EVERY_MS = 250;   // de quanto em quanto tempo conferir o que está visível
const LOAD_MARGIN = 0.5;      // carrega pedaços até meio pedaço fora da tela
const UNLOAD_MARGIN = 1.5;    // descarrega os que estão a mais de 1,5 pedaço da tela
const PREVIA_ABAIXO_DE = 140; // pedaço menor que isso na tela (px) = câmera bem afastada: mostra a prévia
const MAX_PEDACOS_NA_TELA = 120; // sem prévia: não carrega mais que isso de uma vez (protege a memória)

export class TiledMap {
  constructor(engine, layout, zIndex) {
    this.engine = engine;
    this.cols = Math.max(1, Number(layout.cols) || 1);
    this.rows = Math.max(1, Number(layout.rows) || 1);
    this.tileSize = Math.max(256, Number(layout.tileSize) || 2048);
    this.overlap = Math.max(0, Math.min(Number(layout.overlap) || 0, this.tileSize / 4));
    this.urls = layout.tiles || {};
    if (layout.base && layout.pattern) {
      this.urls = {};
      for (let row = 0; row < this.rows; row += 1) {
        for (let col = 0; col < this.cols; col += 1) {
          this.urls[`${col},${row}`] = `${layout.base}/${layout.pattern.replace('{x}', col).replace('{y}', row)}`;
        }
      }
    }

    this.step = this.tileSize - this.overlap; // distância entre o início de dois pedaços (px da imagem)
    // Escala do mapa (layout.scale): menor que 1 = o desenho fica menor em relação à grade
    // (cada quadrado cobre mais metros do desenho). Tudo abaixo de "mundo" já vem multiplicado.
    this.scale = Number(layout.scale) > 0 ? Number(layout.scale) : 1;
    this.pxWidth = Number(layout.width) || this.cols * this.step + this.overlap;
    this.pxHeight = Number(layout.height) || this.rows * this.step + this.overlap;
    this.width = this.pxWidth * this.scale;   // mundo
    this.height = this.pxHeight * this.scale;
    this.worldTile = this.tileSize * this.scale;

    this.container = new PIXI.Container();
    this.container.zIndex = zIndex;
    this.container.sortableChildren = true;
    this.engine.viewport.addChild(this.container);

    this.tiles = {};        // "col,row" → { sprite, loading }
    this.masks = {};        // texturas de degradê reaproveitadas
    this.lastCheck = 0;
    this.destroyed = false;

    this.drawPlaceholders();

    // Prévia leve do mapa inteiro (layout.previa): aparece quando a câmera se afasta muito,
    // no lugar de carregar centenas de pedaços.
    this.previaUrl = layout.previa || null;
    this.previa = null;
    this.carregandoPrevia = false;
  }

  /** Mostra (e carrega na primeira vez) a prévia do mapa inteiro. */
  mostrarPrevia(mostrar) {
    if (!this.previaUrl) return false;
    if (!mostrar) {
      if (this.previa) this.previa.visible = false;
      return false;
    }
    if (!this.previa && !this.carregandoPrevia) {
      this.carregandoPrevia = true;
      PIXI.Assets.load(this.previaUrl).then((texture) => {
        if (this.destroyed) return;
        const sprite = new PIXI.Sprite(texture);
        sprite.position.set(0, 0);
        sprite.width = this.width;
        sprite.height = this.height;
        sprite.zIndex = 1e6;
        this.previa = sprite;
        this.container.addChild(sprite);
      }).catch((e) => console.warn('Prévia do mapa não carregou:', e));
    }
    if (this.previa) this.previa.visible = true;
    return true;
  }

  /** Fundo escuro com o contorno de cada pedaço (aparece enquanto carrega). */
  drawPlaceholders() {
    const g = new PIXI.Graphics();
    g.rect(0, 0, this.width, this.height);
    g.fill(0x16241a);
    for (let row = 0; row < this.rows; row += 1) {
      for (let col = 0; col < this.cols; col += 1) {
        if (!this.urls[`${col},${row}`]) continue;
        const { width, height } = this.tileRect(col, row);
        g.rect(col * this.step * this.scale, row * this.step * this.scale, width, height);
        g.stroke({ width: 2, color: 0xffffff, alpha: 0.06 });
      }
    }
    g.zIndex = -1;
    this.container.addChild(g);
  }

  // ---------------------------------------------------------------
  // Degradê nas emendas (só nas bordas que encostam num pedaço anterior)
  // ---------------------------------------------------------------

  featherMask(left, top) {
    const key = `${left ? 1 : 0}${top ? 1 : 0}`;
    if (this.masks[key]) return this.masks[key];

    // A máscara é pequena (256 px) e esticada: o degradê é suave, não precisa de mais.
    const size = 256;
    const fade = Math.max(1, Math.round((this.overlap / this.tileSize) * size));
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(size, size);

    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        let alpha = 1;
        if (left && x < fade) alpha = Math.min(alpha, x / fade);
        if (top && y < fade) alpha = Math.min(alpha, y / fade);
        const i = (y * size + x) * 4;
        image.data[i] = 255;
        image.data[i + 1] = 255;
        image.data[i + 2] = 255;
        image.data[i + 3] = Math.round(alpha * 255);
      }
    }
    ctx.putImageData(image, 0, 0);

    this.masks[key] = PIXI.Texture.from(canvas);
    return this.masks[key];
  }

  // ---------------------------------------------------------------
  // Carregar / descarregar conforme a câmera
  // ---------------------------------------------------------------

  /** Retângulo do mundo que está na tela agora. */
  visibleWorldRect() {
    const { viewport, app } = this.engine;
    const scale = viewport.scale.x || 1;
    return {
      x: -viewport.x / scale,
      y: -viewport.y / scale,
      width: app.screen.width / scale,
      height: app.screen.height / scale,
    };
  }

  /** Pedaço da última coluna/linha pode ser menor (quando o mapa não divide certinho). */
  tileRect(col, row) {
    const px = col * this.step;
    const py = row * this.step;
    const s = this.scale;
    return {
      x: px * s, y: py * s,
      width: Math.min(this.tileSize, this.pxWidth - px) * s,
      height: Math.min(this.tileSize, this.pxHeight - py) * s,
    };
  }

  static intersects(a, b, margin) {
    return a.x < b.x + b.width + margin && a.x + a.width > b.x - margin &&
      a.y < b.y + b.height + margin && a.y + a.height > b.y - margin;
  }

  /** force = confere agora, sem esperar o intervalo (usado na primeira carga). */
  update(force = false) {
    const now = performance.now();
    if (this.destroyed || (!force && now - this.lastCheck < CHECK_EVERY_MS)) return;
    this.lastCheck = now;

    const view = this.visibleWorldRect();
    const pedacoNaTela = this.worldTile * (this.engine.viewport.scale.x || 1);

    // Câmera muito afastada e o mapa tem prévia: mostra a prévia e solta os pedaços da memória.
    if (pedacoNaTela < PREVIA_ABAIXO_DE && this.mostrarPrevia(true)) {
      Object.keys(this.tiles).forEach((key) => this.unloadTile(key));
      return;
    }
    this.mostrarPrevia(false);

    // Sem prévia: se pedaços demais ficariam na tela, não carrega novos (aparece o fundo com contornos).
    let naTela = 0;
    for (let row = 0; row < this.rows; row += 1) {
      for (let col = 0; col < this.cols; col += 1) {
        if (this.urls[`${col},${row}`] && TiledMap.intersects(this.tileRect(col, row), view, 0)) naTela += 1;
      }
    }
    const podeCarregar = naTela <= MAX_PEDACOS_NA_TELA;

    for (let row = 0; row < this.rows; row += 1) {
      for (let col = 0; col < this.cols; col += 1) {
        const key = `${col},${row}`;
        if (!this.urls[key]) continue;
        const rect = this.tileRect(col, row);

        if (TiledMap.intersects(rect, view, this.worldTile * LOAD_MARGIN)) { if (podeCarregar) this.loadTile(col, row); }
        else if (!TiledMap.intersects(rect, view, this.worldTile * UNLOAD_MARGIN)) this.unloadTile(key);
      }
    }
  }

  async loadTile(col, row) {
    const key = `${col},${row}`;
    if (this.tiles[key]) return;
    const url = this.urls[key];
    this.tiles[key] = { loading: true };

    // Degradê nas bordas que sobrepõem um pedaço vizinho já existente.
    const left = this.overlap > 0 && col > 0 && Boolean(this.urls[`${col - 1},${row}`]);
    const top = this.overlap > 0 && row > 0 && Boolean(this.urls[`${col},${row - 1}`]);
    const rect = this.tileRect(col, row);
    const place = (sprite) => {
      sprite.position.set(rect.x, rect.y);
      sprite.width = rect.width;  // estica/encolhe para o tamanho do pedaço
      sprite.height = rect.height;
      sprite.zIndex = row * this.cols + col; // os seguintes ficam por cima (cobrem a emenda)
    };

    // Caminho rápido: imagem já reduzida para o aparelho e com o degradê "assado" (sem máscara).
    try {
      const maxSize = groundLimit(this.engine.app?.renderer, { lowPower: this.engine.lowPower, tile: true });
      const feather = left || top ? { left, top, fraction: this.overlap / this.tileSize } : null;
      const result = await loadGroundTexture(url, { maxSize, feather });
      if (this.destroyed || !this.tiles[key]) {
        releaseGroundTexture(result.key);
        return;
      }
      const sprite = new PIXI.Sprite(result.texture);
      place(sprite);
      this.tiles[key] = { sprite, url, textureKey: result.key };
      this.container.addChild(sprite);
      return;
    } catch (error) {
      console.warn(`Pedaço ${key}: usando o carregamento antigo (${error.message}).`);
    }

    try {
      const texture = await PIXI.Assets.load({ src: url, data: { autoGenerateMipmaps: true } });
      if (this.destroyed || !this.tiles[key]) return;

      const sprite = new PIXI.Sprite(texture);
      place(sprite);
      if (left || top) {
        const mask = new PIXI.Sprite(this.featherMask(left, top));
        mask.position.set(rect.x, rect.y);
        mask.width = rect.width;
        mask.height = rect.height;
        this.container.addChild(mask);
        sprite.mask = mask;
        this.tiles[key] = { sprite, mask, url };
      } else {
        this.tiles[key] = { sprite, url };
      }

      this.container.addChild(sprite);
    } catch (error) {
      console.warn(`Pedaço ${key} do mapa não carregou:`, error);
      delete this.tiles[key];
    }
  }

  /** keepUrls: imagens que NÃO podem sair da memória (o mapa novo ainda usa). */
  unloadTile(key, keepUrls = null) {
    const tile = this.tiles[key];
    if (!tile) return;
    if (tile.loading) {
      delete this.tiles[key]; // o carregamento em andamento será descartado ao terminar
      return;
    }

    tile.sprite.destroy();
    tile.mask?.destroy();
    delete this.tiles[key];

    // Textura otimizada: o contador libera a memória quando ninguém mais usa.
    if (tile.textureKey) {
      releaseGroundTexture(tile.textureKey);
      return;
    }

    // Libera a memória de vídeo (volta a carregar quando a câmera se aproximar),
    // a menos que outro pedaço carregado use a mesma imagem.
    const stillUsed = Object.values(this.tiles).some((other) => other.url === tile.url) || keepUrls?.has(tile.url);
    if (!stillUsed) PIXI.Assets.unload(tile.url).catch(() => {});
  }

  /**
   * keepUrls: ao trocar o mapa ao vivo, as imagens que continuam no mapa novo
   * não são liberadas (senão o mapa novo receberia uma textura já destruída).
   */
  destroy(keepUrls = null) {
    this.destroyed = true;
    Object.keys(this.tiles).forEach((key) => this.unloadTile(key, keepUrls));
    Object.values(this.masks).forEach((texture) => texture.destroy(true));
    this.container.destroy({ children: true });
  }
}
