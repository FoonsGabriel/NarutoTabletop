import { useEffect, useState } from 'react';
import { CENARIO, spriteDoItem } from '../data/Cenario';
import { supabase } from '../services/supabase/client';
import { getEngine, withActiveMap } from '../canvas/Spawn';

/**
 * Itens de cenário sem colocar um por um (Mestre):
 *  - Conjuntos: salva os itens que estão na tela (ex.: uma barraca com caixotes e lanterna) e coloca o
 *    conjunto inteiro de novo com um clique, no meio da tela. Ficam em rooms.scene_env.prop_sets.
 *  - Espalhar: escolhe tipos de item, quantidade e raio; ele espalha em blocos livres em volta do meio da tela.
 *  - Desfazer: tira os itens colocados pela última ação daqui.
 */

const DIST = 'ao redor do meio da tela';

function meioDaTela(engine) {
  const g = engine.gridSize || 64;
  const { width, height } = engine.app.screen;
  const s = engine.viewport.scale.x || 1;
  const x = (width / 2 - engine.viewport.x) / s;
  const y = (height / 2 - engine.viewport.y) / s;
  return { g, col: Math.floor(x / g), row: Math.floor(y / g) };
}

function areaDaTela(engine) {
  const { width, height } = engine.app.screen;
  const s = engine.viewport.scale.x || 1;
  return { x0: -engine.viewport.x / s, y0: -engine.viewport.y / s, x1: (width - engine.viewport.x) / s, y1: (height - engine.viewport.y) / s };
}

function ocupados(engine) {
  const g = engine.gridSize || 64;
  return new Set(Object.values(engine.tokens || {}).map((t) => `${Math.floor(t.container.x / g)},${Math.floor(t.container.y / g)}`));
}

const semMapa = (sprite) => {
  const { mapId: _m, ...resto } = sprite || {};
  return resto;
};

export default function ItensRapidos({ roomId, busy }) {
  const [sets, setSets] = useState([]);
  const [escolhidos, setEscolhidos] = useState(['arvore', 'arbusto']);
  const [qtd, setQtd] = useState(12);
  const [raio, setRaio] = useState(6);
  const [ultimos, setUltimos] = useState([]);
  const [msg, setMsg] = useState('');
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    supabase.from('rooms').select('scene_env').eq('id', roomId).single()
      .then(({ data }) => setSets(Array.isArray(data?.scene_env?.prop_sets) ? data.scene_env.prop_sets : []));
  }, [roomId]);

  const gravarSets = async (lista) => {
    const { data } = await supabase.from('rooms').select('scene_env').eq('id', roomId).single();
    const env = { ...(data?.scene_env || {}), prop_sets: lista };
    const { error } = await supabase.from('rooms').update({ scene_env: env }).eq('id', roomId);
    if (error) setMsg('Erro: ' + error.message);
    else setSets(lista);
  };

  const inserir = async (linhas) => {
    if (!linhas.length) return;
    setOcupado(true);
    const { data, error } = await supabase.from('map_tokens').insert(linhas).select('id');
    setOcupado(false);
    if (error) { setMsg('Erro: ' + error.message); return; }
    setUltimos((data || []).map((r) => r.id));
    setMsg(`${linhas.length} ${linhas.length === 1 ? 'item colocado' : 'itens colocados'}.`);
  };

  const linha = (name, sprite, x, y) => ({
    room_id: roomId, name, x, y, width: 1, height: 1, rotation: 0, layer: 'object',
    is_hidden: false, is_clone: false, sprite: withActiveMap(semMapa(sprite)),
  });

  // ---------------- Conjuntos ----------------
  const salvarConjunto = async () => {
    const engine = getEngine();
    if (!engine?.app) return;
    const area = areaDaTela(engine);
    const itens = Object.values(engine.tokens || {}).filter((t) => t.mode === 'prop'
      && t.container.visible !== false
      && t.container.x >= area.x0 && t.container.x <= area.x1 && t.container.y >= area.y0 && t.container.y <= area.y1);
    if (!itens.length) { setMsg('Não tem item de cenário na tela. Dê zoom no grupo de itens que quer salvar.'); return; }
    const nome = window.prompt(`Nome do conjunto (${itens.length} itens que estão na tela):`, 'Barraca do mercado');
    if (!nome?.trim()) return;
    const { g, col, row } = meioDaTela(engine);
    const conjunto = {
      id: `c-${Date.now()}`,
      nome: nome.trim(),
      itens: itens.map((t) => ({
        name: t.data.name,
        sprite: semMapa(t.data.sprite),
        dc: Math.round(t.container.x / g - 0.5) - col,
        dr: Math.round(t.container.y / g - 0.5) - row,
      })),
    };
    await gravarSets([...sets, conjunto]);
    setMsg(`Conjunto "${conjunto.nome}" salvo (${conjunto.itens.length} itens).`);
  };

  const colocarConjunto = (conjunto) => {
    const engine = getEngine();
    if (!engine?.app) return;
    const { g, col, row } = meioDaTela(engine);
    inserir(conjunto.itens.map((it) => linha(it.name, it.sprite, (col + it.dc + 0.5) * g, (row + it.dr + 0.5) * g)));
  };

  const apagarConjunto = (conjunto) => {
    if (!window.confirm(`Apagar o conjunto "${conjunto.nome}"? (os itens no mapa ficam)`)) return;
    gravarSets(sets.filter((c) => c.id !== conjunto.id));
  };

  // ---------------- Espalhar ----------------
  const espalhar = () => {
    const engine = getEngine();
    if (!engine?.app) return;
    const tipos = CENARIO.filter((i) => escolhidos.includes(i.key));
    if (!tipos.length) { setMsg('Escolha pelo menos um tipo de item.'); return; }
    const { g, col, row } = meioDaTela(engine);
    const usado = ocupados(engine);
    const livres = [];
    for (let dr = -raio; dr <= raio; dr += 1) {
      for (let dc = -raio; dc <= raio; dc += 1) {
        if (dc * dc + dr * dr > raio * raio) continue;
        const k = `${col + dc},${row + dr}`;
        if (!usado.has(k)) livres.push([col + dc, row + dr]);
      }
    }
    for (let i = livres.length - 1; i > 0; i -= 1) { // embaralha
      const j = Math.floor(Math.random() * (i + 1));
      [livres[i], livres[j]] = [livres[j], livres[i]];
    }
    const n = Math.min(qtd, livres.length);
    inserir(livres.slice(0, n).map(([c, r]) => {
      const item = tipos[Math.floor(Math.random() * tipos.length)];
      // um pouco de variação dentro do bloco, para não ficar em fileira
      const jx = (Math.random() - 0.5) * g * 0.3;
      const jy = (Math.random() - 0.5) * g * 0.3;
      return linha(item.nome, spriteDoItem(item), (c + 0.5) * g + jx, (r + 0.5) * g + jy);
    }));
  };

  const desfazer = async () => {
    if (!ultimos.length) return;
    setOcupado(true);
    const { error } = await supabase.from('map_tokens').delete().in('id', ultimos);
    setOcupado(false);
    if (error) setMsg('Erro: ' + error.message);
    else { setMsg('Desfeito.'); setUltimos([]); }
  };

  const alternar = (key) => setEscolhidos((l) => (l.includes(key) ? l.filter((k) => k !== key) : [...l, key]));
  const travado = busy || ocupado;

  return (
    <div className="space-y-2 rounded border border-zinc-800 bg-zinc-900/40 p-2">
      <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">⚡ Itens rápidos ({DIST})</p>

      <div className="space-y-1">
        <div className="flex items-center gap-1">
          <span className="flex-1 text-[11px] font-bold text-zinc-300">📦 Conjuntos</span>
          <button type="button" disabled={travado} onClick={salvarConjunto}
            title="Salva os itens de cenário que estão aparecendo na tela agora (dê zoom só no grupo que quer salvar)"
            className="rounded border border-emerald-700 px-2 py-0.5 text-[10px] font-bold text-emerald-200 hover:bg-emerald-900/40 disabled:opacity-40">
            + Salvar o que está na tela
          </button>
        </div>
        {sets.length === 0 && <p className="text-[10px] text-zinc-500">Monte um grupo (ex.: barraca + caixotes + lanterna), dê zoom nele e salve.</p>}
        {sets.map((c) => (
          <div key={c.id} className="flex items-center gap-1 text-[11px]">
            <button type="button" disabled={travado} onClick={() => colocarConjunto(c)}
              className="min-w-0 flex-1 truncate rounded border border-zinc-700 px-2 py-0.5 text-left font-bold hover:border-red-600 disabled:opacity-40">
              {c.nome} <span className="font-normal text-zinc-500">({c.itens.length})</span>
            </button>
            <button type="button" onClick={() => apagarConjunto(c)} title="Apagar o conjunto" className="px-1 text-zinc-500 hover:text-red-400">✕</button>
          </div>
        ))}
      </div>

      <div className="space-y-1">
        <span className="text-[11px] font-bold text-zinc-300">🌲 Espalhar</span>
        <div className="flex flex-wrap gap-1">
          {CENARIO.filter((i) => i.categoria === 'natureza' || ['barril', 'caixotes', 'lanterna_pedra', 'lanterna_papel', 'banco', 'cerca'].includes(i.key)).map((i) => (
            <button key={i.key} type="button" onClick={() => alternar(i.key)}
              className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${escolhidos.includes(i.key) ? 'border-emerald-600 bg-emerald-950/50 text-emerald-200' : 'border-zinc-700 text-zinc-500'}`}>
              {i.nome}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 text-[11px] text-zinc-300">
          <label className="flex items-center gap-1">Quantos
            <input type="number" min={1} max={80} value={qtd} onChange={(e) => setQtd(Math.max(1, Math.min(80, Number(e.target.value) || 1)))}
              className="w-12 rounded border border-zinc-700 bg-zinc-900 px-1 py-0.5" />
          </label>
          <label className="flex items-center gap-1">Raio
            <input type="number" min={1} max={25} value={raio} onChange={(e) => setRaio(Math.max(1, Math.min(25, Number(e.target.value) || 1)))}
              className="w-12 rounded border border-zinc-700 bg-zinc-900 px-1 py-0.5" /> quadrados
          </label>
        </div>
        <button type="button" disabled={travado} onClick={espalhar}
          className="w-full rounded bg-emerald-700 px-2 py-1 text-[11px] font-bold hover:bg-emerald-600 disabled:opacity-40">
          Espalhar no meio da tela
        </button>
      </div>

      <div className="flex items-center gap-2">
        <button type="button" disabled={travado || !ultimos.length} onClick={desfazer}
          className="rounded border border-zinc-700 px-2 py-0.5 text-[10px] font-bold text-zinc-300 hover:text-white disabled:opacity-40">
          ↩ Desfazer o último
        </button>
        {msg && <span className="text-[10px] text-zinc-400">{msg}</span>}
      </div>
    </div>
  );
}
