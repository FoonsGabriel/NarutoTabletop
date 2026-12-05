import { useMemo, useState } from 'react';
import { supabase } from '../services/supabase/client';
import {
  PONTOS_LIBERAVEIS, apagarRegra, criarRegra, editarRegra, liberacaoVazia, pedirLiberacao, resumoLiberacao,
} from '../services/RegrasMesa';

// =====================================================================
// 🔓 Liberações do Mestre
//  - CamposLiberacao: o que liberar (pontos a mais, nível de poder acima do NC,
//    clã inteiro, poder/aptidão de outro clã). Usado nas Regras do Mestre e na ficha.
//  - LiberacoesFicha: caixa na ficha. Jogador pede; Mestre dá direto ou aprova pedidos.
// =====================================================================

const sem = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
export const DADOS_VAZIOS = { itens: [], clas: [], pontos: {}, nivel_poder: 0 };

/** Clãs que aparecem nos itens liberáveis (para "liberar o clã inteiro"). */
export const clasDosLiberaveis = (liberaveis) => [...new Set(liberaveis.flatMap((i) => [].concat(i.cla || [])))].sort((a, b) => a.localeCompare(b));

/** Ids dos itens de um clã liberado inteiro. */
export function idsDosClas(liberaveis, clas) {
  if (!clas?.length) return [];
  return liberaveis.filter((i) => [].concat(i.cla || []).some((c) => clas.some((x) => sem(x) === sem(c)))).map((i) => i.id);
}

function Contador({ rotulo, valor, onChange, max = 20 }) {
  const n = Number(valor || 0);
  return (
    <div className="flex items-center justify-between gap-2 rounded bg-zinc-900 px-2 py-1 text-xs text-zinc-200">
      <span>{rotulo}</span>
      <span className="flex items-center gap-1.5">
        <button type="button" aria-label={`Menos ${rotulo}`} disabled={n <= 0} onClick={() => onChange(n - 1)}
          className="h-6 w-6 rounded border border-zinc-700 font-bold disabled:opacity-30">−</button>
        <b className="w-5 text-center">{n > 0 ? `+${n}` : '0'}</b>
        <button type="button" aria-label={`Mais ${rotulo}`} disabled={n >= max} onClick={() => onChange(n + 1)}
          className="h-6 w-6 rounded border border-zinc-700 font-bold disabled:opacity-30">+</button>
      </span>
    </div>
  );
}

export function CamposLiberacao({ dados, setDados, liberaveis }) {
  const [busca, setBusca] = useState('');
  const muda = (campo, valor) => setDados((d) => ({ ...d, [campo]: valor }));
  const nomeItem = useMemo(() => Object.fromEntries(liberaveis.map((i) => [i.id, i.nome])), [liberaveis]);
  const clas = useMemo(() => clasDosLiberaveis(liberaveis), [liberaveis]);
  const itens = dados.itens || [];
  const achados = useMemo(() => {
    const t = sem(busca.trim());
    if (t.length < 2) return [];
    return liberaveis.filter((i) => !itens.includes(i.id))
      .filter((i) => sem(`${i.nome} ${[].concat(i.cla || []).join(' ')}`).includes(t)).slice(0, 8);
  }, [busca, liberaveis, itens]);

  return (
    <div className="space-y-2">
      <div className="space-y-1">
        <p className="text-[11px] font-bold text-zinc-400">Pontos a mais</p>
        {PONTOS_LIBERAVEIS.map(({ key, nome }) => (
          <Contador key={key} rotulo={nome} valor={dados.pontos?.[key]} onChange={(v) => muda('pontos', { ...(dados.pontos || {}), [key]: v })} />
        ))}
      </div>
      <div className="space-y-1">
        <p className="text-[11px] font-bold text-zinc-400">Nível de poder acima do limite do NC</p>
        <Contador rotulo="Níveis a mais" valor={dados.nivel_poder} max={5} onChange={(v) => muda('nivel_poder', v)} />
      </div>
      <label className="block text-[11px] font-bold text-zinc-400">
        Liberar um clã inteiro
        <select value="" onChange={(e) => e.target.value && muda('clas', [...(dados.clas || []), e.target.value])}
          className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-sm font-normal text-zinc-50">
          <option value="">Escolher clã…</option>
          {clas.filter((c) => !(dados.clas || []).includes(c)).map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </label>
      <div className="space-y-1">
        <p className="text-[11px] font-bold text-zinc-400">Poder ou aptidão de outro clã</p>
        <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar (ex.: Satetsu, Sharingan)"
          aria-label="Buscar poder ou aptidão para liberar"
          className="w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-sm text-zinc-50 placeholder:text-zinc-600 focus:border-red-500 focus:outline-none" />
        {achados.length > 0 && (
          <ul className="max-h-40 space-y-0.5 overflow-y-auto">
            {achados.map((i) => (
              <li key={i.id}>
                <button type="button" onClick={() => { muda('itens', [...itens, i.id]); setBusca(''); }}
                  className="w-full rounded px-2 py-1 text-left text-xs text-zinc-200 hover:bg-zinc-800">
                  {i.tipo === 'poder' ? '🌀' : '⭐'} {i.nome} <span className="text-zinc-500">· {[].concat(i.cla || []).join(' ou ')}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {(itens.length > 0 || (dados.clas || []).length > 0) && (
        <div className="flex flex-wrap gap-1">
          {(dados.clas || []).map((c) => (
            <button key={`c-${c}`} type="button" title="Tirar" onClick={() => muda('clas', dados.clas.filter((x) => x !== c))}
              className="rounded-full border border-amber-700 bg-amber-950/40 px-2 py-0.5 text-[11px] text-amber-100">Clã {c} ✕</button>
          ))}
          {itens.map((id) => (
            <button key={id} type="button" title="Tirar" onClick={() => muda('itens', itens.filter((x) => x !== id))}
              className="rounded-full border border-amber-700 bg-amber-950/40 px-2 py-0.5 text-[11px] text-amber-100">{nomeItem[id] || id} ✕</button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Caixa "🔓 Liberações do Mestre" na ficha.
 * regras: regras 'liberar' que valem para este personagem; pedidos: pedidos dele esperando o Mestre.
 */
export function LiberacoesFicha({ roomId, gmId, isGM, character, regras = [], pedidos = [], liberaveis = [] }) {
  const [aberto, setAberto] = useState(false);
  const [dados, setDados] = useState(DADOS_VAZIOS);
  const [texto, setTexto] = useState('');
  const [paraTodos, setParaTodos] = useState(false);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const nomeItem = useMemo(() => Object.fromEntries(liberaveis.map((i) => [i.id, i.nome])), [liberaveis]);
  const minhas = regras.filter((r) => !r.dados?.personagem_id || r.dados.personagem_id === character?.id);
  const recarregar = () => window.dispatchEvent(new Event('vtt:liberacoes'));

  const enviar = async () => {
    if (liberacaoVazia(dados)) return setErro('Escolha pelo menos uma coisa para liberar.');
    setEnviando(true);
    setErro('');
    try {
      if (isGM) {
        await criarRegra({
          room_id: roomId, mestre_id: gmId, tipo: 'liberar', visivel: true,
          texto: texto.trim() || `Liberado para ${paraTodos ? 'todos da mesa' : character.name}: ${resumoLiberacao(dados, nomeItem)}`,
          dados: { ...dados, personagem_id: paraTodos ? null : character.id },
        });
      } else {
        await pedirLiberacao({ roomId, gmId, characterId: character.id, nomePersonagem: character.name, texto, dados, nomeItem });
      }
      setDados(DADOS_VAZIOS); setTexto(''); setAberto(false); setParaTodos(false);
      recarregar();
    } catch (e) {
      setErro(e.message);
    }
    setEnviando(false);
  };

  const aprovar = async (p) => {
    try {
      await editarRegra(p.id, { tipo: 'liberar', visivel: true });
      await supabase.from('room_messages').insert({ room_id: roomId, player_name: '📜 Mestre', message: `Aprovado para ${p.dados?.pedido_por || 'o jogador'}: ${resumoLiberacao(p.dados, nomeItem)}.` });
      recarregar();
    } catch (e) { setErro(e.message); }
  };
  const recusarOuCancelar = async (p) => {
    try {
      await apagarRegra(p.id);
      if (isGM) await supabase.from('room_messages').insert({ room_id: roomId, player_name: '📜 Mestre', message: `Pedido de ${p.dados?.pedido_por || 'jogador'} recusado: ${resumoLiberacao(p.dados, nomeItem)}.` });
      recarregar();
    } catch (e) { setErro(e.message); }
  };
  const tirar = async (r) => {
    if (!window.confirm(`Tirar a liberação "${resumoLiberacao(r.dados, nomeItem)}"?`)) return;
    try { await apagarRegra(r.id); recarregar(); } catch (e) { setErro(e.message); }
  };

  if (!character?.id || !roomId) return null;

  return (
    <div className="space-y-2 rounded border border-amber-800/80 bg-amber-950/20 p-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-amber-200">🔓 Liberações do Mestre</h3>
        {!aberto && (
          <button type="button" onClick={() => setAberto(true)}
            className="rounded border border-amber-700 px-2 py-1 font-bold text-amber-100 hover:bg-amber-900/40">
            {isGM ? '＋ Dar liberação' : '✋ Pedir ao Mestre'}
          </button>
        )}
      </div>

      {erro && <p role="alert" className="rounded border border-red-800 bg-red-950/50 px-2 py-1 text-red-100">{erro}</p>}

      {minhas.length === 0 && pedidos.length === 0 && !aberto && (
        <p className="text-zinc-400">{isGM ? 'Nada liberado para esta ficha ainda.' : 'Quer um poder a mais ou algo fora da regra? Peça ao Mestre.'}</p>
      )}

      {minhas.length > 0 && (
        <ul className="space-y-1">
          {minhas.map((r) => (
            <li key={r.id} className="flex items-start justify-between gap-2 rounded bg-zinc-950/60 px-2 py-1.5 text-amber-100">
              <span>✅ {resumoLiberacao(r.dados, nomeItem)} <span className="text-zinc-500">· {r.dados?.personagem_id ? 'só esta ficha' : 'todos da mesa'}</span></span>
              {isGM && <button type="button" onClick={() => tirar(r)} className="shrink-0 text-red-300 hover:underline">Tirar</button>}
            </li>
          ))}
        </ul>
      )}

      {pedidos.length > 0 && (
        <ul className="space-y-1">
          {pedidos.map((p) => (
            <li key={p.id} className="rounded border border-sky-800/70 bg-sky-950/30 px-2 py-1.5 text-sky-100">
              <p>⏳ {isGM ? `${p.dados?.pedido_por || 'Jogador'} pediu` : 'Esperando o Mestre'}: <b>{resumoLiberacao(p.dados, nomeItem)}</b></p>
              {p.texto && !p.texto.startsWith('Pedido de ') && <p className="mt-0.5 text-zinc-400">“{p.texto}”</p>}
              <div className="mt-1 flex gap-2">
                {isGM && <button type="button" onClick={() => aprovar(p)} className="rounded bg-emerald-800 px-2 py-0.5 font-bold text-emerald-50">Aprovar</button>}
                <button type="button" onClick={() => recusarOuCancelar(p)} className="rounded border border-zinc-700 px-2 py-0.5 font-bold text-zinc-300">{isGM ? 'Recusar' : 'Cancelar pedido'}</button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {aberto && (
        <div className="space-y-2 rounded border border-zinc-800 bg-zinc-950 p-2">
          <CamposLiberacao dados={dados} setDados={setDados} liberaveis={liberaveis} />
          {isGM && (
            <fieldset className="space-y-1">
              <legend className="mb-1 text-[11px] font-bold text-zinc-400">Para quem</legend>
              <label className="flex items-center gap-2 text-zinc-300"><input type="radio" checked={!paraTodos} onChange={() => setParaTodos(false)} className="accent-red-600" /> Só {character.name}</label>
              <label className="flex items-center gap-2 text-zinc-300"><input type="radio" checked={paraTodos} onChange={() => setParaTodos(true)} className="accent-red-600" /> Todos da mesa</label>
            </fieldset>
          )}
          <textarea rows={2} value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={500}
            placeholder={isGM ? 'Motivo (opcional). Ex.: prêmio do exame Chunin' : 'Por quê? (opcional). Ex.: treinei com o sensei na missão'}
            aria-label="Motivo"
            className="w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-sm text-zinc-50 placeholder:text-zinc-600 focus:border-red-500 focus:outline-none" />
          <p className="text-[11px] text-zinc-500">Vai liberar: {resumoLiberacao(dados, nomeItem)}</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => { setAberto(false); setDados(DADOS_VAZIOS); setErro(''); }} className="flex-1 rounded border border-zinc-700 py-1.5 font-bold text-zinc-300">Cancelar</button>
            <button type="button" disabled={enviando} onClick={enviar} className="flex-1 rounded bg-red-700 py-1.5 font-extrabold text-zinc-50 hover:bg-red-600 disabled:opacity-50">
              {enviando ? 'Enviando…' : isGM ? 'Liberar' : 'Enviar pedido'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
