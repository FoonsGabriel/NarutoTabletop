// =====================================================================
// 🧱 Cenas em 3D: o que fica em pé em cada mapa.
//
// Cada peça é uma lista curta: [modelo, x, y, giro em graus, tamanho, altura do chão]
// (x e y em blocos do mapa; os modelos estão em data/Pecas3D.js).
//
// De onde vem a cena de um mapa, nesta ordem:
//   1. scene_env.cenas3d[id do mapa] → o que o Mestre montou
//   2. CENAS_PRONTAS, pelo desenho do mapa → vem com o site, sem gravar nada na mesa
//
// chao:    desenho limpo, sem os objetos pintados (usado quando as peças aparecem de verdade)
// pintada: no 2D continua o desenho original, que já tem os objetos
// fundo:   cor em volta do mapa no 3D
// =====================================================================
import hospital from './cenas/hospital.json';
import hokage from './cenas/hokage.json';
import patio from './cenas/patio.json';
import sala from './cenas/sala.json';
import sarutobi from './cenas/sarutobi.json';
import senju from './cenas/senju.json';

export const CENAS_PRONTAS = {
  'Patio-De-Treinamento': { nome: 'Pátio de Treinamento', chao: '/mapas/chao/Patio-De-Treinamento.webp', fundo: '#26361f', pecas: patio },
  'Sala-De-Aula-Da-Academia': { nome: 'Sala de Aula da Academia', chao: '/mapas/chao/Sala-De-Aula-Da-Academia.webp', fundo: '#1a1411', pecas: sala },
  'Sala-Do-Hokage': { nome: 'Sala do Hokage', chao: '/mapas/chao/Sala-Do-Hokage.webp', fundo: '#161a28', pecas: hokage },
  'Hospital-De-Konoha': { nome: 'Hospital de Konoha', chao: '/mapas/chao/Hospital-De-Konoha.webp', fundo: '#1c1e20', pecas: hospital },
  'Casa-Do-Cla-Senju': { nome: 'Casa do Clã Senju', chao: '/mapas/chao/Casa-Do-Cla-Senju.webp', fundo: '#26361f', pecas: senju },
  'Casa-Do-Cla-Sarutobi': { nome: 'Casa do Clã Sarutobi', chao: '/mapas/chao/Casa-Do-Cla-Sarutobi.webp', fundo: '#181415', pecas: sarutobi },
};

const PRONTA = new RegExp(`/mapas/(${Object.keys(CENAS_PRONTAS).join('|')})\\.webp$`);

/** Cena que vem pronta para este desenho de mapa (ou null). */
export function cenaPronta(mapUrl) {
  const achou = PRONTA.exec(mapUrl || '');
  return achou ? { ...CENAS_PRONTAS[achou[1]], pintada: true } : null;
}

/** Cena do mapa em uso: { pecas, chao?, fundo?, pintada? } ou null. */
export function cenaDoMapa(env, mapId, mapUrl) {
  const montada = env?.cenas3d?.[mapId || '_'];
  if (Array.isArray(montada?.pecas)) return montada;
  return cenaPronta(mapUrl);
}

// Chãos que se repetem, para mapas novos. O tamanho vai no próprio endereço: grama.webp?t=30x20&m=abc
export const CHAOS = [
  { key: 'grama', nome: 'Grama', fundo: '#26361f' },
  { key: 'terra', nome: 'Terra', fundo: '#3a2c1c' },
  { key: 'areia', nome: 'Areia', fundo: '#4a3c26' },
  { key: 'pedra', nome: 'Pedra', fundo: '#22242a' },
  { key: 'madeira', nome: 'Madeira', fundo: '#1c1512' },
  { key: 'neve', nome: 'Neve', fundo: '#46525f' },
];

export const TAMANHOS_MAPA = [
  { key: '20x15', nome: 'Pequeno (20×15)' },
  { key: '30x20', nome: 'Médio (30×20)' },
  { key: '45x30', nome: 'Grande (45×30)' },
];

export const urlChao = (key, tamanho, id) => `/mapas/chao/${key}.webp?t=${tamanho}&m=${id}`;

/** { url, cols, rows } se for um chão que se repete. */
export function chaoRepetido(mapUrl) {
  const achou = /^(\/mapas\/chao\/[\w-]+\.webp)\?t=(\d+)x(\d+)/.exec(mapUrl || '');
  return achou ? { url: achou[1], cols: Number(achou[2]), rows: Number(achou[3]) } : null;
}
