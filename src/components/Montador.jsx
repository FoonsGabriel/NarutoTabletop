import { useEffect, useRef, useState } from 'react';
import { CATEGORIAS_PECAS, PECAS } from '../data/Pecas3D';
import { patchSceneEnv } from '../services/SceneEnv';

const BOTAO = 'rounded border border-zinc-700 px-2 py-1 text-xs font-bold text-zinc-200 hover:bg-zinc-800 disabled:opacity-40';

/**
 * 🧱 Montar o mapa com peças 3D (Mestre). Fica embaixo do mapa: escolhe a peça, clica no chão.
 * Grava sozinho na mesa (scene_env.cenas3d[mapa]); os jogadores veem aparecer.
 */
export default function Montador({ roomId, engineRef, onFechar }) {
  const [pronto, setPronto] = useState(false);
  const [cat, setCat] = useState('natureza');
  const [estado, setEstado] = useState({ armada: null, sel: null, total: 0, semTeto: false, desfazer: false });
  const [salvo, setSalvo] = useState('');
  const montador = useRef(null);
  const fechar = useRef(onFechar);
  useEffect(() => { fechar.current = onFechar; });

  useEffect(() => {
    let vivo = true;
    let relogio = null;
    let pendente = null; // peças que ainda não foram gravadas
    let fila = Promise.resolve();
    const inicio = performance.now();
    const engine = engineRef.current;
    const mapa = engine?.activeMapId || '_';
    const { chao, fundo } = engine?.cena?.atual || {};

    const gravar = () => {
      clearTimeout(relogio);
      if (!pendente) return fila;
      const pecas = pendente;
      pendente = null;
      if (vivo) setSalvo('Salvando…');
      // Uma gravação por vez: duas juntas leriam a mesma sala e a mais velha poderia ganhar.
      fila = fila.then(async () => {
        const { env, error } = await patchSceneEnv(roomId, (atual) => ({
          cenas3d: { ...(atual.cenas3d || {}), [mapa]: { ...(chao ? { chao } : {}), ...(fundo ? { fundo } : {}), pecas } },
        }));
        if (error) {
          pendente ||= pecas; // tenta de novo na próxima mudança ou ao fechar
          if (vivo) setSalvo('⚠️ Não salvou: ' + error.message);
          return;
        }
        if (vivo) setSalvo('Salvo');
        engineRef.current?.atualizarCenaMontada?.(env);
      });
      return fila;
    };

    const ligar = async () => {
      const vista = engineRef.current?.vista3d;
      if (!vista) { // o 3D ainda está abrindo
        if (performance.now() - inicio > 20000) fechar.current();
        else relogio = setTimeout(ligar, 150);
        return;
      }
      const { Montador3D } = await import('../canvas/Montador3D.js');
      if (!vivo || vista.acabou) { if (vivo) fechar.current(); return; }
      montador.current = new Montador3D(vista, {
        aoEstado: (e) => { if (vivo) setEstado(e); },
        aoMudar: (pecas) => { pendente = pecas.map((p) => [...p]); clearTimeout(relogio); relogio = setTimeout(gravar, 900); },
        aoFechar: () => { if (vivo) fechar.current(); },
      });
      montador.current.avisar();
      setPronto(true);
    };
    ligar();

    const trocouMapa = () => fechar.current();
    window.addEventListener('vtt:active-map', trocouMapa);
    return () => {
      vivo = false;
      clearTimeout(relogio);
      window.removeEventListener('vtt:active-map', trocouMapa);
      gravar();
      montador.current?.destroy();
      montador.current = null;
    };
  }, [roomId, engineRef]);

  const fazer = (fn) => { if (montador.current) fn(montador.current); };
  const { sel, armada } = estado;
  const dica = armada ? 'Clique no mapa para colocar. Arraste para andar. Esc para parar.'
    : sel ? 'Arraste a peça para mudar de lugar.' : 'Escolha uma peça ou clique em uma que já está no mapa.';

  return (
    <div className="absolute inset-x-2 bottom-2 z-30 mx-auto max-w-4xl rounded-lg border border-zinc-700 bg-zinc-950/95 p-2 shadow-xl">
      <div className="mb-1.5 flex flex-wrap items-center gap-1">
        {CATEGORIAS_PECAS.map((c) => (
          <button key={c.key} type="button" onClick={() => setCat(c.key)}
            className={`rounded border px-2 py-1 text-[11px] font-bold ${cat === c.key ? 'border-red-600 bg-red-950/60 text-red-100' : 'border-zinc-700 text-zinc-300 hover:bg-zinc-800'}`}>{c.label}</button>
        ))}
        <span className="ml-auto text-[10px] text-zinc-500">{salvo || `${estado.total} peças`}</span>
        <button type="button" className={BOTAO} disabled={!estado.desfazer} onClick={() => fazer((x) => x.desfazer())} title="Desfazer (Ctrl+Z)">↩</button>
        <button type="button" onClick={onFechar} className="rounded bg-emerald-700 px-3 py-1 text-xs font-bold text-white hover:bg-emerald-600">Pronto</button>
      </div>

      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {PECAS.filter((p) => p.cat === cat).map((p) => (
          <button key={p.key} type="button" disabled={!pronto} onClick={() => fazer((x) => x.armar(p.key))} title={p.nome}
            className={`flex w-[76px] shrink-0 flex-col items-center rounded-md border p-1 disabled:opacity-50 ${armada === p.key ? 'border-red-600 bg-red-950/60' : 'border-zinc-800 hover:border-zinc-500'}`}>
            <img src={`/pecas/icones/${p.key}.webp`} alt="" loading="lazy" draggable={false} className="h-14 w-14 object-contain" />
            <span className="w-full truncate text-center text-[10px] text-zinc-300">{p.nome}</span>
          </button>
        ))}
      </div>

      <div className="mt-1 flex min-h-8 flex-wrap items-center gap-1">
        {sel && <span className="mr-1 text-xs font-bold text-zinc-100">{sel.nome}</span>}
        {(sel || armada) && (
          <>
            <button type="button" className={BOTAO} onClick={() => fazer((x) => x.girar(-45))} title="Girar (Q)">↺</button>
            <button type="button" className={BOTAO} onClick={() => fazer((x) => x.girar(45))} title="Girar (E)">↻</button>
          </>
        )}
        {sel && (
          <>
            <button type="button" className={BOTAO} onClick={() => fazer((x) => x.tamanho(-0.1))} title="Diminuir">−</button>
            <button type="button" className={BOTAO} onClick={() => fazer((x) => x.tamanho(0.1))} title="Aumentar">+</button>
            <button type="button" className={BOTAO} onClick={() => fazer((x) => x.altura(-0.25))} disabled={!sel.altura} title="Descer">▼</button>
            <button type="button" className={BOTAO} onClick={() => fazer((x) => x.altura(0.25))} title="Levantar do chão (ex.: pôr em cima da mesa)">▲</button>
            <button type="button" className={BOTAO} onClick={() => fazer((x) => x.duplicar())}>Duplicar</button>
            <button type="button" className={`${BOTAO} text-red-300`} onClick={() => fazer((x) => x.apagar())} title="Apagar (Delete)">Apagar</button>
          </>
        )}
        <span className="text-[11px] text-zinc-500">{pronto ? dica : 'Abrindo o 3D…'}</span>
        <label className="ml-auto flex items-center gap-1 text-[11px] text-zinc-300">
          <input type="checkbox" checked={estado.semTeto} onChange={(e) => montador.current?.esconderTeto(e.target.checked)} /> Esconder telhados
        </label>
      </div>
    </div>
  );
}
