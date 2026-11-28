// =====================================================================
// O que o personagem tem NAS MÃOS (pedido do Gabriel, 27/11).
// Livro Básico, pág. 266: sacar ou guardar arma, kunais (3 por mão),
// explosivos ou munição é ação Parcial. A ficha guarda em
// attributes.equipment.nasMaos a lista de uids das armas empunhadas.
// Duas mãos no total; arma em par (Tonfa, Sai…) ou arremesso "com as
// duas mãos" ocupa as duas. Ataque desarmado não precisa sacar.
// Só é exigido no combate com "📖 regras do livro"; no modo narrativo
// tudo continua liberado (o Mestre decide).
// =====================================================================
import { supabase } from '../../../services/supabase/client';
import { trackedUpdate } from '../../../services/Undo';
import { resolveWeapon } from '../data/Armas';

export const MAOS = 2;

/** Lista de uids nas mãos (ficha antiga sem o campo = mãos vazias). */
export function nasMaos(character) {
  const lista = character?.attributes?.equipment?.nasMaos;
  return Array.isArray(lista) ? lista : [];
}

/** Quantas mãos esta arma ocupa. */
export function maosDaArma(item, arma) {
  if (!item || item.uid === 'desarmado') return 0;
  return arma?.par || item.duasMaos ? 2 : 1;
}

/** Armas da ficha com o desenho resolvido e se estão na mão. */
/**
 * Arma do Criar Arma (pág. 95): sólidas (Doton, Jiton, gelo…) ficam; as outras são sustentadas
 * e só existem enquanto o modo "Criar Arma" que as criou estiver ligado.
 */
export function armaCriadaAtiva(item, character) {
  if (!item?.criada || item.criada.solida) return true;
  const modos = Array.isArray(character?.active_modes) ? character.active_modes : [];
  return modos.some((m) => m.id === item.criada.modoId);
}

export function armasDaFicha(character) {
  const eq = character?.attributes?.equipment || {};
  const maos = nasMaos(character);
  return (eq.weapons || []).filter((item) => armaCriadaAtiva(item, character))
    .map((item) => ({ uid: item.uid, item, arma: resolveWeapon(item) }))
    .filter((x) => x.arma)
    .map((x) => ({ ...x, naMao: maos.includes(x.uid), ocupa: maosDaArma(x.item, x.arma) }));
}

/** Mãos livres agora. */
export function maosLivres(character) {
  const usadas = armasDaFicha(character).filter((x) => x.naMao).reduce((t, x) => t + x.ocupa, 0);
  return Math.max(0, MAOS - usadas);
}

/** Dá para sacar esta arma? Devolve '' se dá, ou o motivo. */
export function motivoNaoSaca(character, uid) {
  const alvo = armasDaFicha(character).find((x) => x.uid === uid);
  if (!alvo) return 'Arma não está na ficha';
  if (alvo.naMao) return '';
  if (alvo.ocupa > maosLivres(character)) return 'Mãos cheias: guarde uma arma antes';
  return '';
}

/** Grava a nova lista de mãos (lê a ficha de novo antes, para não apagar mudança de outra pessoa). */
export async function salvarMaos(characterId, transformar, rotulo) {
  const { data } = await supabase.from('characters').select('attributes, name').eq('id', characterId).single();
  if (!data) return null;
  const attrs = data.attributes || {};
  const eq = attrs.equipment || { weapons: [], armor: 'nenhuma' };
  const atual = Array.isArray(eq.nasMaos) ? eq.nasMaos : [];
  const validos = new Set((eq.weapons || []).map((w) => w.uid));
  const nova = [...new Set(transformar(atual))].filter((uid) => validos.has(uid));
  await trackedUpdate(characterId, { attributes: { ...attrs, equipment: { ...eq, nasMaos: nova } } }, `${data.name}: ${rotulo || 'armas nas mãos'}`);
  return nova;
}

export const sacar = (characterId, uid) => salvarMaos(characterId, (lista) => [...lista, uid], 'sacou arma');
export const guardar = (characterId, uid) => salvarMaos(characterId, (lista) => lista.filter((x) => x !== uid), 'guardou arma');

// Regra valendo agora (combate com regras do livro). A ordem de turnos avisa quando muda.
let exigir = false;
export function definirExigirMaos(valor) { exigir = Boolean(valor); }
export function exigeMaos() { return exigir; }
