import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '../../../services/supabase/client';
import { fichasEmMapasMontados } from '../../../services/CenasSalvas';
import ProtecaoErro from '../../../components/ProtecaoErro.jsx';
import { assinaturaNpc, isNpcInstance, isNpcTemplate, nomeBase, semAcento } from '../services/Npc';
import { figureFor } from '../data/Aparencias';
import { getEngine, spawnPoints, withActiveMap } from '../../../canvas/Spawn';
import CharacterSheet from './CharacterSheet.jsx';
import NpcArrumar from './NpcArrumar.jsx';
import NpcEditar from './NpcEditar.jsx';
import NpcNovo from './NpcNovo.jsx';
import { Retrato, StatBlock, defaultAvatar, inputClass } from './NpcPecas.jsx';

const ehFicha = (n) => Boolean(n.attributes?.ficha_mestre);
const FILTROS = [
  ['todos', 'Todos', () => true],
  ['importantes', 'Importantes', ehFicha],
  ['inimigos', 'Inimigos', (n) => ['inimigo', 'capanga'].includes(n.attributes?.npc?.type)],
  ['criaturas', 'Criaturas', (n) => n.attributes?.npc?.type === 'criatura'],
];
const pastaDe = (n) => n.attributes?.pasta || '';
const porNome = (a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true });
const botao = 'rounded border border-zinc-700 px-2 py-1.5 text-xs font-bold text-zinc-200 hover:border-red-600 disabled:opacity-40';

/** Tokens de NPC que estão em algum mapa, lidos do mapa aberto (sem consultar o banco). */
function useTokensDeNpc(npcs) {
  const [tokens, setTokens] = useState([]);
  useEffect(() => {
    const ids = new Set(npcs.map((n) => n.id));
    let antes = null;
    const ler = () => {
      const engine = getEngine();
      const lista = Object.values(engine?.tokenRows || {})
        .filter((t) => ids.has(t.character_id) && !t.is_clone)
        .map((t) => ({ id: t.id, ficha: t.character_id, oculto: Boolean(t.is_hidden), aqui: engine.onActiveMap(t) }));
      const agora = JSON.stringify(lista);
      if (agora !== antes) { antes = agora; setTokens(lista); }
    };
    ler();
    const timer = setInterval(ler, 700);
    return () => clearInterval(timer);
  }, [npcs]);
  return tokens;
}

/**
 * 👤 NPCs do Mestre: quem está no mapa agora e a biblioteca (busca, filtros e pastas).
 * Criar fica em NpcNovo; a limpeza de repetidos, em NpcArrumar.
 */
export default function NpcPanel({ roomId, playerId, playerName, onRoll, onFecharMenu }) {
  const [tela, mudarTela] = useState('lista'); // lista | novo | arrumar
  const [npcs, setNpcs] = useState([]);
  const [fichaAberta, setFichaAberta] = useState(null); // id da ficha completa aberta
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState('todos');
  const [aberto, setAberto] = useState(null); // linha aberta
  const [pastasAbertas, setPastasAbertas] = useState(() => new Set());
  const [grupoAberto, setGrupoAberto] = useState(null);
  const [selecao, setSelecao] = useState(null); // Set de ids, ou null = não está selecionando
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const topo = useRef(null);

  const loadNpcs = useCallback(async () => {
    const { data, error } = await supabase
      .from('characters')
      .select('*')
      .eq('room_id', roomId)
      .eq('is_npc', true)
      .order('created_at');
    if (error) console.error('Erro ao carregar NPCs:', error);
    else setNpcs(data || []);
  }, [roomId]);

  useEffect(() => {
    loadNpcs();
    // No combate chegam vários avisos seguidos: junta tudo numa leitura só.
    let timer = null;
    const logo = () => { clearTimeout(timer); timer = setTimeout(loadNpcs, 300); };
    const channel = supabase
      .channel(`npcs_${roomId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'characters', filter: `room_id=eq.${roomId}` }, logo)
      // Exclusões chegam só com o id (sem room_id), então o filtro por sala as descartaria.
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'characters' }, (payload) => {
        setNpcs((list) => (list.some((n) => n.id === payload.old.id) ? list.filter((n) => n.id !== payload.old.id) : list));
      })
      .subscribe();

    return () => {
      clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [roomId, loadNpcs]);

  const setTela = (nova) => { setNotice(''); mudarTela(nova); };
  const avisar = (texto) => { setNotice(texto); topo.current?.scrollTo({ top: 0 }); };
  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(''), 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  const tokens = useTokensDeNpc(npcs);
  const biblioteca = useMemo(() => npcs.filter((n) => isNpcTemplate(n) || ehFicha(n)).sort(porNome), [npcs]);
  const pastas = useMemo(() => [...new Set(biblioteca.map(pastaDe).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')), [biblioteca]);

  // ---------------- No mapa agora ----------------

  const noMapa = useMemo(() => {
    const porId = new Map(npcs.map((n) => [n.id, n]));
    const grupos = new Map();
    tokens.filter((t) => t.aqui && porId.has(t.ficha)).forEach((t) => {
      const npc = porId.get(t.ficha);
      const nome = nomeBase(npc.name) || 'NPC';
      if (!grupos.has(nome)) grupos.set(nome, []);
      grupos.get(nome).push({ ...t, npc });
    });
    return [...grupos].map(([nome, itens]) => ({ nome, itens: itens.sort((a, b) => porNome(a.npc, b.npc)) }))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [npcs, tokens]);
  const totalNoMapa = noMapa.reduce((n, g) => n + g.itens.length, 0);
  const foraDaqui = tokens.filter((t) => !t.aqui).length;

  const verNoMapa = (tokenId) => {
    const engine = getEngine();
    const t = engine?.tokenRows?.[tokenId];
    if (!t) return;
    engine.centerOn?.(Number(t.x || 0), Number(t.y || 0));
    if (window.innerWidth < 768) onFecharMenu?.(); // no celular o menu cobre o mapa
  };

  const mudarOculto = async (itens, oculto) => {
    const { data, error } = await supabase.from('map_tokens').update({ is_hidden: oculto }).in('id', itens.map((i) => i.id)).select('*');
    if (error) { alert('Não deu para mudar: ' + error.message); return; }
    (data || []).forEach((row) => getEngine()?.upsertToken?.(row));
  };

  const tirarDoMapa = async (itens) => {
    const quem = itens.length === 1 ? itens[0].npc.name : `os ${itens.length} "${nomeBase(itens[0].npc.name)}"`;
    if (!window.confirm(`Tirar ${quem} do mapa?`)) return;
    setBusy(true);
    try {
      const ids = itens.map((i) => i.id);
      const fichas = itens.map((i) => i.ficha);
      const { data: fila, error: erroFila } = await supabase.from('room_combat').select('character_id').in('character_id', fichas);
      if (erroFila) throw erroFila;
      if (fila.length) { avisar('Está na luta: tire da fila do combate primeiro.'); return; }
      const guardadas = await fichasEmMapasMontados(roomId);
      const { error } = await supabase.from('map_tokens').delete().in('id', ids);
      if (error) throw error;
      ids.forEach((id) => getEngine()?.removeToken?.(id));
      // A cópia some junto; o original fica na biblioteca. Quem está num mapa montado é mantido.
      const copias = itens.filter((i) => isNpcInstance(i.npc) && !guardadas.has(i.ficha)).map((i) => i.ficha);
      if (copias.length) {
        const { error: erroFicha } = await supabase.from('characters').delete().in('id', copias);
        if (erroFicha) throw erroFicha;
      }
    } catch (e) {
      alert('Não deu para tirar do mapa: ' + e.message);
    } finally {
      setBusy(false);
      loadNpcs();
    }
  };

  // ---------------- Colocar no mapa ----------------

  const tokenDe = (npc, lugar) => ({
    room_id: roomId, character_id: npc.id, name: npc.name,
    image_url: npc.avatar_url || defaultAvatar(npc.name),
    x: lugar.x, y: lugar.y, width: 1, height: 1, rotation: 0, layer: 'token',
    is_hidden: true, // nasce oculto: o Mestre revela quando quiser
    is_clone: false, sprite: withActiveMap(figureFor(npc)), // preso ao mapa em uso
  });

  /** Cópias novas de um modelo (cada uma com a sua Vitalidade). */
  const criarCopias = async (modelo, quantos) => {
    const base = nomeBase(modelo.name);
    const usados = new Set(npcs.filter((n) => isNpcInstance(n)).map((n) => n.name.trim()));
    const nomes = [];
    if (quantos === 1 && !usados.has(modelo.name.trim())) nomes.push(modelo.name.trim());
    for (let i = 1; nomes.length < quantos; i += 1) if (!usados.has(`${base} ${i}`)) nomes.push(`${base} ${i}`);
    // eslint-disable-next-line no-unused-vars
    const { id, created_at, ...campos } = modelo;
    // eslint-disable-next-line no-unused-vars
    const { pasta, ...atributos } = modelo.attributes;
    const { data, error } = await supabase.from('characters').insert(nomes.map((name) => ({
      ...campos, name, active_modes: [],
      attributes: { ...atributos, npc: { ...atributos.npc, template: false, template_id: modelo.id } },
    }))).select('*');
    if (error) throw error;
    return data;
  };

  /** Ficha completa é única: se está presa a outro mapa, vem para este; se já está neste, não duplica. */
  const prepararFicha = async (ficha) => {
    const { data: linhas, error } = await supabase.from('map_tokens').select('*').eq('character_id', ficha.id);
    if (error) throw error;
    if (linhas.some((t) => getEngine()?.onActiveMap?.(t))) return [];
    if (linhas.length) await supabase.from('map_tokens').delete().in('id', linhas.map((t) => t.id));
    // Saiu da montagem: daqui em diante a vida e o chakra atuais são do jogo.
    if (ficha.attributes?.npc_novo) await supabase.from('characters').update({ attributes: { ...ficha.attributes, npc_novo: false } }).eq('id', ficha.id);
    return [ficha];
  };

  const colocar = async (lista, quantos = 1) => {
    if (busy) return;
    setBusy(true);
    try {
      const novos = [];
      for (const npc of lista) novos.push(...(ehFicha(npc) ? await prepararFicha(npc) : await criarCopias(npc, quantos)));
      if (!novos.length) { avisar('Já está no mapa.'); return; }
      const lugares = spawnPoints(novos.length);
      const { error } = await supabase.from('map_tokens').insert(novos.map((npc, i) => tokenDe(npc, lugares[i])));
      if (error) throw error;
      avisar(`${novos.length === 1 ? novos[0].name : `${novos.length} NPCs`} no mapa. Os jogadores só veem depois que você revelar.`);
      setSelecao(null);
    } catch (e) {
      alert('Não deu para colocar no mapa: ' + e.message);
    } finally {
      setBusy(false);
      loadNpcs();
    }
  };

  // ---------------- Criar ----------------

  /** Já existe um igual na biblioteca? Usa ele, em vez de criar outro com o mesmo nome. */
  const criar = async (npc, quantos) => {
    if (busy) return;
    const chave = assinaturaNpc(npc);
    let modelo = npcs.find((n) => isNpcTemplate(n) && assinaturaNpc(n) === chave);
    if (!modelo) {
      setBusy(true);
      const { data, error } = await supabase.from('characters').insert({
        ...npc, room_id: roomId, owner_id: null, is_npc: true, active_modes: [], overrides: {},
      }).select('*').single();
      setBusy(false);
      if (error) { alert('Erro ao criar NPC: ' + error.message); return; }
      modelo = data;
    }
    setTela('lista');
    if (quantos > 0) await colocar([modelo], quantos);
    else { avisar(`${modelo.name} está na biblioteca.`); loadNpcs(); }
  };

  const novaFicha = async () => {
    if (busy) return;
    setBusy(true);
    const { data: criada, error } = await supabase.from('characters').insert({
      room_id: roomId, owner_id: null, is_npc: true, name: 'NPC sem nome', rank: 'Genin', level: 4,
      hp_max: 10, hp_current: 10, chakra_max: 10, chakra_current: 10, active_modes: [], overrides: {},
      attributes: { nc: 4, sistema: 'shinobi', ficha_mestre: true, npc_novo: true },
    }).select('*').single();
    setBusy(false);
    if (error) { alert('Erro ao criar a ficha: ' + error.message); return; }
    setTela('lista');
    loadNpcs();
    setFichaAberta(criada.id);
  };

  // ---------------- Editar, pasta e apagar ----------------

  const salvar = async (npc, patch) => {
    const { error } = await supabase.from('characters').update(patch).eq('id', npc.id);
    if (error) { alert('Erro ao salvar: ' + error.message); return; }
    avisar('Salvo. Quem já está no mapa não muda.');
    loadNpcs();
  };

  const moverParaPasta = async (lista, escolha) => {
    const pasta = (escolha === '＋' ? window.prompt('Nome da pasta:') : escolha)?.trim();
    if (pasta == null || (escolha === '＋' && !pasta)) return;
    setBusy(true);
    for (const npc of lista) {
      // Lê a ficha na hora: assim não grava por cima do que acabou de mudar nela.
      const { data, error: lerErro } = await supabase.from('characters').select('attributes').eq('id', npc.id).single();
      // eslint-disable-next-line no-unused-vars
      const { pasta: _antes, ...resto } = data?.attributes || {};
      const { error } = lerErro ? { error: lerErro } : await supabase.from('characters').update({ attributes: pasta ? { ...resto, pasta } : resto }).eq('id', npc.id);
      if (error) { alert(`Não deu para mover ${npc.name}: ${error.message}`); break; }
    }
    setBusy(false);
    setSelecao(null);
    if (pasta) setPastasAbertas((s) => new Set([...s, pasta]));
    loadNpcs();
  };

  const apagar = async (lista) => {
    const nomes = lista.length === 1 ? `"${lista[0].name}"` : `${lista.length} NPCs`;
    const aviso = lista.some(ehFicha) ? 'Ficha completa sai do mapa também.' : 'As cópias que já estão no mapa continuam.';
    if (!window.confirm(`Apagar ${nomes} da biblioteca para sempre? ${aviso}`)) return;
    const { error } = await supabase.from('characters').delete().in('id', lista.map((n) => n.id)); // o token da ficha sai junto (banco)
    if (error) { alert('Erro ao apagar: ' + error.message); return; }
    setSelecao(null);
    setAberto(null);
    loadNpcs();
  };

  // ---------------- Lista da biblioteca ----------------

  const passa = FILTROS.find(([id]) => id === filtro)[2];
  const texto = semAcento(busca);
  const achados = biblioteca.filter((n) => passa(n) && (!texto || semAcento(`${n.name} ${n.rank} ${pastaDe(n)}`).includes(texto)));
  const escolhidos = selecao ? biblioteca.filter((n) => selecao.has(n.id)) : [];
  const alternar = (ids) => setSelecao((atual) => {
    const novo = new Set(atual);
    const todos = ids.every((id) => novo.has(id));
    ids.forEach((id) => (todos ? novo.delete(id) : novo.add(id)));
    return novo;
  });

  const escolherPasta = (lista, valor = '') => (
    <select value={valor} disabled={busy} aria-label="Pasta" onChange={(e) => moverParaPasta(lista, e.target.value === '-' ? '' : e.target.value)} className={inputClass}>
      {lista === escolhidos && <option value="" disabled>📁 Pasta…</option>}
      <option value={lista === escolhidos ? '-' : ''}>Sem pasta</option>
      {pastas.map((p) => <option key={p} value={p}>{p}</option>)}
      <option value="＋">＋ Nova pasta…</option>
    </select>
  );

  const linha = (npc) => {
    const ficha = ehFicha(npc);
    const token = ficha ? tokens.find((t) => t.ficha === npc.id && t.aqui) : null;
    const expandido = !selecao && aberto === npc.id;
    return (
      <li key={npc.id} className="rounded border border-zinc-800 bg-zinc-950">
        <div className="flex items-center gap-2 p-1.5">
          {selecao && <input type="checkbox" checked={selecao.has(npc.id)} onChange={() => alternar([npc.id])} aria-label={`Selecionar ${npc.name}`} className="ml-1 h-4 w-4" />}
          <button type="button" aria-expanded={selecao ? undefined : expandido} onClick={() => (selecao ? alternar([npc.id]) : setAberto(expandido ? null : npc.id))} className="flex min-w-0 flex-1 items-center gap-2 text-left">
            <Retrato npc={npc} />
            <span className="min-w-0">
              <span className="block truncate text-sm font-bold">{npc.name}</span>
              <span className="block truncate text-[11px] text-zinc-500">{[ficha ? '★ Importante' : npc.rank.replace(/^Inimigo · |^Criatura · /, ''), `NC ${npc.level || npc.attributes?.nc || 4}`, `Vit ${npc.hp_max}`].join(' · ')}</span>
            </span>
          </button>
          {!selecao && (token
            ? <button type="button" onClick={() => verNoMapa(token.id)} className={botao}>🎯 Ver</button>
            : <button type="button" disabled={busy} onClick={() => colocar([npc])} className={botao}>Colocar</button>)}
        </div>
        {expandido && <Detalhes npc={npc} ficha={ficha} busy={busy} pasta={escolherPasta([npc], pastaDe(npc))}
          onColocar={(q) => colocar([npc], q)} onSalvar={(patch) => salvar(npc, patch)} onFicha={() => setFichaAberta(npc.id)} onApagar={() => apagar([npc])} />}
      </li>
    );
  };

  return (
    <div className="flex h-full flex-col overflow-hidden text-white">
      <div ref={topo} className="flex-1 space-y-3 overflow-y-auto">
        {notice && <p role="status" className="rounded border border-emerald-800 bg-emerald-950/40 p-2 text-xs text-emerald-200">{notice}</p>}

        {tela === 'novo' && <NpcNovo busy={busy} onCriar={criar} onFichaCompleta={novaFicha} onVoltar={() => setTela('lista')} />}
        {tela === 'arrumar' && <NpcArrumar roomId={roomId} onVoltar={() => { setTela('lista'); loadNpcs(); }} onFeito={(t) => { setTela('lista'); avisar(t); loadNpcs(); }} />}

        {tela === 'lista' && (
          <>
            <div className="flex gap-2">
              <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar NPC…" aria-label="Buscar NPC" className={`${inputClass} min-w-0 flex-1`} />
              <button type="button" onClick={() => setTela('novo')} className="shrink-0 rounded bg-red-600 px-3 text-sm font-black hover:bg-red-500">＋ Novo</button>
            </div>

            {/* ---------- No mapa agora ---------- */}
            {!texto && (
              <section>
                <p className="mb-1 text-xs font-bold text-zinc-400">No mapa agora ({totalNoMapa})</p>
                {!totalNoMapa && <p className="text-xs text-zinc-500">Ninguém neste mapa.</p>}
                <ul className="space-y-1">
                  {noMapa.map(({ nome, itens }) => {
                    const varios = itens.length > 1;
                    const ver = grupoAberto === nome;
                    return (
                      <li key={nome} className="rounded border border-zinc-800 bg-zinc-950 p-1.5">
                        <NoMapa nome={varios ? `${nome} ×${itens.length} ${ver ? '▾' : '▸'}` : itens[0].npc.name} itens={itens} busy={busy}
                          onNome={() => (varios ? setGrupoAberto(ver ? null : nome) : verNoMapa(itens[0].id))} onOculto={mudarOculto} onTirar={tirarDoMapa} />
                        {varios && ver && (
                          <ul className="mt-1 space-y-1 border-l-2 border-zinc-800 pl-2">
                            {itens.map((i) => (
                              <li key={i.id}><NoMapa nome={i.npc.name} itens={[i]} busy={busy} onNome={() => verNoMapa(i.id)} onOculto={mudarOculto} onTirar={tirarDoMapa} /></li>
                            ))}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {foraDaqui > 0 && <p className="mt-1 text-[11px] text-zinc-500">Mais {foraDaqui} em outros mapas.</p>}
              </section>
            )}

            {/* ---------- Biblioteca ---------- */}
            <section className="space-y-2">
              <div className="flex items-center gap-2">
                <p className="flex-1 text-xs font-bold text-zinc-400">Biblioteca ({biblioteca.length})</p>
                {biblioteca.length > 0 && <button type="button" onClick={() => setSelecao(selecao ? null : new Set())} className={botao}>{selecao ? 'Cancelar' : 'Selecionar'}</button>}
                {!selecao && npcs.length > 0 && <button type="button" onClick={() => setTela('arrumar')} className={botao}>🧹 Arrumar</button>}
              </div>

              <div role="group" aria-label="Filtro" className="flex gap-1">
                {FILTROS.map(([id, nome]) => (
                  <button key={id} type="button" aria-pressed={filtro === id} onClick={() => setFiltro(id)}
                    className={`flex-1 rounded border py-1 text-[11px] font-bold ${filtro === id ? 'border-red-600 bg-red-950/50 text-red-100' : 'border-zinc-800 text-zinc-400 hover:text-white'}`}>{nome}</button>
                ))}
              </div>

              {selecao && (
                <div className="sticky top-0 z-10 space-y-1 rounded border border-red-900 bg-zinc-900 p-2">
                  <p className="text-xs font-bold">{escolhidos.length ? `${escolhidos.length} selecionado${escolhidos.length > 1 ? 's' : ''}` : 'Toque em quem quer selecionar'}</p>
                  {escolhidos.length > 0 && (
                    <>
                      {escolherPasta(escolhidos)}
                      <div className="flex gap-1">
                        <button type="button" disabled={busy} onClick={() => colocar(escolhidos)} className={`${botao} flex-1`}>Colocar no mapa</button>
                        <button type="button" disabled={busy} onClick={() => apagar(escolhidos)} className={`${botao} text-red-300`}>Apagar</button>
                      </div>
                    </>
                  )}
                </div>
              )}

              {!biblioteca.length && <p className="text-xs text-zinc-500">Nenhum NPC ainda. Toque em ＋ Novo.</p>}
              {biblioteca.length > 0 && !achados.length && <p className="text-xs text-zinc-500">Nenhum NPC assim.</p>}

              {pastas.map((pasta) => {
                const dentro = achados.filter((n) => pastaDe(n) === pasta);
                if (!dentro.length) return null;
                const ver = Boolean(texto) || pastasAbertas.has(pasta);
                return (
                  <div key={pasta}>
                    <div className="flex items-center gap-2">
                      {selecao && <input type="checkbox" checked={dentro.every((n) => selecao.has(n.id))} onChange={() => alternar(dentro.map((n) => n.id))} aria-label={`Selecionar a pasta ${pasta}`} className="ml-2 h-4 w-4" />}
                      <button type="button" aria-expanded={ver} onClick={() => setPastasAbertas((s) => { const n = new Set(s); if (!n.delete(pasta)) n.add(pasta); return n; })}
                        className="flex min-w-0 flex-1 items-center gap-2 rounded px-1 py-2 text-left text-sm font-bold text-zinc-200 hover:bg-zinc-800">
                        <span aria-hidden="true">📁</span><span className="min-w-0 flex-1 truncate">{pasta} ({dentro.length})</span><span className="text-zinc-500" aria-hidden="true">{ver ? '▾' : '▸'}</span>
                      </button>
                    </div>
                    {ver && <ul className="mt-1 space-y-1 pl-3">{dentro.map(linha)}</ul>}
                  </div>
                );
              })}
              <ul className="space-y-1">{achados.filter((n) => !pastaDe(n)).map(linha)}</ul>
            </section>
          </>
        )}
      </div>

      {fichaAberta && createPortal((
        <div className="fixed inset-0 z-[70] overflow-y-auto bg-black/85 p-2 sm:p-6">
          <div className="mx-auto max-w-4xl">
            <ProtecaoErro nome="a ficha"><CharacterSheet foraDaMesa fichaId={fichaAberta} roomId={roomId} playerId={playerId} playerName={playerName} onRoll={onRoll}
              onFechar={() => { setFichaAberta(null); loadNpcs(); }} onSalvo={() => loadNpcs()} /></ProtecaoErro>
          </div>
        </div>
      ), document.body)}
    </div>
  );
}

/** Uma linha de "No mapa agora": um NPC ou o grupo inteiro. */
function NoMapa({ nome, itens, busy, onNome, onOculto, onTirar }) {
  const ocultos = itens.filter((i) => i.oculto).length;
  const npc = itens[0].npc;
  return (
    <div className="flex items-center gap-2">
      <button type="button" onClick={onNome} title={itens.length > 1 ? 'Ver um por um' : 'Ver no mapa'} className="flex min-w-0 flex-1 items-center gap-2 text-left">
        <Retrato npc={npc} className="h-8 w-8" />
        <span className="min-w-0">
          <span className="block truncate text-sm font-bold">{nome}</span>
          <span className="block text-[11px] text-zinc-500">{itens.length === 1 ? `Vit ${npc.hp_current}/${npc.hp_max}` : ''}{ocultos ? `${itens.length === 1 ? ' · ' : ''}${ocultos === itens.length ? 'oculto' : `${ocultos} ocultos`}` : ''}</span>
        </span>
      </button>
      <button type="button" onClick={() => onOculto(itens, !ocultos)} className={botao}>{ocultos ? 'Revelar' : 'Ocultar'}</button>
      <button type="button" disabled={busy} onClick={() => onTirar(itens)} aria-label={`Tirar ${nome} do mapa`} title="Tirar do mapa" className="px-1.5 py-1 text-zinc-500 hover:text-red-400">✕</button>
    </div>
  );
}

/** O que aparece ao tocar num NPC da biblioteca. */
function Detalhes({ npc, ficha, busy, pasta, onColocar, onSalvar, onFicha, onApagar }) {
  const [quantos, setQuantos] = useState(1);
  const [editando, setEditando] = useState(false);
  return (
    <div className="space-y-2 border-t border-zinc-800 p-2">
      {editando ? <NpcEditar template={npc} onSave={(patch) => { onSalvar(patch); setEditando(false); }} /> : !ficha && <StatBlock npc={npc} />}
      {!ficha && !editando && (
        <div className="flex gap-1">
          <input type="number" min="1" max="20" value={quantos} onChange={(e) => setQuantos(Math.max(1, Math.min(20, Number(e.target.value) || 1)))} aria-label="Quantos" className="w-14 rounded border border-zinc-700 bg-zinc-900 px-1 text-center text-sm" />
          <button type="button" disabled={busy} onClick={() => onColocar(quantos)} className={`${botao} flex-1`}>Colocar {quantos > 1 ? `${quantos} ` : ''}no mapa</button>
        </div>
      )}
      <label className="block text-[11px] text-zinc-400">Pasta{pasta}</label>
      <div className="flex gap-1">
        <button type="button" onClick={ficha ? onFicha : () => setEditando(!editando)} className={`${botao} flex-1`}>{ficha ? 'Abrir ficha' : editando ? 'Cancelar edição' : 'Editar'}</button>
        <button type="button" onClick={onApagar} className={`${botao} text-red-300`}>Apagar</button>
      </div>
    </div>
  );
}
