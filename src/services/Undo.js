import { supabase } from './supabase/client';
import { uid } from './Uid';

/**
 * Desfazer do Mestre: guarda como o personagem estava ANTES de cada ação de combate
 * (dano, chakra gasto, cura, modos ativos).
 *
 * - Não grava nada a mais no banco: a pilha fica na memória e é avisada a todos
 *   pelo canal `undo_<sala>` (o Mestre recebe as ações de todos os jogadores).
 * - Guarda as últimas 20 ações. Recarregar a página do Mestre zera a pilha.
 */
const MAX = 20;
let stack = [];
let channel = null;
const listeners = new Set();

const emit = () => listeners.forEach((fn) => fn(stack));

/** Ouve a pilha (o botão de Desfazer usa). Retorna a função para parar. */
export function onUndoStack(fn) {
  listeners.add(fn);
  fn(stack);
  return () => listeners.delete(fn);
}

function push(entry) {
  if (stack.some((e) => e.id === entry.id)) return;
  stack = [entry, ...stack].slice(0, MAX);
  emit();
}

/** Liga o canal da sala (chamado uma vez pelo Room). */
export function initUndo(roomId) {
  stack = [];
  channel = supabase.channel(`undo_${roomId}`, { config: { broadcast: { self: false } } });
  channel
    .on('broadcast', { event: 'push' }, ({ payload }) => payload?.entry && push(payload.entry))
    .on('broadcast', { event: 'done' }, ({ payload }) => {
      stack = stack.filter((e) => e.id !== payload?.id);
      emit();
    })
    .subscribe();
  emit();
  return () => {
    supabase.removeChannel(channel);
    channel = null;
    stack = [];
    emit();
  };
}

const igual = (a, b) => a === b || JSON.stringify(ordenado(a)) === JSON.stringify(ordenado(b));
const ehObjeto = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
/** Mesma coisa com as chaves em ordem (o banco pode devolver em outra). */
function ordenado(v) {
  if (Array.isArray(v)) return v.map(ordenado);
  return ehObjeto(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, ordenado(v[k])])) : v ?? null;
}

/**
 * Desfaz SÓ o que a ação mudou, mantendo o que veio depois dela.
 * Ex.: tomou 5 (30→25), depois 8 (25→17). Desfazer o primeiro dá 22, não 30.
 */
export function desfazerValor(antes, depois, agora) {
  if (igual(antes, depois)) return agora;
  if (igual(agora, depois)) return antes;
  if (typeof antes === 'number' && typeof depois === 'number' && typeof agora === 'number') return agora + (antes - depois);
  if (Array.isArray(antes) && Array.isArray(depois) && Array.isArray(agora)) {
    const chave = (x) => x?.id ?? x?.uid ?? JSON.stringify(ordenado(x));
    const tem = (lista, x) => lista.some((y) => chave(y) === chave(x));
    // Tira o que a ação pôs, devolve o que ela tirou e volta o que ela alterou.
    return [
      ...agora.filter((x) => tem(antes, x) || !tem(depois, x)).map((x) => {
        const a = antes.find((y) => chave(y) === chave(x));
        const d = depois.find((y) => chave(y) === chave(x));
        return a && d && !igual(a, d) && igual(x, d) ? a : x;
      }),
      ...antes.filter((x) => !tem(depois, x) && !tem(agora, x)),
    ];
  }
  if (ehObjeto(antes) && ehObjeto(depois) && ehObjeto(agora)) {
    const saida = { ...agora };
    new Set([...Object.keys(antes), ...Object.keys(depois)]).forEach((k) => {
      const v = desfazerValor(antes[k], depois[k], agora[k]);
      if (v === undefined) delete saida[k]; else saida[k] = v;
    });
    return saida;
  }
  return antes;
}

/**
 * Atualiza um personagem guardando o "antes" e o "depois" para poder desfazer.
 * label: texto curto do que aconteceu ("Dano em Ninja de Kiri: −12").
 */
export async function trackedUpdate(characterId, patch, label, { seVidaFor } = {}) {
  const keys = Object.keys(patch);
  const { data: read } = await supabase.from('characters').select(['id', 'name', ...keys].join(', ')).eq('id', characterId).single();
  const before = read ? JSON.parse(JSON.stringify(read)) : null; // cópia: o "antes" não pode mudar junto
  // seVidaFor: só grava se a vida ainda for essa (dois danos juntos: o segundo relê e soma, em vez de apagar o primeiro).
  const result = seVidaFor == null
    ? await supabase.from('characters').update(patch).eq('id', characterId)
    : await supabase.from('characters').update(patch).eq('id', characterId).eq('hp_current', seVidaFor).select('id');
  if (seVidaFor != null && !result.error && !result.data?.length) return { ...result, conflito: true };
  const mudou = before ? keys.filter((k) => !igual(before[k], patch[k])) : [];
  if (!result.error && mudou.length) {
    const so = (fonte) => JSON.parse(JSON.stringify(Object.fromEntries(mudou.map((k) => [k, fonte[k] ?? null]))));
    const entry = {
      id: uid(),
      at: Date.now(),
      label: label || `Mudança em ${before.name || 'personagem'}`,
      characterId,
      before: so(before),
      after: so(patch),
    };
    push(entry);
    channel?.send({ type: 'broadcast', event: 'push', payload: { entry } });
  }
  return result;
}

/** Volta a ação (só o Mestre usa), sem apagar o que aconteceu depois. */
export async function undoEntry(entry) {
  const campos = Object.keys(entry.before);
  const { data: agora, error: lerErro } = await supabase.from('characters').select(['id', ...campos].join(', ')).eq('id', entry.characterId).single();
  if (lerErro || !agora) return { error: lerErro || new Error('ficha não encontrada') };
  const patch = entry.after
    ? Object.fromEntries(campos.map((k) => [k, desfazerValor(entry.before[k], entry.after[k], agora[k])]))
    : entry.before; // ação de uma aba com a versão antiga do site
  const { error } = await supabase.from('characters').update(patch).eq('id', entry.characterId);
  if (error) return { error };
  stack = stack.filter((e) => e.id !== entry.id);
  emit();
  channel?.send({ type: 'broadcast', event: 'done', payload: { id: entry.id } });
  return { error: null };
}
