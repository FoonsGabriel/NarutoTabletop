import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { bloodIntensity } from '../../../canvas/Blood.js';
import { supabase } from '../../../services/supabase/client';
import { buildRollRow, rollDice } from '../../../services/Rolls';
import { ACTION_TYPES, actionsForRound, freeSlots, perdaPorCondicao, slotsFor, passarTurno, useAction as registerAction, acoesDoParceiro, juntarAcoes, semPadraoDe, divisorDoGrupo } from '../services/Combat';
import { comoSair, condicoesDe, limitesDoTurno, novaCondicao, podeKawarimi } from '../data/Condicoes';
import { applySituation, combatProfile, damageUpdate, forecast, resolveAttack, vitalityState, cloneDoToken, fichaDoToken, perfilDeClone, fintaVale, dadosParaRerolar, rerolarAtaque } from '../services/Attack';
import { deslocamentoBlocos, movementBudget } from '../services/Movement';
import { jutsuList } from '../services/Jutsus';
import JutsuPanel from './JutsuPanel.jsx';
import ManobrasPanel from './ManobrasPanel.jsx';
import ArteArma from './ArteArma.jsx';
import { armasDaFicha, motivoNaoSaca, sacar } from '../services/Maos';
import { fxFor } from '../../../canvas/AttackFx';
import { uid } from '../../../services/Uid';
import { trackedUpdate } from '../../../services/Undo';

const DEFENSES = [
  { key: 'esquiva', label: 'Esquiva', verbo: 'Esquivar', icone: '💨', hint: 'Sem teste: quem ataca precisa tirar 9 + ESQ do alvo' },
  { key: 'bloqueio', label: 'Bloquear', verbo: 'Bloquear', icone: '🛡️', hint: 'Teste contra teste: 2d8 + CC' },
  { key: 'antecipar', label: 'Antecipar', verbo: 'Antecipar', icone: '👁️', hint: 'Teste contra teste: 2d8 + LM' },
];

/** Dano médio de um golpe que acertou (o médio geral conta também os erros). */
const danoMedio = (f) => (f.hit > 0 ? Math.round(f.expected / f.hit) : 0);
/** A defesa em que o alvo tem mais chance de escapar (previsoes = { esquiva, bloqueio, antecipar }). */
const melhorDefesa = (previsoes, podeBloquear) => DEFENSES.map((d) => d.key)
  .filter((k) => k !== 'bloqueio' || podeBloquear)
  .sort((a, b) => previsoes[a].hit - previsoes[b].hit)[0];

const REPETIR_MS = 4000; // de quanto em quanto tempo um pedido sem resposta é repetido

// Listas pequenas que sobrevivem a recarregar a página (só nesta aba).
const lerLista = (chave) => { try { const v = JSON.parse(sessionStorage.getItem(chave) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const guardarLista = (chave, lista) => { try { sessionStorage.setItem(chave, JSON.stringify(lista)); } catch { /* sem sessionStorage */ } };
// Danos já aplicados ou anulados: o jogador repete o aviso, e o mesmo dano não pode entrar duas vezes.
const resolvidos = {
  ids: new Set(lerLista('vtt_resolvidos')),
  tem(id) { return this.ids.has(id); },
  marcar(id) { this.ids.add(id); guardarLista('vtt_resolvidos', [...this.ids].slice(-200)); },
};

const pct = (value) => `${Math.round(value * 100)}%`;

/**
 * Menu de turno (estilo Pokémon / Fire Emblem), por cima do mapa.
 * Aparece para quem está no turno (e para o Mestre, que também age pelos NPCs).
 *
 *   Atacar → toca no alvo no mapa (o site pega a melhor arma para a distância) → ATACAR!
 *   Trocar arma, opções do golpe e as contas ficam recolhidas.
 */
export default function TurnMenu({ roomId, playerName, playerId, isGM, engineRef, combatState, currentCombatant, onActionsSaved, onTriggerRoll }) {
  const [actor, setActor] = useState(null);           // ficha de quem está no turno
  const [step, setStep] = useState('menu');           // menu | movendo | targeting | forecast | waiting | result | manobras | jutsus
  const [attack, setAttack] = useState(null);         // { key, nome, modo }
  const [target, setTarget] = useState(null);         // { token, character }
  const [defense, setDefense] = useState(null); // null = a melhor do alvo; o Mestre pode trocar nos NPCs dele
  const [aviso, setAviso] = useState('');       // resultado curto no menu (some sozinho)
  useEffect(() => {
    if (!aviso) return undefined;
    const t = setTimeout(() => setAviso(''), 7000);
    return () => clearTimeout(t);
  }, [aviso]);
  // Manobras junto do ataque (págs. 261–265): { defensiva, investida, furtivo, misericordia }
  const [opcoes, setOpcoes] = useState({});
  const [result, setResult] = useState(null);
  const [pending, setPending] = useState([]); // (Mestre) ataques esperando confirmação
  const [esperandoMestre, setEsperandoMestre] = useState(() => lerLista(`vtt_espera_${roomId}`)); // (jogador) danos que o Mestre ainda não resolveu
  const respondidosRef = useRef(new Set()); // defesas que eu já respondi (o pedido se repete)
  const [defenderChoice, setDefenderChoice] = useState(true); // defensor escolhe a própria defesa
  const [npcAuto, setNpcAuto] = useState(false);              // NPCs usam a melhor defesa sozinhos
  const [defenseRequests, setDefenseRequests] = useState([]); // pedidos que EU preciso responder
  const [waiting, setWaiting] = useState([]);                 // pedidos que EU fiz e aguardo
  const resolversRef = useRef(new Map());
  const [busy, setBusy] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [controlando, setControlando] = useState(false); // (Mestre) assumiu o turno de um jogador
  const [agindoId, setAgindoId] = useState(null);
  const [livre, setLivre] = useState(false); // jutsu fora do combate (sem turno nem ações)
  // (Mestre) ataques dos inimigos: rolagem escondida e/ou o Mestre aprova o dano antes de entrar.
  const lerPref = (k, padrao) => { try { const v = localStorage.getItem(k); return v === null ? padrao : v === '1'; } catch { return padrao; } };
  const [segredoMestre, setSegredoMestre] = useState(() => lerPref('vtt_gm_secreto', true));
  useEffect(() => { // ⚙️ Configurações › Combate › Rolagens dos inimigos
    const ouvir = (e) => { if ('gmSecreto' in (e.detail || {})) setSegredoMestre(e.detail.gmSecreto); };
    window.addEventListener('vtt:config', ouvir);
    return () => window.removeEventListener('vtt:config', ouvir);
  }, []);
  const channelRef = useRef(null);

  // ---------- Quem age agora ----------
  useEffect(() => {
    let active = true;
    setControlando(false);
    setAgindoId(null);
    setLivre(false);
    setStep('menu');
    setResult(null);
    setTarget(null);
    setAttack(null);
    setOpcoes({});
    setAviso('');
    engineRef.current?.cancelTargeting();
    if (!combatState.active || !currentCombatant?.character_id) {
      setActor(null);
      return undefined;
    }
    supabase.from('characters').select('*').eq('id', currentCombatant.character_id).single()
      .then(({ data }) => { if (active) setActor(data || null); });
    return () => { active = false; };
  }, [combatState.active, currentCombatant?.id, currentCombatant?.character_id, engineRef]);

  // Ficha de quem age muda no meio do turno (condição aplicada, dano, chakra): acompanha pelo mapa.
  useEffect(() => {
    if (!actor?.id) return undefined;
    const onChange = (event) => {
      if (event.detail && event.detail !== actor.id) return;
      const fresh = engineRef.current?.characters?.[actor.id];
      if (fresh && fresh !== actor) setActor((current) => (current?.id === fresh.id ? { ...current, ...fresh } : current));
    };
    window.addEventListener('vtt:character', onChange);
    return () => window.removeEventListener('vtt:character', onChange);
  }, [actor, engineRef]);

  // Personagem de jogador: no turno dele, o Mestre só vê; age só se clicar em "Controlar personagem".
  const ehDeJogador = Boolean(actor && !actor.is_npc && actor.owner_id && actor.owner_id !== playerId);
  // Inimigo/NPC na mão do Mestre (não um jogador que ele está controlando).
  const doMestre = Boolean(isGM && actor && !ehDeJogador);
  const secreto = doMestre && segredoMestre;
  const aprovar = doMestre; // dano de jogador entra direto; o de NPC o Mestre aplica ou rerola, sem ninguém ver
  // Invocação agindo: quem manda é o dono de quem invocou (pág. 269).
  const donoTitular = agindoId ? engineRef.current?.characters?.[currentCombatant?.character_id]?.owner_id : actor?.owner_id;
  const canAct = Boolean(actor && (combatState.active || livre) && (actor.owner_id === playerId || donoTitular === playerId || (isGM && (!ehDeJogador || controlando))));
  // Agindo como clone sólido (Kage Bunshin etc., pág. 77): mesma ficha, −3 em todos os testes.
  const agindoClone = Boolean(agindoId && cloneDoToken(engineRef.current?.tokens?.[agindoId]?.data));
  // Bunshin (pág. 123): clone ilusório, só imagem — anda, mas não ataca nem usa técnicas.
  const agindoIlusorio = agindoClone && cloneDoToken(engineRef.current?.tokens?.[agindoId]?.data)?.tipo === 'ilusorio';
  const profile = useMemo(() => (actor ? (agindoClone ? perfilDeClone(combatProfile(actor)) : combatProfile(actor)) : null), [actor, agindoClone]);
  // Condições prejudiciais do personagem do turno (págs. 275–278).
  const condicoes = useMemo(() => condicoesDe(actor), [actor]);
  // Manobra aberta direto (botão "Levantar" da caixa de efeitos, "Defender" do menu).
  const [manobraPedida, setManobraPedida] = useState(null);
  const abrirManobra = (id, auto = false) => { setManobraPedida((antes) => (id ? { id, auto, n: (antes?.n || 0) + 1 } : null)); setStep('manobras'); };
  const limites = useMemo(() => limitesDoTurno(condicoes), [condicoes]);
  // Comandar Parceiro (pág. 269): invocações do titular que estão no mapa agem neste turno.
  const titularId = currentCombatant?.character_id || null;
  const parceiros = (() => {
    const engine = engineRef.current;
    if (!engine || !titularId || !combatState.active) return [];
    const invocacoes = Object.values(engine.tokens || {})
      .map((t) => ({ id: t.data.character_id, tokenId: t.data.id, ficha: engine.characters?.[t.data.character_id] }))
      .filter((p) => p.ficha?.attributes?.criatura?.invocador === titularId)
      .map((p) => ({ ...p, nome: p.ficha.name }));
    // Clones (Kage Bunshin = sólido; Bunshin = ilusório): agem no turno do dono, como parceiros.
    const clones = Object.values(engine.tokens || {})
      .filter((t) => cloneDoToken(t.data)?.dono === titularId)
      .map((t, i) => {
        const ilusorio = cloneDoToken(t.data).tipo === 'ilusorio';
        return { id: t.data.id, tokenId: t.data.id, ficha: engine.characters?.[titularId], nome: `${ilusorio ? 'Bunshin' : 'Clone'} ${i + 1}`, clone: true, ilusorio };
      });
    return [...invocacoes, ...clones];
  })();
  const acoesAgora = agindoId ? acoesDoParceiro(currentCombatant?.actions, combatState.round, agindoId) : actionsForRound(currentCombatant?.actions, combatState.round);
  const actionState = perdaPorCondicao(acoesAgora, limites);
  /** Salva as ações de quem está agindo (titular ou invocação) sem apagar as dos outros. */
  const titularNome = agindoId ? engineRef.current?.characters?.[titularId]?.name : actor?.name;
  const salvarAcoes = (_combatant, next) => !currentCombatant || livre ? Promise.resolve() : onActionsSaved(currentCombatant, juntarAcoes(currentCombatant?.actions, combatState.round, agindoId, next));
  const divisorDano = divisorDoGrupo(currentCombatant?.actions, combatState.round, titularId, parceiros.filter((p) => !p.ilusorio).map((p) => p.id));
  const alternarPadrao = (id) => {
    const fora = semPadraoDe(currentCombatant?.actions, combatState.round);
    const novo = fora.includes(id) ? fora.filter((x) => x !== id) : [...fora, id];
    const base = currentCombatant?.actions?.round === combatState.round ? currentCombatant.actions : { round: combatState.round, log: [] };
    onActionsSaved(currentCombatant, { ...base, semPadrao: novo });
  };
  const trocarAgindo = async (id) => {
    if (busy || id === (agindoId || titularId)) return;
    const ehClone = Boolean(cloneDoToken(engineRef.current?.tokens?.[id]?.data));
    const { data } = await supabase.from('characters').select('*').eq('id', ehClone ? titularId : id).single();
    if (!data) return;
    engineRef.current?.cancelTargeting();
    setStep('menu'); setResult(null); setTarget(null); setAttack(null); setOpcoes({});
    setAgindoId(id === titularId ? null : id);
    setActor(data);
  };
  /**
   * 🔀 Troca secreta com um clone: o original pula para o lugar de um clone sorteado e o clone
   * vai para o lugar dele. Os dois são iguais e "pulam" sem andar, então quem olha o mapa não percebe.
   */
  const [trocou, setTrocou] = useState('');
  const trocarComClone = async () => {
    const engine = engineRef.current;
    if (!engine || !titularId || busy) return;
    const original = Object.values(engine.tokens).find((t) => t.data.character_id === titularId && !t.data.is_clone);
    const clones = Object.values(engine.tokens).filter((t) => cloneDoToken(t.data)?.dono === titularId);
    if (!original || !clones.length) return;
    const clone = clones[Math.floor(Math.random() * clones.length)];
    const a = { x: original.data.x, y: original.data.y };
    const b = { x: clone.data.x, y: clone.data.y };
    const [r1, r2] = await Promise.all([
      supabase.from('map_tokens').update({ x: b.x, y: b.y, move_path: [] }).eq('id', original.data.id),
      supabase.from('map_tokens').update({ x: a.x, y: a.y, move_path: [] }).eq('id', clone.data.id),
    ]);
    if (r1.error || r2.error) { alert('Não deu para trocar: ' + (r1.error || r2.error).message); return; }
    setTrocou('Trocou! Agora o original está onde era um clone (só você sabe).');
    setTimeout(() => setTrocou(''), 4000);
  };
  const free = freeSlots(actionState);
  // Regras do livro valem para todos, inclusive o Mestre controlando inimigos.
  const strict = !livre && Boolean(combatState.strict); // fora do combate: sem ações nem turno
  const canStandard = (!strict || slotsFor('padrao', actionState) !== null) && !(strict && limites.semAtaque);

  // Botão "Usar" dos Jutsus conhecidos (ficha compacta): na vez deste personagem, abre o jutsu aqui.
  const [jutsuPedido, setJutsuPedido] = useState(null);
  /** { key } = jutsu da ficha · { basico } = jutsu básico (andar na parede, Henge…), que já usa na hora. */
  const abrirDaFicha = ({ key, basico }) => {
    if (basico) { abrirManobra(basico, true); return; }
    setJutsuPedido({ key, n: Date.now() });
    setStep('jutsus');
  };
  useEffect(() => {
    const ouvir = (e) => {
      if (!actor || !canAct || e.detail?.characterId !== actor.id) return;
      e.detail.aceito = true; // a ficha fica sabendo que o menu do turno atendeu
      setMinimized(false);
      abrirDaFicha(e.detail);
    };
    window.addEventListener('vtt:usar-jutsu', ouvir);
    return () => window.removeEventListener('vtt:usar-jutsu', ouvir);
  }, [actor, canAct]);

  // Fora do combate: "Usar" na ficha abre o jutsu aqui mesmo (animação, invocação, chakra), sem turno.
  useEffect(() => {
    if (combatState.active) return undefined;
    const ouvir = async (e) => {
      const ficha = engineRef.current?.characters?.[e.detail?.characterId];
      if (!ficha || !(isGM || ficha.owner_id === playerId)) return;
      e.detail.aceito = true;
      const { data } = await supabase.from('characters').select('*').eq('id', ficha.id).single();
      if (!data) return;
      setActor(data);
      setLivre(true);
      setMinimized(false);
      abrirDaFicha(e.detail);
    };
    window.addEventListener('vtt:usar-jutsu', ouvir);
    return () => window.removeEventListener('vtt:usar-jutsu', ouvir);
  }, [combatState.active, isGM, playerId, engineRef]);
  const sairLivre = () => { engineRef.current?.cancelTargeting(); setLivre(false); setActor(null); setStep('menu'); };

  // ---------- Configuração: o dano entra sozinho ou o Mestre confirma ----------
  useEffect(() => {
    supabase.from('rooms').select('hud_settings').eq('id', roomId).single()
      .then(({ data }) => {
        setDefenderChoice(data?.hud_settings?.defender_choice !== false);
        setNpcAuto(Boolean(data?.hud_settings?.npc_defesa_auto));
      });
  }, [roomId]);

  // ---------- Canal ao vivo: pedidos para o Mestre e efeitos no mapa ----------
  const showFx = useCallback(({ tokenId, text, color, blood, genjutsu, selo, kuchiyose, cartao, visual }) => {
    if (kuchiyose) engineRef.current?.efeitoKuchiyose?.({ tokenId, pontos: kuchiyose.pontos || [] });
    if (visual) engineRef.current?.efeitoVisual?.(visual, tokenId);
    if (selo) engineRef.current?.mostrarSeloCla?.(tokenId, selo);
    // Poder ligado (Sharingan, areia, manto…): cartão explicando, para todos.
    if (cartao) window.dispatchEvent(new CustomEvent('vtt:cartao-poder', { detail: cartao }));
    if (text) engineRef.current?.showFloatingText(tokenId, text, color);
    // Genjutsu pegou: ondas roxas no alvo (todos veem) e a tela de quem caiu na ilusão distorce.
    if (genjutsu) engineRef.current?.efeitoGenjutsu?.(tokenId);
    // Sangue: quanto mais dano em relação à Vitalidade do alvo, mais sangue.
    if (blood?.intensity > 0) engineRef.current?.blood?.splash(tokenId, blood);
  }, [engineRef]);

  useEffect(() => {
    const channel = supabase.channel(`attacks_${roomId}`)
      .on('broadcast', { event: 'fx' }, ({ payload }) => showFx(payload))
      .on('broadcast', { event: 'anim' }, ({ payload }) => engineRef.current?.playAttack(payload))
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'rooms', filter: `id=eq.${roomId}` }, (payload) => {
        // Atualização parcial do Supabase pode vir sem hud_settings: aí não mexe.
        if (payload.new?.hud_settings) {
          setDefenderChoice(payload.new.hud_settings.defender_choice !== false);
          setNpcAuto(Boolean(payload.new.hud_settings.npc_defesa_auto));
        }
      })
      // Defensor escolhe a defesa: pedido (para quem controla o alvo) e resposta (para quem ataca).
      .on('broadcast', { event: 'defense_request' }, ({ payload }) => {
        const mine = payload.decider === 'gm' ? isGM : payload.decider === playerId;
        if (mine && !respondidosRef.current.has(payload.id)) setDefenseRequests((list) => [...list.filter((r) => r.id !== payload.id), { ...payload, visto: Date.now() }]);
      })
      .on('broadcast', { event: 'defense_cancel' }, ({ payload }) => {
        setDefenseRequests((list) => list.filter((r) => r.id !== payload.id));
      })
      .on('broadcast', { event: 'defense_reply' }, ({ payload }) => {
        resolversRef.current.get(payload.id)?.(payload.defense);
      })
      .on('broadcast', { event: 'pending' }, ({ payload }) => {
        if (!isGM) return;
        // Já resolvido (o jogador ainda não soube): avisa de novo em vez de mostrar o dano outra vez.
        if (resolvidos.tem(payload.id)) { channelRef.current?.send({ type: 'broadcast', event: 'pending_done', payload: { id: payload.id } }); return; }
        setPending((list) => (list.some((p) => p.id === payload.id) ? list : [...list, payload]));
      })
      .on('broadcast', { event: 'pending_done' }, ({ payload }) => {
        resolvidos.marcar(payload.id);
        setPending((list) => list.filter((p) => p.id !== payload.id)); // Mestre em dois aparelhos: some nos dois
        setEsperandoMestre((list) => list.filter((p) => p.id !== payload.id));
      })
      .subscribe();
    channelRef.current = channel;
    return () => { supabase.removeChannel(channel); channelRef.current = null; };
  }, [roomId, isGM, playerId, showFx]);

  /**
   * Pede a defesa para quem controla o alvo (pág. 255: a reação é do defensor).
   * options: [{ key, label, possivel, hit }] · chosen: a escolha da previsão (vale se eu mesmo decido).
   * Sem tempo limite: espera quem controla o alvo responder. Só o Mestre pode desistir de esperar
   * (jogador ausente) e usar a melhor defesa. Com "defensor escolhe" desligado: a melhor, automática.
   */
  const askDefense = useCallback(({ targetCharacter, attackerName, attackName, options, chosen }) => {
    const possible = options.filter((o) => o.possivel);
    // Kawarimi (1×/cena) só entra se o defensor escolher; a "melhor" automática não gasta.
    const best = [...possible].filter((o) => o.key !== 'kawarimi').sort((a, b) => a.hit - b.hit)[0]?.key || 'esquiva';
    const decider = targetCharacter.is_npc ? 'gm' : targetCharacter.owner_id;
    const controlo = !decider || (decider === 'gm' ? isGM : decider === playerId);
    if (controlo) return Promise.resolve(chosen || best);
    if (!defenderChoice || (decider === 'gm' && npcAuto)) return Promise.resolve(best);

    const id = uid();
    return new Promise((resolve) => {
      const payload = { id, decider, attackerName, attackName, targetName: targetCharacter.name, options };
      const enviar = () => channelRef.current?.send({ type: 'broadcast', event: 'defense_request', payload });
      // Repete o pedido: se o defensor recarregou a página ou perdeu a internet, o cartão volta para ele.
      const repetir = setInterval(enviar, REPETIR_MS);
      const finish = (defense) => {
        if (!resolversRef.current.has(id)) return;
        clearInterval(repetir);
        resolversRef.current.delete(id);
        channelRef.current?.send({ type: 'broadcast', event: 'defense_cancel', payload: { id } }); // some o cartão de quem defende
        setWaiting((list) => list.filter((w) => w.id !== id));
        resolve(possible.some((o) => o.key === defense) ? defense : best);
      };
      resolversRef.current.set(id, finish);
      setWaiting((list) => [...list, { id, targetName: targetCharacter.name, best }]);
      enviar();
    });
  }, [defenderChoice, npcAuto, isGM, playerId]);

  /** Quem escolhe a defesa deste alvo, se não for eu (para a tela mostrar só as chances). */
  const quemDefende = useCallback((targetCharacter) => {
    if (!targetCharacter) return null;
    const decider = targetCharacter.is_npc ? 'gm' : targetCharacter.owner_id;
    if (!decider || (decider === 'gm' ? isGM : decider === playerId)) return null;
    if (!defenderChoice || (decider === 'gm' && npcAuto)) return 'o site (usa a melhor defesa do alvo)';
    return decider === 'gm' ? 'o Mestre' : `o dono de ${targetCharacter.name}`;
  }, [defenderChoice, npcAuto, isGM, playerId]);

  // O atacante repete o pedido a cada poucos segundos; se parou, ele saiu: o cartão não fica preso.
  useEffect(() => {
    if (!defenseRequests.length) return undefined;
    const limpar = setInterval(() => setDefenseRequests((list) => {
      const vivos = list.filter((r) => Date.now() - (r.visto || 0) < REPETIR_MS * 4);
      return vivos.length === list.length ? list : vivos;
    }), REPETIR_MS);
    return () => clearInterval(limpar);
  }, [defenseRequests.length]);

  // Mudou o turno com um ataque ainda esperando defesa: resolve com a melhor defesa e segue o jogo.
  useEffect(() => () => {
    [...resolversRef.current.values()].forEach((terminar) => terminar());
  }, [currentCombatant?.id, combatState.active]);

  // Dano esperando o Mestre: guardado neste navegador e reenviado até ele resolver (recarregar não perde).
  useEffect(() => { guardarLista(`vtt_espera_${roomId}`, esperandoMestre); }, [roomId, esperandoMestre]);
  // A mesa demora a dizer quem é o Mestre: só lê (e só então passa a guardar) quando já se sabe.
  const leuPendentes = useRef(false);
  useEffect(() => {
    if (!isGM) return;
    if (!leuPendentes.current) {
      leuPendentes.current = true;
      const guardados = lerLista(`vtt_pendente_${roomId}`).filter((p) => !resolvidos.tem(p.id));
      if (guardados.length) { setPending((list) => [...guardados.filter((g) => !list.some((p) => p.id === g.id)), ...list]); return; }
    }
    guardarLista(`vtt_pendente_${roomId}`, pending);
  }, [isGM, roomId, pending]);
  useEffect(() => {
    if (!esperandoMestre.length) return undefined;
    const enviar = () => esperandoMestre.forEach((payload) => channelRef.current?.send({ type: 'broadcast', event: 'pending', payload }));
    enviar();
    const repetir = setInterval(enviar, REPETIR_MS);
    return () => clearInterval(repetir);
  }, [esperandoMestre]);
  const enviarPendente = (full) => setEsperandoMestre((list) => [...list, full]);

  const answerDefense = (request, defense) => {
    respondidosRef.current.add(request.id);
    setDefenseRequests((list) => list.filter((r) => r.id !== request.id));
    channelRef.current?.send({ type: 'broadcast', event: 'defense_reply', payload: { id: request.id, defense } });
  };

  // Depois de 20 s sem resposta, quem ataca também pode seguir (com a melhor defesa do alvo).
  const [demorou, setDemorou] = useState(false);
  useEffect(() => {
    setDemorou(false);
    if (!waiting.length) return undefined;
    const t = setTimeout(() => setDemorou(true), 20_000);
    return () => clearTimeout(t);
  }, [waiting.length]);

  const skipWaiting = () => {
    waiting.forEach((w) => resolversRef.current.get(w.id)?.(w.best));
  };

  const broadcastFx = (fx) => {
    showFx(fx);
    channelRef.current?.send({ type: 'broadcast', event: 'fx', payload: fx });
  };

  /** Invocação volta para casa (pág. 225): fumaça e some do mapa. A ficha dela continua guardada. */
  const desinvocar = async (tokenIds) => {
    if (!tokenIds.length) return;
    tokenIds.forEach((id) => broadcastFx({ tokenId: id, visual: { tipo: 'fumaca' } }));
    await new Promise((r) => setTimeout(r, 300));
    const { error } = await supabase.from('map_tokens').delete().in('id', tokenIds);
    if (error) console.error('Erro ao desfazer a invocação:', error);
  };

  // Fim do combate (Mestre): as invocações que estão no mapa voltam em fumaça.
  const estavaAtivo = useRef(combatState.active);
  useEffect(() => {
    const antes = estavaAtivo.current;
    estavaAtivo.current = combatState.active;
    if (!antes || combatState.active || !isGM) return;
    const engine = engineRef.current;
    const ids = Object.values(engine?.tokens || {})
      .filter((t) => engine.characters?.[t.data.character_id]?.attributes?.criatura)
      .map((t) => t.data.id);
    desinvocar(ids);
  }, [combatState.active]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Animação do ataque para todos; espera o golpe "chegar" antes de mostrar o dano. */
  const playAnim = async (anim) => {
    if (!anim.from || !anim.to?.length) return;
    engineRef.current?.playAttack(anim);
    channelRef.current?.send({ type: 'broadcast', event: 'anim', payload: anim });
    // Espera a animação "chegar" no alvo antes de mostrar o dano.
    const WAIT = { enxame: 1000, raio: 200, corte_jutsu: 280, golpe: 560, corte: 380, estocada: 320, pancada: 520, arremesso: 450, flecha: 380, explosao: 560 };
    const wait = WAIT[anim.shape] ?? 560;
    await new Promise((resolve) => setTimeout(resolve, wait + (anim.to.length - 1) * 160));
  };

  const postChat = (message) => supabase.from('room_messages').insert({ room_id: roomId, player_name: '⚔️ Combate', message, is_roll: true });

  // ---------- Fluxo do ataque ----------
  const actorTokenId = useMemo(() => {
    const tokens = Object.values(engineRef.current?.tokens || {});
    if (livre && actor) return tokens.find((t) => t.data.character_id === actor.id && !t.data.is_clone)?.data.id || null;
    if (!currentCombatant) return null;
    if (agindoId && engineRef.current?.tokens?.[agindoId]) return agindoId; // clone: o próprio token
    if (agindoId) return tokens.find((t) => t.data.character_id === agindoId)?.data.id || null;
    if (currentCombatant.token_id) return currentCombatant.token_id;
    return tokens.find((t) => t.data.character_id === currentCombatant.character_id)?.data.id || null;
  }, [currentCombatant, engineRef, agindoId, livre, actor?.id]);

  /**
   * Flanquear (pág. 263): atacante e um aliado em lados opostos do alvo, os dois colados nele.
   * Só vale para quem está flanqueando, e só corpo a corpo.
   */
  const isFlanked = (targetTokenId) => {
    const engine = engineRef.current;
    const g = engine?.gridSize || 64;
    const attackerToken = engine?.tokens[actorTokenId];
    const targetToken = engine?.tokens[targetTokenId];
    if (!attackerToken || !targetToken) return false;
    const cell = (t) => ({ c: Math.floor(t.container.x / g), r: Math.floor(t.container.y / g) });
    const a = cell(attackerToken);
    const t = cell(targetToken);
    if (Math.max(Math.abs(a.c - t.c), Math.abs(a.r - t.r)) !== 1) return false;
    const opposite = { c: 2 * t.c - a.c, r: 2 * t.r - a.r };
    // Clone (Kage Bunshin) é do lado do dono e também flanqueia (o livro usa clones para isso).
    const fichaId = (token) => token.data.character_id || token.data.sprite?.clone?.dono;
    const sideOf = (token) => Boolean(engine.characters[fichaId(token)]?.is_npc);
    const mySide = sideOf(attackerToken);
    return Object.values(engine.tokens).some((token) => {
      if (token === attackerToken || token === targetToken || token.mode === 'prop' || !fichaId(token)) return false;
      const c = cell(token);
      return c.c === opposite.c && c.r === opposite.r && sideOf(token) === mySide;
    });
  };

  /** Tem inimigo colado em quem ataca? (−3 em arma à distância). Caídos sem Vitalidade e ocultos não contam. */
  const temInimigoColado = () => {
    const engine = engineRef.current;
    const me = engine?.tokens[actorTokenId];
    if (!me) return false;
    const g = engine.gridSize || 64;
    const cell = (t) => ({ c: Math.floor(t.container.x / g), r: Math.floor(t.container.y / g) });
    const a = cell(me);
    const meuLado = Boolean(actor?.is_npc);
    return Object.values(engine.tokens).some((t) => {
      const outro = engine.characters[t.data.character_id];
      if (t === me || t.mode === 'prop' || t.data.is_hidden || !outro || Boolean(outro.is_npc) === meuLado || Number(outro.hp_current ?? 1) <= 0) return false;
      const c = cell(t);
      return Math.max(Math.abs(a.c - c.c), Math.abs(a.r - c.r)) <= 1;
    });
  };

  // ---------- Qual arma usar ----------
  /** Arma guardada (regras do livro): sacar gasta a Parcial (pág. 266) e entra junto no ataque. */
  const estaGuardada = (option) => strict && Boolean(option.uid) && !option.naMao; // capanga/criatura: ataque sem arma da ficha
  const motivoSemArma = (option) => {
    if (!estaGuardada(option)) return '';
    const motivo = motivoNaoSaca(actor, option.uid);
    if (motivo) return motivo;
    const sacou = registerAction('parcial', actionState, true);
    return sacou && registerAction('padrao', sacou, true) ? '' : 'sem ação para sacar';
  };

  // ---------- Tarja Explosiva (pág. 134): esfera de 5 m ----------
  const explode = (option) => Boolean(option?.arma?.grupo === 'explosivo' && option.modo.area && option.modo.danoBase > 0);
  /** Quem mais está na explosão: os blocos em volta do alvo. NPC oculto fica de fora (o aviso o entregaria). */
  const naExplosao = (tokenId) => {
    const engine = engineRef.current;
    const centro = engine?.tokens?.[tokenId];
    if (!centro) return [];
    return Object.values(engine.tokens)
      .filter((t) => t !== centro && t.mode !== 'prop' && !t.data.is_hidden && engine.targeting.distanceBlocks(centro, t) <= 1)
      .map((t) => ({ token: t.data, ficha: engine.characters[fichaDoToken(t.data)] }))
      .filter((x) => x.ficha && Number(x.ficha.hp_current ?? 1) > -21);
  };
  const nomesNaExplosao = (lista) => lista.map((x) => (x.ficha.id === actor?.id && !x.token.is_clone ? `${x.ficha.name} (quem ataca)` : x.ficha.name)).join(', ');

  /** Cada um testa Agilidade ou Prontidão (o melhor) contra 7 + Inteligência de quem lançou; quem falha leva o dano. */
  const explodirEmVolta = async ({ pegos, base, grau, dif, attackerName, attackerTokenId }) => {
    if (!grau || !pegos.length) return;
    const feridos = [];
    const linhas = pegos.map(({ token, ficha }) => {
      const sheet = ficha.attributes || {};
      const preso = condicoesDe(ficha).some((c) => c.regras?.semNada || c.regras?.semAcoes || c.regras?.autoSucesso || c.regras?.deslocamento === 0);
      if (!preso && sheet.npc?.type !== 'capanga') { // capanga falha sozinho em teste de atributo (pág. 281)
        const bonus = Math.max(Number(sheet.attributes?.agilidade || 0), Number(sheet.skill_totals?.prontidao || 0)) - (cloneDoToken(token)?.tipo === 'solido' ? 3 : 0);
        const teste = testar(bonus, dif);
        if (teste.ok) return `${ficha.name} escapou (${teste.total} contra ${dif})`;
        feridos.push({ token, ficha });
        return `${ficha.name} não escapou (${teste.total} contra ${dif})`;
      }
      feridos.push({ token, ficha });
      return `${ficha.name} não teve como escapar`;
    });
    await postChat(`💥 A explosão pegou quem estava perto: ${linhas.join(' · ')}.`);
    for (const { token, ficha } of feridos) {
      if (cloneDoToken(token)) { await desinvocar([token.id]); continue; }
      const dureza = Number(combatProfile(ficha)?.durezaCorpo || 0);
      await applyResult({ dano: Math.max(0, base - dureza) * grau, attackerName, attackerTokenId, targetName: ficha.name, targetCharacterId: ficha.id, targetTokenId: token.id });
    }
  };

  /** Atacar: um toque no alvo; as armas que alcançam são comparadas e a melhor já vem escolhida. */
  const atacar = () => {
    const engine = engineRef.current;
    const usaveis = profile.attacks.filter((o) => !motivoSemArma(o));
    if (!usaveis.length) { setAviso('Nenhum ataque na ficha. Adicione armas na aba Equipamento.'); return; }
    setAviso('');
    const ok = engine?.startTargeting({
      attackerTokenId: actorTokenId,
      rangeBlocks: Math.max(...usaveis.map((o) => Number(o.modo.alcanceBlocos) || 1)),
      isValid: (tokenData) => Boolean(fichaDoToken(tokenData)) && tokenData.id !== actorTokenId,
      onPick: escolherAlvo,
      onCancel: () => setStep('menu'),
    });
    if (!ok) { setAviso(`${actor.name} não está no mapa.`); return; }
    if (!Object.values(engine.tokens).some((t) => engine.targeting.isValid(t))) {
      engine.cancelTargeting();
      setAviso('Ninguém ao alcance: chegue mais perto.');
      return;
    }
    setStep('targeting');
  };

  const escolherAlvo = async (tokenData) => {
    const { data } = await supabase.from('characters').select('*').eq('id', fichaDoToken(tokenData)).single();
    if (!data) { setStep('menu'); setAviso('Não consegui ler a ficha do alvo. Tente de novo.'); return; }
    const engine = engineRef.current;
    const distancia = engine.targeting.distanceBlocks(engine.tokens[actorTokenId], engine.tokens[tokenData.id]);
    const pegos = naExplosao(tokenData.id);
    const alvo = { pegos, token: tokenData, character: data, flanked: isFlanked(tokenData.id), colado: temInimigoColado(), distancia };
    setTarget(alvo);
    setDefense(null);
    setOpcoes({});
    setAttack(armasContra(alvo).find((a) => !a.motivo)?.option || null);
    setStep('forecast');
  };

  // Ficha do alvo já com tamanho e flanquear aplicados.
  const aptIds = useMemo(() => {
    const sheet = actor?.attributes || {};
    return [...(sheet.aptidoes_gratuitas_list || []), ...(sheet.aptidoes_extra_list || [])].map((a) => a?.id);
  }, [actor]);
  /** Todas as armas contra este alvo, da melhor para a pior: [{ option, hit, dano, motivo }]. */
  const armasContra = (alvo) => {
    const ficha = combatProfile(alvo.character);
    const perfilAlvo = cloneDoToken(alvo.token)?.tipo === 'solido' ? perfilDeClone(ficha) : ficha;
    return profile.attacks.map((option) => {
      const sit = applySituation(profile, option.modo, perfilAlvo, { flanked: alvo.flanked, inimigoColado: alvo.colado });
      const prev = Object.fromEntries(DEFENSES.map((d) => [d.key, forecast({ modo: sit.modo, maxGrau: profile.maxGrau, target: sit.target, defense: d.key })]));
      const f = prev[melhorDefesa(prev, sit.target.defenses.bloqueio.possivel && !option.modo.semBloqueio)];
      const longe = alvo.distancia > (Number(option.modo.alcanceBlocos) || 1);
      // Explosivo com alguém do próprio lado perto: nunca é a escolha automática.
      const fereAliado = explode(option) && alvo.pegos.some((x) => Boolean(x.ficha.is_npc) === Boolean(actor.is_npc));
      // Empate (ou quase): fica com a que já está na mão, para não gastar a Parcial à toa.
      return { option, hit: f.hit, dano: danoMedio(f), peso: fereAliado ? -1 : f.expected * (estaGuardada(option) ? 0.85 : 1), motivo: longe ? 'não alcança' : motivoSemArma(option) };
    }).sort((a, b) => Number(Boolean(a.motivo)) - Number(Boolean(b.motivo)) || b.peso - a.peso);
  };

  const alvoIndefeso = Boolean(target && limitesDoTurno(condicoesDe(target.character)).autoSucesso);
  const situation = useMemo(() => {
    if (!attack || !target || !profile) return null;
    const cc = attack.modo.tipo === 'cc';
    const defensivaApt = aptIds.includes('combate_defensivo');
    // Cobertura parcial do alvo (pág. 273): +3 na defesa = −3 no ataque.
    const bonusAtaque = (opcoes.defensiva && cc ? (defensivaApt ? -2 : -3) : 0) + (opcoes.investida && cc ? 1 : 0) + (opcoes.cobertura ? -3 : 0);
    const perfilAlvo = cloneDoToken(target.token)?.tipo === 'solido' ? perfilDeClone(combatProfile(target.character)) : combatProfile(target.character);
    return applySituation(profile, attack.modo, perfilAlvo, {
      flanked: target.flanked,
      inimigoColado: target.colado,
      bonusAtaque,
      desprevenido: Boolean(opcoes.furtivo),
      autoCritico: Boolean(opcoes.misericordia && alvoIndefeso),
    });
  }, [attack, target, profile, opcoes, aptIds, alvoIndefeso]);
  const targetProfile = situation?.target || null;
  const forecasts = useMemo(() => {
    if (!situation) return null;
    const dividir = (f) => (divisorDano > 1 ? { ...f, likelyDamage: Math.floor(f.likelyDamage / divisorDano), expected: f.expected / divisorDano } : f);
    return Object.fromEntries(DEFENSES.map((d) => [d.key, dividir(forecast({ modo: situation.modo, maxGrau: profile.maxGrau, target: situation.target, defense: d.key }))]));
  }, [situation, profile, divisorDano]);

  const defesaPrevista = forecasts ? (defense || melhorDefesa(forecasts, situation.target.defenses.bloqueio.possivel && !attack.modo.semBloqueio)) : 'esquiva';

  const applyResult = async (res) => {
    const drenar = Number(res.drenar || 0);
    const what = [res.dano ? `−${res.dano} VIT` : null, drenar ? `−${drenar} CK` : null].filter(Boolean).join(' ') || 'sem dano';
    let fresh = null;
    let update = null;
    let chakraBefore = 0;
    // Outro dano pode entrar no mesmo instante: se a vida mudou entre ler e gravar, relê e tenta de novo.
    for (let tentativa = 0; ; tentativa += 1) {
      const { data, error: lerErro } = await supabase.from('characters').select('*').eq('id', res.targetCharacterId).single();
      if (lerErro || !data) { alert('Não consegui ler a ficha do alvo; o dano não entrou. ' + (lerErro?.message || '')); return null; }
      fresh = data;
      update = damageUpdate(fresh, res.dano, { critico: res.critico, naoLetal: res.naoLetal, sangramentos: res.sangramentos });
      const patch = { hp_current: update.patch.hp_current };
      if (update.absorbed) patch.attributes = update.patch.attributes; // só a armadura mexe na ficha
      if (update.patch.active_modes.length !== (Array.isArray(fresh.active_modes) ? fresh.active_modes.length : 0)) patch.active_modes = update.patch.active_modes;
      // Kikai Ninpou / Kikaichuu: drena chakra do alvo (pode ficar abaixo de zero, pág. 144).
      chakraBefore = Number(fresh.chakra_current ?? 0);
      if (drenar) patch.chakra_current = chakraBefore - drenar;
      const { error, conflito } = await trackedUpdate(fresh.id, patch, `${fresh.name}: ${what}`, { seVidaFor: fresh.hp_current });
      if (error) { alert('Erro ao aplicar o dano: ' + error.message); return null; }
      if (!conflito) break;
      if (tentativa >= 7) { alert(`O dano em ${fresh.name} não entrou (muita coisa ao mesmo tempo). Aplique de novo.`); return null; }
      await new Promise((r) => setTimeout(r, 40 + Math.random() * 120));
    }
    const state = vitalityState(update.hpAfter);
    const parts = [];
    if (res.dano) parts.push(`${res.critico ? 'CRÍTICO ' : ''}−${res.dano}`);
    if (drenar) parts.push(`−${drenar} CK`);
    const lost = Math.max(0, update.hpBefore - update.hpAfter);
    const intensity = bloodIntensity(lost, fresh.hp_max, { critico: res.critico, caiu: update.hpBefore > 0 && update.hpAfter <= 0 });
    const blood = intensity > 0 ? { intensity, critico: Boolean(res.critico), fromTokenId: res.attackerTokenId || null } : null;
    if (parts.length) broadcastFx({ tokenId: res.targetTokenId, text: parts.join(' '), color: res.critico ? 0xfacc15 : res.dano ? 0xff4444 : 0xa78bfa, blood });
    const msg = [];
    if (res.dano) msg.push(`${res.dano} de dano${update.absorbed ? ` (${update.absorbed} na armadura)` : ''}. Vitalidade ${update.hpBefore} → ${update.hpAfter}${state ? ` · ${state}` : ''}${res.critico && !res.naoLetal ? ` · sangrando${res.sangramentos > 1 ? ` ×${res.sangramentos}` : ''}` : ''}`);
    if (drenar) msg.push(`${drenar} de chakra drenado. Chakra ${chakraBefore} → ${chakraBefore - drenar}${chakraBefore - drenar < 0 ? ' (abaixo de zero: risco de morte, pág. 144)' : ''}`);
    await postChat(`${res.attackerName} → ${res.targetName}: ${msg.join(' · ') || 'sem dano'}.`);
    // Kuchiyose (pág. 225): com a Vitalidade em zero, a invocação volta para casa por instinto.
    if (fresh.attributes?.criatura && update.hpAfter <= 0 && res.targetTokenId) {
      await postChat(`💨 ${fresh.name} ficou sem Vitalidade e voltou para casa (não pode ser invocada de novo nesta cena).`);
      await desinvocar([res.targetTokenId]);
    }
    return update;
  };

  const doAttack = async () => {
    if (!attack || !target || !profile || !targetProfile || busy) return;
    setBusy(true);
    try {
      await resolverAtaque();
    } catch (e) {
      console.error('Erro no ataque:', e);
      alert('O ataque deu erro: ' + (e?.message || e));
      setStep('menu');
    } finally {
      setBusy(false); // nunca deixa o menu travado
    }
  };

  const resolverAtaque = async () => {

    // Golpear e Lançar Projétil são ações Padrão (págs. 263–264).
    // Investida e Golpe de Misericórdia são ações Completas (Padrão + Movimento).
    const completa = (opcoes.investida && attack.modo.tipo === 'cc') || (opcoes.misericordia && alvoIndefeso);
    const guardada = estaGuardada(attack);
    if (guardada && motivoSemArma(attack)) { alert(`${attack.nome}: ${motivoSemArma(attack)}.`); return; }
    const estado = guardada ? registerAction('parcial', actionState, strict) : actionState;
    let nextActions = registerAction('padrao', estado, strict);
    if (nextActions && completa && freeSlots(nextActions).includes('movimento')) {
      // Investida: a corrida até o alvo usa o Movimento (se ainda não andou).
      nextActions = { ...nextActions, log: [...nextActions.log, { type: 'movimento', slots: ['movimento'], blocks: 0 }] };
    } else if (nextActions && opcoes.misericordia && alvoIndefeso && strict && !freeSlots(estado).includes('movimento')) {
      alert('Golpe de misericórdia é uma ação Completa: precisa da Padrão e do Movimento livres.');
      setBusy(false);
      return;
    }
    if (!nextActions) {
      alert('Sem ação Padrão disponível nesta rodada.');
      setBusy(false);
      return;
    }
    await salvarAcoes(currentCombatant, nextActions);
    if (guardada) {
      await sacar(actor.id, attack.uid);
      await postChat(`${actor.name} sacou ${attack.nome} (ação Parcial).`);
    }
    await aplicarPosturas();
    // Clone ilusório (Bunshin, pág. 123): é só imagem — some ao ser tocado, sem teste.
    const cloneAlvo = cloneDoToken(target.token);
    if (cloneAlvo?.tipo === 'ilusorio') {
      await playAnim({ from: actorTokenId, to: [target.token.id], ...fxFor({ tipo: attack.modo.tipo, arma: attack.arma }), hit: [true] });
      await postChat(`${actor.name} atacou ${target.character.name}… era um clone ilusório! Sumiu na fumaça.`);
      await desinvocar([target.token.id]);
      setResult({ hit: true, dano: 0, grau: 0, reason: 'Era um clone ilusório (Bunshin): sumiu ao ser tocado.', attackerName: actor.name, targetName: `${target.character.name} (clone)`, weapon: attack.nome, applied: true, attackDice: [0, 0] });
      setStep('result');
      setBusy(false);
      return;
    }
    // Kyoudo Kyouka: o chakra concentrado é liberado no golpe, acertando ou não (pág. 80).
    if (attack.modo.consomeModo) {
      const { data: eu } = await supabase.from('characters').select('active_modes').eq('id', actor.id).single();
      const restantes = (eu?.active_modes || []).filter((m) => !m[attack.modo.consomeModo]);
      await trackedUpdate(actor.id, { active_modes: restantes }, `${actor.name}: ${attack.nome}`);
    }

    setStep('waiting');
    const kawarimiOk = !cloneAlvo && !opcoes.misericordia && await podeUsarKawarimi(target.character);
    const usedDefense = await askDefense({
      targetCharacter: target.character,
      attackerName: actor.name,
      attackName: attack.nome,
      chosen: defesaPrevista,
      options: [
        ...DEFENSES.map((d) => ({ key: d.key, label: d.label, possivel: d.key !== 'bloqueio' || (targetProfile.defenses.bloqueio.possivel && !attack.modo.semBloqueio), hit: forecasts[d.key].hit })),
        { key: 'kawarimi', label: 'Kawarimi', possivel: kawarimiOk, hit: 0 },
      ],
    });

    // Kawarimi no Jutsu (pág. 125): ninguém rola; o golpe acerta um tronco.
    let res;
    if (usedDefense === 'kawarimi' && await gastarKawarimi(target.character)) {
      broadcastFx({ tokenId: target.token.id, visual: { tipo: 'fumaca', variante: 'tronco' } }); // puff + tronco no lugar
      res = { attackDice: [0, 0], attackTotal: 0, defenseRolls: [], defenseTotal: null, hit: false, critico: false, falhaCritica: false, grau: 0, dano: 0, reason: `Kawarimi! ${target.character.name} trocou de lugar com um tronco. Agora pode andar: arraste o boneco antes do próximo turno.`, kawarimi: true };
    } else {
      res = resolveAttack({ modo: situation.modo, maxGrau: profile.maxGrau, target: targetProfile, defense: usedDefense === 'kawarimi' ? 'esquiva' : usedDefense });
      // Comandar Parceiro (pág. 269): dano dividido pelas ações Padrão usadas na rodada.
      if (divisorDano > 1 && res.dano) res = { ...res, dano: Math.floor(res.dano / divisorDano), reason: `${res.reason} (dano ÷ ${divisorDano}: parceiro na rodada)` };
    }
    // A finta valia só para este ataque: acertando ou não, acaba aqui.
    if (!cloneAlvo && fintaVale(target.character.active_modes, actor.id, attack.modo)) {
      const { data: alvoAgora } = await supabase.from('characters').select('active_modes').eq('id', target.character.id).single();
      const modos = Array.isArray(alvoAgora?.active_modes) ? alvoAgora.active_modes : [];
      const resto = modos.filter((m) => !(m.condicao === 'fintado' && m.por === actor.id));
      if (resto.length !== modos.length) await supabase.from('characters').update({ active_modes: resto }).eq('id', target.character.id);
    }
    const explosao = explode(attack) ? { base: attack.modo.danoBase, dif: 7 + Number(actor.attributes?.attributes?.inteligencia || 0) } : null;
    const pegos = explosao ? naExplosao(target.token.id) : []; // antes do dano: o alvo pode sumir do mapa
    const anim = { from: actorTokenId, to: [target.token.id], ...fxFor({ tipo: attack.modo.tipo, arma: attack.arma }) };
    // Ataque de NPC: nada aparece para os jogadores (nem animação, nem dados) até o Mestre decidir.
    if (aprovar && !res.kawarimi && !cloneAlvo) {
      setPending((list) => [...list, {
        ...res, id: uid(), attackerName: actor.name, targetName: target.character.name, targetCharacterId: target.character.id,
        targetTokenId: target.token.id, attackerTokenId: actorTokenId, weapon: attack.nome, doMestre: true, secreto, anim,
        explosao, tambemPega: nomesNaExplosao(pegos),
        defesaUsada: usedDefense, misericordia: Boolean(opcoes.misericordia && alvoIndefeso),
        rerolar: dadosParaRerolar({ modo: situation.modo, maxGrau: profile.maxGrau, target: targetProfile, defense: usedDefense === 'kawarimi' ? 'esquiva' : usedDefense, ajustes: { divisor: divisorDano } }),
      }]);
      resetFlow();
      return;
    }
    const playing = playAnim({ ...anim, hit: [res.hit] });
    const label = `Ataque: ${attack.nome} → ${target.character.name}`;
    if (!res.kawarimi) {
      const row = buildRollRow({ roomId, playerId, playerName, label, sides: 8, dice: res.attackDice, modifier: situation.modo.precisao, isSecret: secreto });
      onTriggerRoll?.({ label, formula: row.formula, sides: 8, rolls: res.attackDice, finalResult: row.total, playerName: row.player_name });
      await supabase.from('room_rolls').insert(row);
    }
    const last = res.defenseRolls[res.defenseRolls.length - 1];
    if (last) {
      const defLabel = `Defesa (${usedDefense === 'bloqueio' ? 'Bloquear' : 'Antecipar'}): ${target.character.name}`;
      await supabase.from('room_rolls').insert(buildRollRow({ roomId, playerId, playerName: target.character.name, label: defLabel, sides: 8, dice: last.dice, modifier: usedDefense === 'bloqueio' ? targetProfile.defenses.bloqueio.precisao : targetProfile.defenses.antecipar.precisao }));
    }

    await playing;
    const full = {
      ...res,
      id: uid(),
      attackerName: actor.name,
      targetName: target.character.name,
      targetCharacterId: target.character.id,
      targetTokenId: target.token.id,
      attackerTokenId: actorTokenId,
      weapon: attack.nome,
      danoBase: attack.modo.danoBase,
    };

    if (cloneAlvo && res.hit && res.dano > 0) {
      // Clone sólido (pág. 77): 1 de Vitalidade — qualquer dano desfaz.
      await postChat(`${actor.name} acertou ${target.character.name} com ${attack.nome}… era um clone! Desfez-se em fumaça.`);
      await desinvocar([target.token.id]);
      setResult({ ...full, applied: true, reason: `${res.reason} Era um clone: desfez-se.` });
    } else if (!res.hit) {
      broadcastFx({ tokenId: target.token.id, text: res.kawarimi ? 'Kawarimi!' : res.falhaCritica ? 'Falha crítica!' : usedDefense === 'esquiva' ? 'Esquivou!' : usedDefense === 'bloqueio' ? 'Bloqueou!' : 'Antecipou!', color: 0xd4d4d8 });
      await postChat(`${actor.name} atacou ${target.character.name} com ${attack.nome}: ${secreto ? (res.kawarimi ? res.reason : 'errou.') : res.reason}`);
      setResult({ ...full, applied: true });
    } else {
      // Dano de jogador entra direto (o Mestre desfaz em ↩ se precisar).
      await postChat(`${actor.name} atacou ${target.character.name} com ${attack.nome}: ${secreto ? 'acertou' : `${res.reason} Grau ${res.grau}`}.`);
      const update = await applyResult(full);
      if (opcoes.misericordia && alvoIndefeso) await testeMisericordia(target.character);
      setResult({ ...full, applied: Boolean(update), hpAfter: update?.hpAfter });
    }
    if (explosao) await explodirEmVolta({ ...explosao, pegos, grau: res.grauRolado, attackerName: actor.name, attackerTokenId: actorTokenId });
    setStep('result');
    setBusy(false);
  };

  /** Kawarimi gasta a ação de Movimento de quem defende: sem ela (ou sem chakra, fintado, preso…), nem aparece. */
  async function podeUsarKawarimi(defensor) {
    if (!podeKawarimi(defensor).ok) return false;
    if (!strict) return true;
    const { data: linha } = await supabase.from('room_combat').select('actions').eq('room_id', roomId).eq('character_id', defensor.id).maybeSingle();
    return !linha || Boolean(registerAction('movimento', actionsForRound(linha.actions, combatState.round), true));
  }

  /** Kawarimi: 1 de chakra e a ação de Movimento do defensor nesta rodada; marca o uso na cena. */
  async function gastarKawarimi(defensor) {
    const { data: fresh } = await supabase.from('characters').select('chakra_current, active_modes, name').eq('id', defensor.id).single();
    if (!fresh || Number(fresh.chakra_current ?? 0) < 1) return false;
    const { data: linha } = await supabase.from('room_combat').select('id, actions').eq('room_id', roomId).eq('character_id', defensor.id).maybeSingle();
    if (linha && strict) {
      const next = registerAction('movimento', actionsForRound(linha.actions, combatState.round), true);
      if (!next) {
        await postChat(`${fresh.name} não tem ação de Movimento sobrando para o Kawarimi.`);
        return false;
      }
      await supabase.from('room_combat').update({ actions: juntarAcoes(linha.actions, combatState.round, null, next) }).eq('id', linha.id);
    }
    const modes = Array.isArray(fresh.active_modes) ? fresh.active_modes : [];
    await trackedUpdate(defensor.id, {
      chakra_current: Number(fresh.chakra_current) - 1,
      active_modes: [...modes, { id: uid(), name: 'Kawarimi usado (cena)', turns: null, drain: { chakra: 0, hp: 0 }, kawarimi: true, mover: { turno: combatState.turn, rodada: combatState.round } }],
    }, `${fresh.name}: Kawarimi`);
    return true;
  }

  /** Depois de atacar: posturas que ficam até o próximo turno de quem atacou. */
  async function aplicarPosturas() {
    const cc = attack?.modo.tipo === 'cc';
    const novas = [];
    if (opcoes.defensiva && cc) novas.push(aptIds.includes('combate_defensivo') ? 'defensiva_apt' : 'defensiva');
    if (opcoes.investida && cc) novas.push('investida');
    if (!novas.length) return;
    const { data: fresh } = await supabase.from('characters').select('active_modes').eq('id', actor.id).single();
    const modes = (Array.isArray(fresh?.active_modes) ? fresh.active_modes : []).filter((m) => !novas.includes(m.condicao));
    await trackedUpdate(actor.id, { active_modes: [...modes, ...novas.map((id) => novaCondicao(id, 1, uid))] }, `${actor.name}: ${novas.join(', ')}`);
  }

  /** Golpe de misericórdia (pág. 263): a vítima testa Vigor (dif 10) ou morre/desmaia. Capangas não testam. */
  async function testeMisericordia(alvo) {
    const capanga = alvo.attributes?.npc?.type === 'capanga';
    if (capanga) {
      await postChat(`Golpe de misericórdia: ${alvo.name} (capanga) não tem direito ao teste — morre ou desmaia, à escolha de ${actor.name}.`);
      return;
    }
    const vigor = Number(alvo.attributes?.attributes?.vigor || 0);
    const { dados, soma, ok } = testar(vigor, 10);
    await postChat(`Golpe de misericórdia: ${alvo.name} testa Vigor ${dados.join('+')} + ${vigor} = ${soma + vigor} contra 10 → ${ok ? 'resistiu' : `falhou: morre ou desmaia, à escolha de ${actor.name}`}.`);
  }

  /** Mover: centraliza no boneco e mostra até onde ele chega; dois toques no destino (ou arrastar) e ele vai. */
  const mover = () => {
    const engine = engineRef.current;
    const t = engine?.tokens?.[actorTokenId];
    if (!t) { setAviso(`${actor.name} não está no mapa.`); return; }
    engine.centerOn(t.container.x, t.container.y);
    if (engine.planejarMovimento(actorTokenId)) { setAviso(''); setStep('movendo'); }
  };
  // Andou (a ação entrou no registro): volta para o menu.
  useEffect(() => { setStep((atual) => (atual === 'movendo' ? 'menu' : atual)); }, [currentCombatant?.actions]);

  const encerrarTurno = async () => {
    if (canStandard && !window.confirm('Você ainda pode atacar neste turno. Encerrar mesmo assim?')) return;
    setBusy(true);
    await passarTurno(roomId, currentCombatant.id);
    setBusy(false);
  };

  const resetFlow = () => {
    setOpcoes({});
    engineRef.current?.cancelTargeting();
    setStep('menu');
    setAttack(null);
    setTarget(null);
    setResult(null);
  };

  // O resultado some sozinho (tocar nele também fecha).
  useEffect(() => {
    if (step !== 'result') return undefined;
    const t = setTimeout(() => resetFlow(), 4500);
    return () => clearTimeout(t);
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- Mestre: confirmar ataques dos jogadores ----------
  const resolvePending = async (item, dano) => {
    if (resolvidos.tem(item.id)) return; // clique duplo
    resolvidos.marcar(item.id);
    setPending((list) => list.filter((p) => p.id !== item.id));
    channelRef.current?.send({ type: 'broadcast', event: 'pending_done', payload: { id: item.id } });
    if (item.anim) { await revelarNpc(item, dano); return; }
    if (dano === null) {
      await postChat(item.doMestre
        ? `${item.attackerName} atacou ${item.targetName} com ${item.weapon}: errou.`
        : `O Mestre anulou o dano de ${item.attackerName} em ${item.targetName}.`);
      return;
    }
    if (item.doMestre) await postChat(`${item.attackerName} atacou ${item.targetName} com ${item.weapon}: ${item.secreto ? 'acertou' : `${item.reason} Grau ${item.grau}`}.`);
    await applyResult({ ...item, dano });
  };

  /** O Mestre rola de novo o ataque do NPC: só ele vê; os jogadores só recebem o resultado final. */
  const rerolarPendente = (item) => {
    const novo = rerolarAtaque(item);
    setPending((list) => list.map((p) => (p.id === item.id ? novo : p)));
  };

  /** O Mestre decidiu: agora sim a mesa vê a animação, a rolagem e o resultado (sem sinal de rerrolagem). */
  const revelarNpc = async (item, dano) => {
    const acertou = Boolean(item.hit && dano !== null);
    await playAnim({ ...item.anim, hit: [acertou] });
    if (dano !== null) { // anulado: os dados não combinariam com o "errou"
      const { modo } = item.rerolar;
      await supabase.from('room_rolls').insert(buildRollRow({ roomId, playerId, playerName, label: `Ataque: ${item.weapon} → ${item.targetName}`, sides: 8, dice: item.attackDice, modifier: modo.precisao, isSecret: item.secreto }));
      const ultima = item.defenseRolls?.[item.defenseRolls.length - 1];
      if (ultima && item.defesaUsada !== 'esquiva') {
        const def = item.rerolar.target.defenses[item.defesaUsada === 'bloqueio' ? 'bloqueio' : 'antecipar'];
        await supabase.from('room_rolls').insert(buildRollRow({ roomId, playerId, playerName: item.targetName, label: `Defesa (${item.defesaUsada === 'bloqueio' ? 'Bloquear' : 'Antecipar'}): ${item.targetName}`, sides: 8, dice: ultima.dice, modifier: def.precisao }));
      }
    }
    const pegos = item.explosao && dano !== null ? naExplosao(item.targetTokenId) : [];
    const emVolta = () => explodirEmVolta({ ...item.explosao, pegos, grau: item.grauRolado, attackerName: item.attackerName, attackerTokenId: item.attackerTokenId });
    if (!acertou) {
      const texto = { esquiva: 'Esquivou!', bloqueio: 'Bloqueou!', antecipar: 'Antecipou!' }[item.defesaUsada] || 'Errou!';
      broadcastFx({ tokenId: item.targetTokenId, text: dano === null ? 'Errou!' : item.falhaCritica && !item.secreto ? 'Falha crítica!' : texto, color: 0xd4d4d8 });
      await postChat(`${item.attackerName} atacou ${item.targetName} com ${item.weapon}: ${item.secreto || dano === null ? 'errou.' : item.reason}`);
      if (pegos.length) await emVolta();
      return;
    }
    await postChat(`${item.attackerName} atacou ${item.targetName} com ${item.weapon}: ${item.secreto ? 'acertou' : `${item.reason} Grau ${item.grau}`}.`);
    await applyResult({ ...item, dano });
    if (item.misericordia) {
      const { data: alvo } = await supabase.from('characters').select('*').eq('id', item.targetCharacterId).single();
      if (alvo) await testeMisericordia(alvo);
    }
    if (pegos.length) await emVolta();
  };

  // ---------------------------------------------------------------
  // Tela
  // ---------------------------------------------------------------

  const gmPending = (defenseRequests.length > 0 || (isGM && pending.length > 0)) && (
    // Por cima de qualquer janela aberta (z-40): são pedidos que travam o combate se ninguém vir.
    <div className="pointer-events-auto absolute right-16 top-2 z-40 w-72 max-w-[calc(100%-5rem)] space-y-2 md:right-[5.25rem]">
      {defenseRequests.map((request) => (
        <DefenseRequestCard key={request.id} request={request} onAnswer={answerDefense} />
      ))}
      {isGM && pending.map((item) => <PendingCard key={`${item.id}-${item.vezes || 0}`} item={item} onResolve={resolvePending} onRerolar={rerolarPendente} />)}
    </div>
  );

  // Celular (design do Canva): a ordem de turnos fica logo acima deste cartão; avisa a altura em --vtt-menu.
  const cartaoRef = useRef(null);
  const cartaoVisivel = Boolean((canAct && profile) || (isGM && ehDeJogador && combatState.active && !controlando));
  useLayoutEffect(() => {
    const root = document.documentElement.style;
    const el = cartaoRef.current;
    if (!cartaoVisivel || !el) { root.setProperty('--vtt-menu', '0px'); return undefined; }
    const medir = () => root.setProperty('--vtt-menu', `${(cartaoRef.current?.offsetHeight || 0) + 8}px`);
    medir();
    const obs = new ResizeObserver(medir);
    obs.observe(el);
    return () => { obs.disconnect(); root.setProperty('--vtt-menu', '0px'); };
  }, [cartaoVisivel, canAct]);

  const vezDoJogador = isGM && ehDeJogador && combatState.active && !controlando && (
    <div className="pointer-events-none absolute inset-x-0 bottom-2 z-20 flex justify-center px-2 md:bottom-[calc(var(--vtt-baixo,0px)+0.5rem)] md:pl-[calc(var(--vtt-left,0px)+5rem)] md:pr-[calc(var(--vtt-right,0px)+0.5rem)]">
      <div ref={cartaoRef} className="pointer-events-auto flex items-center gap-3 rounded-xl border-2 border-zinc-700 bg-zinc-950/95 px-3 py-2 text-sm text-zinc-100 shadow-2xl">
        <span>Vez de <b>{actor.name}</b>. O jogador escolhe as ações.</span>
        <button type="button" onClick={() => setControlando(true)} title="Para jogador ausente ou com problema: você faz o turno por ele"
          className="shrink-0 rounded border border-amber-600 px-2 py-1 text-xs font-bold text-amber-200 hover:bg-amber-900/50">🎮 Controlar personagem</button>
      </div>
    </div>
  );

  if (!canAct || !profile) return (gmPending || vezDoJogador) ? <>{gmPending}{vezDoJogador}</> : null;

  const deslocBlocks = deslocamentoBlocos(actor);
  const jutsuCount = jutsuList(actor).length;
  const moveLeft = movementBudget(actionState, deslocBlocks).total;

  return (
    <>
      {gmPending}
      <div className="pointer-events-none absolute inset-x-0 bottom-2 z-20 flex justify-center px-2 md:bottom-[calc(var(--vtt-baixo,0px)+0.5rem)] md:pl-[calc(var(--vtt-left,0px)+5rem)] md:pr-[calc(var(--vtt-right,0px)+0.5rem)]">
        <div ref={cartaoRef} className="pointer-events-auto w-full max-w-xl rounded-xl border-2 border-zinc-700 bg-zinc-950/95 text-zinc-100 shadow-[0_10px_40px_rgba(0,0,0,0.7),inset_0_2px_0_rgba(236,106,15,0.5)]">
          {/* Cabeçalho */}
          <div className="flex items-center justify-between gap-2 border-b border-zinc-800 px-3 py-2">
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-amber-400">{livre ? 'Fora do combate · jutsu de' : agindoId ? `Turno de ${titularNome || ''} · agindo` : 'Turno de'}</p>
              <p className="titulo-shinobi truncate text-xl leading-tight text-zinc-50">{actor.name}</p>
              <BarrasPersonagem actor={actor} />
              <NasMaos actor={actor} />
            </div>
            <div className="flex items-center gap-1">
              {['padrao', 'movimento', 'parcial'].map((slot) => (
                <span key={slot} className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${free.includes(slot) ? 'bg-emerald-900/60 text-emerald-200' : 'bg-zinc-800 text-zinc-600 line-through'}`}>
                  {ACTION_TYPES[slot].label}
                </span>
              ))}
              {isGM && controlando && (
                <button type="button" onClick={() => setControlando(false)} title="Devolver o turno para o jogador"
                  className="ml-1 rounded border border-sky-700 px-1.5 py-0.5 text-[9px] font-bold text-sky-300">Devolver ao jogador</button>
              )}
              <button type="button" onClick={() => setMinimized(!minimized)} className="ml-1 px-1 text-zinc-400 hover:text-white" title={minimized ? 'Abrir' : 'Minimizar'}>{minimized ? '▲' : '▼'}</button>
              {livre && <button type="button" onClick={sairLivre} className="ml-1 px-1 text-zinc-400 hover:text-white" title="Fechar">✕</button>}
            </div>
          </div>

          {parceiros.length > 0 && (
            <div className="border-b border-zinc-800 px-3 py-1.5 text-[11px]">
              <div className="flex flex-wrap items-center gap-1">
                <span className="font-bold text-zinc-400">Agir como:</span>
                {[{ id: titularId, nome: titularNome || 'Invocador' }, ...parceiros.map((p) => ({ id: p.id, nome: p.nome, clone: p.clone, ilusorio: p.ilusorio }))].map((m) => {
                  const ativo = (agindoId || titularId) === m.id;
                  const fora = semPadraoDe(currentCombatant?.actions, combatState.round).includes(m.id);
                  return (
                    <span key={m.id} className={`flex items-center overflow-hidden rounded border ${ativo ? 'border-amber-500 bg-amber-900/40' : 'border-zinc-700'}`}>
                      <button type="button" disabled={busy || step !== 'menu' && !ativo} onClick={() => trocarAgindo(m.id)}
                        className={`px-2 py-0.5 font-bold ${ativo ? 'text-amber-100' : 'text-zinc-300 hover:bg-zinc-800'}`}>{m.id === titularId ? '🥷' : m.clone ? '👥' : '🐾'} {m.nome}</button>
                      {!m.ilusorio && <button type="button" onClick={() => alternarPadrao(m.id)}
                        title={fora ? 'Anunciou que NÃO vai usar a ação Padrão nesta rodada (não divide o dano). Clique para mudar.' : 'Vai usar a ação Padrão nesta rodada (conta na divisão do dano). Clique para anunciar que não vai.'}
                        className={`border-l border-zinc-700 px-1.5 py-0.5 ${fora ? 'opacity-30 grayscale' : ''}`}>⚔️</button>}
                    </span>
                  );
                })}
              </div>
              {parceiros.some((p) => p.clone) && (
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <button type="button" disabled={busy} onClick={trocarComClone}
                    title="Troca o original de lugar com um clone sorteado, sem ninguém ver. Não gasta ação."
                    className="rounded border border-purple-700 bg-purple-950/40 px-2 py-0.5 font-bold text-purple-200 hover:bg-purple-900/60 disabled:opacity-40">🔀 Trocar de lugar com um clone (segredo)</button>
                  {trocou && <span className="text-purple-300">{trocou}</span>}
                </div>
              )}
              <p className="mt-0.5 text-zinc-500">
                {parceiros.some((p) => p.ilusorio) && 'Bunshin (pág. 123): só imagem, anda mas não ataca nem usa técnicas; some ao ser tocado. '}
                Invocação age no seu turno, com ações próprias (pág. 269). ⚔️ = vai usar a ação Padrão nesta rodada (no Hijutsu: vai causar dano). {divisorDano > 1 ? `Dano de cada ataque ÷ ${divisorDano}.` : 'Só um com ⚔️: dano inteiro.'}
              </p>
            </div>
          )}
          {!minimized && <div className="max-h-[60dvh] overflow-y-auto p-3">
            {waiting.length > 0 && (
              <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-amber-700 bg-amber-950/40 p-2 text-xs">
                <span>🛡️ Esperando {waiting.map((w) => w.targetName).join(', ')} escolher a defesa…</span>
                {(isGM || demorou) && (
                  <button type="button" onClick={skipWaiting} title="Quem defende não respondeu? Usa a melhor defesa dele"
                    className="shrink-0 rounded border border-amber-600 px-2 py-1 font-bold text-amber-200 hover:bg-amber-900/50">Usar a melhor</button>
                )}
              </div>
            )}
            {step === 'menu' && condicoes.length > 0 && (
              <div className="mb-2 space-y-1.5 rounded-lg border border-red-800/70 bg-red-950/40 p-2 text-[11px] text-red-100">
                {/* Uma linha por efeito, com o botão que tira; a regra abre no nome. */}
                {condicoes.map((c) => (
                  <div key={c.id} className="flex items-start justify-between gap-2">
                    <details className="min-w-0 flex-1">
                      <summary className="cursor-pointer text-xs font-black">{c.icone} {c.nome}</summary>
                      <p className="text-red-100/90">{c.resumo}</p>
                      <p className="text-amber-200">➜ Como sair: {comoSair(c)}</p>
                    </details>
                    {c.acao && !agindoClone && (
                      <button type="button" disabled={busy} onClick={() => abrirManobra(c.acao, true)}
                        className="shrink-0 rounded bg-amber-500 px-2 py-1 text-[11px] font-black text-black hover:bg-amber-400 disabled:opacity-40">
                        {c.acao === 'levantar' ? '🧍 Levantar' : c.acao === 'soltar_se' ? '⛓️ Soltar-se' : '✋ Soltar'}
                      </button>
                    )}
                  </div>
                ))}
                {limites.semAcoes && <p>Sem ações neste turno (só reações, como Esquivar).</p>}
                {!limites.semAcoes && limites.semMovimento && <p>Perdeu a ação de Movimento (pode trocar a Padrão por Movimento).</p>}
                {limites.semAtaque && <p>Não pode atacar.</p>}
                {limites.deslocamento === 0 && <p>Não pode sair do lugar.</p>}
                {limites.deslocamento > 0 && limites.deslocamento < 1 && <p>Anda metade do deslocamento.</p>}
              </div>
            )}
            {step === 'menu' && aviso && <p role="status" className="mb-2 rounded border border-amber-700 bg-zinc-950 p-2 text-xs text-zinc-200">{aviso}</p>}
            {step === 'menu' && (
              <div className="grid grid-cols-2 gap-2">
                <BigButton icon="⚔️" label="Atacar" sub={agindoIlusorio ? 'Bunshin é só imagem' : limites.semAtaque && strict ? `${limites.motivo}: não ataca` : canStandard ? 'Toque no alvo' : 'Você já agiu'} disabled={!canStandard || agindoIlusorio} onClick={atacar} />
                <BigButton icon="👣" label="Mover" sub={strict ? (moveLeft ? `Até ${moveLeft} blocos` : 'Sem movimento') : `${deslocBlocks} blocos`} disabled={strict && !moveLeft} onClick={mover} />
                <BigButton icon="🛡️" label="Defender" sub="+3 na defesa até sua vez" disabled={agindoIlusorio || !canStandard} onClick={() => abrirManobra('defesa_total', true)} />
                <BigButton icon="🥷" label="Mais" sub="Derrubar, fintar, Bunshin…" disabled={agindoIlusorio} onClick={() => abrirManobra(null)} />
                {jutsuCount > 0 && !agindoClone && (
                  <div className="col-span-2"><BigButton icon="🌀" label="Jutsus" sub={`${jutsuCount} na ficha · ${actor.chakra_current ?? 0} de chakra`} onClick={() => setStep('jutsus')} /></div>
                )}
                {/* Celular (design do Canva): botão grande aqui. No PC ele fica na ordem de turnos, embaixo. */}
                {currentCombatant && !isGM && (
                  <button type="button" disabled={busy} onClick={encerrarTurno} title="Terminei: passar a vez para o próximo da fila"
                    className="col-span-2 rounded-xl bg-red-700 py-3 text-base font-black uppercase md:hidden tracking-wide text-white shadow-[0_3px_0_#7d1a14] hover:bg-red-600 disabled:opacity-50">
                    ⏭ Encerrar turno
                  </button>
                )}
              </div>
            )}

            {step === 'manobras' && (
              <ManobrasPanel
                actor={actor}
                profile={profile}
                engineRef={engineRef}
                actorTokenId={actorTokenId}
                actionState={actionState}
                strict={strict}
                currentCombatant={currentCombatant}
                onActionsSaved={salvarAcoes}
                postChat={postChat}
                broadcastFx={broadcastFx}
                semJutsus={agindoClone}
                pedido={manobraPedida}
                livre={livre}
                onFeito={(texto) => { resetFlow(); setAviso(texto); }}
                onBack={livre ? sairLivre : resetFlow}
              />
            )}

            {step === 'jutsus' && (
              <JutsuPanel
                inicial={jutsuPedido}
                roomId={roomId}
                playerId={playerId}
                playerName={playerName}
                actor={actor}
                profile={profile}
                engineRef={engineRef}
                actorTokenId={actorTokenId}
                actionState={actionState}
                strict={strict}
                isGM={isGM}
                autoDamage={!livre || isGM}
                currentCombatant={currentCombatant}
                onActionsSaved={salvarAcoes}
                divisorDano={divisorDano}
                secreto={secreto}
                segurarDano={aprovar ? (o) => setPending((list) => [...list, { ...o, doMestre: true, secreto }]) : null}
                onTriggerRoll={onTriggerRoll}
                applyResult={applyResult}
                postChat={postChat}
                broadcastFx={broadcastFx}
                sendPending={enviarPendente}
                isFlanked={isFlanked}
                askDefense={askDefense}
                podeUsarKawarimi={podeUsarKawarimi}
                gastarKawarimi={gastarKawarimi}
                quemDefende={quemDefende}
                playAnim={playAnim}
                onClose={async () => {
                  engineRef.current?.cancelTargeting();
                  // Recarrega a ficha (chakra gasto, modos ativos).
                  const { data } = await supabase.from('characters').select('*').eq('id', actor.id).single();
                  if (data) setActor(data);
                  if (livre) { sairLivre(); return; }
                  setStep('menu');
                }}
              />
            )}

            {step === 'movendo' && (
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm"><b className="text-amber-300">👣 Toque no destino e toque de novo para ir.</b> <span className="text-zinc-400">Também dá para arrastar o boneco.</span></p>
                <button type="button" onClick={() => { engineRef.current?.planner?.cancel(); setStep('menu'); }} className="shrink-0 rounded border border-zinc-700 px-2 py-1 text-xs text-zinc-300 hover:text-white">Cancelar</button>
              </div>
            )}

            {step === 'targeting' && (
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm"><b className="text-amber-300">⚔️ Toque no alvo no mapa.</b> <span className="text-zinc-400">Em amarelo, quem dá para acertar.</span></p>
                <button type="button" onClick={() => { engineRef.current?.cancelTargeting(); setStep('menu'); }} className="shrink-0 rounded border border-zinc-700 px-2 py-1 text-xs text-zinc-300 hover:text-white">Cancelar</button>
              </div>
            )}

            {step === 'forecast' && forecasts && (
              <Previsao
                tambemPega={explode(attack) ? nomesNaExplosao(target.pegos) : ''}
                attack={attack}
                situation={situation}
                target={target}
                armas={armasContra(target)}
                onArma={(option) => { setAttack(option); setDefense(null); setOpcoes({}); }}
                guardada={estaGuardada(attack)}
                forecasts={forecasts}
                defense={defesaPrevista}
                onDefense={setDefense}
                quemDefende={quemDefende(target?.character)}
                busy={busy}
                onConfirm={doAttack}
                onBack={atacar}
              >
                <OpcoesAtaque
                  opcoes={opcoes}
                  onChange={setOpcoes}
                  cc={attack.modo.tipo === 'cc'}
                  alvoIndefeso={alvoIndefeso}
                  movimentoLivre={freeSlots(actionState).includes('movimento')}
                  combateDefensivo={aptIds.includes('combate_defensivo')}
                />
              </Previsao>
            )}

            {step === 'waiting' && !waiting.length && <p className="text-center text-xs text-zinc-400">Rolando o ataque…</p>}

            {step === 'result' && result && (
              <button type="button" onClick={resetFlow} title="Fechar" className={`block w-full rounded-lg border p-3 text-left ${result.critico ? 'border-amber-600 bg-amber-950/40' : result.hit ? 'border-red-800 bg-red-950/30' : 'border-zinc-700 bg-zinc-900'}`}>
                <span className="block text-lg font-black">{result.hit ? <>{result.critico ? 'CRÍTICO! ' : 'Acertou! '}<b className="text-red-300">{result.dano} de dano</b></> : result.kawarimi ? 'Kawarimi!' : 'Errou!'}</span>
                <span className="block text-xs text-zinc-400">{result.reason}{result.hit && result.applied && result.hpAfter != null ? ` ${result.targetName} ficou com ${result.hpAfter} de Vida.` : ''}</span>
              </button>
            )}
          </div>}
        </div>
      </div>
    </>
  );
}

/** Teste de 2d8 + bônus contra uma dificuldade: 15 e 16 sempre passam, 2 e 3 sempre falham. */
function testar(bonus, dif) {
  const dados = rollDice(2, 8);
  const soma = dados[0] + dados[1];
  return { dados, soma, total: soma + bonus, ok: soma >= 15 || (soma > 3 && soma + bonus >= dif) };
}

/** Manobras que vão junto com o ataque (págs. 261–265). */
function OpcoesAtaque({ opcoes, onChange, cc, alvoIndefeso, movimentoLivre, combateDefensivo }) {
  const itens = [
    cc && { key: 'defensiva', label: 'Lutar na defensiva', dica: `${combateDefensivo ? '−2' : '−3'} no ataque, ${combateDefensivo ? '+3' : '+2'} de Esquiva até seu próximo turno` },
    cc && { key: 'investida', label: 'Investida', dica: 'Ação Completa: corre em linha reta (mín. 3 m) e ataca com +1; −1 na defesa até seu próximo turno', aviso: !movimentoLivre ? 'você já usou o Movimento: conta como a corrida' : '' },
    { key: 'furtivo', label: 'Ataque furtivo', dica: 'Venceu Furtividade contra o alvo: ele fica desprevenido (−3 na defesa, sem bônus de Esquiva)' },
    { key: 'cobertura', label: 'Alvo com cobertura parcial', dica: 'Atrás de árvore, pilastra ou criatura maior desde antes do ataque: +3 na defesa dele (cobertura total: projéteis e golpes não passam)' },
    alvoIndefeso && { key: 'misericordia', label: 'Golpe de misericórdia', dica: 'Ação Completa contra alvo indefeso: crítico automático; depois ele testa Vigor 10 ou morre/desmaia' },
  ].filter(Boolean);
  return (
    <div className="space-y-1 pt-1 text-[11px]">
      {itens.map((item) => (
        <label key={item.key} className="flex cursor-pointer items-start gap-2">
          <input type="checkbox" className="mt-0.5 accent-orange-500" checked={Boolean(opcoes[item.key])}
            onChange={(e) => onChange({ ...opcoes, [item.key]: e.target.checked, ...(item.key === 'defensiva' && e.target.checked ? { investida: false } : {}), ...(item.key === 'investida' && e.target.checked ? { defensiva: false } : {}) })} />
          <span><b className="text-zinc-100">{item.label}</b> <span className="text-zinc-400">— {item.dica}</span>{item.aviso && opcoes[item.key] ? <span className="text-amber-300"> ({item.aviso})</span> : null}</span>
        </label>
      ))}
    </div>
  );
}

/** Card para quem controla o alvo escolher a defesa: a melhor em botão grande; as outras, recolhidas. */
function DefenseRequestCard({ request, onAnswer }) {
  const opcoes = request.options.filter((o) => o.possivel);
  const comuns = opcoes.filter((o) => o.key !== 'kawarimi').sort((a, b) => a.hit - b.hit);
  const kawarimi = opcoes.find((o) => o.key === 'kawarimi');
  const info = (o) => DEFENSES.find((d) => d.key === o.key) || { verbo: o.label, icone: '🛡️' };
  const [melhor, ...outras] = comuns;
  const responder = (o) => () => onAnswer(request, o.key);
  return (
    <div className="space-y-1.5 rounded-xl border-2 border-amber-500 bg-zinc-950/95 p-3 text-zinc-100 shadow-2xl">
      <p className="text-sm"><b>{request.attackerName}</b> ataca <b>{request.targetName}</b> com {request.attackName}!</p>
      {melhor && (
        <button type="button" onClick={responder(melhor)} title={info(melhor).hint} className="w-full rounded-lg bg-red-700 px-3 py-2.5 text-left text-white hover:bg-red-600">
          <span className="block text-base font-black">{info(melhor).icone} {info(melhor).verbo}</span>
          <span className="block text-xs">{pct(1 - melhor.hit)} de escapar · sua melhor defesa</span>
        </button>
      )}
      {kawarimi && (
        <button type="button" onClick={responder(kawarimi)} title="Troca com um tronco: o ataque erra com certeza e você ainda anda. Uma vez por cena." className="w-full rounded-lg border border-zinc-600 bg-zinc-900 px-3 py-2 text-left hover:border-amber-500">
          <span className="block text-sm font-black">🪵 Kawarimi</span>
          <span className="block text-xs text-zinc-400">Escapa com certeza · 1 de chakra e o Movimento</span>
        </button>
      )}
      {outras.length > 0 && (
        <details>
          <summary className="cursor-pointer text-xs font-bold text-zinc-400">Outra defesa</summary>
          <div className="mt-1 grid grid-cols-2 gap-1">
            {outras.map((o) => (
              <button key={o.key} type="button" onClick={responder(o)} title={info(o).hint} className="rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-left hover:border-amber-500">
                <span className="block text-xs font-black">{info(o).icone} {info(o).verbo}</span>
                <span className="block text-[11px] text-zinc-400">{pct(1 - o.hit)} de escapar</span>
              </button>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

function BigButton({ icon, label, sub, disabled = false, onClick }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick}
      className="flex w-full items-center gap-3 rounded-lg border-2 border-zinc-700 bg-zinc-900 px-3 py-3 text-left transition hover:border-red-600 hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-35">
      <span className="text-2xl">{icon}</span>
      <span>
        <span className="block text-base font-black">{label}</span>
        <span className="block text-[11px] text-zinc-400">{sub}</span>
      </span>
    </button>
  );
}

/**
 * Previsão do ataque: a chance (já contando a melhor defesa do alvo), o dano e o botão.
 * Trocar arma, opções do golpe (children) e a conta completa ficam recolhidas.
 */
function Previsao({ tambemPega, attack, situation, target, armas, onArma, guardada, forecasts, defense, onDefense, quemDefende, busy, onConfirm, onBack, children }) {
  const f = forecasts[defense];
  const { modo, notes = [], target: alvo } = situation;
  const podeBloquear = alvo.defenses.bloqueio.possivel && !attack.modo.semBloqueio;
  const avisos = notes.filter((n) => n.startsWith('⚠️'));
  const dobra = 'rounded-lg border border-zinc-800 px-2 py-1.5';
  const titulo = 'cursor-pointer text-xs font-bold text-zinc-400';
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md border border-zinc-700 bg-zinc-950"><ArteArma arma={attack.arma} tamanho={42} /></span>
        <div className="min-w-0">
          <p className="truncate text-sm"><b>{attack.nome}</b> em <b>{target.character.name}</b></p>
          <p className="text-xl font-black leading-tight">{pct(f.hit)} <span className="text-sm font-bold text-zinc-300">de acertar · cerca de {danoMedio(f)} de dano</span></p>
          {guardada && <p className="text-[11px] text-amber-300">🎒 Guardada: saca (ação Parcial) e ataca.</p>}
          {tambemPega && <p className="text-xs font-bold text-amber-300">💥 A explosão também pega: {tambemPega}.</p>}
          {avisos.map((n) => <p key={n} className="text-[11px] text-amber-300">{n}</p>)}
        </div>
      </div>

      <div className="flex gap-2">
        <button type="button" onClick={onConfirm} disabled={busy} className="flex-1 rounded-lg bg-red-700 py-3 text-base font-black text-white hover:bg-red-600 disabled:opacity-50">{busy ? 'Rolando…' : '⚔️ Atacar!'}</button>
        <button type="button" onClick={onBack} className="rounded-lg border border-zinc-700 px-3 text-xs font-bold text-zinc-300 hover:text-white">Outro alvo</button>
      </div>

      {armas.length > 1 && (
        <details className={dobra}>
          <summary className={titulo}>Trocar arma</summary>
          <div className="mt-1 space-y-1">
            {armas.map(({ option, hit, dano, motivo }) => (
              <button key={option.key} type="button" disabled={Boolean(motivo)} onClick={() => onArma(option)}
                className={`flex w-full items-center gap-2 rounded border px-2 py-1 text-left text-xs disabled:opacity-40 ${option.key === attack.key ? 'border-red-600 bg-red-950/40' : 'border-zinc-700 bg-zinc-900 hover:border-red-600'}`}>
                <ArteArma arma={option.arma} tamanho={26} />
                <span className="min-w-0 flex-1 truncate"><b>{option.nome}</b> <span className="text-zinc-400">{option.modo.tipo === 'cc' ? 'de perto' : 'de longe'}</span></span>
                <span className="shrink-0 text-zinc-300">{motivo || `${pct(hit)} · ${dano} de dano`}</span>
              </button>
            ))}
          </div>
        </details>
      )}
      <details className={dobra} open={alvo.autoSucesso || undefined}>
        <summary className={titulo}>Opções do golpe</summary>
        {children}
      </details>
      <details className={dobra}>
        <summary className={titulo}>Ver conta</summary>
        <div className="mt-1 space-y-2 text-xs">
          <p>Ataque <b>2d8+{modo.precisao}</b> · dano base <b>{modo.danoBase}</b> × grau ({[1, 2, 3, 4].map((g) => f.damageOf(g)).join(' / ')})</p>
          <p>Crítico {pct(f.crit)} · falha crítica {pct(f.fumble)} · dano médio {f.expected.toFixed(1)}</p>
          {notes.filter((n) => !n.startsWith('⚠️')).map((n) => <p key={n}>{n}</p>)}
          <p className="text-zinc-400">{quemDefende ? `Quem escolhe a defesa é ${quemDefende}. A chance acima já conta a melhor.` : 'Você controla o alvo: escolha a defesa dele.'}</p>
          <div className="grid grid-cols-3 gap-1">
            {DEFENSES.map((d) => (
              <button key={d.key} type="button" disabled={(d.key === 'bloqueio' && !podeBloquear) || Boolean(quemDefende)} title={d.hint} onClick={() => onDefense(d.key)}
                className={`rounded border px-1 py-1 text-center ${defense === d.key ? 'border-amber-500 bg-amber-950/50 text-amber-100' : 'border-zinc-700 text-zinc-300'} ${d.key === 'bloqueio' && !podeBloquear ? 'opacity-30' : ''}`}>
                <b className="block">{d.label}</b>
                <span className="block text-[11px]">{d.key === 'bloqueio' && !podeBloquear ? 'sem arma' : `acerta ${pct(forecasts[d.key].hit)}`}</span>
              </button>
            ))}
          </div>
        </div>
      </details>
    </div>
  );
}

/** Card que só o Mestre vê: aplicar, rolar de novo, mudar o valor ou anular. */
function PendingCard({ item, onResolve, onRerolar }) {
  const [value, setValue] = useState(item.dano);
  const [mudando, setMudando] = useState(false);
  const errou = item.anim && !item.hit;
  const menor = 'rounded border border-zinc-700 px-2 py-1.5 text-zinc-300 hover:text-white';
  return (
    <div className="space-y-2 rounded-lg border-2 border-amber-600 bg-zinc-950/95 p-3 text-xs text-zinc-100 shadow-2xl">
      <p className="text-sm"><b>{item.attackerName}</b> {errou ? 'errou' : 'acertou'} <b>{item.targetName}</b>{errou ? '' : <>: <b className="text-red-300">{item.dano} de dano</b>{item.critico ? ' · CRÍTICO' : ''}</>}</p>
      {item.tambemPega && <p className="text-amber-300">💥 A explosão também pega: {item.tambemPega}.</p>}
      {mudando && !errou && (
        <label className="flex items-center gap-2 text-zinc-400">Novo dano
          <input type="number" min="0" autoFocus value={value} onChange={(e) => setValue(Math.max(0, Number(e.target.value)))}
            className="w-20 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-sm font-bold text-white" />
        </label>
      )}
      <div className="flex flex-wrap gap-1.5">
        <button type="button" style={{ color: '#fff' }} onClick={() => onResolve(item, errou ? 0 : value)} className="flex-1 rounded bg-emerald-700 py-1.5 font-bold text-white hover:bg-emerald-600">{errou ? 'Deixar assim' : `Aplicar ${value}`}</button>
        {item.rerolar && <button type="button" onClick={() => onRerolar(item)} title="Rola o ataque de novo. Os jogadores não ficam sabendo." className="flex-1 rounded border border-amber-600 py-1.5 font-bold text-amber-200 hover:bg-amber-900/50">🎲 Rerolar</button>}
        {!errou && <button type="button" onClick={() => setMudando(!mudando)} className={menor}>Mudar</button>}
        {!errou && <button type="button" onClick={() => onResolve(item, null)} className={menor}>Anular</button>}
      </div>
      <p className="text-[10px] text-zinc-500">Só você vê · {item.weapon} · dados {item.attackDice.join(' + ')}{item.hit ? ` · grau ${item.grau}` : ''}{item.vezes ? ` · rolado de novo ${item.vezes}×` : ''}</p>
    </div>
  );
}

/** Cartão do personagem no menu do turno: barras de Vida e Chakra (design do celular no Canva). */
function BarrasPersonagem({ actor }) {
  const barra = (rotulo, atual, max, cor) => {
    const m = Math.max(1, Number(max) || 1);
    const v = Math.max(0, Number(atual ?? 0));
    return (
      <span className="flex min-w-0 items-center gap-1">
        <span className="w-6 shrink-0 text-[9px] font-black text-zinc-400">{rotulo}</span>
        <span className="h-1.5 w-16 overflow-hidden rounded-full bg-zinc-800 sm:w-20">
          <span className={`block h-full ${cor}`} style={{ width: `${Math.min(1, v / m) * 100}%` }} />
        </span>
        <span className="text-[10px] font-bold tabular-nums text-zinc-300">{v}/{m}</span>
      </span>
    );
  };
  return (
    <span className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5">
      {barra('VIDA', actor.hp_current, actor.hp_max, 'bg-red-600')}
      {barra('CH', actor.chakra_current, actor.chakra_max, 'bg-sky-500')}
    </span>
  );
}

/** O que está nas mãos agora (desenho pequeno de cada arma empunhada). */
function NasMaos({ actor }) {
  const armas = armasDaFicha(actor);
  if (!armas.length) return null; // sem armas na ficha (capanga, criatura): nada a mostrar
  const naMao = armas.filter((x) => x.naMao);
  return (
    <span className="mt-0.5 flex items-center gap-1 text-[10px] text-zinc-400" title="Armas nas mãos (sacar ou guardar: Mais → Trocar arma, ação Parcial)">
      <span className="font-black">✋</span>
      {naMao.length
        ? naMao.map((x) => <span key={x.uid} className="flex items-center gap-0.5 font-bold text-zinc-200"><ArteArma arma={x.arma} tamanho={18} />{x.arma.nome}</span>)
        : <span>mãos vazias</span>}
    </span>
  );
}
