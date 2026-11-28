import { supabase } from '../services/supabase/client';
import { publicFolderUrl } from '../services/Storage';
import { uid } from '../services/Uid';
import { CENARIO, spriteDoItem } from './Cenario';

// Mapas que toda mesa NOVA já ganha na biblioteca (decidido em 26/11: Konoha + Floresta da Morte 6×3).
// Os pedaços ficam no Storage em maps/pedacos/Konoha_floresta3 (enviados uma vez pelo 🧩).
const PASTA = 'maps/pedacos/Konoha_floresta3';

const LUGARES = [
  { nome: 'Monte Hokage', x: 512, y: 512 },
  { nome: 'Prédio do Hokage', x: 1376, y: 512 },
  { nome: 'Hospital', x: 2240, y: 512 },
  { nome: 'Academia ninja', x: 512, y: 1376 },
  { nome: 'Estádio (exame chūnin)', x: 1376, y: 1376 },
  { nome: 'Clã Uchiha', x: 2240, y: 1376 },
  { nome: 'Clã Hyuuga', x: 512, y: 2240 },
  { nome: 'Casa Uzumaki', x: 1376, y: 2240 },
  { nome: 'Clã Inuzuka', x: 2240, y: 2240 },
  { nome: 'Floresta da Morte: torre', x: 3245, y: 1394 },
  { nome: 'Floresta da Morte: portão', x: 2853, y: 1395 },
  { nome: 'Floresta da Morte: riacho', x: 3204, y: 490 },
  { nome: 'Floresta da Morte: tronco oco', x: 3180, y: 2120 },
  { nome: 'Floresta da Morte: luta com o Orochimaru', x: 3933, y: 318 },
  { nome: 'Floresta da Morte: ruínas do santuário', x: 4044, y: 1354 },
  { nome: 'Floresta da Morte: esconderijo do Time 7', x: 3965, y: 2247 },
  { nome: 'Floresta da Morte: casa abandonada', x: 4880, y: 330 },
  { nome: 'Floresta da Morte: campo de luta (morro)', x: 4820, y: 1344 },
  { nome: 'Floresta da Morte: riacho do campo', x: 4820, y: 2248 },
];

// Pontos de luz do mapa padrão, em cima das lanternas, postes e luminárias que já estão
// desenhados na imagem (achados olhando o mapa, 27/11). Coordenadas do mundo (pixel do mapa × 10/3).
// { x, y, radius (células), color, flicker } — mesma forma do scene_env.lights.
const LUZES = [
  { x: 2740, y: 800, radius: 4, color: '#ffd27a', flicker: false },
  { x: 2993, y: 950, radius: 4, color: '#ffd27a', flicker: false },
  { x: 2653, y: 1900, radius: 4, color: '#ffd27a', flicker: false },
  { x: 2920, y: 2467, radius: 4, color: '#ffd27a', flicker: false },
  { x: 1223, y: 2767, radius: 4, color: '#ffd27a', flicker: false },
  { x: 2523, y: 2300, radius: 4, color: '#ffd27a', flicker: false },
  { x: 3693, y: 933, radius: 4, color: '#ffd27a', flicker: false },
  { x: 5620, y: 800, radius: 4, color: '#ffd27a', flicker: false },
  { x: 5873, y: 950, radius: 4, color: '#ffd27a', flicker: false },
  { x: 6153, y: 1417, radius: 4, color: '#ffd27a', flicker: false },
  { x: 5530, y: 1883, radius: 4, color: '#ffd27a', flicker: false },
  { x: 5800, y: 2467, radius: 4, color: '#ffd27a', flicker: false },
  { x: 4107, y: 2750, radius: 4, color: '#ffd27a', flicker: false },
  { x: 4013, y: 3350, radius: 4, color: '#ffd27a', flicker: false },
  { x: 7017, y: 717, radius: 4, color: '#ffd27a', flicker: false },
  { x: 8143, y: 1400, radius: 4, color: '#ffd27a', flicker: false },
  { x: 7777, y: 2533, radius: 4, color: '#ffd27a', flicker: false },
  { x: 7577, y: 3183, radius: 4, color: '#ffd27a', flicker: false },
  { x: 7060, y: 3300, radius: 4, color: '#ffd27a', flicker: false },
  { x: 3393, y: 4550, radius: 4, color: '#ffd27a', flicker: false },
  { x: 4030, y: 5547, radius: 4, color: '#ffd27a', flicker: false },
  { x: 4780, y: 5863, radius: 4, color: '#ffd27a', flicker: false },
  { x: 5363, y: 5963, radius: 4, color: '#ffd27a', flicker: false },
  { x: 5947, y: 4597, radius: 4, color: '#ffd27a', flicker: false },
  { x: 5563, y: 6663, radius: 4, color: '#ffd27a', flicker: false },
  { x: 7977, y: 5280, radius: 4, color: '#ffd27a', flicker: false },
  { x: 8710, y: 6047, radius: 4, color: '#ffd27a', flicker: false },
  { x: 3480, y: 7627, radius: 4, color: '#ffd27a', flicker: false },
  { x: 3807, y: 7893, radius: 4, color: '#ffd27a', flicker: false },
  { x: 5313, y: 8293, radius: 4, color: '#ffd27a', flicker: false },
  { x: 5573, y: 6793, radius: 4, color: '#ffd27a', flicker: false },
  { x: 4963, y: 6327, radius: 4, color: '#ffd27a', flicker: false },
  { x: 7017, y: 8393, radius: 4, color: '#ffd27a', flicker: false },
  { x: 8227, y: 8393, radius: 4, color: '#ffd27a', flicker: false },
  { x: 3747, y: 2267, radius: 2.5, color: '#ffb35c', flicker: true },
  { x: 4597, y: 2533, radius: 2.5, color: '#ffb35c', flicker: true },
  { x: 6620, y: 2300, radius: 2.5, color: '#ffb35c', flicker: true },
  { x: 8093, y: 1167, radius: 2.5, color: '#ffb35c', flicker: true },
  { x: 7153, y: 2533, radius: 2.5, color: '#ffb35c', flicker: true },
  { x: 8160, y: 3283, radius: 2.5, color: '#ffb35c', flicker: true },
  { x: 1083, y: 6100, radius: 2.5, color: '#ffb35c', flicker: true },
  { x: 2333, y: 6093, radius: 2.5, color: '#ffb35c', flicker: true },
  { x: 2393, y: 6177, radius: 2.5, color: '#ffb35c', flicker: true },
  { x: 600, y: 6760, radius: 2.5, color: '#ffb35c', flicker: true },
  { x: 457, y: 7110, radius: 2.5, color: '#ffb35c', flicker: true },
  { x: 860, y: 7660, radius: 2.5, color: '#ffb35c', flicker: true },
  { x: 1017, y: 8460, radius: 2.5, color: '#ffb35c', flicker: true },
  { x: 3060, y: 8110, radius: 2.5, color: '#ffb35c', flicker: true },
  { x: 2517, y: 8610, radius: 2.5, color: '#ffb35c', flicker: true },
  { x: 4457, y: 3463, radius: 2.5, color: '#ffb35c', flicker: true },
  { x: 6207, y: 3730, radius: 2.5, color: '#ffb35c', flicker: true },
  { x: 6587, y: 5447, radius: 2.5, color: '#ffb35c', flicker: true },
  { x: 5057, y: 6367, radius: 2.5, color: '#ffb35c', flicker: true },
  { x: 5497, y: 6843, radius: 2.5, color: '#ffb35c', flicker: true },
  { x: 4297, y: 8360, radius: 2.5, color: '#ffb35c', flicker: true },
  { x: 8160, y: 3747, radius: 2.5, color: '#ffb35c', flicker: true },
  { x: 8527, y: 4230, radius: 2.5, color: '#ffb35c', flicker: true },
  { x: 7983, y: 4653, radius: 2.5, color: '#ffb35c', flicker: true },
  { x: 7877, y: 5163, radius: 2.5, color: '#ffb35c', flicker: true },
  { x: 7833, y: 6267, radius: 2.5, color: '#ffb35c', flicker: true },
  { x: 8087, y: 8427, radius: 2.5, color: '#ffb35c', flicker: true },
  { x: 13940, y: 4400, radius: 2.5, color: '#ffb35c', flicker: true },
  { x: 4403, y: 3897, radius: 3, color: '#ff8a4a', flicker: true },
  { x: 4840, y: 3897, radius: 3, color: '#ff8a4a', flicker: true },
  { x: 3913, y: 3700, radius: 3, color: '#ff8a4a', flicker: true },
  { x: 3620, y: 3987, radius: 3, color: '#ff8a4a', flicker: true },
  { x: 7150, y: 5047, radius: 3, color: '#ff8a4a', flicker: true },
  { x: 7567, y: 5047, radius: 3, color: '#ff8a4a', flicker: true },
  { x: 4440, y: 7577, radius: 3, color: '#ff8a4a', flicker: true },
  { x: 4720, y: 7577, radius: 3, color: '#ff8a4a', flicker: true },
];

// Itens de cenário que toda mesa nova ganha neste mapa: tochas nos portões, braseiros nas ruínas,
// fogueira do acampamento, postes na estrada da floresta, fumaça de chaminé, vagalumes e água.
// [chave do data/Cenario.js, x, y] (x, y = centro do bloco; a base do item fica um pouco abaixo).
const ITENS = [
  ['tocha', 1240, 5313],
  ['tocha', 1760, 5313],
  ['tocha', 1507, 6630],
  ['tocha', 1933, 6630],
  ['tocha', 9333, 4706],
  ['tocha', 9727, 4706],
  ['tocha', 10667, 4740],
  ['tocha', 10973, 4740],
  ['braseiro', 13183, 4163],
  ['braseiro', 13533, 4163],
  ['fogueira', 13253, 7520],
  ['poste', 8893, 1080],
  ['poste', 8893, 2513],
  ['poste', 8893, 3813],
  ['poste', 8893, 5646],
  ['poste', 8893, 7146],
  ['poste', 8893, 8646],
  ['fx_fumaca', 2350, 80],
  ['fx_fumaca', 2887, 1806],
  ['fx_fumaca', 5200, 80],
  ['fx_fumaca', 7300, 546],
  ['fx_fumaca', 8533, 1046],
  ['fx_fumaca', 5633, 3330],
  ['fx_fumaca', 8333, 8346],
  ['fx_fumaca', 400, 6080],
  ['fx_vagalumes', 733, 4746],
  ['fx_vagalumes', 4467, 4413],
  ['fx_vagalumes', 7667, 4713],
  ['fx_vagalumes', 10500, 2313],
  ['fx_vagalumes', 11500, 6313],
  ['fx_vagalumes', 14333, 7913],
  ['fx_vagalumes', 15833, 5980],
  ['fx_vagalumes', 16000, 4146],
  ['fx_vagalumes', 16600, 1380],
  ['fx_agua', 15400, 7646],
  ['fx_agua', 16733, 7430],
  ['fx_agua', 10033, 1513],
];

export function mapasPadrao() {
  const base = publicFolderUrl(PASTA);
  return [{
    id: uid(),
    name: 'Konoha + Floresta da Morte',
    map_url: null,
    map_layout: {
      cols: 6, rows: 3, tileSize: 1024, overlap: 0, width: 5344, height: 2752,
      base, pattern: '{x}_{y}.webp', tiles: { '0,0': `${base}/0_0.webp` },
      pxPorMetro: 25.6, scale: 3.333333333333333, // 0,75 m por quadrado (o que o Gabriel escolheu)
      lugares: LUGARES,
    },
  }];
}

/** Coloca os mapas padrão na mesa recém-criada, já com o primeiro em uso. Falhar aqui não impede a mesa. */
export async function aplicarMapasPadrao(roomId) {
  const lista = mapasPadrao();
  const primeiro = lista[0];
  // Luzes do mapa padrão: presas a este mapa (mapId), então só aparecem nele.
  const lights = LUZES.map((l) => ({ ...l, id: uid(), mapId: primeiro.id }));
  const { error } = await supabase.from('rooms').update({
    scene_env: { saved_maps: lista, active_map_id: primeiro.id, ...(lights.length ? { lights } : {}) },
    map_url: null,
    map_layout: primeiro.map_layout,
  }).eq('id', roomId);
  if (error) console.warn('Mapas padrão não entraram:', error.message);
  await colocarItensPadrao(roomId, primeiro.id);
}

/** Itens de cenário do mapa padrão (presos ao mapa pelo mapId). Também serve para mesas antigas. */
export async function colocarItensPadrao(roomId, mapId) {
  const linhas = ITENS.map(([chave, x, y]) => {
    const item = CENARIO.find((i) => i.key === chave);
    if (!item) return null;
    return {
      room_id: roomId, name: item.nome, x, y, width: 1, height: 1, rotation: 0, layer: 'object',
      is_hidden: false, is_clone: false, sprite: { ...spriteDoItem(item), mapId },
    };
  }).filter(Boolean);
  if (!linhas.length) return;
  const { error } = await supabase.from('map_tokens').insert(linhas);
  if (error) console.warn('Itens do mapa padrão não entraram:', error.message);
}

/** Luzes do mapa padrão para um mapa já existente (mesas antigas). */
export const luzesPadrao = (mapId) => LUZES.map((l) => ({ ...l, id: uid(), mapId }));
