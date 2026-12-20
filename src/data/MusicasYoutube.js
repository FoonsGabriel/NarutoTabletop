// Vídeos do YouTube marcados como "sem copyright" pelos próprios canais
// (estilo japonês/ninja, para ficar no clima de Naruto).
// Conferido em 20/12/2026 que todos existem. Se um canal mudar a regra, é só tirar daqui.
// Lembrete: o som do YouTube não entra na gravação da sessão.

const yt = (youtube, nome, grupo, canal) => ({ id: `yt:${youtube}`, url: `yt:${youtube}`, youtube, nome, grupo, canal });

export const MUSICAS_YOUTUBE = [
  yt('j_zWOZk_L_I', 'Blue Wind (flauta shinobue)', 'Calmas', 'MOMIZIBA MUSIC'),
  yt('GWFEce8hN3o', 'Flauta japonesa relaxante', 'Calmas', 'Nourished by Music'),
  yt('rnLiSIkZGac', 'Shakuhachi para meditar', 'Calmas', 'Nourished by Music'),
  yt('CPQe2Y8DCyM', 'Música tradicional japonesa', 'Calmas', 'Videos Pensato Pellicola'),
  yt('_aGmTcyThJ4', 'Katana (mix samurai)', 'Combate', 'Sana Bibliothecam'),
  yt('58s4_RddecU', 'Shamisen e taiko épico', 'Combate', 'Gizmo'),
  yt('MP_Y3R81mjQ', 'Ninja (trap japonês)', 'Combate', 'SoulProdMusic'),
  yt('H_88PAc0WpE', 'Ninja', 'Combate', 'VJMUSIC'),
  yt('8bfL0AGrRQE', 'Above The Clouds (piano triste)', 'Tristes', 'Soundridemusic'),
  yt('BcfsTy7FD_c', 'Sad and Emotional Piano', 'Tristes', 'Alex-Productions'),
];

export const GRUPOS_YOUTUBE = [
  { key: 'Calmas', label: '🍃 Calmas' },
  { key: 'Combate', label: '⚔️ Combate' },
  { key: 'Tristes', label: '🌧️ Tristes' },
];
