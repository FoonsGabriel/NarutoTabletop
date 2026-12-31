import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import BarraTopo from '../components/BarraTopo.jsx';
import FichasRecebidas from '../components/FichasRecebidas.jsx';
import BarraFerramentas from '../components/BarraFerramentas.jsx';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase } from '../services/supabase/client';
import { buildRollRow, rollDice } from '../services/Rolls';
import { actionsForRound, freeSlots, initiativeBonus, perdaPorCondicao, rollTiebreak, acoesDoParceiro, juntarAcoes, useAction as registrarAcao } from '../sistemas/shinobi/services/Combat';
import { deslocamentoBlocos, movementBudget, spendMovement } from '../sistemas/shinobi/services/Movement';
import { condicoesDe, limitesDoTurno } from '../sistemas/shinobi/data/Condicoes';
import { isNpcInstance } from '../sistemas/shinobi/services/Npc';
import { patchFog, patchHud } from '../services/SceneEnv';
import { CanvasEngine } from '../canvas/Engine.js';
import {
  EditorAparencia as AppearanceEditor,
  MenuDoTurno as TurnMenu,
  CardDoToken as TokenCard,
  AjusteMestre as GmAdjust,
  BarraIniciativa as InitiativeBar,
} from '../sistemas/shinobi/Index.js'; // porta de entrada do sistema
import Sidebar from '../components/Sidebar.jsx';
import { sistemaDaMesa } from '../sistemas/Sistemas';
import DiceRollerAnimation from '../components/DiceRollerAnimation.jsx';
import CamerasMesa from '../components/CamerasMesa.jsx';
import TelaLive from '../components/TelaLive.jsx';
import { definirNomeMesa, onGravacao, onAjustesGravacao } from '../services/Gravacao';
import { definirMesaYoutube } from '../services/YouTube';
import Diagnostico, { diagnosticoLigado } from '../components/Diagnostico';
import MedirConexao from '../components/MedirConexao.jsx';
import { lerLayoutLive } from '../services/Live';
import { initUndo } from '../services/Undo';
import { getSfxVolume, isMuted, onMuteChange, setMuted, setSfxVolume } from '../services/Sfx';
import { aplicarMusica, encerrarMusica, liberarMusica, onMusica, setMudoMusica, setVolumeMusica } from '../services/Musica';
import VoiceChat from '../components/VoiceChat.jsx';
import CartaoPoder from '../components/CartaoPoder.jsx';

export default function Room() {
  const { id } = useParams();
  const navigate = useNavigate();
  const canvasRef = useRef(null);
  const engineRef = useRef(null);

  const [roomData, setRoomData] = useState(null);
  // O nome da mesa aparece na abertura e na vinheta da gravação.
  useEffect(() => { definirNomeMesa(roomData?.name); }, [roomData?.name]);
  const [editingToken, setEditingToken] = useState(null);
  const [contextMenu, setContextMenu] = useState(null);
  const [deletingToken, setDeletingToken] = useState(false);
  const [adjustCharacter, setAdjustCharacter] = useState(null); // Ajustes do Mestre (tamanho, deslocamento)
  const [activeRollAnimation, setActiveRollAnimation] = useState(null);

  const playerId = localStorage.getItem('playerId');
  // 🔗 YouTube vinculado à mesa (o dono do canal vincula; quem grava aqui envia para lá).
  const ytVinculo = roomData?.hud_settings?.youtube_vinculado || null;
  useEffect(() => { definirMesaYoutube({ roomId: id, playerId, vinculo: ytVinculo }); }, [id, playerId, JSON.stringify(ytVinculo)]); // eslint-disable-line react-hooks/exhaustive-deps
  const playerName = localStorage.getItem('playerName') || 'Mestre';

  const isGM = Boolean(roomData && playerId && roomData.gm_id === playerId);

  // Tela de gravação (Modo live): o Mestre abre para ver/gravar; com "Mostrar para todos" os
  // jogadores também passam a vê-la (cada um pode voltar à tela normal só no seu aparelho).
  const [telaLive, setTelaLive] = useState(false);
  const [liveTodos, setLiveTodos] = useState(false);
  const [moverDireto, setMoverDireto] = useState(false); // Mestre: bonecos aparecem no destino, sem andar
  const [mapaLayout, setMapaLayout] = useState(null);    // para a lista "Ir para" dos mapas grandes
  // Arrumação da tela de gravação (Modo live parte 3): a salva na mesa + o rascunho enquanto o
  // Mestre arruma. Vale para todos e para a gravação.
  const [layoutSalvo, setLayoutSalvo] = useState(() => lerLayoutLive(null));
  const [layoutRascunho, setLayoutRascunho] = useState(null);
  const layoutLive = layoutRascunho || layoutSalvo;
  const layoutLiveRef = useRef(layoutLive);
  layoutLiveRef.current = layoutLive;
  const obterLayoutLive = useCallback(() => layoutLiveRef.current, []);
  const [saiuDaLive, setSaiuDaLive] = useState(false);
  const live = isGM ? telaLive : (liveTodos && !saiuDaLive);
  useEffect(() => { if (liveTodos) setSaiuDaLive(false); }, [liveTodos]);
  // O canvas só percebe mudança de tamanho da janela: avisa ao trocar de tela.
  useEffect(() => {
    const quadro = requestAnimationFrame(() => {
      try { engineRef.current?.app?.resize?.(); } catch { /* mapa ainda carregando */ }
      window.dispatchEvent(new Event('resize'));
    });
    return () => cancelAnimationFrame(quadro);
  }, [live, layoutLive.mapa.w, layoutLive.mapa.h]); // e quando o Mestre muda o tamanho do mapa

  // ---------------- Combate (para destacar no mapa quem está na vez) ----------------
  const [combatState, setCombatState] = useState({ active: false, turn: null, round: 0, strict: true });
  // Movimento em blocos: o mapa consulta o estado do combate por aqui (sempre o mais novo).
  const moveCtxRef = useRef({ combatState: { active: false }, combatants: [] });
  const [selectedToken, setSelectedToken] = useState(null); // card do personagem tocado no mapa
  const [confirmarMov, setConfirmarMov] = useState(null); // { blocos, responder } — andar vai gastar a ação Padrão
  // Painel lateral (Chat, Dados, Ficha…): no celular começa fechado e abre por cima do mapa.
  const [panelOpen, setPanelOpen] = useState(false); // menu ☰ (Chat, Ambientação, Tokens, Regras)
  const [pedidoMenu, setPedidoMenu] = useState(null); // barras: abrir o ☰ numa aba/quadro (Cena, Mapas, Música, Névoa…)
  const abrirNoMenu = (secao, alvo) => { setPanelOpen(true); setPedidoMenu({ secao, alvo, n: Date.now() }); };
  const [unread, setUnread] = useState(0);              // mensagens novas com o menu fechado
  // Minha tela: esconder nomes/vida/chakra acima dos tokens só neste aparelho.
  const [hudLocal, setHudLocalState] = useState(() => {
    try { return JSON.parse(window.localStorage.getItem('vtt_hud_local') || '{}'); } catch { return {}; }
  });
  const hudLocalRef = useRef(hudLocal);
  const alternarHudLocal = (key) => {
    const next = { ...hudLocalRef.current, [key]: hudLocalRef.current[key] === false };
    if (next[key]) delete next[key];
    hudLocalRef.current = next;
    setHudLocalState(next);
    try { window.localStorage.setItem('vtt_hud_local', JSON.stringify(next)); } catch { /* sem localStorage */ }
    engineRef.current?.setHudLocal(next);
  };
  const [dangerZone, setDangerZone] = useState(false);
  const [slowHint, setSlowHint] = useState(null); // FPS baixo: sugere o modo leve
  const [lowPower, setLowPower] = useState(() => {
    try { return window.localStorage.getItem('vtt_modo_leve') === '1'; } catch { return false; }
  });
  // ⚙️ Configurações gerais mudaram (modo leve, o que aparece em cima dos bonecos): aplica na mesa.
  useEffect(() => {
    const mudou = (e) => {
      const d = e.detail || {};
      if ('modoLeve' in d) { setLowPower(d.modoLeve); engineRef.current?.setLowPower(d.modoLeve); }
      if (d.hudLocal) { hudLocalRef.current = d.hudLocal; setHudLocalState(d.hudLocal); engineRef.current?.setHudLocal(d.hudLocal); }
    };
    window.addEventListener('vtt:config', mudou);
    return () => window.removeEventListener('vtt:config', mudou);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [combatants, setCombatants] = useState([]);
  const turnTargetRef = useRef(null);
  const groundKeyRef = useRef(''); // qual mapa está carregado (para trocar ao vivo)
  const salaRef = useRef(null); // última versão conhecida da sala (para ignorar colunas que não vieram no aviso)

  // Desfazer do Mestre: ouve as ações de combate de todos na sala.
  useEffect(() => initUndo(id), [id]);

  useEffect(() => {
    let active = true;
    let conectouAntes = false;

    const loadCombatants = async () => {
      const { data, error } = await supabase.from('room_combat').select('*').eq('room_id', id);
      if (active && !error) setCombatants(data || []);
    };

    /** Aplica o que mudou na sala (aviso ao vivo, ou a sala inteira relida depois de uma queda de internet). */
    const aplicarSala = (recebida) => {
        // Colunas grandes que não mudaram (scene_env, map_layout…) podem chegar vazias no aviso
        // do Supabase. Antes isso fazia o clima, o horário e a música "resetarem" a cada ação do
        // combate. Agora só vale o que de fato veio, e cada parte só é aplicada se mudou.
        const anterior = salaRef.current || {};
        const GRANDES = ['scene_env', 'map_layout', 'hud_settings'];
        const veio = Object.fromEntries(Object.entries(recebida || {})
          .filter(([k, v]) => v !== undefined && !(v === null && GRANDES.includes(k))));
        const sala = { ...anterior, ...veio };
        salaRef.current = sala;
        const mudou = (campo) => JSON.stringify(anterior[campo]) !== JSON.stringify(sala[campo]);

        setCombatState({ active: sala.combat_active, turn: sala.combat_turn, round: sala.combat_round || 0, strict: sala.combat_strict ?? true });
        if (mudou('hud_settings')) engineRef.current?.setHud(sala.hud_settings); // Mestre mudou a visibilidade do HUD
        if (mudou('hud_settings')) setLiveTodos(Boolean(sala.hud_settings?.live_todos)); // Mestre mostrou/tirou a tela de gravação
        if (mudou('hud_settings')) setMoverDireto(Boolean(sala.hud_settings?.mover_direto));
        if (mudou('hud_settings')) setRoomData((r) => (r ? { ...r, hud_settings: sala.hud_settings } : r)); // ex.: Mestre liberou os jogadores gravarem
        if (mudou('hud_settings')) setLayoutSalvo(lerLayoutLive(sala.hud_settings?.live_layout)); // Mestre arrumou a tela de gravação
        if (mudou('scene_env')) {
          engineRef.current?.setSceneEnv(sala.scene_env); // clima e horário
          window.dispatchEvent(new CustomEvent('vtt:scene-env', { detail: sala.scene_env })); // voz por mapa etc.
          const musicaAntes = JSON.stringify(anterior.scene_env?.musica);
          if (JSON.stringify(sala.scene_env?.musica) !== musicaAntes) aplicarMusica(sala.scene_env?.musica); // música da mesa
        }

        // Mestre trocou o mapa (imagem única ou pedaços): recarrega só o chão, sem reiniciar a sala.
        const trocarChao = (s) => {
          const groundKey = JSON.stringify([s.map_url, s.map_layout]);
          if (groundKey !== groundKeyRef.current) {
            groundKeyRef.current = groundKey;
            engineRef.current?.reloadGround(s);
            setMapaLayout(s.map_layout || null);
          }
        };
        // map_layout vazio no aviso pode ser "não mudou" OU "o Mestre trocou para imagem única".
        // Antes valia sempre o primeiro, e a troca de pedaços para imagem continuava mostrando os pedaços.
        // Na dúvida, confere no banco.
        if (recebida?.map_layout === null && anterior.map_layout) {
          supabase.from('rooms').select('map_url, map_layout').eq('id', id).single().then(({ data: chao }) => {
            if (!chao || !active) return;
            salaRef.current = { ...salaRef.current, map_url: chao.map_url, map_layout: chao.map_layout };
            trocarChao(salaRef.current);
          });
        } else {
          trocarChao(sala);
        }
    };

    supabase
      .from('rooms')
      .select('*')
      .eq('id', id)
      .single()
      .then(({ data }) => {
        if (active && data) salaRef.current = data;
        if (active && data) setCombatState({ active: data.combat_active, turn: data.combat_turn, round: data.combat_round || 0, strict: data.combat_strict ?? true });
        if (active) aplicarMusica(data?.scene_env?.musica); // entrou na sala: já cai na música certa
        if (active) setLiveTodos(Boolean(data?.hud_settings?.live_todos));
        if (active) setMoverDireto(Boolean(data?.hud_settings?.mover_direto));
        if (active) setMapaLayout(data?.map_layout || null);
        if (active) setLayoutSalvo(lerLayoutLive(data?.hud_settings?.live_layout));
      });
    loadCombatants();

    const channel = supabase
      .channel(`room_combat_map_${id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'rooms', filter: `id=eq.${id}` }, (payload) => aplicarSala(payload.new))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_combat', filter: `room_id=eq.${id}` }, loadCombatants)
      // Exclusões chegam só com o id (sem room_id), então o filtro por sala as descartaria.
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'room_combat' }, (payload) => {
        setCombatants((list) => list.filter((c) => c.id !== payload.old.id));
      })
      .subscribe((status) => {
        // Voltou de uma queda (ou o celular acordou): os avisos perdidos não voltam, então relê tudo.
        if (status !== 'SUBSCRIBED') return;
        if (!conectouAntes) { conectouAntes = true; return; }
        loadCombatants();
        supabase.from('rooms').select('*').eq('id', id).single()
          .then(({ data }) => { if (active && data) aplicarSala(data); });
      });

    // Celular: o som só pode tocar depois de um toque na tela.
    window.addEventListener('pointerdown', liberarMusica);

    return () => {
      active = false;
      window.removeEventListener('pointerdown', liberarMusica);
      encerrarMusica();
      supabase.removeChannel(channel);
    };
  }, [id]);

  useEffect(() => {
    moveCtxRef.current = { combatState, combatants };
  }, [combatState, combatants]);

  // Quem está no combate (a aura do Kujaku Myoho acende sozinha nesses personagens).
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.emCombate = new Set(combatState.active ? combatants.map((c) => c.character_id).filter(Boolean) : []);
  }, [combatState, combatants]);

  const currentCombatant = useMemo(
    () => (combatState.active ? combatants.find((c) => c.id === combatState.turn) ?? null : null),
    [combatState, combatants]
  );

  // Anel dourado no token de quem está na vez.
  useEffect(() => {
    turnTargetRef.current = currentCombatant
      ? { characterId: currentCombatant.character_id, tokenId: currentCombatant.token_id }
      : null;
    engineRef.current?.setTurnHighlight(turnTargetRef.current);
  }, [currentCombatant]);

  // Carrega os dados da mesa.
  useEffect(() => {
    if (!playerId) {
      navigate('/');
      return;
    }

    let cancelled = false;

    const loadRoom = async () => {
      const { data, error } = await supabase
        .from('rooms')
        .select('*')
        .eq('id', id)
        .single();

      if (cancelled) return;

      if (error || !data) {
        alert('Mesa não encontrada: ' + (error?.message || ''));
        navigate('/lobby'); // sem mesa não dá para saber o sistema: volta para a escolha
        return;
      }

      setRoomData(data);
    };

    loadRoom();

    return () => {
      cancelled = true;
    };
  }, [id, playerId, navigate]);

  // Inicializa o mapa e a sincronização em tempo real (tokens + fichas).
  useEffect(() => {
    if (!canvasRef.current || !roomData) return undefined;

    let isMounted = true;
    let channel = null;
    let marksChannel = null;

    const gmMode = roomData.gm_id === playerId;

    const engine = new CanvasEngine(canvasRef.current);
    engineRef.current = engine;
    { const { combatState: cs, combatants: list } = moveCtxRef.current; engine.emCombate = new Set(cs?.active ? (list || []).map((c) => c.character_id).filter(Boolean) : []); }
    engine.setTurnHighlight(turnTargetRef.current); // mantém o destaque se o mapa for recriado
    engine.playerId = playerId;
    engine.setHudLocal(hudLocalRef.current);          // o que este aparelho escondeu
    const salaAgora = salaRef.current?.id === id ? salaRef.current : roomData; // a versão mais nova que temos
    engine.setHud(salaAgora.hud_settings, gmMode);     // o que os jogadores veem acima dos tokens
    groundKeyRef.current = JSON.stringify([salaAgora.map_url, salaAgora.map_layout]);

    // Mestre move tudo; jogador só move tokens ligados à própria ficha.
    engine.canMoveToken = (tokenData) => {
      if (gmMode) return true;
      const ficha = engine.characters[tokenData.character_id || tokenData.sprite?.clone?.dono];
      if (ficha?.owner_id && ficha.owner_id === playerId) return true;
      // Invocação: quem controla é o dono de quem invocou.
      const invocador = engine.characters[ficha?.attributes?.criatura?.invocador];
      return Boolean(invocador?.owner_id) && invocador.owner_id === playerId;
    };

    // Movimento em blocos (págs. 255 e 262): no combate, quem está no turno anda até o
    // deslocamento de cada ação de Movimento (a Padrão pode virar Movimento).
    // Regras do livro: trava no limite para todos, inclusive o Mestre (inimigos também
    // só andam na vez deles). Narrativo: mostra e registra, sem travar.
    engine.moveRules = (tokenData) => {
      const { combatState: cs, combatants: list } = moveCtxRef.current;
      if (!cs.active || tokenData.sprite?.mode === 'prop') return null;
      const combatant = list.find((c) => c.token_id === tokenData.id)
        || (tokenData.character_id ? list.find((c) => c.character_id === tokenData.character_id && !c.token_id) : null);
      if (!combatant) {
        // Invocação do Kuchiyose (parceiro, pág. 269): age no turno de quem invocou, sem iniciativa própria.
        // Clone (págs. 76 e 123): também age no turno do dono, com ações próprias.
        const clone = tokenData.sprite?.clone;
        const invocador = clone?.dono || engine.characters[tokenData.character_id]?.attributes?.criatura?.invocador;
        const turnoDele = invocador && list.find((c) => c.character_id === invocador);
        if (!turnoDele) return null; // fora do combate: movimento livre
        if (turnoDele.id !== cs.turn) {
          if (cs.strict || !gmMode) return { canMove: false, reason: 'A invocação só age no turno de quem a invocou.' };
          return null;
        }
        // No turno do invocador: a invocação tem as próprias ações de Movimento (pág. 269).
        const ficha = engine.characters[clone ? clone.dono : tokenData.character_id];
        const chaveAcoes = clone ? tokenData.id : ficha?.id;
        const desloc = deslocamentoBlocos(ficha);
        const enforceP = Boolean(cs.strict);
        const lim = limitesDoTurno(condicoesDe(ficha));
        if (enforceP && desloc <= 0) return { canMove: false, reason: 'Impedido: não pode sair do lugar (condição).' };
        const est = perdaPorCondicao(acoesDoParceiro(turnoDele.actions, cs.round, chaveAcoes), lim);
        const orc = movementBudget(est, desloc);
        if (enforceP && orc.total <= 0) return { canMove: false, reason: 'A invocação já usou o Movimento nesta rodada.' };
        return {
          deslocBlocks: desloc,
          remaining: enforceP ? orc.total : Infinity,
          strict: enforceP,
          gastaPadrao: (blocks) => {
            const next = spendMovement(est, blocks, desloc, enforceP);
            return Boolean(next) && freeSlots(est).includes('padrao') && !freeSlots(next).includes('padrao');
          },
          commit: async (blocks) => {
            const next = spendMovement(est, blocks, desloc, enforceP);
            if (!next) return;
            const atual = moveCtxRef.current.combatants.find((c) => c.id === turnoDele.id) || turnoDele;
            const juntas = juntarAcoes(atual.actions, cs.round, chaveAcoes, next);
            setCombatants((rows) => rows.map((c) => (c.id === turnoDele.id ? { ...c, actions: juntas } : c)));
            const { error } = await supabase.from('room_combat').update({ actions: juntas }).eq('id', turnoDele.id);
            if (error) console.error('Erro ao registrar o movimento da invocação:', error);
          },
        };
      }

      const isTurn = combatant.id === cs.turn;
      const enforce = Boolean(cs.strict);
      if (!isTurn && enforce) return { canMove: false, reason: 'Ainda não é o turno deste personagem.' };
      // Jogador só anda no próprio turno durante o combate (o Mestre pode ajustar fora do turno no modo narrativo).
      if (!isTurn && !gmMode) return { canMove: false, reason: 'Em combate você só anda no seu turno.' };
      if (!isTurn) return null; // narrativo fora do turno: livre, sem gastar ação

      const character = engine.characters[tokenData.character_id];
      const deslocBlocks = deslocamentoBlocos(character);
      const limites = limitesDoTurno(condicoesDe(character));
      if (enforce && deslocBlocks <= 0) return { canMove: false, reason: 'Impedido: não pode sair do lugar (condição).' };
      if (enforce && limites.semAcoes) return { canMove: false, reason: `${limites.motivo}: sem ações neste turno.` };
      const antes = perdaPorCondicao(actionsForRound(combatant.actions, cs.round), limites);
      // Caído (pág. 277): para andar, primeiro fica de pé — isso gasta uma ação de Movimento.
      const caido = Array.isArray(character?.active_modes) && character.active_modes.some((m) => m.condicao === 'caido');
      const levantado = caido && enforce ? registrarAcao('movimento', { ...antes, log: [...antes.log] }, true) : null;
      if (caido && enforce && !levantado) return { canMove: false, reason: 'Caído: levantar gasta uma ação de Movimento e não sobrou nenhuma.' };
      const state = levantado ? { ...levantado, log: levantado.log.map((e, i) => (i === levantado.log.length - 1 ? { ...e, type: 'levantar' } : e)) } : antes;
      const budget = movementBudget(state, deslocBlocks);
      if (enforce && budget.total <= 0) return { canMove: false, reason: caido ? 'Caído: levantar gasta o Movimento e não sobra ação para andar.' : 'Sem ações de movimento nesta rodada.' };

      return {
        deslocBlocks,
        caido,
        remaining: enforce ? budget.total : Infinity,
        strict: enforce,
        // true quando andar `blocks` usaria também a ação Padrão (aí o planejador pede confirmação)
        gastaPadrao: (blocks) => {
          const next = spendMovement(state, blocks, deslocBlocks, enforce);
          return Boolean(next) && freeSlots(state).includes('padrao') && !freeSlots(next).includes('padrao');
        },
        commit: async (blocks) => {
          const next = spendMovement(state, blocks, deslocBlocks, enforce);
          if (!next) return;
          const atual = moveCtxRef.current.combatants.find((c) => c.id === combatant.id) || combatant;
          const juntas = juntarAcoes(atual.actions, cs.round, null, next); // não apaga as ações das invocações
          setCombatants((rows) => rows.map((c) => (c.id === combatant.id ? { ...c, actions: juntas } : c)));
          const { error } = await supabase.from('room_combat').update({ actions: juntas }).eq('id', combatant.id);
          if (error) console.error('Erro ao registrar o movimento:', error);
          if (caido) {
            const { data: f } = await supabase.from('characters').select('active_modes').eq('id', character.id).single();
            const modos = (f?.active_modes || []).filter((m) => m.condicao !== 'caido');
            await supabase.from('characters').update({ active_modes: modos }).eq('id', character.id);
          }
        },
      };
    };

    // Pontos de luz: o painel de Cenário (aba Mestre) conversa com o mapa por eventos da janela.
    const emit = (name, detail) => window.dispatchEvent(new CustomEvent(name, { detail }));
    engine.onPlaceLight = (position) => emit('vtt:light-placed', position);
    engine.onMoveLight = (lightId, position) => emit('vtt:light-moved', { id: lightId, ...position });
    engine.onSelectLight = (lightId) => emit('vtt:light-selected', { id: lightId });
    // O Mestre vê a mudança de clima/luz na hora, sem esperar o Realtime voltar.
    const handleLocalEnv = (event) => engine.setSceneEnv(event.detail);
    const handleLightEdit = (event) => engine.setLightEditing(event.detail);
    window.addEventListener('vtt:scene-env-local', handleLocalEnv);
    window.addEventListener('vtt:light-edit', handleLightEdit);
    // Terreno difícil: o Mestre pinta no mapa e o painel de Ambientação salva.
    engine.onTerrainChange = (cells) => emit('vtt:terrain-painted', { cells });
    const handleTerrainEdit = (event) => engine.setTerrainEditing(event.detail);
    window.addEventListener('vtt:terrain-edit', handleTerrainEdit);

    // Névoa de guerra: os personagens dos jogadores descobrem o mapa; o Mestre salva.
    engine.isVisionToken = (tokenData) => {
      if (tokenData.sprite?.mode === 'prop') return false;
      const owner = engine.characters[tokenData.character_id]?.owner_id;
      return Boolean(owner) && owner !== roomData.gm_id;
    };
    engine.onFogChange = async (key, cells) => {
      const { error } = await patchFog(id, key, { cells });
      if (error) console.error('Erro ao salvar a névoa:', error);
    };
    const handleFogEdit = (event) => engine.setFogEditing(event.detail);
    window.addEventListener('vtt:fog-edit', handleFogEdit);

    // Desempenho: se ficar lento por alguns segundos, sugere o modo leve.
    engine.onSlow = (fps) => { if (isMounted) setSlowHint(fps); };

    // Andar demais gasta também a ação Padrão: pergunta antes de confirmar.
    engine.onConfirmarMovimento = ({ blocos, caido }) => new Promise((resolve) => {
      if (!isMounted) { resolve(false); return; }
      setConfirmarMov({ blocos, caido, responder: (ok) => { setConfirmarMov(null); resolve(ok); } });
    });

    // Toque/clique num token: abre o card do personagem.
    engine.onTokenTap = (tokenData) => {
      if (isMounted) setSelectedToken(tokenData);
    };

    // O menu só abre em tokens que o usuário pode controlar.
    engine.onTokenContextMenu = (tokenData, position) => {
      if (!isMounted) return;

      setContextMenu({
        token: tokenData,
        x: position.x,
        y: position.y,
      });
    };

    const loadInitialData = async () => {
      const primeira = !engine._initialDataLoaded;
      engine._initialDataLoaded = true; // evita carregamento duplo pelo fallback
      // Fichas primeiro: os tokens vinculados leem o HP delas.
      const [charactersResult, tokensResult] = await Promise.all([
        supabase.from('characters').select('*').eq('room_id', id),
        supabase.from('map_tokens').select('*').eq('room_id', id),
      ]);

      if (!isMounted) return;

      if (charactersResult.error) {
        console.error('Erro ao carregar fichas:', charactersResult.error);
      } else {
        engine.setCharacters(charactersResult.data);
      }

      if (tokensResult.error) {
        console.error('Erro ao carregar tokens do mapa:', tokensResult.error);
      } else {
        (tokensResult.data || []).forEach((token) => engine.upsertToken(token));
        if (!primeira) {
          // Reconectou: tira o que foi apagado enquanto estava sem internet e não mexe na câmera.
          const existem = new Set((tokensResult.data || []).map((token) => token.id));
          Object.keys(engine.tokenRows || engine.tokens || {}).filter((tid) => !existem.has(tid)).forEach((tid) => engine.removeToken(tid));
          return;
        }

        // A câmera começa no seu personagem (no celular a tela é pequena).
        const mine = (tokensResult.data || []).find((token) => {
          const owner = engine.characters[token.character_id]?.owner_id;
          return owner && owner === playerId;
        });
        if (mine) engine.centerOn(Number(mine.x), Number(mine.y));
        else engine.focarMapa(); // sem personagem: começa no meio do mapa
      }
    };

    const initEngine = async () => {
      try {
        await engine.init(salaAgora);

        if (!isMounted) return;

        // Marcadores (📍 ping e seta): cada um com a sua cor, o nome aparece junto.
        if (engine.marks) {
          const CORES = [0x38bdf8, 0x4ade80, 0xf472b6, 0xfacc15, 0xa78bfa, 0x2dd4bf];
          const hash = [...String(playerId)].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);
          engine.marks.color = gmMode ? 0xff8a2b : CORES[hash % CORES.length];
          engine.marks.name = gmMode ? 'Mestre' : playerName;
          marksChannel = supabase
            .channel(`marks_${id}`, { config: { broadcast: { self: false } } })
            .on('broadcast', { event: 'mark' }, ({ payload }) => payload && engine.marks?.add(payload))
            .subscribe();
          engine.marks.onMark = (mark) => marksChannel?.send({ type: 'broadcast', event: 'mark', payload: mark });
          // 🧹 Limpar (Mestre): apaga de uma vez os itens de cenário dentro do retângulo.
          const itensNaArea = (r) => Object.values(engine.tokens || {}).filter((t) => {
            const ehItem = t.mode === 'prop' || t.data?.sprite?.mode === 'prop' || t.data?.is_clone;
            const { x, y } = t.container || {};
            return ehItem && !t.data?.character_id && x >= r.x1 && x <= r.x2 && y >= r.y1 && y <= r.y2;
          });
          engine.marks.onContarLimpar = (r) => itensNaArea(r).length;
          engine.marks.onLimpar = async (r) => {
            const ids = itensNaArea(r).map((t) => t.data.id);
            if (!ids.length) return;
            ids.forEach((tid) => engine.removeToken(tid)); // some na hora para você
            const { error: erroLimpar } = await supabase.from('map_tokens').delete().in('id', ids).eq('room_id', id);
            if (erroLimpar) alert('Não consegui apagar os itens: ' + erroLimpar.message);
          };
        }

        // Conecta o Realtime antes de buscar os dados existentes,
        // para não perder alterações feitas nesse meio-tempo.
        channel = supabase
          .channel(`room_${id}`)
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'map_tokens',
              filter: `room_id=eq.${id}`,
            },
            (payload) => {
              if (!isMounted || !engineRef.current) return;

              if (payload.eventType === 'DELETE') {
                engineRef.current.removeToken(payload.old.id);
              } else {
                engineRef.current.upsertToken(payload.new);
              }
            }
          )
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'characters',
              filter: `room_id=eq.${id}`,
            },
            (payload) => {
              if (!isMounted || !engineRef.current) return;

              if (payload.eventType === 'DELETE') {
                engineRef.current.removeCharacter(payload.old.id);
              } else {
                engineRef.current.upsertCharacter(payload.new);
                // Kuchiyose (pág. 224): com Vitalidade 0 ou menos a criatura volta sozinha (o Mestre tira do mapa).
                const criatura = engineRef.current.characters[payload.new.id]?.attributes?.criatura; // já mesclada (o aviso pode vir sem os atributos)
                if (gmMode && criatura && Number(payload.new.hp_current) <= 0
                  && Object.values(engineRef.current.tokens).some((t) => t.data.character_id === payload.new.id)) {
                  supabase.from('map_tokens').delete().eq('character_id', payload.new.id).then(({ error }) => {
                    if (!error) supabase.from('room_messages').insert({ room_id: id, player_name: '⚔️ Combate', message: `🐸 ${payload.new.name} voltou para o mundo das invocações (Vitalidade 0).`, is_roll: true });
                  });
                }
              }
            }
          )
          // Exclusões chegam só com o id (sem room_id), então o filtro por sala as descartaria.
          // Escutamos sem filtro; ids de outras salas são simplesmente ignorados.
          .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'map_tokens' }, (payload) => {
            if (isMounted) engineRef.current?.removeToken(payload.old.id);
          })
          .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'characters' }, (payload) => {
            if (isMounted) engineRef.current?.removeCharacter(payload.old.id);
          })
          .subscribe((status) => {
            if (status === 'SUBSCRIBED' && isMounted) loadInitialData();
          });

        // Fallback: se o Realtime demorar ou não emitir SUBSCRIBED, carrega os dados
        // após um breve timeout para garantir que a tela não fique preta.
        setTimeout(() => {
          if (isMounted && !engine._initialDataLoaded) loadInitialData();
        }, 3000);
      } catch (error) {
        console.error('Erro ao iniciar o mapa:', error);

        if (isMounted) {
          alert('Não foi possível iniciar o mapa: ' + error.message);
        }
      }
    };

    initEngine();

    return () => {
      isMounted = false;
      window.removeEventListener('vtt:scene-env-local', handleLocalEnv);
      window.removeEventListener('vtt:light-edit', handleLightEdit);
      window.removeEventListener('vtt:terrain-edit', handleTerrainEdit);
      window.removeEventListener('vtt:fog-edit', handleFogEdit);

      if (channel) {
        supabase.removeChannel(channel);
      }
      if (marksChannel) supabase.removeChannel(marksChannel);

      engine.destroy();

      if (engineRef.current === engine) {
        engineRef.current = null;
      }
    };
    // Só a mesa e quem é o Mestre: mudar uma opção não pode recriar o mapa com dados velhos.
  }, [roomData?.id, roomData?.gm_id, id, playerId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Envio de mapa (somente Mestre).
  // Salva as alterações do token.
  // Token vinculado → altera a FICHA. Token avulso → altera o próprio token.
  const handleSaveToken = async (event) => {
    event.preventDefault();

    if (!editingToken?.id) return;

    // 1) Aparência no mapa (sprite), se mudou.
    const original = engineRef.current?.tokens[editingToken.id]?.data;
    const nextSprite = editingToken.sprite || {};
    if (JSON.stringify(original?.sprite || {}) !== JSON.stringify(nextSprite)) {
      const { data: tokenRow, error: spriteError } = await supabase
        .from('map_tokens')
        .update({ sprite: nextSprite })
        .eq('id', editingToken.id)
        .select('*')
        .single();

      if (spriteError) {
        alert('Erro ao salvar a aparência: ' + spriteError.message);
        return;
      }
      engineRef.current?.upsertToken(tokenRow);
    }

    // 2) Item de cenário: só tem nome.
    if (nextSprite.mode === 'prop') {
      const { data: propRow, error: propError } = await supabase
        .from('map_tokens')
        .update({ name: editingToken.name?.trim() || 'Item' })
        .eq('id', editingToken.id)
        .select('*')
        .single();
      if (propError) alert('Erro ao salvar: ' + propError.message);
      else engineRef.current?.upsertToken(propRow);
      setEditingToken(null);
      return;
    }

    const vida = Number(editingToken.hp || 0); // na ficha pode ser negativa (inconsciente, morrendo)
    const hp = Math.max(0, vida);

    if (editingToken.character) {
      const character = editingToken.character;
      const chakra = Math.max(0, Number(editingToken.chakra || 0));

      const { data, error } = await supabase
        .from('characters')
        .update({
          hp_current: Math.min(vida, character.hp_max),
          chakra_current: Math.min(chakra, character.chakra_max),
        })
        .eq('id', character.id)
        .select('*')
        .single();

      if (error) {
        alert('Erro ao salvar a ficha: ' + error.message);
        return;
      }

      engineRef.current?.upsertCharacter(data);
      setEditingToken(null);
      return;
    }

    const { data, error } = await supabase
      .from('map_tokens')
      .update({
        name: editingToken.name?.trim() || 'Token',
        hp,
        hp_current: hp,
      })
      .eq('id', editingToken.id)
      .eq('room_id', id)
      .select('*')
      .single();

    if (error) {
      alert('Erro ao salvar token: ' + error.message);
      return;
    }

    if (data) {
      engineRef.current?.upsertToken(data);
    }

    setEditingToken(null);
  };

  // Remove um token do mapa (a ficha, se houver, continua existindo).
  const handleDeleteToken = async (token = editingToken) => {
    if (!token?.id || deletingToken) return;

    const tokenName =
      engineRef.current?.characters[token.character_id]?.name || token.name || 'este token';

    // Sem "tem certeza?": tirar do mapa não apaga a ficha (e o item pode ser colocado de novo).
    void tokenName;

    setDeletingToken(true);

    const { data, error } = await supabase
      .from('map_tokens')
      .delete()
      .eq('id', token.id)
      .eq('room_id', id)
      .select('id');

    setDeletingToken(false);

    if (error) {
      alert('Não foi possível apagar o token: ' + error.message);
      return;
    }

    // "0 linhas apagadas" pode significar que o token JÁ tinha sido apagado
    // (clique duplo, outra aba, Realtime). Só é erro se ele ainda existir.
    if (!data?.length) {
      const { data: stillThere } = await supabase
        .from('map_tokens')
        .select('id')
        .eq('id', token.id)
        .maybeSingle();

      if (stillThere) {
        alert(
          'O banco não apagou o token. ' +
          'Verifique a permissão DELETE da tabela map_tokens.'
        );
        return;
      }
    }

    engineRef.current?.removeToken(token.id);

    // Cópia de NPC gerada pelo painel do Mestre: apaga a ficha junto (o modelo continua).
    const character = engineRef.current?.characters[token.character_id];
    if (isNpcInstance(character)) {
      const { error: characterError } = await supabase.from('characters').delete().eq('id', character.id);
      if (characterError) console.error('Erro ao apagar a cópia do NPC:', characterError);
    }

    setEditingToken(null);
    setContextMenu(null);
  };

  // Ações do menu de contexto.
  const handleContextAction = (action) => {
    if (!contextMenu?.token) return;

    const token = contextMenu.token;
    setContextMenu(null);

    if (action === 'adjust') {
      const character = engineRef.current?.characters[token.character_id];
      if (character) setAdjustCharacter(character);
      return;
    }

    if (action === 'edit') {
      const character = engineRef.current?.characters[token.character_id] ?? null;

      setEditingToken(
        character
          ? {
              ...token,
              character,
              name: character.name,
              hp: character.hp_current,
              chakra: character.chakra_current,
            }
          : {
              ...token,
              character: null,
              hp: token.hp_current ?? token.hp ?? 100,
            }
      );
    }

    if (action === 'delete') {
      handleDeleteToken(token);
    }

    if (action === 'combat') {
      addTokenToCombat(token);
    }
  };

  /** Invocação (Kuchiyose) ou clone: parceiro sem iniciativa própria, age no turno do dono (pág. 269). */
  const ehParceiro = (token) => Boolean(token?.is_clone || token?.sprite?.clone
    || engineRef.current?.characters?.[token?.character_id]?.attributes?.criatura);

  const isTokenInCombat = (token) =>
    combatants.some(
      (c) => c.token_id === token.id || (token.character_id && c.character_id === token.character_id)
    );

  /**
   * Mestre coloca um token no combate: rola 1d8 + bônus (rolagem secreta),
   * registra no histórico e entra na fila de turnos ligado ao token.
   */
  const addTokenToCombat = async (token) => {
    if (ehParceiro(token)) { alert('Invocações e clones não têm iniciativa: agem no turno de quem os criou (Comandar Parceiro, pág. 269).'); return; }
    const character = engineRef.current?.characters[token.character_id] ?? null;
    const name = character?.name || token.name || 'Token';

    let bonus = initiativeBonus(character);
    if (!character) {
      const answer = window.prompt(`Bônus de iniciativa de "${name}" (Agilidade + Prontidão):`, '0');
      if (answer === null) return;
      bonus = Number(answer) || 0;
    }

    const dice = rollDice(1, 8);
    const row = buildRollRow({
      roomId: id,
      playerId,
      playerName,
      label: `Iniciativa · ${name}`,
      sides: 8,
      dice,
      modifier: bonus,
      isSecret: true,
    });

    setActiveRollAnimation({
      label: `🔒 ${row.label}`,
      formula: row.formula,
      sides: 8,
      rolls: dice,
      finalResult: row.total,
      playerName: row.player_name,
    });

    const { error: rollError } = await supabase.from('room_rolls').insert(row);
    if (rollError) console.error('Erro ao salvar rolagem:', rollError);

    const { error } = await supabase.from('room_combat').insert({
      room_id: id,
      token_id: token.id,
      character_id: token.character_id || null,
      character_name: name,
      initiative: row.total,
      init_bonus: bonus,
      tiebreak: rollTiebreak(),
      is_npc: !character || Boolean(character.is_npc),
      added_by: playerId,
    });

    if (error) {
      alert(
        error.code === '23505'
          ? `${name} já está no combate.`
          : 'Erro ao colocar no combate: ' + error.message
      );
    }
  };

  const contextMenuName = contextMenu
    ? engineRef.current?.characters[contextMenu.token.character_id]?.name ||
      contextMenu.token.name ||
      'Token'
    : '';

  // 🎬 Modo cinema: enquanto grava (e o ajuste está ligado), o mapa esconde nomes, barras e quadrados.
  useEffect(() => {
    let gravando = false;
    let cinema = true;
    const aplicar = () => engineRef.current?.setCinema?.(gravando && cinema);
    const tira1 = onGravacao((g) => { gravando = g.estado === 'gravando'; aplicar(); });
    const tira2 = onAjustesGravacao((a) => { cinema = a.cinema !== false; aplicar(); });
    const t = setInterval(aplicar, 2000); // a mesa pode ter sido (re)criada depois
    return () => { tira1(); tira2(); clearInterval(t); engineRef.current?.setCinema?.(false); };
  }, []);

  // 🎥 Câmera do Mestre: o Mestre avisa para onde está olhando; o jogador que grava
  // (liberado pelo Mestre) segue essa câmera no vídeo, como numa transmissão.
  const jogadoresGravam = Boolean(roomData?.hud_settings?.jogadores_gravam);
  useEffect(() => {
    if (!id || !roomData || !jogadoresGravam) return undefined;
    const canal = supabase.channel(`camera_mestre_${id}`, { config: { broadcast: { self: false } } });
    let timer = null;
    let raf = null;
    const tiras = [];
    if (isGM) {
      let ultimo = '';
      canal.subscribe();
      timer = setInterval(() => {
        const e = engineRef.current;
        const v = e?.viewport;
        if (!v || !e.app?.screen?.width) return;
        const s = v.scale.x;
        const cam = { cx: (e.app.screen.width / 2 - v.x) / s, cy: (e.app.screen.height / 2 - v.y) / s, w: e.app.screen.width / s };
        const chave = `${Math.round(cam.cx)},${Math.round(cam.cy)},${Math.round(cam.w)}`;
        if (chave === ultimo) return;
        ultimo = chave;
        canal.send({ type: 'broadcast', event: 'cam', payload: cam });
      }, 250);
    } else {
      let alvo = null;
      let gravando = false;
      let seguir = true;
      tiras.push(onGravacao((g) => { gravando = g.estado === 'gravando'; }));
      tiras.push(onAjustesGravacao((a) => { seguir = a.seguirMestre !== false; }));
      canal.on('broadcast', { event: 'cam' }, ({ payload }) => { alvo = payload; }).subscribe();
      const passo = () => {
        const e = engineRef.current;
        const v = e?.viewport;
        if (gravando && seguir && alvo && v && e.app?.screen?.width) {
          // Desliza suave até a câmera do Mestre (o vídeo não "pula").
          const sAlvo = e.app.screen.width / alvo.w;
          const s = v.scale.x + (sAlvo - v.scale.x) * 0.15;
          const cx = (e.app.screen.width / 2 - v.x) / v.scale.x;
          const cy = (e.app.screen.height / 2 - v.y) / v.scale.x;
          v.scale.set(s);
          e.centerOn(cx + (alvo.cx - cx) * 0.15, cy + (alvo.cy - cy) * 0.15);
        }
        raf = requestAnimationFrame(passo);
      };
      raf = requestAnimationFrame(passo);
    }
    return () => { clearInterval(timer); cancelAnimationFrame(raf); tiras.forEach((t) => t()); supabase.removeChannel(canal); };
  }, [id, isGM, jogadoresGravam, Boolean(roomData)]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="relative flex h-[100dvh] w-screen flex-col overflow-hidden bg-zinc-950 text-zinc-50">

      {/* Barra do topo (design do Canva) */}
      {/* Na tela de gravação ela só some (continua montada, como antes). */}
      <div className={live ? 'hidden' : 'contents'}>
        <BarraTopo
          roomData={roomData}
          isGM={isGM}
          engineRef={engineRef}
          combatState={combatState}
          unread={unread}
          panelOpen={panelOpen}
          onToggleMenu={() => setPanelOpen((open) => !open)}
          onAbrirNoMenu={abrirNoMenu}
          obterLayoutLive={obterLayoutLive}
          liveTodos={liveTodos}
          saiuDaLive={saiuDaLive}
          onAbrirLive={() => setTelaLive(true)}
          onVerLive={() => setSaiuDaLive(false)}
          onSair={() => navigate(`/lobby/${sistemaDaMesa(roomData)}`)}
        />
      </div>

      {/* Fichas que o Mestre enviou para este jogador (aceitar/recusar). */}
      {!live && !isGM && (
        <FichasRecebidas playerId={playerId} flutuante onAceita={() => window.dispatchEvent(new Event('vtt:ficha-recebida'))} />
      )}

      {/* Mapa (os painéis ficam por cima dele) */}
      <div className="relative flex flex-1 overflow-hidden">
        {!live && <InitiativeBar combatants={combatants} combatState={combatState} engineRef={engineRef} roomId={id} isGM={isGM} playerId={playerId} />}
        {live && (
          <TelaLive engineRef={engineRef} gmId={roomData?.gm_id} isGM={isGM} roomId={id} liveTodos={liveTodos}
            layout={layoutLive} onRascunho={setLayoutRascunho} obterLayout={obterLayoutLive}
            onSair={() => { setLayoutRascunho(null); if (isGM) setTelaLive(false); else setSaiuDaLive(true); }} />
        )}

        <div className={live ? 'absolute z-30 overflow-hidden rounded-lg border-2 border-zinc-800' : 'relative h-full flex-1'}
          style={live ? { left: `${layoutLive.mapa.x}%`, top: `${layoutLive.mapa.y}%`, width: `${layoutLive.mapa.w}%`, height: `${layoutLive.mapa.h}%` } : undefined}>
          <div ref={canvasRef} className="absolute inset-0" />
          {/* Na tela de gravação os painéis somem, mas continuam montados (a chamada de voz não cai). */}
          <div className={live ? 'hidden' : 'contents'}>
          {confirmarMov && (
            <div className="pointer-events-auto absolute inset-x-0 top-24 z-40 flex justify-center px-3">
              <div className="w-full max-w-sm rounded-xl border-2 border-amber-600 bg-zinc-950/95 p-3 text-zinc-100 shadow-2xl">
                <p className="text-sm font-black text-amber-300">{confirmarMov.caido ? '🛌 Você está caído' : '⚠️ Esse caminho gasta 2 ações'}</p>
                <p className="mt-1 text-xs text-zinc-300">
                  {confirmarMov.caido
                    ? <>Primeiro você <b>se levanta</b> (gasta a ação de <b>Movimento</b>, pág. 277) e depois anda <b>{confirmarMov.blocos} {confirmarMov.blocos === 1 ? 'bloco' : 'blocos'}</b> usando a ação <b>Padrão</b>. </>
                    : <>Andar <b>{confirmarMov.blocos} {confirmarMov.blocos === 1 ? 'bloco' : 'blocos'}</b> usa a ação de <b>Movimento</b> e também a ação <b>Padrão</b>. </>}
                  Depois disso você não poderá atacar nem usar técnicas de ação Padrão neste turno.
                </p>
                <div className="mt-3 flex gap-2">
                  <button type="button" onClick={() => confirmarMov.responder(false)} className="flex-1 rounded-lg border border-zinc-600 py-2 text-sm font-bold text-zinc-200 hover:border-zinc-400">Cancelar</button>
                  <button type="button" onClick={() => confirmarMov.responder(true)} className="flex-1 rounded-lg bg-amber-600 py-2 text-sm font-black text-black hover:bg-amber-500">{confirmarMov.caido ? 'Levantar e andar' : 'Andar mesmo assim'}</button>
                </div>
              </div>
            </div>
          )}
          {selectedToken && (
            <TokenCard
              key={selectedToken.id}
              tokenData={selectedToken}
              engineRef={engineRef}
              isGM={isGM}
              playerId={playerId}
              playerName={playerName}
              roomId={id}
              onClose={() => setSelectedToken(null)}
            />
          )}
          <TurnMenu
            roomId={id}
            playerId={playerId}
            playerName={playerName}
            isGM={isGM}
            engineRef={engineRef}
            combatState={combatState}
            currentCombatant={currentCombatant}
            onTriggerRoll={setActiveRollAnimation}
            onActionsSaved={async (combatant, next) => {
              setCombatants((rows) => rows.map((c) => (c.id === combatant.id ? { ...c, actions: next } : c)));
              const { error } = await supabase.from('room_combat').update({ actions: next }).eq('id', combatant.id);
              if (error) console.error('Erro ao registrar a ação:', error);
            }}
          />
          {slowHint && !lowPower && (
            <div className={`absolute left-1/2 top-2 z-30 flex w-max max-w-[calc(100%-6rem)] -translate-x-1/2 items-center gap-2 rounded-lg border border-amber-600 bg-zinc-950/95 px-2 py-1.5 text-[11px] text-amber-100 shadow-xl`}>
              <span>🐢 Está lento por aqui ({slowHint} FPS).</span>
              <button type="button" onClick={() => { setLowPower(true); engineRef.current?.setLowPower(true); setSlowHint(null); }}
                className="rounded bg-amber-600 px-2 py-0.5 font-bold text-black hover:bg-amber-500">Ligar modo leve</button>
              <button type="button" onClick={() => setSlowHint(null)} className="px-1 text-zinc-400 hover:text-white" title="Fechar">✕</button>
            </div>
          )}
          {/* Barra de ferramentas da esquerda (M2): Mover, Marcar, Mesa e, do Mestre, Névoa, Itens e NPCs. */}
          <CartaoPoder />
          <BarraFerramentas
            engineRef={engineRef}
            isGM={isGM}
            onAbrirNoMenu={abrirNoMenu}
            avisosMesa={`${dangerZone ? '☠️' : ''}${lowPower ? '⚡' : ''}`}
            extra={<MusicToggle />}
            painelMesa={(
              <div className="flex flex-col items-start gap-1 rounded-lg border border-zinc-700 bg-zinc-950/90 p-1.5 shadow-xl">
                <button
                  type="button"
                  onClick={() => { const next = !dangerZone; setDangerZone(next); engineRef.current?.setDangerZone(next); }}
                  title="Mostra onde os inimigos conseguem atacar no próximo turno (andar + atacar). Vermelho: corpo a corpo. Laranja: à distância."
                  className={`rounded border px-2 py-1 text-[11px] font-bold ${dangerZone ? 'border-red-600 bg-red-950/70 text-red-200' : 'border-zinc-700 bg-zinc-900/70 text-zinc-400 hover:text-white'}`}
                >
                  ☠️<span className="hidden sm:inline"> Zona de perigo:</span><span className="sm:hidden"> Perigo</span> {dangerZone ? 'ligada' : 'desligada'}
                </button>
                {Array.isArray(mapaLayout?.lugares) && mapaLayout.lugares.length > 0 && (
                  <select value="" onChange={(e) => {
                    const lugar = mapaLayout.lugares[Number(e.target.value)];
                    const escala = Number(mapaLayout.scale) > 0 ? Number(mapaLayout.scale) : 1;
                    if (lugar) engineRef.current?.centerOn(lugar.x * escala, lugar.y * escala);
                  }}
                    title="Leva a câmera até um lugar do mapa (só na sua tela)"
                    className="rounded border border-zinc-700 bg-zinc-900/90 px-2 py-1 text-[11px] font-bold text-zinc-200">
                    <option value="">📍 Ir para…</option>
                    {mapaLayout.lugares.map((l, i) => <option key={l.nome} value={i}>{l.nome}</option>)}
                  </select>
                )}
                {isGM && (
                  <button type="button" onClick={async () => {
                    const next = !moverDireto;
                    setMoverDireto(next);
                    const { error } = await patchHud(id, () => ({ mover_direto: next }));
                    if (error) { setMoverDireto(!next); alert('Não deu para mudar: ' + error.message); }
                  }}
                    title="Ligado: ao soltar o boneco ele aparece direto no destino (para todos), sem andar bloco a bloco"
                    className={`rounded border px-2 py-1 text-[11px] font-bold ${moverDireto ? 'border-emerald-600 bg-emerald-950/70 text-emerald-200' : 'border-zinc-700 bg-zinc-900/70 text-zinc-400 hover:text-white'}`}>
                    ⏩<span className="hidden sm:inline"> Mover direto:</span><span className="sm:hidden"> Direto</span> {moverDireto ? 'ligado' : 'desligado'}
                  </button>
                )}
                <MedirConexao roomId={id} />
              </div>
            )}
          />
          <VoiceChat roomId={id} playerId={playerId} playerName={playerName} isGM={isGM} />
          <CamerasMesa isGM={isGM} />
          {diagnosticoLigado() && <Diagnostico />}

          <Sidebar
            roomId={id}
            playerId={playerId}
            playerName={playerName}
            isGM={isGM}
            onTriggerRoll={setActiveRollAnimation}
            menuOpen={panelOpen}
            onCloseMenu={() => setPanelOpen(false)}
            onUnreadChange={setUnread}
            pedido={pedidoMenu}
          />
          </div>
        </div>

      </div>

      {adjustCharacter && (
        <GmAdjust
          character={adjustCharacter}
          onClose={() => setAdjustCharacter(null)}
          onSaved={(updated) => engineRef.current?.upsertCharacter(updated)}
        />
      )}

      {/* Menu de contexto do token */}
      {contextMenu && (
        <>
          <button
            aria-label="Fechar menu"
            className="fixed inset-0 z-40 cursor-default"
            onClick={() => setContextMenu(null)}
            onContextMenu={(event) => {
              event.preventDefault();
              setContextMenu(null);
            }}
          />

          <div
            className="fixed z-50 min-w-44 overflow-hidden rounded-lg border border-zinc-700 bg-zinc-900 py-1 shadow-2xl"
            style={{
              left: Math.min(contextMenu.x, window.innerWidth - 190),
              top: Math.min(contextMenu.y, window.innerHeight - 200),
            }}
          >
            <p className="border-b border-zinc-800 px-3 py-2 text-xs font-bold text-zinc-400">
              {contextMenuName}
            </p>

            <button
              onClick={() => handleContextAction('edit')}
              className="block w-full px-3 py-2 text-left text-sm text-zinc-100 hover:bg-zinc-800"
            >
              ✏️ Editar
            </button>

            {isGM && contextMenu.token.character_id && engineRef.current?.characters[contextMenu.token.character_id] && (
              <button
                onClick={() => handleContextAction('adjust')}
                className="block w-full px-3 py-2 text-left text-sm text-zinc-100 hover:bg-zinc-800"
              >
                ⚙️ Tamanho e deslocamento
              </button>
            )}

            {isGM && combatState.active && contextMenu.token.sprite?.mode !== 'prop' && !isTokenInCombat(contextMenu.token) && !ehParceiro(contextMenu.token) && (
              <button
                onClick={() => handleContextAction('combat')}
                className="block w-full px-3 py-2 text-left text-sm text-amber-300 hover:bg-amber-950/40"
              >
                ⚔️ Entrar no combate
              </button>
            )}

            <button
              onClick={() => handleContextAction('delete')}
              disabled={deletingToken}
              className="block w-full px-3 py-2 text-left text-sm text-red-400 hover:bg-red-950/60 disabled:opacity-50"
            >
              🗑️ Tirar do mapa
            </button>
          </div>
        </>
      )}

      {/* Janela de edição */}
      {editingToken && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/60">

          <div className="max-h-[92vh] w-80 overflow-y-auto rounded-lg border border-zinc-700 bg-zinc-900 p-6 shadow-2xl">

            <h2 className="mb-1 text-xl font-bold text-red-500">
              {editingToken.character ? editingToken.character.name : 'Editar token'}
            </h2>

            {editingToken.character && (
              <p className="text-xs text-zinc-500">
                Token ligado à ficha: as alterações vão direto para a ficha.
              </p>
            )}

            <form
              onSubmit={handleSaveToken}
              className="mt-4 flex flex-col gap-4"
            >

              {!editingToken.character && (
                <div>
                  <label className="mb-1 block text-sm text-zinc-400">
                    Nome
                  </label>

                  <input
                    type="text"
                    value={editingToken.name || ''}
                    onChange={(event) =>
                      setEditingToken({
                        ...editingToken,
                        name: event.target.value,
                      })
                    }
                    className="w-full rounded border border-zinc-700 bg-zinc-800 p-2 text-white focus:border-red-500 focus:outline-none"
                  />
                </div>
              )}

              {editingToken.sprite?.mode !== 'prop' && (
              <div>
                <label className="mb-1 block text-sm text-zinc-400">
                  {editingToken.character
                    ? `Vitalidade (máx. ${editingToken.character.hp_max})`
                    : 'HP Atual'}
                </label>

                <input
                  type="number"
                  min="0"
                  value={editingToken.hp ?? ''}
                  onChange={(event) =>
                    setEditingToken({
                      ...editingToken,
                      hp: event.target.value,
                    })
                  }
                  className="w-full rounded border border-zinc-700 bg-zinc-800 p-2 text-white focus:border-red-500 focus:outline-none"
                />
              </div>
              )}

              {editingToken.character && (
                <div>
                  <label className="mb-1 block text-sm text-zinc-400">
                    Chakra (máx. {editingToken.character.chakra_max})
                  </label>

                  <input
                    type="number"
                    min="0"
                    value={editingToken.chakra ?? ''}
                    onChange={(event) =>
                      setEditingToken({
                        ...editingToken,
                        chakra: event.target.value,
                      })
                    }
                    className="w-full rounded border border-zinc-700 bg-zinc-800 p-2 text-white focus:border-red-500 focus:outline-none"
                  />
                </div>
              )}

              <AppearanceEditor
                value={editingToken.sprite}
                isProp={editingToken.sprite?.mode === 'prop'}
                onChange={(sprite) => setEditingToken({ ...editingToken, sprite })}
              />

              <div className="mt-2 flex gap-2">

                <button
                  type="submit"
                  className="flex-1 rounded bg-green-600 py-2 font-bold transition-colors hover:bg-green-700"
                >
                  Salvar
                </button>

                <button
                  type="button"
                  onClick={() => handleDeleteToken(editingToken)}
                  disabled={deletingToken}
                  className="flex-1 rounded border border-red-700 bg-red-900 py-2 font-bold transition-colors hover:bg-red-800 disabled:opacity-50"
                >
                  {deletingToken ? 'Tirando...' : 'Tirar do mapa'}
                </button>

              </div>

              <button
                type="button"
                onClick={() => setEditingToken(null)}
                className="mt-1 text-sm text-zinc-500 hover:text-white"
              >
                Cancelar
              </button>

            </form>
          </div>
        </div>
      )}

      {/* Animação dos dados */}
      {activeRollAnimation && (
        <DiceRollerAnimation
          rollData={activeRollAnimation}
          onFinish={() => setActiveRollAnimation(null)}
        />
      )}

    </div>
  );
}


/** Liga/desliga os sons de combate (vale só neste aparelho). */
function SoundToggle() {
  const [muted, setMutedState] = useState(isMuted());
  const [volume, setVolume] = useState(getSfxVolume());
  const [aberto, setAberto] = useState(false);
  useEffect(() => onMuteChange((m) => { setMutedState(m); setVolume(getSfxVolume()); }), []);
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => setAberto(!aberto)}
        title="Sons de golpes e jutsus (só neste aparelho)"
        className={`rounded border px-2 py-1 text-[11px] font-bold ${muted ? 'border-zinc-700 bg-zinc-900/70 text-zinc-500' : 'border-sky-700 bg-sky-950/60 text-sky-200'}`}
      >
        {muted ? '🔇' : '🔊'}<span className="hidden sm:inline"> Som:</span> {muted ? 'mudo' : `${Math.round(volume * 100)}%`}
      </button>
      {aberto && (
        <div className="flex items-center gap-2 rounded border border-zinc-700 bg-zinc-900/90 px-2 py-1">
          <button type="button" onClick={() => setMuted(!muted)} className="text-sm" title={muted ? 'Ligar os efeitos' : 'Silenciar os efeitos'}>{muted ? '🔇' : '🔊'}</button>
          <input type="range" min="0" max="1" step="0.05" value={volume} onChange={(e) => setSfxVolume(e.target.value)} className="w-24 accent-sky-500" aria-label="Volume dos efeitos" />
        </div>
      )}
    </div>
  );
}

/** 🎵 Música da mesa: mostra o que toca; cada um ajusta o próprio volume. */
function MusicToggle() {
  const [estado, setEstado] = useState(null);
  const [aberto, setAberto] = useState(false);
  useEffect(() => onMusica(setEstado), []);
  if (!estado?.tocando) return null;

  const fmt = (s) => {
    if (!Number.isFinite(s) || s < 0) return '00:00';
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  };

  return (
    <div className="flex flex-col items-start gap-1">
      {aberto && (
        <div className="flex flex-col gap-1.5 rounded border border-zinc-700 bg-zinc-900/95 p-2 shadow-lg text-xs">
          <div className="flex items-center justify-between gap-2 text-[10px] text-zinc-400">
            <span className="truncate max-w-[9rem] font-bold text-orange-200">{estado.nome}</span>
            <span>{fmt(estado.currentTime)} / {fmt(estado.duration)}</span>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setMudoMusica(!estado.mudo)} className="text-sm" title={estado.mudo ? 'Ligar a música' : 'Silenciar a música'}>{estado.mudo ? '🔇' : '🔊'}</button>
            <input type="range" min="0" max="1" step="0.05" value={estado.volume} onChange={(e) => setVolumeMusica(e.target.value)} className="w-24 accent-orange-500" aria-label="Volume da música" />
            <span className="w-7 text-right text-[10px] text-zinc-400">{estado.mudo ? '0%' : `${Math.round(estado.volume * 100)}%`}</span>
          </div>
        </div>
      )}
      <button
        type="button"
        onClick={() => (estado.bloqueado ? liberarMusica() : setAberto(!aberto))}
        title="Música da mesa (volume só neste aparelho)"
        className={`max-w-[11rem] truncate rounded border px-2 py-1 text-[11px] font-bold ${estado.bloqueado ? 'animate-pulse border-orange-500 bg-orange-950/80 text-orange-100' : estado.mudo ? 'border-zinc-700 bg-zinc-900/70 text-zinc-500' : 'border-orange-700 bg-orange-950/60 text-orange-200'}`}
      >
        {estado.bloqueado ? '🎵 Toque para ouvir' : `🎵 ${estado.mudo ? 'mudo' : `${Math.round(estado.volume * 100)}%`} · ${estado.nome}`}
      </button>
    </div>
  );
}

