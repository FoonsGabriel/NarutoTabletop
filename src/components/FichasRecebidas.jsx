import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../services/supabase/client';
import { aceitarEnvio, erroDeBanco, fichasRecebidas, recusarEnvio } from '../services/Fichas';

/**
 * Jogador: fichas que o Mestre mandou para ele. Aceitar = a ficha vira dele
 * (fica salva na conta e continua na mesa). Some sozinho quando não há nada.
 * `flutuante`: na mesa aparece como um cartão no alto da tela.
 */
export default function FichasRecebidas({ playerId, flutuante = false, onAceita }) {
  const [lista, setLista] = useState([]);
  const [msg, setMsg] = useState('');
  const [ocupado, setOcupado] = useState('');

  const carregar = useCallback(async () => {
    if (!playerId) return;
    try { setLista(await fichasRecebidas(playerId)); } catch { setLista([]); }
  }, [playerId]);

  useEffect(() => {
    if (!playerId) return undefined;
    carregar();
    const canal = supabase.channel(`recebidas_${playerId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pedidos_ficha', filter: `player_id=eq.${playerId}` }, () => carregar())
      .subscribe();
    return () => { supabase.removeChannel(canal); };
  }, [playerId, carregar]);

  const responder = async (pedido, aceitar) => {
    setOcupado(pedido.id);
    setMsg('');
    try {
      if (aceitar) {
        await aceitarEnvio(pedido);
        setMsg(`${pedido.ficha_nome || 'A ficha'} agora é sua: está em Minhas fichas e na mesa.`);
        onAceita?.(pedido);
      } else {
        await recusarEnvio(pedido);
      }
      await carregar();
    } catch (e) { setMsg(erroDeBanco(e)); }
    setOcupado('');
  };

  if (!lista.length && !msg) return null;

  return (
    <div className={flutuante
      ? 'fixed left-1/2 top-14 z-[60] w-[min(92vw,380px)] -translate-x-1/2 space-y-2'
      : 'space-y-2'}>
      {msg && (
        <p role="status" className="rounded-md border border-emerald-700 bg-emerald-950/90 px-3 py-2 text-sm text-emerald-100">
          {msg} <button type="button" onClick={() => setMsg('')} className="ml-1 font-bold underline">ok</button>
        </p>
      )}
      {lista.map((p) => (
        <div key={p.id} className="rounded-md border border-red-700 bg-zinc-950/95 p-3 shadow-lg">
          <p className="text-sm text-zinc-300">📨 O Mestre te enviou uma ficha:</p>
          <p className="font-bold text-zinc-50">{p.ficha_nome || 'Ficha sem nome'}</p>
          <p className="text-xs text-zinc-400">Se aceitar, ela fica salva na sua conta e vira o seu personagem nesta mesa. O Mestre continua podendo ajustar.</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button type="button" disabled={ocupado === p.id} onClick={() => responder(p, false)} className="rounded-md border border-zinc-600 py-1.5 text-sm font-bold text-zinc-200 hover:border-zinc-400 disabled:opacity-50">Recusar</button>
            <button type="button" disabled={ocupado === p.id} onClick={() => responder(p, true)} className="rounded-md bg-red-600 py-1.5 text-sm font-extrabold text-zinc-50 hover:bg-red-700 disabled:opacity-50">Aceitar</button>
          </div>
        </div>
      ))}
    </div>
  );
}
