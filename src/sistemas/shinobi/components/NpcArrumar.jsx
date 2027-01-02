import { useEffect, useState } from 'react';
import { supabase } from '../../../services/supabase/client';
import { fichasEmMapasMontados } from '../../../services/CenasSalvas';
import { assinaturaNpc, isNpcInstance, isNpcTemplate } from '../services/Npc';

/**
 * 🧹 Arrumar: mostra o que sobrou e só apaga o que o Mestre deixar marcado.
 *  - Repetidos: modelos iguais em tudo. Fica o mais antigo; as cópias no mapa passam a apontar para ele.
 *  - Cópias soltas: saíram do mapa e não estão em nenhum mapa montado nem na fila do combate.
 *  - Fichas em branco: criadas e nunca preenchidas.
 */
async function procurarSobras(roomId) {
  const [fichas, tokens, fila, guardadas] = await Promise.all([
    supabase.from('characters').select('*').eq('room_id', roomId).eq('is_npc', true).order('created_at'),
    supabase.from('map_tokens').select('character_id').eq('room_id', roomId).not('character_id', 'is', null), // sem os itens de cenário: o banco devolve no máximo 1000 linhas
    supabase.from('room_combat').select('character_id').eq('room_id', roomId),
    fichasEmMapasMontados(roomId),
  ]);
  const erro = fichas.error || tokens.error || fila.error;
  if (erro) throw erro; // sem saber o que está em uso, não sugere apagar nada
  const emUso = new Set([...guardadas, ...[...tokens.data, ...fila.data].map((t) => t.character_id)]);
  const npcs = fichas.data;
  const livres = (lista) => lista.filter((n) => !emUso.has(n.id));

  const iguais = new Map();
  npcs.filter(isNpcTemplate).forEach((n) => {
    const chave = assinaturaNpc(n);
    iguais.set(chave, [...(iguais.get(chave) || []), n]);
  });
  const sobras = [];
  iguais.forEach(([fica, ...resto]) => {
    const apagar = livres(resto);
    if (apagar.length) sobras.push({ id: fica.id, tipo: 'repetido', nome: fica.name, fica: fica.id, apagar, texto: `${resto.length + 1} iguais: fica 1, ${apagar.length === 1 ? 'sai 1' : `saem ${apagar.length}`}` });
  });
  livres(npcs.filter(isNpcInstance)).forEach((n) => sobras.push({ id: n.id, tipo: 'solta', nome: n.name, apagar: [n], texto: 'Cópia que não está em nenhum mapa' }));
  livres(npcs.filter((n) => n.attributes?.ficha_mestre && n.attributes?.npc_novo && n.name === 'NPC sem nome'))
    .forEach((n) => sobras.push({ id: n.id, tipo: 'branco', nome: n.name, apagar: [n], texto: 'Ficha em branco' }));
  return { sobras, npcs };
}

export default function NpcArrumar({ roomId, onVoltar, onFeito }) {
  const [sobras, setSobras] = useState(null);
  const [marcadas, setMarcadas] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    let vivo = true;
    procurarSobras(roomId)
      .then((r) => { if (vivo) { setSobras(r.sobras); setMarcadas(new Set(r.sobras.filter((s) => s.tipo === 'repetido').map((s) => s.id))); } })
      .catch((e) => vivo && setErro(e.message));
    return () => { vivo = false; };
  }, [roomId]);

  const total = (sobras || []).filter((s) => marcadas.has(s.id)).reduce((n, s) => n + s.apagar.length, 0);
  const marcar = (id) => setMarcadas((m) => { const n = new Set(m); if (!n.delete(id)) n.add(id); return n; });

  const apagar = async () => {
    setBusy(true);
    setErro('');
    try {
      // Confere de novo na hora: alguém pode ter ido para o mapa enquanto a lista estava aberta.
      const { sobras: agora, npcs } = await procurarSobras(roomId);
      const vistas = new Set(sobras.filter((s) => marcadas.has(s.id)).flatMap((s) => s.apagar.map((n) => n.id)));
      const ids = [];
      for (const s of agora) {
        const sair = s.apagar.filter((n) => vistas.has(n.id)).map((n) => n.id);
        if (s.tipo === 'repetido') {
          for (const copia of npcs.filter((n) => sair.includes(n.attributes?.npc?.template_id))) {
            const attributes = { ...copia.attributes, npc: { ...copia.attributes.npc, template_id: s.fica } };
            const { error } = await supabase.from('characters').update({ attributes }).eq('id', copia.id);
            if (error) throw error;
          }
        }
        ids.push(...sair);
      }
      if (ids.length) {
        const { error } = await supabase.from('characters').delete().in('id', ids);
        if (error) throw error;
      }
      onFeito(`${ids.length} ${ids.length === 1 ? 'ficha apagada' : 'fichas apagadas'}.`);
    } catch (e) {
      setErro(e.message);
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <button type="button" onClick={onVoltar} className="rounded border border-zinc-700 px-2 py-1 text-xs font-bold text-zinc-300 hover:text-white">◀ Voltar</button>
        <p className="text-sm font-black">Arrumar NPCs</p>
      </div>
      {erro && <p role="alert" className="rounded border border-red-800 bg-red-950/40 p-2 text-xs text-red-200">Não deu certo: {erro}</p>}
      {!sobras && !erro && <p className="text-xs text-zinc-400">Procurando…</p>}
      {sobras && !sobras.length && <p className="text-xs text-zinc-400">Tudo em ordem. Não achei repetidos nem sobras.</p>}
      {Boolean(sobras?.length) && (
        <>
          <p className="text-xs text-zinc-400">Só sai o que estiver marcado. Quem está no mapa não muda.</p>
          <ul className="space-y-1">
            {sobras.map((s) => (
              <li key={s.id}>
                <label className="flex cursor-pointer items-center gap-3 rounded border border-zinc-800 bg-zinc-950 px-3 py-2 hover:border-zinc-600">
                  <input type="checkbox" checked={marcadas.has(s.id)} onChange={() => marcar(s.id)} className="h-4 w-4" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">{s.nome}</span>
                    <span className="block text-[11px] text-zinc-500">{s.texto}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <button type="button" disabled={busy || !total} onClick={apagar} className="w-full rounded bg-red-600 py-2 text-sm font-black hover:bg-red-500 disabled:opacity-40">
            {busy ? 'Apagando…' : total ? `Apagar ${total} ${total === 1 ? 'ficha' : 'fichas'} para sempre` : 'Nada marcado'}
          </button>
        </>
      )}
    </div>
  );
}
