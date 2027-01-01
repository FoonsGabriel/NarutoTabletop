/** Peças usadas por todas as abas das ⚙️ Configurações. */
export function Linha({ titulo, explica, children }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-zinc-800 py-3 last:border-0">
      <div className="min-w-[10rem] flex-1">
        <p className="font-bold text-zinc-100">{titulo}</p>
        {explica && <p className="text-xs text-zinc-400">{explica}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

/** Botões lado a lado, um escolhido. Sem `onChange`, só mostra o que vale (jogador vendo a regra da mesa). */
export function Escolha({ opcoes, valor, onChange, rotulo }) {
  if (!onChange) return <b className="text-sm text-zinc-100">{opcoes.find(([v]) => v === valor)?.[1] || '—'}</b>;
  return (
    <div role="group" aria-label={rotulo} className="flex overflow-hidden rounded border border-zinc-700">
      {opcoes.map(([v, nome]) => (
        <button key={String(v)} type="button" aria-pressed={valor === v} onClick={() => onChange(v)}
          className={`px-3 py-1.5 text-xs font-bold ${valor === v ? 'bg-red-600 text-zinc-50' : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800'}`}>
          {nome}
        </button>
      ))}
    </div>
  );
}

export const SIM_NAO = [[true, 'Sim'], [false, 'Não']];
export const LIGA_DESLIGA = [[true, 'Ligado'], [false, 'Desligado']];

export function Lista({ opcoes, valor, onChange, rotulo }) {
  return (
    <select value={valor} onChange={(e) => onChange(e.target.value)} aria-label={rotulo}
      className="w-60 max-w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-xs text-zinc-100">
      {opcoes.map(([v, nome]) => <option key={v} value={v}>{nome}</option>)}
    </select>
  );
}

export function Volume({ rotulo, valor, mudo, onMudo, onChange, max = 1, min = 0 }) {
  return (
    <div className="flex items-center gap-2">
      {onMudo && <button type="button" onClick={onMudo} className="text-lg" aria-label={`${mudo ? 'Ligar' : 'Silenciar'}: ${rotulo}`} title={mudo ? 'Ligar' : 'Silenciar'}>{mudo ? '🔇' : '🔊'}</button>}
      <input type="range" min={min} max={max} step="0.05" value={valor} onChange={(e) => onChange(Number(e.target.value))} className="w-32 accent-red-600" aria-label={rotulo} />
      <span className="w-10 text-right text-xs text-zinc-400">{mudo ? '0%' : `${Math.round(valor * 100)}%`}</span>
    </div>
  );
}
