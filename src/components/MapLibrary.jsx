import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../services/supabase/client';
import { patchSceneEnv } from '../services/SceneEnv';
import { publicFolderUrl, uploadImage, uploadToPath } from '../services/Storage';
import { uid } from '../services/Uid';
import { CENAS_PRONTAS, CHAOS, TAMANHOS_MAPA, chaoRepetido, cenaPronta, urlChao } from '../data/Cenas3D';

/**
 * Biblioteca de mapas da sala (rooms.scene_env.saved_maps).
 *   [{ id, name, map_url, map_layout }]
 *
 * O mapa ativo é o que está em rooms.map_url / rooms.map_layout
 * (mapa por pedaços tem prioridade sobre a imagem única, por isso trocar
 * sempre grava os dois campos juntos).
 */
export default function MapLibrary({ roomId }) {
  const [room, setRoom] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [progresso, setProgresso] = useState(''); // envio de pasta de pedaços
  const [loose, setLoose] = useState([]); // itens/NPCs antigos sem mapa definido
  const [looseTarget, setLooseTarget] = useState('');
  const [novo, setNovo] = useState({ chao: 'grama', tamanho: '30x20' });

  // Itens de cenário e NPCs colocados antes da biblioteca existir não têm mapa:
  // aparecem em todos. O Mestre diz a qual mapa eles pertencem.
  const loadLoose = useCallback(async () => {
    const [{ data: tokens }, { data: chars }] = await Promise.all([
      supabase.from('map_tokens').select('id, name, sprite, character_id').eq('room_id', roomId),
      supabase.from('characters').select('id, is_npc').eq('room_id', roomId),
    ]);
    const npc = new Set((chars || []).filter((c) => c.is_npc).map((c) => c.id));
    setLoose((tokens || []).filter((t) => !t.sprite?.mapId && (t.sprite?.mode === 'prop' || !t.character_id || npc.has(t.character_id))));
  }, [roomId]);

  const load = useCallback(async () => {
    const { data } = await supabase.from('rooms').select('map_url, map_layout, scene_env, grid_size').eq('id', roomId).single();
    if (data) setRoom(data);
  }, [roomId]);

  useEffect(() => {
    load();
    loadLoose();
    const channel = supabase.channel(`map_library_${roomId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'rooms', filter: `id=eq.${roomId}` }, (payload) => {
        // Colunas grandes que não mudaram podem vir vazias no aviso: mantém o que já tinha.
        setRoom((current) => ({
          ...(current || {}),
          map_url: payload.new.map_url !== undefined ? payload.new.map_url : current?.map_url,
          map_layout: payload.new.map_layout ?? current?.map_layout,
          scene_env: payload.new.scene_env ?? current?.scene_env,
        }));
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'map_tokens', filter: `room_id=eq.${roomId}` }, () => loadLoose())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [roomId, load, loadLoose]);

  if (!room) return <p className="text-xs text-zinc-500">Carregando mapas…</p>;

  const saved = Array.isArray(room.scene_env?.saved_maps) ? room.scene_env.saved_maps : [];
  const hasTiles = (map) => Object.keys(map?.map_layout?.tiles || {}).length > 0;
  const sameMap = (a, b) => (hasTiles(a) || hasTiles(b)
    ? JSON.stringify(a?.map_layout?.tiles || {}) === JSON.stringify(b?.map_layout?.tiles || {})
    : (a?.map_url || '') === (b?.map_url || ''));
  const active = { map_url: room.map_url, map_layout: room.map_layout };
  const activeId = room.scene_env?.active_map_id || null;
  const activeSaved = saved.find((m) => m.id === activeId) || saved.find((m) => sameMap(m, active));
  const activeIsEmpty = !room.map_url && !hasTiles(active);
  // Luzes e terreno antigos (de antes de cada mapa ter os seus).
  const looseLights = (room.scene_env?.lights || []).filter((l) => !l.mapId);
  const looseTerrain = (room.scene_env?.terrain || []).length;
  const looseCount = loose.length + looseLights.length + (looseTerrain ? 1 : 0);

  /** Tamanho (no mundo) do mapa: pedaços pelo layout; imagem única pelo tamanho da imagem. */
  const tamanhoDoMapa = (map) => {
    const l = map?.map_layout;
    if (hasTiles(map)) {
      const step = (Number(l.tileSize) || 2048) - (Number(l.overlap) || 0);
      const escala = Number(l.scale) > 0 ? Number(l.scale) : 1;
      return Promise.resolve({
        w: (Number(l.width) || (Number(l.cols) || 1) * step + (Number(l.overlap) || 0)) * escala,
        h: (Number(l.height) || (Number(l.rows) || 1) * step + (Number(l.overlap) || 0)) * escala,
      });
    }
    if (!map?.map_url) return Promise.resolve(null);
    const repete = chaoRepetido(map.map_url);
    if (repete) return Promise.resolve({ w: repete.cols * (room.grid_size || 64), h: repete.rows * (room.grid_size || 64) });
    return new Promise((resolve) => {
      const img = new Image();
      const fim = setTimeout(() => resolve(null), 8000);
      img.onload = () => { clearTimeout(fim); resolve({ w: img.naturalWidth, h: img.naturalHeight }); };
      img.onerror = () => { clearTimeout(fim); resolve(null); };
      img.src = map.map_url;
    });
  };

  /**
   * Troca de mapa: os personagens dos jogadores (com ficha, sem mapa próprio) vão junto.
   * Guarda onde estavam no mapa antigo; no novo, voltam para onde estavam da última vez ou, na primeira vez,
   * aparecem juntos no meio do mapa (um por bloco livre).
   */
  const levarPersonagens = async (sceneEnv, antigoId, novo) => {
    const [{ data: chars }, { data: toks }] = await Promise.all([
      supabase.from('characters').select('id, is_npc').eq('room_id', roomId),
      supabase.from('map_tokens').select('id, x, y, sprite, character_id').eq('room_id', roomId),
    ]);
    const pcs = new Set((chars || []).filter((c) => !c.is_npc).map((c) => c.id));
    const grupo = (toks || []).filter((t) => t.character_id && pcs.has(t.character_id) && !t.sprite?.mapId && t.sprite?.mode !== 'prop');
    if (!grupo.length) return;
    const pos = { ...(sceneEnv.pc_pos || {}) };
    if (antigoId) pos[antigoId] = Object.fromEntries(grupo.map((t) => [t.id, [Number(t.x), Number(t.y)]]));
    const guardado = pos[novo.id] || {};
    const g = room.grid_size || 64;
    const tam = await tamanhoDoMapa(novo);
    const col0 = Math.floor((tam ? tam.w / 2 : 10 * g) / g);
    const row0 = Math.floor((tam ? tam.h / 2 : 10 * g) / g);
    const ocupado = new Set(Object.values(guardado).map(([x, y]) => `${Math.floor(x / g)},${Math.floor(y / g)}`));
    const livre = () => {
      for (let anel = 0; anel < 40; anel += 1) {
        for (let dr = -anel; dr <= anel; dr += 1) {
          for (let dc = -anel; dc <= anel; dc += 1) {
            if (Math.max(Math.abs(dc), Math.abs(dr)) !== anel) continue;
            const k = `${col0 + dc},${row0 + dr}`;
            if (!ocupado.has(k)) { ocupado.add(k); return [(col0 + dc + 0.5) * g, (row0 + dr + 0.5) * g]; }
          }
        }
      }
      return [(col0 + 0.5) * g, (row0 + 0.5) * g];
    };
    await Promise.all(grupo.map((t) => {
      const [x, y] = guardado[t.id] || livre();
      if (Math.abs(x - Number(t.x)) < 0.5 && Math.abs(y - Number(t.y)) < 0.5) return null;
      return supabase.from('map_tokens').update({ x, y, move_path: null }).eq('id', t.id);
    }));
    sceneEnv.pc_pos = pos;
  };

  /** Grava o mapa ativo e a lista, sempre lendo a sala de novo (não apaga mudanças de outros painéis). */
  const save = async ({ next, list }) => {
    setBusy(true);
    setError('');
    const { data: fresh, error: lerErro } = await supabase.from('rooms').select('scene_env').eq('id', roomId).single();
    if (lerErro) { setError(lerErro.message); setBusy(false); return; } // sem ler a sala, não grava nada por cima
    const sceneEnv = { ...(fresh?.scene_env || {}), saved_maps: list };
    if (sceneEnv.cenas3d) { // mapa tirado da lista leva junto as peças 3D dele
      const ficam = new Set([...list.map((x) => x.id), next?.id, sceneEnv.active_map_id, '_']);
      sceneEnv.cenas3d = Object.fromEntries(Object.entries(sceneEnv.cenas3d).filter(([k]) => ficam.has(k)));
      // '_' = peças do mapa que ainda não estava na lista: agora que entrou, ficam com ele.
      const entrou = !activeSaved && list.find((x) => sameMap(x, active));
      if (entrou && sceneEnv.cenas3d._) { sceneEnv.cenas3d[entrou.id] = sceneEnv.cenas3d._; delete sceneEnv.cenas3d._; }
    }
    const patch = { scene_env: sceneEnv };
    if (next && next.id !== fresh?.scene_env?.active_map_id) {
      try { await levarPersonagens(sceneEnv, fresh?.scene_env?.active_map_id, next); } catch (e) { console.warn('Levar personagens:', e); }
    }
    if (next) {
      patch.map_url = next.map_url || null;
      patch.map_layout = hasTiles(next) ? next.map_layout : null;
      sceneEnv.active_map_id = next.id; // itens e NPCs deste mapa aparecem; os dos outros somem
    }
    const { error: updateError } = await supabase.from('rooms').update(patch).eq('id', roomId);
    if (updateError) setError(updateError.message);
    else setRoom((current) => ({ ...current, ...patch }));
    setBusy(false);
  };

  /** Coloca o mapa atual na lista (se ainda não estiver), para não se perder na troca. */
  const withCurrent = (list) => {
    if (activeIsEmpty) return list;
    // O mapa em uso já está na lista: atualiza a cópia (ex.: pedaços mudados no montador).
    if (activeSaved) {
      return list.map((m) => (m.id === activeSaved.id ? { ...m, map_url: active.map_url || null, map_layout: hasTiles(active) ? active.map_layout : null } : m));
    }
    const name = hasTiles(active) ? 'Mapa por pedaços (anterior)' : 'Mapa anterior';
    return [...list, { id: uid(), name, map_url: active.map_url || null, map_layout: hasTiles(active) ? active.map_layout : null }];
  };

  const handleUpload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const url = await uploadImage(file, 'maps');
      const entry = { id: uid(), name: file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '), map_url: url, map_layout: null };
      await save({ next: entry, list: [...withCurrent(saved), entry] });
    } catch (uploadError) {
      setError(uploadError.message);
      setBusy(false);
    }
  };

  /**
   * Mapa grande em pedaços (pasta com Manifesto.json + "coluna_linha.webp", feita pelo KonohaDetalhe.py).
   * Envia tudo para o Storage (6 de cada vez, até 3 tentativas cada) e cria o mapa na lista, já em uso.
   * Se cair no meio, é só escolher a mesma pasta de novo: ela substitui os que já foram.
   */
  const handleFolder = async (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (!files.length) return;
    setError('');
    const manifestoArq = files.find((f) => f.name === 'Manifesto.json');
    if (!manifestoArq) { setError('Essa pasta não tem o Manifesto.json (escolha a pasta site32).'); return; }
    let manifesto;
    try { manifesto = JSON.parse(await manifestoArq.text()); } catch { setError('Manifesto.json inválido.'); return; }
    const cols = Number(manifesto.colunas);
    const rows = Number(manifesto.linhas);
    const padrao = manifesto.arquivo || '{x}_{y}.webp';
    const porNome = new Map(files.map((f) => [f.name, f]));
    const lista = [];
    for (let y = 0; y < rows; y += 1) {
      for (let x = 0; x < cols; x += 1) lista.push(padrao.replace('{x}', x).replace('{y}', y));
    }
    const faltando = lista.filter((n) => !porNome.has(n));
    if (faltando.length) { setError(`Faltam ${faltando.length} pedaços na pasta (ex.: ${faltando[0]}).`); return; }

    const pastaNome = (files[0].webkitRelativePath || 'mapa').split('/')[0].replace(/[^\w-]+/g, '_');
    const pasta = `maps/pedacos/${pastaNome}`;
    setBusy(true);
    // Os que já estão no Storage não sobem de novo (reenviar a pasta só para atualizar lugares é rápido).
    const { data: jaTem } = await supabase.storage.from('game-assets').list(pasta, { limit: 5000 });
    // Pula só se o nome E o tamanho forem iguais: pedaço refeito (mesmo nome, outro tamanho) sobe de novo.
    const existentes = new Map((jaTem || []).map((f) => [f.name, Number(f.metadata?.size) || null]));
    const jaIgual = (n) => existentes.has(n) && (existentes.get(n) === null || existentes.get(n) === porNome.get(n).size);
    let feitos = lista.filter(jaIgual).length;
    let falhou = null;
    const fila = lista.filter((n) => !jaIgual(n));
    const trabalhador = async () => {
      while (fila.length && !falhou) {
        const nome = fila.shift();
        for (let tentativa = 1; ; tentativa += 1) {
          try {
            await uploadToPath(`${pasta}/${nome}`, porNome.get(nome), 'image/webp');
            break;
          } catch (e) {
            if (tentativa >= 3) { falhou = `${nome}: ${e.message}`; return; }
            await new Promise((r) => setTimeout(r, 1500 * tentativa));
          }
        }
        feitos += 1;
        setProgresso(`Enviando pedaços: ${feitos} de ${lista.length}…`);
      }
    };
    await Promise.all(Array.from({ length: 6 }, trabalhador));
    setProgresso('');
    if (falhou) {
      setError(`Parou no ${falhou}. Escolha a mesma pasta de novo para continuar.`);
      setBusy(false);
      return;
    }
    const base = publicFolderUrl(pasta);
    // Prévia do mapa inteiro (Previa.jpg na pasta): usada quando a câmera se afasta muito.
    let previa;
    const previaArq = porNome.get('Previa.jpg');
    if (previaArq) {
      try {
        await uploadToPath(`${pasta}/Previa.jpg`, previaArq, 'image/jpeg');
        previa = `${base}/Previa.jpg?v=${previaArq.size}`;
      } catch (e) { console.warn('Prévia não subiu:', e); }
    }
    const tile = Number(manifesto.pedaco_px) || 1024;
    const layout = {
      cols, rows, tileSize: tile, overlap: 0,
      // Mapa retangular: largura_px/altura_px; quadrado: lado_px.
      width: Number(manifesto.largura_px || manifesto.lado_px) || undefined, height: Number(manifesto.altura_px || manifesto.lado_px) || undefined,
      base, pattern: padrao, tiles: { '0,0': `${base}/${lista[0]}` },
      pxPorMetro: Number(manifesto.px_por_metro) || (manifesto.metros_por_pedaco_gerado ? tile / manifesto.metros_por_pedaco_gerado : undefined),
      lugares: Array.isArray(manifesto.lugares) ? manifesto.lugares : undefined,
      previa,
      especial: Boolean(manifesto.especial) || pastaNome === 'site32' || undefined,
    };
    // Mesma pasta já enviada antes: atualiza aquele mapa (mantém o tamanho do quadrado escolhido).
    const antigo = saved.find((m) => m.map_layout?.base === base);
    if (antigo) {
      const entry = { ...antigo, map_layout: { ...layout, scale: antigo.map_layout.scale } };
      await save({ next: entry, list: withCurrent(saved).map((m) => (m.id === antigo.id ? entry : m)) });
      return;
    }
    const entry = { id: uid(), name: pastaNome === 'site32' ? 'Konoha (1 km)' : pastaNome, map_url: null, map_layout: layout };
    await save({ next: entry, list: [...withCurrent(saved), entry] });
  };

  // ---------- Mapas 3D ----------
  const montar = () => window.dispatchEvent(new CustomEvent('vtt:montar3d'));
  const pecasDe = (map) => room.scene_env?.cenas3d?.[map.id]?.pecas || cenaPronta(map.map_url)?.pecas || null;
  const prontosFora = Object.entries(CENAS_PRONTAS).filter(([arquivo]) => !saved.some((m) => (m.map_url || '').endsWith(`/mapas/${arquivo}.webp`)));

  const criar3D = async () => {
    const id = uid();
    const { nome } = CHAOS.find((c) => c.key === novo.chao);
    const entry = { id, name: `Mapa 3D (${nome.toLowerCase()})`, map_url: urlChao(novo.chao, novo.tamanho, id.slice(0, 8)), map_layout: null };
    await save({ next: entry, list: [...withCurrent(saved), entry] });
    setTimeout(montar, 600); // a mesa troca de mapa antes de o montador abrir
  };

  const adicionarPronto = (arquivo) => {
    const entry = { id: uid(), name: CENAS_PRONTAS[arquivo].nome, map_url: `/mapas/${arquivo}.webp`, map_layout: null };
    save({ next: entry, list: [...withCurrent(saved), entry] });
  };

  const voltarOriginal = async () => {
    if (!window.confirm('Voltar às peças originais deste mapa? O que você montou nele some.')) return;
    const { env, error: e } = await patchSceneEnv(roomId, (atual) => {
      const cenas3d = { ...(atual.cenas3d || {}) };
      delete cenas3d[activeId];
      return { cenas3d };
    });
    if (e) setError(e.message);
    else { setRoom((r) => ({ ...r, scene_env: env })); window.dispatchEvent(new CustomEvent('vtt:scene-env-local', { detail: env })); }
  };

  const use = (map) => save({ next: map, list: withCurrent(saved) });

  // Mapas especiais (ex.: Konoha de 1 km): fora da lista normal, num botão próprio. Só carregam se alguém pedir.
  const ehEspecial = (map) => Boolean(map.map_layout?.especial) || /\/site32$/.test(map.map_layout?.base || '');
  const especiais = saved.filter(ehEspecial);
  const normais = saved.filter((m) => !ehEspecial(m));
  const verEspecial = (map) => {
    if (window.confirm(`${map.name} é um mapa ENORME, só para ver como fica (carrega devagar e pesa mais). Abrir agora para todos?`)) use(map);
  };

  /** Mapa grande: quantos metros do desenho vale um quadrado da grade (muda a escala do desenho, não a grade). */
  const gridSize = room.grid_size || 64;
  const pxPorMetro = (map) => map.map_layout?.pxPorMetro || (map.map_layout?.pattern ? 25.6 : null);
  const metrosPorQuadrado = (map) => gridSize / (pxPorMetro(map) * (Number(map.map_layout?.scale) || 1));
  const mudarTamanho = (map, metros) => {
    const entry = { ...map, map_layout: { ...map.map_layout, scale: gridSize / (pxPorMetro(map) * metros) } };
    const isActive = activeSaved?.id === map.id;
    save({ next: isActive ? entry : null, list: withCurrent(saved).map((m) => (m.id === map.id ? entry : m)) });
  };

  const rename = (map) => {
    const name = window.prompt('Nome do mapa:', map.name);
    if (!name?.trim()) return;
    save({ list: saved.map((m) => (m.id === map.id ? { ...m, name: name.trim() } : m)) });
  };

  const remove = (map) => {
    if (!window.confirm(`Tirar "${map.name}" da lista? (o mapa ativo não muda)`)) return;
    save({ list: saved.filter((m) => m.id !== map.id) });
  };

  const saveCurrent = () => {
    const name = window.prompt('Nome para guardar o mapa atual:', hasTiles(active) ? 'Konoha' : 'Mapa');
    if (!name?.trim()) return;
    const entry = { id: uid(), name: name.trim(), map_url: active.map_url || null, map_layout: hasTiles(active) ? active.map_layout : null };
    save({ next: entry, list: [...saved, entry] });
  };

  const assignLoose = async () => {
    const target = looseTarget || saved[0]?.id;
    if (!target || !looseCount) return;
    setBusy(true);
    const results = await Promise.all(loose.map((t) => supabase.from('map_tokens').update({ sprite: { ...(t.sprite || {}), mapId: target } }).eq('id', t.id)));
    const failed = results.find((r) => r.error);
    if (failed) setError(failed.error.message);

    // Luzes e terreno antigos vão para o mapa escolhido; e salas antigas ganham o "mapa em uso".
    const { data: fresh, error: lerErro } = await supabase.from('rooms').select('scene_env').eq('id', roomId).single();
    if (lerErro) { setError(lerErro.message); setBusy(false); return; }
    const env = { ...(fresh?.scene_env || {}) };
    env.lights = (env.lights || []).map((l) => (l.mapId ? l : { ...l, mapId: target }));
    if ((env.terrain || []).length) {
      const maps = { ...(env.terrain_maps || {}) };
      maps[target] = [...new Set([...(maps[target] || []), ...env.terrain])];
      env.terrain_maps = maps;
      env.terrain = [];
    }
    if (!env.active_map_id && activeSaved) env.active_map_id = activeSaved.id;
    const { error: envError } = await supabase.from('rooms').update({ scene_env: env }).eq('id', roomId);
    if (envError) setError(envError.message);
    else setRoom((current) => ({ ...current, scene_env: env }));

    await loadLoose();
    setBusy(false);
  };

  return (
    <section className="space-y-2 rounded-lg border border-zinc-800 bg-zinc-950 p-3">
      <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">Mapas da campanha ({normais.length})</p>

      <ul className="space-y-1">
        {normais.map((map) => {
          const isActive = activeSaved?.id === map.id;
          return (
            <li key={map.id} className={`flex items-center gap-2 rounded border px-2 py-1.5 text-xs ${isActive ? 'border-emerald-700 bg-emerald-950/30' : 'border-zinc-800'}`}>
              <span className="shrink-0" title={pecasDe(map) ? 'Tem peças em 3D' : undefined}>{pecasDe(map) ? '🧱' : hasTiles(map) ? '🧩' : '🗺️'}</span>
              <button type="button" onClick={() => rename(map)} title="Renomear" className="min-w-0 flex-1 truncate text-left font-bold hover:underline">{map.name}</button>
              {isActive
                ? <span className="shrink-0 text-[10px] font-bold text-emerald-300">em uso</span>
                : <button type="button" disabled={busy} onClick={() => use(map)} className="shrink-0 rounded bg-red-700 px-2 py-0.5 text-[11px] font-bold hover:bg-red-600 disabled:opacity-40">Usar</button>}
              {pxPorMetro(map) && (
                <select value={String(Math.round(metrosPorQuadrado(map) * 4) / 4)} disabled={busy}
                  onChange={(e) => mudarTamanho(map, Number(e.target.value))}
                  title="Quantos metros do desenho cabem em 1 quadrado. Maior = casas menores em relação aos bonecos."
                  className="shrink-0 rounded border border-zinc-700 bg-zinc-900 px-1 py-0.5 text-[10px] text-zinc-200">
                  {[...new Set([0.5, 0.75, 1, 1.5, 2, 2.5, 3, 4, 5, Math.round(metrosPorQuadrado(map) * 4) / 4])].sort((a, b) => a - b)
                    .map((m) => <option key={m} value={String(m)}>📏 {String(m).replace('.', ',')} m</option>)}
                </select>
              )}
              {!isActive && <button type="button" onClick={() => remove(map)} title="Tirar da lista" className="shrink-0 px-1 text-zinc-500 hover:text-red-400">✕</button>}
            </li>
          );
        })}
        {!activeSaved && !activeIsEmpty && (
          <li className="flex items-center gap-2 rounded border border-emerald-700 bg-emerald-950/30 px-2 py-1.5 text-xs">
            <span>{hasTiles(active) ? '🧩' : '🗺️'}</span>
            <span className="min-w-0 flex-1 truncate font-bold">Mapa atual (não guardado)</span>
            <button type="button" disabled={busy} onClick={saveCurrent} className="shrink-0 rounded border border-emerald-600 px-2 py-0.5 text-[11px] font-bold text-emerald-200 hover:bg-emerald-900/40">Guardar</button>
          </li>
        )}
      </ul>

      <div className="space-y-2 rounded border border-zinc-800 bg-zinc-900/40 p-2">
        <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">🧱 Mapas em 3D</p>
        {!activeIsEmpty && (
          <div className="flex gap-1">
            <button type="button" disabled={busy} onClick={montar} className="flex-1 rounded bg-emerald-700 px-2 py-1.5 text-xs font-bold text-white hover:bg-emerald-600 disabled:opacity-40">Montar o mapa em uso</button>
            {activeId && room.scene_env?.cenas3d?.[activeId] && cenaPronta(room.map_url) && (
              <button type="button" disabled={busy} onClick={voltarOriginal} className="rounded border border-zinc-700 px-2 py-1 text-[11px] font-bold text-zinc-300 hover:bg-zinc-800">Voltar ao original</button>
            )}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-1">
          <select aria-label="Chão do mapa novo" value={novo.chao} onChange={(e) => setNovo({ ...novo, chao: e.target.value })} className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-900 px-1 py-1 text-xs text-white">
            {CHAOS.map((c) => <option key={c.key} value={c.key}>{c.nome}</option>)}
          </select>
          <select aria-label="Tamanho do mapa novo" value={novo.tamanho} onChange={(e) => setNovo({ ...novo, tamanho: e.target.value })} className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-900 px-1 py-1 text-xs text-white">
            {TAMANHOS_MAPA.map((t) => <option key={t.key} value={t.key}>{t.nome}</option>)}
          </select>
          <button type="button" disabled={busy} onClick={criar3D} className="rounded border border-emerald-700 px-2 py-1 text-xs font-bold text-emerald-200 hover:bg-emerald-900/40 disabled:opacity-40">Criar vazio</button>
        </div>
        {prontosFora.map(([arquivo, c]) => (
          <button key={arquivo} type="button" disabled={busy} onClick={() => adicionarPronto(arquivo)}
            className="w-full rounded border border-zinc-700 px-2 py-1 text-left text-xs font-bold text-zinc-200 hover:border-emerald-600 disabled:opacity-40">+ {c.nome} <span className="font-normal text-zinc-500">(pronto)</span></button>
        ))}
      </div>

      {especiais.map((map) => (
        activeSaved?.id === map.id
          ? <p key={map.id} className="rounded border border-amber-700 bg-amber-950/30 px-2 py-1.5 text-xs font-bold text-amber-200">✨ {map.name} — em uso (afaste a câmera para ver o mapa inteiro)</p>
          : (
            <button key={map.id} type="button" disabled={busy} onClick={() => verEspecial(map)}
              title="Mapa enorme, só para ver como fica. Só carrega se você clicar."
              className="w-full rounded border border-amber-700 px-2 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-950/40 disabled:opacity-40">
              ✨ Ver {map.name} (especial)
            </button>
          )
      ))}

      {looseCount > 0 && saved.length > 0 && (
        <div className="space-y-1 rounded border border-amber-700 bg-amber-950/30 p-2 text-[11px] text-amber-100">
          <p>
            ⚠ Coisas antigas aparecem em todos os mapas:
            {loose.length > 0 && ` ${loose.length} ${loose.length === 1 ? 'item/NPC' : 'itens/NPCs'}`}
            {looseLights.length > 0 && `${loose.length ? ',' : ''} ${looseLights.length} ${looseLights.length === 1 ? 'luz' : 'luzes'}`}
            {looseTerrain > 0 && `${loose.length || looseLights.length ? ',' : ''} terreno difícil (${looseTerrain} blocos)`}.
            {' '}A qual mapa pertencem?
          </p>
          <div className="flex gap-1">
            <select value={looseTarget || saved[0]?.id} onChange={(e) => setLooseTarget(e.target.value)}
              className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-900 px-1 py-1 text-xs text-white">
              {saved.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
            <button type="button" disabled={busy} onClick={assignLoose} className="shrink-0 rounded bg-amber-600 px-2 py-1 font-bold text-black hover:bg-amber-500 disabled:opacity-40">Aplicar</button>
          </div>
          <p className="text-[10px] text-amber-200/70">{loose.slice(0, 6).map((t) => t.name || 'Item').join(', ')}{loose.length > 6 ? '…' : ''}</p>
        </div>
      )}

      <label className={`block cursor-pointer rounded-lg border border-dashed border-zinc-700 py-2.5 text-center text-xs font-bold text-zinc-300 hover:border-red-600 hover:text-white ${busy ? 'pointer-events-none opacity-50' : ''}`}>
        {busy ? 'Salvando…' : '📁 Novo mapa (imagem única) — vira o mapa em uso'}
        <input type="file" accept="image/*" onChange={handleUpload} className="hidden" disabled={busy} />
      </label>
      <label className={`block cursor-pointer rounded-lg border border-dashed border-zinc-700 py-2.5 text-center text-xs font-bold text-zinc-300 hover:border-red-600 hover:text-white ${busy ? 'pointer-events-none opacity-50' : ''}`}>
        {progresso || '🧩 Mapa grande em pedaços (escolha a pasta, ex.: site32)'}
        <input type="file" multiple onChange={handleFolder} className="hidden" disabled={busy} {...{ webkitdirectory: '', directory: '' }} />
      </label>
      {error && <p className="text-[11px] text-red-400">Erro: {error}</p>}
      <p className="text-[10px] text-zinc-600">
        Ao trocar, o mapa anterior fica guardado aqui. Os tokens continuam no lugar (mova-os se precisar).
      </p>
    </section>
  );
}
