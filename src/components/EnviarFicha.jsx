import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../services/supabase/client';
import { uid } from '../services/Uid';
import { enviarFicha, envioPendente, erroDeBanco, jogadoresDaMesa } from '../services/Fichas';

/**
 * Mestre: "📤 Enviar para jogador". O jogador recebe um aviso e, se aceitar,
 * vira o dono da ficha (ela vai para "Minhas fichas" dele e continua na mesa).
 */
export default function EnviarFicha({ ficha, roomId }) {
  const [aberto, setAberto] = useState(false);
  const [jogadores, setJogadores] = useState([]);
  const [escolhido, setEscolhido] = useState('');
  const [pendente, setPendente] = useState(null);
  const [msg, setMsg] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const carregarPendente = useCallback(async () => {
    if (!ficha?.id) return;
    try { setPendente(await envioPendente(ficha.id)); } catch { setPendente(null); }
  }, [ficha?.id]);

  useEffect(() => {
    if (!ficha?.id) return undefined;
    carregarPendente();
    const canal = supabase.channel(`envio_${ficha.id}_${uid()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pedidos_ficha', filter: `character_id=eq.${ficha.id}` }, () => carregarPendente())
      .subscribe();
    return () => { supabase.removeChannel(canal); };
  }, [ficha?.id, carregarPendente]);

  const abrir = async () => {
    setAberto(true);
    setMsg('');
    try {
      const lista = await jogadoresDaMesa(roomId);
      setJogadores(lista);
      setEscolhido((atual) => atual || lista[0]?.id || '');
    } catch (e) { setMsg(erroDeBanco(e)); }
  };

  const enviar = async () => {
    const jogador = jogadores.find((j) => j.id === escolhido);
    if (!jogador) return;
    setOcupado(true);
    setMsg('');
    try {
      await enviarFicha({ ficha, roomId, jogador });
      setAberto(false);
      await carregarPendente();
    } catch (e) { setMsg(erroDeBanco(e)); }
    setOcupado(false);
  };

  const cancelar = async () => {
    if (!pendente) return;
    await supabase.from('pedidos_ficha').delete().eq('id', pendente.id);
    await carregarPendente();
  };

  if (!ficha?.id) return null;

  return (
    <div className="mt-1.5 text-[11px]">
      {pendente && !aberto && (
        <p className="text-amber-300">
          ⏳ Esperando {pendente.player_name || 'o jogador'} aceitar ·{' '}
          <button type="button" onClick={cancelar} className="font-bold underline-offset-2 hover:underline">Cancelar</button>
        </p>
      )}
      {!pendente && !aberto && (
        <button type="button" onClick={abrir}
          title="Manda esta ficha para um jogador. Se ele aceitar, a ficha passa a ser dele (fica salva na conta dele) e você continua podendo editar."
          className="font-bold text-zinc-500 underline-offset-2 hover:text-red-300 hover:underline">
          📤 Enviar esta ficha para um jogador
        </button>
      )}
      {aberto && (
        <div className="rounded border border-zinc-700 bg-zinc-950 p-2">
          <p className="mb-1 font-bold text-zinc-300">Enviar “{ficha.name || 'Sem nome'}” para:</p>
          {jogadores.length === 0 && !msg && <p className="text-zinc-500">Nenhum jogador nesta mesa ainda (eles entram pelo código da mesa).</p>}
          {jogadores.length > 0 && (
            <select value={escolhido} onChange={(e) => setEscolhido(e.target.value)} aria-label="Jogador"
              className="w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs text-zinc-100">
              {jogadores.map((j) => <option key={j.id} value={j.id}>{j.nome}</option>)}
            </select>
          )}
          {msg && <p role="alert" className="mt-1 text-red-300">{msg}</p>}
          <div className="mt-1.5 grid grid-cols-2 gap-1.5">
            <button type="button" onClick={() => setAberto(false)} className="rounded border border-zinc-600 py-1 font-bold text-zinc-300 hover:border-zinc-400">Voltar</button>
            <button type="button" disabled={!escolhido || ocupado} onClick={enviar} className="rounded bg-red-600 py-1 font-extrabold text-zinc-50 hover:bg-red-700 disabled:opacity-50">📤 Enviar</button>
          </div>
        </div>
      )}
    </div>
  );
}
