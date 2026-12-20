import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * 📖 Catálogo "Ver todos" da ficha: mostra TUDO de uma categoria (aptidões, poderes…)
 * em cartões fáceis de ler — O que é · O que faz · O que precisa (✓/✗) · página do livro —
 * com busca, filtro "só o que posso pegar" e o botão Escolher.
 *
 * itens: [{ id, nome, grupo, oQueE, oQueFaz, precisa: [{ texto, ok }], pagina, jaTem, extra }]
 */
export default function CatalogoFicha({ titulo, ajuda, itens, onEscolher, onFechar, rotuloEscolher = 'Escolher' }) {
  const [busca, setBusca] = useState('');
  const [soPosso, setSoPosso] = useState(false);
  const [aberto, setAberto] = useState(null);

  const visiveis = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return itens.filter((it) => {
      if (soPosso && (it.jaTem || it.precisa.some((p) => !p.ok))) return false;
      if (!termo) return true;
      return `${it.nome} ${it.oQueFaz} ${it.grupo}`.toLowerCase().includes(termo);
    });
  }, [itens, busca, soPosso]);

  const grupos = useMemo(() => {
    const mapa = new Map();
    visiveis.forEach((it) => { if (!mapa.has(it.grupo)) mapa.set(it.grupo, []); mapa.get(it.grupo).push(it); });
    return [...mapa.entries()];
  }, [visiveis]);

  return createPortal((
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/70 p-2" onClick={onFechar}>
      <div className="flex max-h-[calc(100dvh-1rem)] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-zinc-700 bg-zinc-950 text-zinc-100 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="space-y-2 border-b border-zinc-800 p-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-black text-amber-300">📖 {titulo}</h3>
            <button type="button" onClick={onFechar} className="px-2 text-zinc-400 hover:text-white" title="Fechar">✕</button>
          </div>
          {ajuda && <p className="text-[11px] text-zinc-400">{ajuda}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="🔎 Procurar pelo nome ou pelo que faz…" autoFocus
              className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-sm outline-none focus:border-amber-600" />
            <label className="flex cursor-pointer items-center gap-1 text-xs text-zinc-300">
              <input type="checkbox" checked={soPosso} onChange={(e) => setSoPosso(e.target.checked)} /> Só o que posso pegar
            </label>
          </div>
          <p className="text-[10px] text-zinc-500">{visiveis.length} de {itens.length} · ✓ você já cumpre · ✗ ainda falta</p>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-3">
          {!visiveis.length && <p className="py-6 text-center text-sm text-zinc-500">Nada encontrado.</p>}
          {grupos.map(([grupo, lista]) => (
            <div key={grupo}>
              <p className="mb-1 text-[11px] font-bold uppercase tracking-wider text-zinc-500">{grupo}</p>
              <div className="space-y-1.5">
                {lista.map((it) => {
                  const falta = it.precisa.filter((p) => !p.ok);
                  const pode = !it.jaTem && !falta.length;
                  const abrir = aberto === it.id;
                  return (
                    <div key={it.id} className={`rounded-lg border ${it.jaTem ? 'border-emerald-800 bg-emerald-950/20' : pode ? 'border-zinc-700 bg-zinc-900' : 'border-zinc-800 bg-zinc-900/50'}`}>
                      <button type="button" onClick={() => setAberto(abrir ? null : it.id)} className="flex w-full items-start gap-2 p-2 text-left">
                        <span className="mt-0.5 text-sm">{it.jaTem ? '✅' : pode ? '🟢' : '🔒'}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-bold text-zinc-100">{it.nome}</span>
                          <span className="block text-[11px] text-zinc-400">{it.oQueFaz}</span>
                          {!abrir && falta.length > 0 && <span className="block text-[10px] text-amber-400">Falta: {falta.map((p) => p.texto).join(' · ')}</span>}
                        </span>
                        <span className="text-xs text-zinc-500">{abrir ? '▲' : '▼'}</span>
                      </button>
                      {abrir && (
                        <div className="space-y-1.5 border-t border-zinc-800 px-3 py-2 text-xs">
                          <p><b className="text-amber-200">{it.rotuloE || 'O que é'}:</b> <span className="text-zinc-300">{it.oQueE}</span></p>
                          <p><b className="text-amber-200">O que faz:</b> <span className="text-zinc-300">{it.oQueFaz}</span></p>
                          {it.extra && <p className="text-zinc-400">{it.extra}</p>}
                          <div>
                            <b className="text-amber-200">O que precisa:</b>
                            {it.precisa.length
                              ? <ul className="mt-0.5 space-y-0.5">{it.precisa.map((p) => <li key={p.texto} className={p.ok ? 'text-emerald-300' : 'text-red-300'}>{p.ok ? '✓' : '✗'} {p.texto}</li>)}</ul>
                              : <span className="text-emerald-300"> nada — qualquer um pode pegar.</span>}
                          </div>
                          <div className="flex items-center justify-between pt-1">
                            <span className="text-[10px] text-zinc-500">{it.pagina ? `Livro Básico, pág. ${it.pagina}` : ''}</span>
                            {it.jaTem
                              ? <span className="text-[11px] font-bold text-emerald-300">Você já tem</span>
                              : <button type="button" onClick={() => { onEscolher(it.id); onFechar(); }}
                                  title={falta.length ? 'Você ainda não cumpre tudo: dá pra escolher, mas vai aparecer o aviso do que falta (o Mestre pode liberar).' : ''}
                                  className={`rounded px-3 py-1 text-xs font-black ${falta.length ? 'border border-amber-700 text-amber-300 hover:bg-amber-950/40' : 'bg-red-600 text-white hover:bg-red-500'}`}>
                                  {falta.length ? `${rotuloEscolher} mesmo assim` : rotuloEscolher}
                                </button>}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  ), document.body);
}
