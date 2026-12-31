// =====================================================================
// Regras da mesa (PLANEJAMENTO-IA seção 5): regras e liberações do Mestre.
//
// Tabela `regras_mesa` (SQL no DEPLOY.md):
//   room_id   → a mesa; vazio = vale para TODAS as mesas desse Mestre
//   tipo      → 'livre' (texto que a IA e os jogadores consultam; o Mestre arbitra)
//               'liberar' (automático: a ficha aceita sozinha)
//               'pedido'  (o jogador pediu; vira 'liberar' quando o Mestre aprova)
//   dados     → para 'liberar'/'pedido': {
//                 itens: [ids]            poderes/aptidões restritos (ignoram o clã)
//                 clas: [nomes]           clã inteiro liberado (todos os poderes/aptidões dele)
//                 pontos: { atributos, pericias, poderes, sociais }  pontos a mais
//                 nivel_poder: n          nível de poder acima do limite do NC
//                 personagem_id: id ou null (= todos da mesa)
//                 pedido_por: nome de quem pediu (só em 'pedido')
//               }
//   visivel   → false = só o Mestre vê na tela (a IA usa mesmo assim, sem dizer que é do Mestre)
//
// "Oculta" é só na tela: o login do site não usa contas do Supabase, então o banco não sabe
// quem pede. Por isso o site nunca pede as ocultas para o jogador (só o Mestre lista tudo).
// =====================================================================
import { useEffect, useState } from 'react';
import { supabase } from './supabase/client';
import { uid } from './Uid';

const TABELA = 'regras_mesa';

/** Mensagem simples quando a tabela ainda não existe no Supabase. */
export function erroDasRegras(error) {
  if (!error) return '';
  if (/regras_mesa|relation|does not exist|schema cache/i.test(error.message || '')) {
    return 'A tabela de regras ainda não existe no Supabase. Rode o SQL "Regras da mesa" do DEPLOY.md.';
  }
  return error.message || 'Erro ao falar com o banco.';
}

/**
 * Regras que valem nesta mesa: as dela + as "todas as minhas mesas" do Mestre.
 * Jogador: só visíveis e liberações (a liberação precisa chegar na ficha de quem foi liberado).
 */
export async function listarRegras(roomId, gmId, { souMestre = false } = {}) {
  let consulta = supabase.from(TABELA).select('*').order('created_at', { ascending: true });
  consulta = gmId
    ? consulta.or(`room_id.eq.${roomId},and(room_id.is.null,mestre_id.eq.${gmId})`)
    : consulta.eq('room_id', roomId);
  if (!souMestre) consulta = consulta.or('visivel.eq.true,tipo.eq.liberar,tipo.eq.pedido');
  const { data, error } = await consulta;
  if (error) throw new Error(erroDasRegras(error));
  return data || [];
}

export async function criarRegra(regra) {
  const { data, error } = await supabase.from(TABELA).insert(regra).select().single();
  if (error) throw new Error(erroDasRegras(error));
  return data;
}

export async function editarRegra(id, mudancas) {
  const { data, error } = await supabase.from(TABELA).update(mudancas).eq('id', id).select().single();
  if (error) throw new Error(erroDasRegras(error));
  return data;
}

export async function apagarRegra(id) {
  const { error } = await supabase.from(TABELA).delete().eq('id', id);
  if (error) throw new Error(erroDasRegras(error));
}

/** A regra 'liberar' vale para este personagem? (para ele ou para todos da mesa) */
const valePara = (r, characterId) => r.tipo === 'liberar' && (!r.dados?.personagem_id || r.dados.personagem_id === characterId);

/** Ids liberados para este personagem pelas regras 'liberar' (para ele ou para todos). */
export function liberadosPara(regras, characterId) {
  const ids = new Set();
  (regras || []).filter((r) => valePara(r, characterId)).forEach((r) => (r.dados?.itens || []).forEach((id) => ids.add(id)));
  return ids;
}

export const PONTOS_LIBERAVEIS = [
  { key: 'atributos', nome: 'Atributos' },
  { key: 'pericias', nome: 'Perícias' },
  { key: 'poderes', nome: 'Poder' },
  { key: 'sociais', nome: 'Sociais' },
];

/** Tudo o que o Mestre deu a mais para este personagem (as regras somam). */
export function extrasPara(regras, characterId) {
  const extras = { pontos: { atributos: 0, pericias: 0, poderes: 0, sociais: 0 }, nivelPoder: 0, clas: [] };
  (regras || []).filter((r) => valePara(r, characterId)).forEach((r) => {
    PONTOS_LIBERAVEIS.forEach(({ key }) => { extras.pontos[key] += Math.max(0, Math.floor(Number(r.dados?.pontos?.[key] || 0))); });
    extras.nivelPoder += Math.max(0, Math.floor(Number(r.dados?.nivel_poder || 0)));
    (r.dados?.clas || []).forEach((c) => { if (!extras.clas.includes(c)) extras.clas.push(c); });
  });
  return extras;
}

/** Texto curto do que uma liberação dá (ex.: "+1 ponto de Poder, Satetsu, clã Uchiha"). */
export function resumoLiberacao(dados = {}, nomeItem = {}) {
  const partes = [];
  PONTOS_LIBERAVEIS.forEach(({ key, nome }) => {
    const n = Number(dados.pontos?.[key] || 0);
    if (n > 0) partes.push(`+${n} ponto${n > 1 ? 's' : ''} de ${nome}`);
  });
  if (Number(dados.nivel_poder) > 0) partes.push(`poder até +${dados.nivel_poder} nível acima do limite do NC`);
  (dados.clas || []).forEach((c) => partes.push(`clã ${c} inteiro`));
  (dados.itens || []).forEach((id) => partes.push(nomeItem[id] || id));
  return partes.join(', ') || 'nada';
}

/** A liberação tem alguma coisa? */
export function liberacaoVazia(dados = {}) {
  return !(dados.itens?.length || dados.clas?.length || Number(dados.nivel_poder) > 0
    || PONTOS_LIBERAVEIS.some(({ key }) => Number(dados.pontos?.[key] || 0) > 0));
}

/** Jogador pede uma liberação ao Mestre (fica esperando na lista de Regras do Mestre). */
export async function pedirLiberacao({ roomId, gmId, characterId, nomePersonagem, texto, dados, nomeItem = {} }) {
  const regra = await criarRegra({
    room_id: roomId,
    mestre_id: gmId,
    tipo: 'pedido',
    visivel: false,
    texto: texto?.trim() || `Pedido de ${nomePersonagem}`,
    dados: { ...dados, personagem_id: characterId, pedido_por: nomePersonagem },
  });
  // Avisa no chat para o Mestre ver na hora.
  await supabase.from('room_messages').insert({
    room_id: roomId, player_name: '📜 Pedido ao Mestre',
    message: `${nomePersonagem} pediu: ${resumoLiberacao(dados, nomeItem)}${texto?.trim() ? ` — "${texto.trim()}"` : ''}. Veja em Regras do Mestre.`,
  });
  return regra;
}

/**
 * Liberações que valem para a ficha (atualiza sozinho quando o Mestre muda as regras).
 * Devolve { liberados: Set, extras, pedidos (deste personagem), regras, gmId } — vazio fora de mesa ou sem a tabela.
 */
export function useLiberacoes(roomId, characterId) {
  const vazio = { liberados: new Set(), extras: extrasPara([], null), pedidos: [], regras: [] };
  const [estado, setEstado] = useState(vazio);

  useEffect(() => {
    if (!roomId) return undefined;
    let ativo = true;
    const carregar = async () => {
      try {
        const { data: sala } = await supabase.from('rooms').select('gm_id').eq('id', roomId).single();
        const todas = await listarRegras(roomId, sala?.gm_id, { souMestre: false });
        const regras = todas.filter((r) => r.tipo === 'liberar');
        const pedidos = todas.filter((r) => r.tipo === 'pedido' && r.dados?.personagem_id === characterId);
        if (ativo) setEstado({ liberados: liberadosPara(regras, characterId), extras: extrasPara(regras, characterId), pedidos, regras, gmId: sala?.gm_id });
      } catch {
        if (ativo) setEstado(vazio); // sem a tabela: ficha funciona como antes
      }
    };
    carregar();
    // Pedido criado/aprovado na própria ficha: recarrega sem esperar o tempo real.
    window.addEventListener('vtt:liberacoes', carregar);
    const canal = supabase.channel(`liberacoes_${roomId}_${characterId || 'novo'}_${uid()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: TABELA }, carregar)
      .subscribe();
    return () => { ativo = false; window.removeEventListener('vtt:liberacoes', carregar); supabase.removeChannel(canal); };
  }, [roomId, characterId]); // eslint-disable-line react-hooks/exhaustive-deps

  return estado;
}
