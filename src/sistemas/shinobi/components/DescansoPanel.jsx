import { useState } from 'react';
import { supabase } from '../../../services/supabase/client';
import { trackedUpdate } from '../../../services/Undo';
import { ehDaCena, limparMarcasDeCena } from '../services/Combat';
import { modosComVida } from '../data/Condicoes';

/**
 * 🌙 Descanso e 🎬 fim de cena (Livro Básico, págs. 259–260).
 *  - Noite de descanso (8 h de sono): +10 + 2×Vigor de Vitalidade e +5 + 2×Espírito de Chakra (sem passar do máximo);
 *    sai de fatigado e exausto que não tenham duração própria; pílulas do soldado zeram.
 *  - Fim de cena: libera o Kawarimi e tira o que só valia na cena (Kinobori, Bunshin, posturas…).
 */
export default function DescansoPanel({ roomId, parte }) {
  const [busy, setBusy] = useState(false);
  const [aviso, setAviso] = useState('');

  const personagens = async () => {
    const { data } = await supabase.from('characters').select('*').eq('room_id', roomId);
    return (data || []).filter((c) => !c.is_npc);
  };

  const descansar = async () => {
    if (!window.confirm('Noite de descanso para todos os personagens dos jogadores?')) return;
    setBusy(true);
    const linhas = [];
    for (const c of await personagens()) {
      const attrs = c.attributes?.attributes || {};
      const hpMax = Number(c.hp_max || 0);
      const ckMax = Number(c.chakra_max || 0);
      const hp = Number(c.hp_current ?? hpMax);
      const ck = Number(c.chakra_current ?? ckMax);
      const novoHp = Math.min(hpMax, hp + 10 + 2 * Number(attrs.vigor || 0));
      const novoCk = Math.min(ckMax, ck + 5 + 2 * Number(attrs.espirito || 0));
      const modes = modosComVida(c.active_modes, novoHp)
        .filter((m) => !ehDaCena(m))
        .filter((m) => !m.pilulas && !/^sangrando/i.test(m.name || '')) // ninguém dorme 8 h sangrando: foi tratado
        .filter((m) => !((m.condicao === 'fatigado' || m.condicao === 'exausto') && m.turns == null));
      await trackedUpdate(c.id, { hp_current: novoHp, chakra_current: novoCk, active_modes: modes }, `${c.name}: noite de descanso`);
      linhas.push(`${c.name}: Vit ${hp}→${novoHp}, Chakra ${ck}→${novoCk}`);
    }
    await supabase.from('room_messages').insert({ room_id: roomId, player_name: '🌙 Descanso', message: `Noite de descanso. ${linhas.join(' · ')}`, is_roll: false });
    setAviso(linhas.join(' · ') || 'Nenhum personagem.');
    setBusy(false);
  };

  const fimDeCena = async () => {
    setBusy(true);
    const total = await limparMarcasDeCena(roomId);
    await supabase.from('room_messages').insert({ room_id: roomId, player_name: '🎬 Cena', message: 'Fim de cena: Kawarimi liberado e efeitos da cena encerrados.', is_roll: false });
    setAviso(`Fim de cena: ${total} ficha(s) atualizada(s).`);
    setBusy(false);
  };

  const noite = parte === 'descanso';
  return (
    <section className="space-y-3">
      <p className="text-sm text-zinc-300">{noite
        ? 'Uma noite de sono para todos os personagens dos jogadores. Recupera Vitalidade e Chakra, tira o cansaço e zera as pílulas.'
        : 'Encerra o que só valia na cena: posturas, Bunshin, genjutsu e efeitos em turnos. O Kawarimi volta a poder ser usado.'}</p>
      <button type="button" disabled={busy} onClick={noite ? descansar : fimDeCena} className="w-full rounded bg-red-600 py-2 text-sm font-black hover:bg-red-500 disabled:opacity-50">
        {noite ? '🌙 Noite de descanso' : '🎬 Encerrar a cena'}
      </button>
      {noite && <p className="text-[11px] text-zinc-500">Vitalidade: +10 + 2×Vigor. Chakra: +5 + 2×Espírito (págs. 259–260).</p>}
      {aviso && <p role="status" className="rounded border border-emerald-800 bg-emerald-950/40 p-2 text-xs text-emerald-200">{aviso}</p>}
    </section>
  );
}
