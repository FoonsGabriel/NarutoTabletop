import { corDoPoder } from '../../../canvas/EfeitosVisuais';

/**
 * Qual animação um jutsu que NÃO é ataque toca no mapa (canvas/EfeitosVisuais.js).
 *   alvo: 'self'  → em quem usou
 *         'token' → pede para tocar num token (o alvo, ou o centro da área)
 * Devolve null quando não há animação própria.
 */
const POR_EFEITO = {
  criar_arma: { tipo: 'arma', alvo: 'self' },
  energizar: { tipo: 'energia', alvo: 'self' },
  afiar: { tipo: 'energia', alvo: 'self' },
  arma_eletrica: { tipo: 'energia', alvo: 'self' },
  pele_de_pedra: { tipo: 'energia', alvo: 'self', cor: 0x78716c },
  imergir: { tipo: 'energia', alvo: 'self' }, // cor do poder (Mokuton verde, Doton marrom…)
  golem: { tipo: 'energia', alvo: 'self', cor: 0xa16207 },
  areia_especial: { tipo: 'energia', alvo: 'self' },
  areia_suspensa: { tipo: 'energia', alvo: 'self', cor: 0xd6b37a },
  terceiro_olho: { tipo: 'energia', alvo: 'self', cor: 0xd6b37a },
  lamina_de_vento: { tipo: 'energia', alvo: 'self' },
  barreira: { tipo: 'barreira', alvo: 'self' },
  tremor: { tipo: 'tremor', alvo: 'token', raio: 1.5 },
  nuvem: { tipo: 'nuvem', alvo: 'token', raio: 2.5 },
  nevoa: { tipo: 'nuvem', alvo: 'self', raio: 4, cor: 0xe5e7eb },
  venenoso: { tipo: 'nuvem', alvo: 'token', raio: 2, cor: 0xa855f7 },
  inflamavel: { tipo: 'nuvem', alvo: 'token', raio: 2, cor: 0xfb923c },
  interferencia: { tipo: 'nuvem', alvo: 'self', raio: 3, cor: 0x3f3f46 },
  restringente: { tipo: 'prisao', alvo: 'token', variante: 'correntes' },
  algemar: { tipo: 'prisao', alvo: 'token', variante: 'correntes' },
  prisao_de_agua: { tipo: 'prisao', alvo: 'token', variante: 'agua' },
  prisao_de_areia: { tipo: 'prisao', alvo: 'token', variante: 'areia', cor: 0xd6b37a },
  areia_selada: { tipo: 'prisao', alvo: 'token', variante: 'areia', cor: 0xd6b37a },
  transmissor: { tipo: 'energia', alvo: 'token', cor: 0x65a30d },
  cura_iryou: { tipo: 'cura', alvo: 'token' },
  voo_kujaku: { tipo: 'energia', alvo: 'self' },
  meteoros: { tipo: 'tremor', alvo: 'token', raio: 3 },
  nt_forca_bruta: { tipo: 'energia', alvo: 'self', cor: 0xfde047 },
  nt_elbow: { tipo: 'tremor', alvo: 'token', raio: 1, cor: 0xfde047 },
  nt_hell_stab: { tipo: 'energia', alvo: 'self', cor: 0xfde047 },
};

const normal = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Técnicas de clã/aptidão pelo nome (Bunshin, cura, prisões, barreiras…). */
function pelaTecnica(nome) {
  const n = normal(nome);
  if (/tinta/.test(n)) return { tipo: 'nuvem', alvo: 'self', raio: 3, cor: 0x18181b }; // Tinta do Polvo (Hachibi)
  if (/bunshin|clone/.test(n) && !/juujin|shinten/.test(n)) return { tipo: 'clones', alvo: 'self' };
  if (/cura|shosen|iryou|regenera/.test(n)) return { tipo: 'cura', alvo: 'token' };
  if (/prisao|prende|amarra|kagemane|sombra|teia|algema|shichuro/.test(n)) return { tipo: 'prisao', alvo: 'token', variante: 'correntes' };
  if (/barreira|escudo|muralha|redoma|parede|kaiten|defesa absoluta/.test(n)) return { tipo: 'barreira', alvo: 'self' };
  if (/nevoa|nuvem|fumaca|po |enxame/.test(n)) return { tipo: 'nuvem', alvo: 'self', raio: 2.5 };
  if (/henge|transforma/.test(n)) return { tipo: 'fumaca', alvo: 'self' };
  return { tipo: 'energia', alvo: 'self' };
}

export function visualDoJutsu(jutsu) {
  const ef = jutsu?.efeito;
  if (!ef || ef.ataque || ef.kuchiyose || ef.genjutsu) return null;
  const base = ef.tecnica ? pelaTecnica(jutsu.nome) : POR_EFEITO[ef.id];
  if (!base) return null;
  return { ...base, cor: base.cor ?? corDoPoder(`${jutsu.poderNome || ''} ${jutsu.nome || ''}`) };
}
