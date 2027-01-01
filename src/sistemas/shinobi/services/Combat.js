// Regras de combate compartilhadas (fila de turnos, iniciativa e modos ativos).
import { supabase } from '../../../services/supabase/client';
import { trackedUpdate } from '../../../services/Undo';
import { uid } from '../../../services/Uid';
import { condicoesDe, modosComVida, penalidadeIniciativa } from '../data/Condicoes';

/** Ordem da fila: iniciativa ↓, bônus ↓ (maior precisão), desempate ↓ (pág. 253). */
export function sortCombatants(list) {
  return [...list].sort(
    (a, b) =>
      b.initiative - a.initiative ||
      (b.init_bonus ?? 0) - (a.init_bonus ?? 0) ||
      (b.tiebreak ?? 0) - (a.tiebreak ?? 0) ||
      String(a.id).localeCompare(String(b.id)) // empate em tudo: ordem fixa, igual para todos
  );
}

/** Bônus de iniciativa a partir da ficha salva: Agilidade + Prontidão (pág. 253). */
export function initiativeBonus(character) {
  const sheet = character?.attributes || {};
  // NPCs gerados pelo painel do Mestre guardam o bônus pronto (editável).
  if (sheet.npc && sheet.npc.iniciativa != null) return (Number(sheet.npc.iniciativa) || 0) + penalidadeIniciativa(condicoesDe(character));
  // Diligente (pág. 63): +3 nos testes de Iniciativa.
  const aptIds = [...(sheet.aptidoes_gratuitas_list || []), ...(sheet.aptidoes_extra_list || [])].map((item) => item?.id);
  const diligente = aptIds.includes('diligente') ? 3 : 0;
  // Surdo e outras condições (pág. 278) pesam na iniciativa.
  const condicao = penalidadeIniciativa(condicoesDe(character));
  return Number(sheet.attributes?.agilidade || 0) + Number(sheet.skill_totals?.prontidao || 0) + diligente + condicao;
}

/** Dado de desempate, rolado em segredo ao entrar no combate. */
export const rollTiebreak = () => Math.floor(Math.random() * 8) + 1;

// ---------------------------------------------------------------------
// Modos e efeitos ativos (characters.active_modes)
//   { id, name, turns, drain: { chakra, hp } }
//   turns = turnos que faltam, contados pelos turnos de quem TEM o efeito (pág. 253); null = sem limite.
//           Desce no fim do turno: "1 turno" na vítima vale o próximo turno inteiro dela, e só ele.
//   ateInicio: true → acaba no início do próximo turno (posturas e bônus "até o início do seu próximo turno").
// O dreno (sangramento, chakra por turno) é cobrado no início do turno.
// ---------------------------------------------------------------------

export function normalizeModes(value) {
  return Array.isArray(value) ? value : [];
}

/**
 * Início do turno de um personagem: cobra o dreno e encerra o que valia até agora.
 * Retorna as mensagens do que aconteceu (para mostrar ao Mestre).
 */
export async function applyTurnStartEffects(characterId) {
  if (!characterId) return [];

  const { data: character, error } = await supabase
    .from('characters')
    .select('id, name, hp_current, chakra_current, active_modes, attributes')
    .eq('id', characterId)
    .single();

  if (error || !character) return [];

  let modes = modosComVida(character.active_modes, character.hp_current ?? 1);
  const sobrou = normalizeModes(character.active_modes).length !== modes.length;
  if (!modes.length && !sobrou) return [];
  if (Number(character.hp_current ?? 1) <= -21) return []; // morto: nada mais conta

  // Regeneração (Senju/Uzumaki, pág. 193): cura 1 nível de sangramento por turno, sem teste.
  const regenLog = [];
  const sheet = character.attributes || {};
  const aptidoes = [...(sheet.aptidoes_gratuitas_list || []), ...(sheet.aptidoes_extra_list || [])];
  if (aptidoes.some((a) => a?.id === 'regeneracao')) {
    const index = modes.findIndex((m) => /^sangrando/i.test(m.name || ''));
    if (index >= 0) {
      modes = modes.filter((_, i) => i !== index);
      regenLog.push(`${character.name}: Regeneração curou 1 nível de sangramento.`);
    }
  }

  // Bunshin (pág. 123): a técnica acaba quando não sobra nenhum clone ilusório no mapa.
  if (modes.some((m) => /^Bunshin \(clones/i.test(m.name || ''))) {
    const { count } = await supabase.from('map_tokens').select('id', { count: 'exact', head: true })
      .eq('sprite->clone->>dono', characterId).eq('sprite->clone->>tipo', 'ilusorio');
    if (!count) {
      modes = modes.filter((m) => !/^Bunshin \(clones/i.test(m.name || ''));
      regenLog.push(`${character.name}: Bunshin terminou (não sobrou nenhum clone).`);
    }
  }

  let hp = Number(character.hp_current || 0);
  let chakra = Number(character.chakra_current || 0);
  const remaining = [];
  const log = [...regenLog];

  modes.forEach((mode) => {
    if (mode.ateInicio) {
      log.push(`${character.name}: ${mode.name} terminou.`);
      return;
    }

    const drainChakra = Number(mode.drain?.chakra || 0);
    const drainHp = Number(mode.drain?.hp || 0);
    chakra -= drainChakra;
    hp -= drainHp;

    const parts = [];
    if (drainChakra) parts.push(`−${drainChakra} Chakra`);
    if (drainHp) parts.push(`−${drainHp} Vitalidade`);
    const faltam = mode.turns == null ? null : Number(mode.turns);
    const duration = faltam === null ? '' : ` (${faltam > 1 ? `faltam ${faltam} turnos` : 'último turno'})`;
    if (parts.length || duration) log.push(`${character.name}: ${mode.name} ${parts.join(', ')}${duration}`.trim());

    remaining.push(mode);
  });

  // Sangrou até −11: passa a estar morrendo (pág. 259), como no dano comum.
  if (hp <= -11 && hp > -21 && !remaining.some((m) => m.condicao === 'estavel' || /^morrendo/i.test(m.name || ''))) {
    remaining.push({ id: uid(), name: 'Morrendo (sangrando, até estabilizar)', turns: null, drain: { chakra: 0, hp: 2 } });
    log.push(`⚠ ${character.name} está morrendo.`);
  }

  const { error: updateError } = await trackedUpdate(character.id, {
    // Dano por turno (sangramento etc.) pode passar de zero: ferimentos e morte, pág. 259.
    hp_current: hp,
    chakra_current: Math.max(0, chakra),
    active_modes: remaining,
  }, `${character.name}: início do turno (modos ativos)`);

  if (updateError) {
    console.error('Erro ao aplicar os modos ativos:', updateError);
    return [`Erro ao aplicar os modos de ${character.name}.`];
  }

  if (chakra < 0) log.push(`⚠ ${character.name} ficou sem Chakra para manter os modos.`);
  return log;
}

/** Fim do turno de um personagem: desce a duração dos modos e tira os que acabaram. */
export async function applyTurnEndEffects(characterId) {
  if (!characterId) return [];
  const { data: character } = await supabase.from('characters').select('id, name, active_modes').eq('id', characterId).single();
  const modes = normalizeModes(character?.active_modes);
  if (!modes.some((m) => m.turns != null && !m.ateInicio)) return [];
  const log = [];
  const ficam = [];
  modes.forEach((m) => {
    const faltam = m.turns == null || m.ateInicio ? null : Number(m.turns) - 1;
    if (faltam !== null && faltam <= 0) log.push(`${character.name}: ${m.name} terminou.`);
    else ficam.push(faltam === null ? m : { ...m, turns: faltam });
  });
  await trackedUpdate(character.id, { active_modes: ficam }, `${character.name}: fim do turno (duração dos efeitos)`);
  return log;
}

// ---------------------------------------------------------------------
// Ações por rodada (pág. 255)
//   Por rodada: 1 Padrão + 1 Movimento + 1 Parcial   (ou 1 Completa + 1 Parcial)
//   Livres e Reações: ilimitadas.
//   Troca: ação maior vira menor (Padrão → Movimento/Parcial, Movimento → Parcial).
//
// Guardado em room_combat.actions: { round, log: [{ type, slots: [...] }] }
//   type  = ação que o jogador fez
//   slots = qual ação da rodada foi gasta para isso (vazio = livre ou além do limite)
// ---------------------------------------------------------------------

export const ACTION_TYPES = {
  padrao: { label: 'Padrão', hint: 'Atacar, usar técnica ou poder no inimigo' },
  movimento: { label: 'Movimento', hint: 'Deslocar-se, técnica de suporte em si mesmo' },
  parcial: { label: 'Parcial', hint: 'Técnica defensiva, manter efeito sustentado' },
  completa: { label: 'Completa', hint: 'Grande deslocamento ou técnica elaborada (gasta Padrão + Movimento)' },
  livre: { label: 'Livre', hint: 'Falar, ações rápidas. Ilimitadas, mas não repetir a mesma' },
};

const SLOT_RANK = { parcial: 1, movimento: 2, padrao: 3 };
const SLOTS = ['padrao', 'movimento', 'parcial'];

/** Estado de ações da rodada atual (zera sozinho quando a rodada muda). */
export function actionsForRound(actions, round) {
  if (!actions || actions.round !== round) return { round, log: [] };
  return { round, log: Array.isArray(actions.log) ? actions.log : [] };
}

export function usedSlots(state) {
  return state.log.flatMap((entry) => entry.slots || []);
}

export function freeSlots(state) {
  const used = usedSlots(state);
  return SLOTS.filter((slot) => !used.includes(slot));
}

/**
 * Quais ações da rodada pagam uma ação do tipo `type`.
 * Retorna null se não houver ação disponível (pelas regras do livro).
 */
export function slotsFor(type, state) {
  if (type === 'livre') return [];

  const free = freeSlots(state);

  if (type === 'completa') {
    return free.includes('padrao') && free.includes('movimento') ? ['padrao', 'movimento'] : null;
  }

  // Usa a menor ação que ainda sirva (para não desperdiçar a Padrão à toa).
  const candidates = free
    .filter((slot) => SLOT_RANK[slot] >= SLOT_RANK[type])
    .sort((a, b) => SLOT_RANK[a] - SLOT_RANK[b]);

  return candidates.length ? [candidates[0]] : null;
}

/**
 * Condições que tiram ações (págs. 276–278): atordoado/indefeso perdem todas,
 * tonto perde a de Movimento (ainda pode trocar a Padrão). A perda entra no
 * começo do registro da rodada, como uma ação já gasta.
 */
export function perdaPorCondicao(state, limites) {
  if (!limites || state.log.some((entry) => entry.type === 'condicao')) return state;
  const lost = limites.semAcoes ? SLOTS : limites.semMovimento ? ['movimento'] : [];
  const used = usedSlots(state);
  const slots = lost.filter((slot) => !used.includes(slot));
  if (!slots.length) return state;
  return { ...state, log: [{ type: 'condicao', slots, motivo: limites.motivo }, ...state.log] };
}

/** Registra uma ação. strict = regras do livro (bloqueia sem ação disponível). */
export function useAction(type, state, strict) {
  const slots = slotsFor(type, state);
  if (slots === null && strict) return null;
  return { ...state, log: [...state.log, { type, slots: slots || [] }] };
}

export function undoLastAction(state) {
  return { ...state, log: state.log.slice(0, -1) };
}

/**
 * Passa a vez para o próximo da fila (o mesmo que "Próximo turno ▶" do painel Combate).
 * Usado pela ordem de turnos embaixo do mapa: Mestre (Próximo turno) e jogador na sua vez (Encerrar turno).
 * Lê a fila e o turno atuais do banco antes, para dois cliques seguidos não pularem ninguém.
 * Devolve o que os modos ativos fizeram no início do turno (lista de textos) ou null se não passou.
 */
export async function passarTurno(roomId, turnoEsperado) {
  const [{ data: sala }, { data: fila }] = await Promise.all([
    supabase.from('rooms').select('combat_active, combat_round, combat_turn').eq('id', roomId).single(),
    supabase.from('room_combat').select('*').eq('room_id', roomId),
  ]);
  if (!sala?.combat_active || !fila?.length) return null;
  // Alguém já passou o turno (ex.: Mestre e jogador clicaram juntos): não passa de novo.
  if (turnoEsperado !== undefined && (sala.combat_turn ?? null) !== (turnoEsperado ?? null)) return null;

  const ordem = sortCombatants(fila);
  const atual = ordem.findIndex((c) => c.id === sala.combat_turn);
  const comeco = atual < 0;
  const ultimo = atual === ordem.length - 1;
  const proximo = comeco ? ordem[0] : ordem[ultimo ? 0 : atual + 1];
  const rodada = Number(sala.combat_round) || 1;

  const { error } = await supabase.from('rooms').update({
    combat_turn: proximo.id,
    combat_round: !comeco && ultimo ? rodada + 1 : rodada,
  }).eq('id', roomId);
  if (error) {
    alert('Erro ao passar o turno: ' + error.message);
    return null;
  }
  // Fim do turno de quem saiu e início do de quem entrou. Cada um acontece uma vez só por rodada:
  // "◀ Voltar" e depois "Próximo" não cobra sangramento nem desce duração de novo.
  const novaRodada = !comeco && ultimo ? rodada + 1 : rodada;
  const marcar = (linha, daRodada, marca) => {
    const acoes = linha.actions?.round === daRodada ? linha.actions : { round: daRodada, log: [] };
    if (acoes[marca]) return null;
    return supabase.from('room_combat').update({ actions: { ...acoes, [marca]: true } }).eq('id', linha.id);
  };
  const fimDeQuemSaiu = async () => {
    const gravar = comeco ? null : marcar(ordem[atual], rodada, 'fim');
    if (!gravar) return [];
    const [log] = await Promise.all([efeitosDoTurno(ordem[atual].character_id, applyTurnEndEffects), gravar]);
    return log;
  };
  const inicioDeQuemEntrou = async () => {
    const gravar = marcar(proximo, novaRodada, 'efeitos');
    if (!gravar) return [];
    const [log] = await Promise.all([efeitosDoTurno(proximo.character_id), gravar]);
    return log;
  };
  // Sozinho na fila, é a mesma ficha: um depois do outro.
  if (!comeco && ordem[atual].id === proximo.id) return [...await fimDeQuemSaiu(), ...await inicioDeQuemEntrou()];
  return (await Promise.all([fimDeQuemSaiu(), inicioDeQuemEntrou()])).flat();
}

/**
 * Início (ou fim, com applyTurnEndEffects) do turno de alguém + das invocações dele (pág. 269: o parceiro age no turno
 * do dono, então a duração dos modos do parceiro também conta nesse turno).
 */
export async function efeitosDoTurno(characterId, efeito = applyTurnStartEffects) {
  if (!characterId) return [];
  const log = await efeito(characterId);
  const { data: parceiros } = await supabase.from('characters').select('id').eq('attributes->criatura->>invocador', characterId);
  for (const p of parceiros || []) log.push(...await efeito(p.id));
  return log;
}

// ---------------------------------------------------------------------
// Parceiros (Comandar Parceiro, pág. 269): a invocação não tem iniciativa e age no
// turno de quem invocou, com ações próprias. Tudo fica na mesma linha do invocador:
//   room_combat.actions = { round, log, parceiros: { [fichaId]: { round, log } }, semPadrao: [fichaIds] }
//   semPadrao = quem anunciou que NÃO vai usar a Padrão (ou, no Hijutsu, não vai causar dano).
// ---------------------------------------------------------------------

/** Ações de um parceiro nesta rodada. */
export function acoesDoParceiro(actions, round, parceiroId) {
  const base = actions && actions.round === round ? actions : null;
  return actionsForRound(base?.parceiros?.[parceiroId], round);
}

/** Junta as ações novas (do titular ou de um parceiro) sem perder as dos outros. */
export function juntarAcoes(actions, round, agindoId, next) {
  const base = actions && actions.round === round ? actions : { round, log: [] };
  if (!agindoId) return { ...base, round, log: next.log };
  return { ...base, round, log: base.log || [], parceiros: { ...(base.parceiros || {}), [agindoId]: next } };
}

export const semPadraoDe = (actions, round) => (actions && actions.round === round && Array.isArray(actions.semPadrao) ? actions.semPadrao : []);

/** Usou a ação Padrão nesta rodada? */
const usouPadrao = (state) => state.log.some((e) => e.type !== 'condicao' && (e.slots || []).includes('padrao'));

/**
 * Por quanto o dano é dividido (pág. 269): número de ações Padrão usadas pelo
 * personagem e pelos parceiros na rodada. Quem anunciou que não vai usar não conta,
 * a menos que já tenha usado.
 */
export function divisorDoGrupo(actions, round, titularId, parceiroIds) {
  if (!parceiroIds?.length) return 1;
  const fora = semPadraoDe(actions, round);
  const membros = [titularId, ...parceiroIds];
  const conta = membros.filter((id) => {
    const st = id === titularId ? actionsForRound(actions, round) : acoesDoParceiro(actions, round, id);
    return usouPadrao(st) || !fora.includes(id);
  }).length;
  return Math.max(1, conta);
}

// ---------------------------------------------------------------------
// Fim da cena: acontece ao encerrar o combate, em "Nova cena" e em "Fim de cena". Um filtro só para os três.
// Sai: "uma vez por cena" (Kawarimi, Kuchiyose…), posturas, quem estava preso ou caído, genjutsu
// e tudo que conta em turnos (fora do combate ninguém conta turno, então ficaria para sempre).
// Fica: o que dura mais que a cena (fatigado, amputado, pílulas…), "Sangrando" e "Morrendo": só param com
// teste de Vigor 18, Medicina 16 ou cura (pág. 278).
// ---------------------------------------------------------------------
const SO_NA_CENA = ['defensiva', 'defensiva_apt', 'defesa_total', 'investida', 'fintado', 'agarrado', 'segurando', 'caido'];

export const ehDaCena = (m) => Boolean(
  m?.cena || m?.kawarimi || m?.genjutsu || m?.turns != null || SO_NA_CENA.includes(m?.condicao)
  || /\(cena\)|nesta cena|^(Kinobori|Tadayou|Bunshin|Henge|Ação preparada)/i.test(m?.name || ''),
);

/** Encerra a cena para todas as fichas da mesa. Devolve quantas fichas mudaram. */
export async function limparMarcasDeCena(roomId) {
  const { data: fichas } = await supabase.from('characters').select('id, hp_current, active_modes').eq('room_id', roomId);
  let total = 0;
  for (const f of fichas || []) {
    const modos = normalizeModes(f.active_modes);
    const resto = modosComVida(modos, f.hp_current ?? 1).filter((m) => !ehDaCena(m));
    if (resto.length === modos.length) continue;
    total += 1;
    await supabase.from('characters').update({ active_modes: resto }).eq('id', f.id);
  }
  // Bunshin (pág. 123) só vale na cena: os clones ilusórios somem do mapa.
  // (Kage Bunshin fica: ele só some quando o dono desfaz ou quando leva dano.)
  const { error } = await supabase.from('map_tokens').delete()
    .eq('room_id', roomId).eq('is_clone', true).eq('sprite->clone->>tipo', 'ilusorio');
  if (error) console.warn('Fim da cena: clones do Bunshin não sumiram', error);
  return total;
}
