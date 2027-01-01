import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { actionsForRound, passarTurno, slotsFor, sortCombatants } from '../services/Combat';
import AvisoTurno from '../../../components/AvisoTurno';
import { useTokensOcultos } from '../../../services/Ocultos';
import { definirExigirMaos } from '../services/Maos';

/**
 * Ordem de turnos embaixo do mapa (design do Canva, etapa M4), durante o combate.
 * Retratos na ordem dos turnos, destaque em quem joga agora; tocar centraliza no token.
 * Botão à direita: Mestre = "Próximo turno" (ou "Começar rodada"); jogador na sua vez = "Encerrar turno".
 * PC: fica embaixo e avisa a altura em --vtt-baixo (o menu do turno sobe). Celular (Canva): fica logo
 * acima do cartão do personagem (altura dele em --vtt-menu).
 * Leve: só redesenha quando a lista, o turno ou a Vitalidade de alguém mudam.
 */
export default function InitiativeBar({ combatants, combatState, engineRef, roomId, isGM = false, playerId }) {
  const [, setTick] = useState(0);
  const [aviso, setAviso] = useState(0); // muda para mostrar o "Seu turno!"
  const [passando, setPassando] = useState(false);
  const ocultos = useTokensOcultos(); // NPC oculto: jogador não vê na fila
  const [registro, setRegistro] = useState([]); // (Mestre) o que os modos ativos fizeram no início do turno
  const caixa = useRef(null);

  // Quando o turno passa para o MEU personagem (não criatura invocada), mostra o aviso.
  const turnoAtual = combatState?.active ? combatState.turn : null;
  useEffect(() => {
    if (!turnoAtual) return;
    const engine = engineRef.current;
    const atual = (combatants || []).find((c) => c.id === turnoAtual);
    const ficha = atual && engine?.characters?.[atual.character_id];
    if (ficha && engine?.playerId && ficha.owner_id === engine.playerId && !ficha.attributes?.criatura) {
      setAviso(Date.now());
    }
  }, [turnoAtual]); // eslint-disable-line react-hooks/exhaustive-deps

  // Vitalidade mudou (dano/cura): atualiza as barrinhas, no máximo uma vez por quadro.
  useEffect(() => {
    let frame = 0;
    const bump = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => { frame = 0; setTick((n) => n + 1); });
    };
    window.addEventListener('vtt:character', bump);
    return () => { window.removeEventListener('vtt:character', bump); cancelAnimationFrame(frame); };
  }, []);

  const ativo = Boolean(combatState?.active && combatants?.length);

  // Armas nas mãos (pág. 266) só são exigidas no combate com "📖 regras do livro".
  const exigir = Boolean(combatState?.active && combatState?.strict);
  useEffect(() => { definirExigirMaos(exigir); }, [exigir]);

  // Altura ocupada embaixo (o menu do turno sobe para não ficar por cima).
  useLayoutEffect(() => {
    const root = document.documentElement.style;
    if (!ativo || !caixa.current) { root.setProperty('--vtt-baixo', '0px'); return undefined; }
    const medir = () => root.setProperty('--vtt-baixo', `${(caixa.current?.offsetHeight || 0) + 8}px`);
    medir();
    const obs = new ResizeObserver(medir);
    obs.observe(caixa.current);
    return () => { obs.disconnect(); root.setProperty('--vtt-baixo', '0px'); };
  }, [ativo]);

  // O registro dos modos some sozinho depois de um tempo.
  useEffect(() => {
    if (!registro.length) return undefined;
    const t = setTimeout(() => setRegistro([]), 9000);
    return () => clearTimeout(t);
  }, [registro]);

  const avisoTurno = aviso ? <AvisoTurno chave={aviso} onFim={() => setAviso(0)} /> : null;
  if (!ativo) return avisoTurno;

  const engine = engineRef.current;
  const ordered = sortCombatants(combatants);
  const currentIndex = ordered.findIndex((c) => c.id === combatState.turn);
  const atual = currentIndex >= 0 ? ordered[currentIndex] : null;
  const fichaAtual = atual ? engine?.characters?.[atual.character_id] : null;
  const minhaVez = Boolean(!isGM && fichaAtual && playerId && fichaAtual.owner_id === playerId);

  const focus = (combatant) => {
    const token = engine?.tokens[combatant.token_id];
    if (token) engine.centerOn(token.container.x, token.container.y);
  };

  const passar = async () => {
    if (passando) return;
    // Só pergunta se ainda dá para atacar (clique sem querer); já agiu, passa direto.
    const podeAtacar = slotsFor('padrao', actionsForRound(atual?.actions, combatState.round)) !== null && Number(fichaAtual?.hp_current ?? 1) > 0;
    if (minhaVez && podeAtacar && !window.confirm('Você ainda pode atacar neste turno. Encerrar mesmo assim?')) return;
    setPassando(true);
    const log = await passarTurno(roomId, combatState.turn ?? null);
    if (isGM && log?.length) setRegistro(log);
    setPassando(false);
  };

  let botao = null;
  if (isGM) botao = { texto: currentIndex < 0 ? '▶ Começar rodada' : 'Próximo turno ▶', dica: 'Passa a vez para o próximo da fila (o mesmo do painel Combate)' };
  else if (minhaVez) botao = { texto: 'Encerrar turno', dica: 'Terminei: passar a vez para o próximo' };

  return (
    <>
    {avisoTurno}
    <div className="pointer-events-none absolute inset-x-0 bottom-[calc(var(--vtt-menu,0px)+0.5rem)] z-20 flex justify-center px-2 md:bottom-2 md:pl-[calc(var(--vtt-left,0px)+5rem)] md:pr-[calc(var(--vtt-right,0px)+0.5rem)]">
      <div ref={caixa} className="pointer-events-auto flex max-w-full flex-col gap-1">
        {registro.length > 0 && (
          <div className="rounded-lg border border-violet-800 bg-zinc-950/95 px-2 py-1 text-[11px] text-violet-200 shadow-xl">
            {registro.map((linha) => <p key={linha}>{linha}</p>)}
          </div>
        )}
        <div className="flex max-w-full items-center gap-2 rounded-xl border-2 border-zinc-700 bg-zinc-950/90 px-2 py-1.5 shadow-xl md:px-3">
          <div className="hidden shrink-0 flex-col leading-tight md:flex">
            <span className="titulo-shinobi text-sm text-zinc-100">Ordem de turnos</span>
            <span className="text-[10px] font-bold uppercase tracking-wider text-red-400">Rodada {combatState.round || 1}</span>
          </div>
          <span className="titulo-shinobi shrink-0 text-sm text-red-400 md:hidden">R{combatState.round || 1}</span>
          <div className="flex min-w-0 items-start gap-1.5 overflow-x-auto px-1 pb-0.5 pt-1">
            {ordered.map((combatant, index) => {
              const oculto = ocultos.has(combatant.token_id);
              if (oculto && !isGM) return null;
              const character = engine?.characters[combatant.character_id];
              const token = engine?.tokens[combatant.token_id];
              // Imagem + reserva por baixo (se a principal não carregar, aparece a reserva).
              const urls = [token?.sprite?.url || character?.attributes?.figure?.url, token?.sprite?.fallback, token?.data?.image_url].filter(Boolean);
              const url = urls[0] || '';
              const hpMax = Number(character?.hp_max || 0);
              const hp = Number(character?.hp_current ?? hpMax);
              const pct = hpMax ? Math.max(0, Math.min(1, hp / hpMax)) : 1;
              const isNow = index === currentIndex;
              const done = currentIndex >= 0 && index < currentIndex;
              const down = hpMax > 0 && hp <= 0;
              const name = character?.name || combatant.name || combatant.character_name || '?';
              // Invocações deste personagem no mapa (agem no turno dele, sem iniciativa: pág. 269).
              const invocadas = Object.values(engine?.tokens || {})
                .map((t) => ({ t, c: engine.characters?.[t.data.character_id] }))
                .filter(({ c }) => c?.attributes?.criatura?.invocador === combatant.character_id);
              return (
                <button
                  key={combatant.id}
                  type="button"
                  onClick={() => focus(combatant)}
                  title={`${isGM ? index + 1 : ordered.slice(0, index + 1).filter((c) => !ocultos.has(c.token_id)).length}. ${name}${oculto ? ' · 👻 oculto para os jogadores' : ''} · iniciativa ${combatant.initiative}${hpMax ? ` · VIT ${hp}/${hpMax}` : ''}`}
                  className={`flex w-10 shrink-0 flex-col items-center gap-0.5 md:w-12 ${done || down || oculto ? 'opacity-45' : ''}`}
                >
                  <span className={`relative block rounded-full transition-transform ${isNow ? 'scale-110' : ''}`}>
                    <span
                      className={`block h-9 w-9 overflow-hidden rounded-full border-2 bg-zinc-800 bg-cover bg-top md:h-11 md:w-11 ${isNow ? 'border-red-500 shadow-[0_0_10px_rgba(236,106,15,0.8)]' : character?.is_npc ? 'border-zinc-600' : 'border-sky-700'}`}
                      style={url ? { backgroundImage: urls.map((u) => `url("${u}")`).join(', '), backgroundSize: '220%', backgroundPosition: '50% 8%' } : undefined}
                    >
                      {!url && <span className="flex h-full items-center justify-center text-xs font-black text-zinc-300">{name.slice(0, 2).toUpperCase()}</span>}
                    </span>
                    {hpMax > 0 && (
                      <span className="absolute inset-x-1 -bottom-0.5 h-1 overflow-hidden rounded-full bg-black/80">
                        <span className={`block h-full ${pct > 0.5 ? 'bg-emerald-500' : pct > 0.25 ? 'bg-amber-500' : 'bg-red-600'}`} style={{ width: `${pct * 100}%` }} />
                      </span>
                    )}
                    {down && <span className="absolute inset-0 flex items-center justify-center text-base">💀</span>}
                    {oculto && !down && <span className="absolute -left-1 -top-1 text-xs" title="Oculto para os jogadores">👻</span>}
                    {invocadas.length > 0 && (
                      <span className="absolute -right-1.5 -top-1 flex" title={`Invocação no turno dele: ${invocadas.map(({ c }) => c.name).join(', ')}`}>
                        {invocadas.map(({ t, c }) => {
                          const u = t.sprite?.url || c?.attributes?.npc?.figure?.url || c?.avatar_url || '';
                          return (
                            <span key={t.data.id} className="-ml-1.5 block h-5 w-5 overflow-hidden rounded-full border border-amber-500 bg-zinc-800"
                              style={u ? { backgroundImage: `url("${u}")`, backgroundSize: '200%', backgroundPosition: '50% 10%' } : undefined}>
                              {!u && <span className="flex h-full items-center justify-center text-[9px]">🐾</span>}
                            </span>
                          );
                        })}
                      </span>
                    )}
                  </span>
                  <span className={`hidden w-full truncate text-center text-[9px] font-bold md:block ${isNow ? 'text-red-300' : 'text-zinc-400'}`}>{name.split(' ')[0]}</span>
                </button>
              );
            })}
          </div>
          {botao && (
            <button
              type="button"
              onClick={passar}
              disabled={passando}
              title={botao.dica}
              className={`${isGM ? '' : 'hidden md:block '}shrink-0 rounded-lg bg-red-700 px-3 py-2 text-xs font-black uppercase tracking-wide text-white shadow-[0_3px_0_#7d1a14] hover:bg-red-600 disabled:opacity-50 md:px-4 md:text-sm`}
            >
              {passando ? '…' : botao.texto}
            </button>
          )}
        </div>
      </div>
    </div>
    </>
  );
}
