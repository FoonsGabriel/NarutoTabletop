import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../../services/supabase/client';
import { buildRollRow, rollDice } from '../../../services/Rolls';
import { ACTION_TYPES, slotsFor, useAction as registerAction } from '../services/Combat';
import { applySituation, combatProfile, dadosParaRerolar, extraHits, forecast, resolveAttack, cloneDoToken, fichaDoToken, perfilDeClone } from '../services/Attack';
import { jutsuDefenses, jutsuList, jutsuMode, jutsuParams } from '../services/Jutsus';
import { ELEMENTOS, acoesDoEfeito, confrontoElemental, elementoNoTexto } from '../data/Efeitos';
import { fxFor } from '../../../canvas/AttackFx';
import { uid } from '../../../services/Uid';
import { contratoDe, criaturasDe, criaturasPadrao, limitesInvocacao, NOME_UM } from '../services/Invocacao';
import { CREATURE_SPECIES } from '../services/Npc';
import { APARENCIAS_PADRAO } from '../data/Aparencias';
import { figureFor } from '../data/Aparencias';
import { pontosPerto, withActiveMap } from '../../../canvas/Spawn';
import { trackedUpdate } from '../../../services/Undo';
import { playSound } from '../../../services/Sfx';
import { findCondicao, novaCondicao, modosComVida } from '../data/Condicoes';
import { PODERES_CLAS } from '../data/Clas';
import { explicarMudanca } from '../services/ExplicaModo';
import { visualDoJutsu } from '../services/VisualJutsu';
import { ARMAS } from '../data/Armas';
import ArteArma from './ArteArma';
import { CATEGORIAS_JUTSU, categoriaJutsu, limparTexto, nomeSimples, ordemJutsu, resumoCurto } from '../services/JutsuTexto';

const DEFENSES = [
  { key: 'esquiva', label: 'Esquiva' },
  { key: 'bloqueio', label: 'Bloquear' },
  { key: 'antecipar', label: 'Antecipar' },
];
const pct = (v) => `${Math.round(v * 100)}%`;

// Efeitos pessoais que ficam ativos (viram um "modo" na ficha até o jogador desligar).
const FICA_ATIVO = new Set(['energizar', 'criar_arma', 'afiar', 'arma_eletrica', 'pele_de_pedra', 'imergir', 'areia_especial']);

/**
 * Jutsus no menu de turno (Livro Básico págs. 86–113).
 *   escolhe o jutsu → nível usado → mira (1 alvo, vários na área ou em cadeia) → previsão → rola.
 *   Efeitos sem dano automático (Barreira, Restringente…): gasta chakra e ação e mostra os valores.
 */
export default function JutsuPanel({
  inicial = null, // { key }: jutsu escolhido no "Usar" da ficha → já abre nele
  roomId, playerId, playerName, actor, profile, engineRef, actorTokenId, actionState, strict, isGM, autoDamage,
  currentCombatant, onActionsSaved, divisorDano = 1, secreto = false, segurarDano = null, onTriggerRoll, applyResult, postChat, broadcastFx, sendPending, isFlanked, askDefense, podeUsarKawarimi, gastarKawarimi, quemDefende, playAnim, onClose,
}) {
  const jutsus = useMemo(() => jutsuList(actor), [actor]);
  // Técnica de clã: o selo do clã aparece em cima de quem usou (todos veem).
  const carimbarCla = (j) => {
    const cla = PODERES_CLAS.find((p) => p.id === j?.poderId)?.requisitos?.cla;
    const nome = Array.isArray(cla) ? cla[0] : cla;
    if (nome && actorTokenId) broadcastFx({ tokenId: actorTokenId, selo: nome });
  };

  const [step, setStep] = useState('list'); // list | config | targeting | forecast | result
  const [aba, setAba] = useState('todos');
  const [busca, setBusca] = useState('');
  const [jutsu, setJutsu] = useState(null);
  const [nivel, setNivel] = useState(1);
  const [semChakra, setSemChakra] = useState(false);
  const [targets, setTargets] = useState([]); // [{ token, character, flanked, defense }]
  const [pickedIds, setPickedIds] = useState([]);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);

  // Meta-aptidões (pág. 69 e 74): gastam a ação de Movimento, só em técnica com custo ≥ 1,
  // uma por vez, nunca em técnica de ação completa nem em efeitos de dano corporal (Energizar).
  const aptIds = [...(actor.attributes?.aptidoes_gratuitas_list || []), ...(actor.attributes?.aptidoes_extra_list || [])].map((item) => item?.id);
  const [meta, setMeta] = useState('');
  const baseParams = jutsu ? jutsuParams(jutsu, nivel, { semChakra }) : null;
  // Combo de Elementos (pág. 90): Esp ou Int 12 + Técnica Acelerada; 2 efeitos de Ninpou de
  // elementos diferentes (sem exclusivos), ação padrão, com dano, níveis com diferença ≤ 1.
  // Sozinho é ação completa; paga o custo dos dois; parâmetros só do principal.
  const [combo, setCombo] = useState('');
  const [invocadas, setInvocadas] = useState([]); // ids das criaturas escolhidas no Kuchiyose
  const atrAtor = actor.attributes?.attributes || {};
  const exclusivo = (j) => (ELEMENTOS[j.poderId]?.exclusivos || []).includes(j.efeito.id);
  const comboBase = (j) => Boolean(j && ELEMENTOS[j.poderId] && !ELEMENTOS[j.poderId].interno && !j.efeito.tecnica && j.efeito.ataque
    && (j.efeito.acao || 'padrao') === 'padrao' && !j.efeito.acaoUso && j.efeito.dano && !exclusivo(j));
  const podeCombo = Boolean(jutsu) && aptIds.includes('tecnica_acelerada')
    && Math.max(Number(atrAtor.espirito || 0), Number(atrAtor.inteligencia || 0)) >= 12 && comboBase(jutsu);
  const comboOpcoes = podeCombo ? jutsus.filter((j) => comboBase(j) && j.poderId !== jutsu.poderId
    && (j.poderId !== 'ninpou' || jutsu.poderId !== 'ninpou') && Math.abs(j.efeito.nivel - jutsu.efeito.nivel) <= 1) : [];
  const comboJutsu = comboOpcoes.find((j) => j.key === combo) || null;
  const custoCombo = comboJutsu ? jutsuParams(comboJutsu, comboJutsu.efeito.nivel).custo : 0;
  const metaPermitida = !comboJutsu && Boolean(baseParams && jutsu) && baseParams.custo >= 1 && jutsu.efeito.id !== 'energizar'
    && !jutsu.semMeta && !acoesDoEfeito(jutsu.efeito).includes('completa');
  const metaOpcoes = metaPermitida ? [
    ...(aptIds.includes('potencializar') ? [
      jutsu.efeito.area && baseParams.tamanhoM ? ['pot_area', `Potencializar: dobrar a área (${baseParams.tamanhoM} → ${baseParams.tamanhoM * 2} m)`] : null,
      baseParams.teste === 'cd' && baseParams.alcanceM ? ['pot_alcance', `Potencializar: dobrar o alcance (${baseParams.alcanceM} → ${baseParams.alcanceM * 2} m)`] : null,
      baseParams.dano != null ? ['pot_dano', `Potencializar: +1 de dano base (${baseParams.dano} → ${baseParams.dano + 1})`] : null,
    ] : []),
    aptIds.includes('tecnica_poderosa') && baseParams.dano != null && jutsu.efeito.ataque ? ['poderosa', 'Técnica Poderosa: +0,5 no grau de dano'] : null,
  ].filter(Boolean) : [];
  const metaValida = metaOpcoes.some(([key]) => key === meta) ? meta : '';
  const comParams = baseParams && comboJutsu ? { ...baseParams, custo: baseParams.custo + custoCombo } : baseParams;
  const params = comParams && metaValida.startsWith('pot_') ? {
    ...comParams,
    ...(metaValida === 'pot_area' ? { tamanhoM: baseParams.tamanhoM * 2 } : {}),
    ...(metaValida === 'pot_alcance' ? { alcanceM: baseParams.alcanceM * 2 } : {}),
    ...(metaValida === 'pot_dano' ? { dano: baseParams.dano + 1 } : {}),
  } : comParams;
  // Ações do jutsu: as do efeito + Movimento se usar meta-aptidão.
  // Capacidade Nv 2 (Tensai, pág. 243; Espírito 12): a meta-aptidão gasta só uma ação Parcial
  // (não vale em técnica de ação completa).
  const aptsAtor = [...(actor.attributes?.aptidoes_gratuitas_list || []), ...(actor.attributes?.aptidoes_extra_list || [])].map((a) => a?.id);
  const capacidade2 = aptsAtor.filter((id) => id === 'capacidade').length >= 2 && Number(actor.attributes?.attributes?.espirito || 0) >= 12;
  const acoesUsadas = (efeito) => {
    if (comboJutsu && efeito === jutsu?.efeito) return ['completa'];
    const base = acoesDoEfeito(efeito);
    if (!(metaValida && efeito === jutsu?.efeito)) return base;
    return [...base, capacidade2 && !base.includes('completa') ? 'parcial' : 'movimento'];
  };
  const chakra = Number(actor.chakra_current ?? 0);

  // Kuchiyose (pág. 224): 1 criatura de NC até 2 × nível, ou 2 de NC até 2 × nível − 2.
  const ehKuchiyose = Boolean(jutsu?.efeito?.kuchiyose);
  const criaturas = ehKuchiyose ? criaturasDe(Object.values(engineRef.current?.characters || {}), actor.id) : [];
  const limiteInv = limitesInvocacao(nivel);
  const invocacaoValida = (ids) => {
    const escolhidas = criaturas.filter((c) => ids.includes(c.id));
    if (escolhidas.length === 1) return Number(escolhidas[0].attributes.criatura.nc) <= limiteInv.uma;
    if (escolhidas.length === 2) return escolhidas.every((c) => Number(c.attributes.criatura.nc) <= limiteInv.duas);
    return escolhidas.length === 0;
  };
  const alternarInvocada = (id) => setInvocadas((atual) => (atual.includes(id) ? atual.filter((x) => x !== id) : [...atual, id].slice(-2)));
  // Jutsus que não são ataque: animação no mapa (services/VisualJutsu.js + canvas/EfeitosVisuais.js).
  const visual = visualDoJutsu(jutsu);
  const ultimoModoRef = useRef(null);
  const [clonesQtd, setClonesQtd] = useState(1);
  // Criar Arma (pág. 95): armas simples/marciais leves, longas, medianas ou de arremesso (pesadas no Nv 6).
  const armasCriaveis = useMemo(() => ARMAS.filter((a) => ['leve', 'longa', 'mediana', 'arremesso', ...(Number(nivel) >= 6 ? ['pesada'] : [])].includes(a.grupo)), [nivel]);
  const [armaCriada, setArmaCriada] = useState('');

  /** Toca a animação do jutsu para todos e faz o que ele cria (arma, clones). */
  const tocarVisual = async (alvoId) => {
    if (!visual) return '';
    if (visual.tipo === 'clones') return criarClones();
    broadcastFx({ tokenId: actorTokenId, visual: { ...visual, alvoId: alvoId || actorTokenId } });
    if (jutsu.efeito.id === 'criar_arma') return adicionarArmaCriada();
    return '';
  };

  /** Coloca a arma criada na ficha e na mão (sólida fica; as outras somem quando o modo desliga). */
  const adicionarArmaCriada = async () => {
    const arma = ARMAS.find((a) => a.id === armaCriada) || armasCriaveis[0];
    if (!arma) return '';
    const solida = /doton|jiton|satetsu|hyouton|shouton|mokuton|areia|suna|ferro|gelo|cristal|madeira/i.test(jutsu.poderNome || '');
    const { data: f } = await supabase.from('characters').select('attributes').eq('id', actor.id).single();
    const attrs = f?.attributes || actor.attributes || {};
    const eq = attrs.equipment || { weapons: [], armor: 'nenhuma' };
    const novaUid = uid();
    const item = { uid: novaUid, id: arma.id, quantidade: 1, duasMaos: false, criada: { poder: jutsu.poderNome, modoId: ultimoModoRef.current, solida } };
    const maos = Array.isArray(eq.nasMaos) ? eq.nasMaos : [];
    const nasMaos = maos.length < 2 ? [...maos, novaUid] : maos;
    await trackedUpdate(actor.id, { attributes: { ...attrs, equipment: { ...eq, weapons: [...(eq.weapons || []), item], nasMaos } } }, `${actor.name}: criou ${arma.nome}`);
    return `criou ${arma.nome} de ${jutsu.poderNome}${solida ? ' (sólida: fica)' : ' (some ao desligar o modo)'}${nasMaos.includes(novaUid) ? ', já na mão' : ''}`;
  };

  /** Clones: tokens com a mesma aparência ao lado (só no mapa; o Mestre apaga quando somem). */
  const criarClones = async () => {
    const engine = engineRef.current;
    const me = engine?.tokens[actorTokenId];
    if (!me) return '';
    const qtd = Math.max(1, Math.min(10, Number(clonesQtd) || 1));
    const spots = pontosPerto(me.container.x, me.container.y, qtd);
    const tokens = spots.slice(0, qtd).map((p) => ({
      room_id: roomId || actor.room_id, character_id: null, name: actor.name, image_url: me.data.image_url || null,
      x: p.x, y: p.y, width: 1, height: 1, rotation: 0, layer: 'token', is_hidden: false, is_clone: true,
      sprite: { ...(me.data.sprite || {}), clone: { dono: actor.id, tipo: 'solido' } },
    }));
    broadcastFx({ tokenId: actorTokenId, visual: { tipo: 'fumaca', pontos: tokens.map((t) => ({ x: t.x, y: t.y })) } });
    await new Promise((r) => setTimeout(r, 200));
    const { error } = await supabase.from('map_tokens').insert(tokens);
    if (error) { alert('Os clones não apareceram no mapa: ' + error.message); return ''; }
    return `${qtd} clone${qtd > 1 ? 's' : ''} no mapa (1 de Vitalidade cada: somem com qualquer dano; agem no seu turno em "Agir como")`;
  };

  /** Jutsu com alvo (prisões, cura, tremor, nuvem): escolhe o token e usa. */
  const escolherAlvoVisual = () => {
    if (!actorTokenId) { alert('O token deste personagem não está no mapa.'); return; }
    setStep('targeting');
    engineRef.current?.startTargeting({
      attackerTokenId: actorTokenId,
      rangeBlocks: Math.max(1, Math.floor((params?.alcanceM || 10) / 2)),
      multi: false,
      selected: [],
      isValid: () => true,
      onToggle: () => {},
      onPick: (tokenData) => { engineRef.current?.cancelTargeting(); useSupport(tokenData.id); },
      onCancel: () => setStep('config'),
    });
  };

  // Contrato de sangue (pág. 225) e invocação rápida quando ainda não há fichas de criatura.
  const [contratoNovo, setContratoNovo] = useState('');
  const [rapido, setRapido] = useState(1);
  const contrato = ehKuchiyose ? (contratoDe(actor, criaturas) || contratoNovo || null) : null;
  const noMapa = (id) => Object.values(engineRef.current?.tokens || {}).some((t) => t.data.character_id === id);
  // Já deixa marcada a primeira criatura que pode vir (antes, sem marcar ninguém, não vinha nada).
  useEffect(() => {
    if (!ehKuchiyose || invocadas.length) return;
    const primeira = criaturas.find((c) => !noMapa(c.id) && Number(c.attributes.criatura.nc) <= limiteInv.uma);
    if (primeira) setInvocadas([primeira.id]);
  }, [ehKuchiyose, criaturas.length, nivel]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Coloca as criaturas escolhidas no mapa, ao lado de quem invocou. */
  const colocarInvocacoes = async () => {
    const engine = engineRef.current;
    const me = engine?.tokens[actorTokenId];
    let escolhidas = criaturas.filter((c) => invocadas.includes(c.id));
    // Sem ficha de criatura ainda: chama as criaturas padrão do contrato (regras da espécie, NC máximo).
    if (!escolhidas.length && !criaturas.length && contrato) {
      if (!actor.attributes?.contrato) {
        const { data: f } = await supabase.from('characters').select('attributes').eq('id', actor.id).single();
        await supabase.from('characters').update({ attributes: { ...(f?.attributes || actor.attributes || {}), contrato } }).eq('id', actor.id);
      }
      const linhas = criaturasPadrao({ especie: contrato, quantidade: rapido, nivel, invocador: { ...actor, room_id: roomId || actor.room_id } })
        .map((l) => ({ ...l, active_modes: [], overrides: {} }));
      const { data: novas, error: erroNovas } = await supabase.from('characters').insert(linhas).select();
      if (erroNovas) { alert('Não consegui criar a criatura: ' + erroNovas.message); return []; }
      escolhidas = novas || [];
    }
    if (!escolhidas.length) {
      broadcastFx({ tokenId: actorTokenId, selo: 'Kuchiyose', kuchiyose: { pontos: [] } });
      return [];
    }
    const spots = pontosPerto(me?.container.x ?? 0, me?.container.y ?? 0, escolhidas.length);
    const tokens = escolhidas.map((c, i) => ({
      room_id: roomId || c.room_id,
      character_id: c.id,
      name: c.name,
      image_url: c.avatar_url || null,
      x: spots[i]?.x ?? 0,
      y: spots[i]?.y ?? 0,
      width: 1,
      height: 1,
      rotation: 0,
      layer: 'token',
      is_hidden: false,
      is_clone: false,
      sprite: withActiveMap(figureFor(c)),
    }));
    // Fumaça + círculo de selos para todos, e a criatura aparece no meio da fumaça.
    broadcastFx({ tokenId: actorTokenId, selo: 'Kuchiyose', kuchiyose: { pontos: tokens.map((t) => ({ x: t.x, y: t.y })) } });
    await new Promise((r) => setTimeout(r, 250));
    const { error } = await supabase.from('map_tokens').insert(tokens);
    if (error) alert('A técnica foi usada, mas a criatura não apareceu no mapa: ' + error.message);
    return escolhidas.map((c) => c.name);
  };

  // Algum inimigo colado em quem usa o jutsu? (pág. 87: −3 no CD)
  const inimigoColado = useMemo(() => {
    const engine = engineRef.current;
    const me = engine?.tokens[actorTokenId];
    if (!me) return false;
    const g = engine.gridSize || 64;
    const cell = (t) => ({ c: Math.floor(t.container.x / g), r: Math.floor(t.container.y / g) });
    const a = cell(me);
    const mySide = Boolean(engine.characters[me.data.character_id]?.is_npc);
    return Object.values(engine.tokens).some((t) => {
      if (t === me || t.mode === 'prop' || !t.data.character_id) return false;
      const c = cell(t);
      const other = engine.characters[t.data.character_id];
      return other && Boolean(other.is_npc) !== mySide && Math.max(Math.abs(a.c - c.c), Math.abs(a.r - c.r)) <= 1;
    });
  }, [engineRef, actorTokenId, step]); // eslint-disable-line react-hooks/exhaustive-deps

  const modo = jutsu && params && jutsu.efeito.ataque ? jutsuMode(jutsu, params, profile, { inimigoColado }) : null;

  const actionsOk = (efeito) => {
    if (!strict) return true;
    let state = actionState;
    return acoesUsadas(efeito).every((type) => {
      if (slotsFor(type, state) === null) return false;
      state = registerAction(type, state, true);
      return true;
    });
  };

  const choose = (item) => {
    setJutsu(item);
    setNivel(item.nivelPoder);
    setSemChakra(false);
    setMeta('');
    setInvocadas([]);
    setTargets([]);
    setPickedIds([]);
    setStep('config');
  };

  // Veio do "Usar" da ficha: abre direto no jutsu pedido.
  useEffect(() => {
    if (!inicial?.key) return;
    const item = jutsus.find((j) => j.key === inicial.key);
    if (item) choose(item);
  }, [inicial]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Paga ação e chakra. Retorna false se não pôde. */
  const pay = async () => {
    const { data: fresh } = await supabase.from('characters').select('chakra_current, active_modes, attributes').eq('id', actor.id).single();
    const modosAntes = Array.isArray(fresh?.active_modes) ? [...fresh.active_modes] : []; // para o cartão: antes → depois
    const current = Number(fresh?.chakra_current ?? chakra);
    if (strict && params.custo > current) {
      alert(`Chakra insuficiente: precisa de ${params.custo}, tem ${current}.`);
      return false;
    }
    // Senjutsu (pág. 239): cada bônus gasta 1 ponto de Chakra Senjutsu.
    const eremita = (fresh?.active_modes || []).find((m) => m.modoEremita);
    if (jutsu.efeito.senjutsu && strict && !(Number(eremita?.pontos || 0) > 0)) {
      alert('Sem pontos de Chakra Senjutsu: entre no Modo Eremita primeiro.');
      return false;
    }
    if (jutsu.efeito.senjutsu && jutsu.efeito.fica && (fresh?.active_modes || []).some((m) => m.name === jutsu.efeito.fica)) {
      alert('Esse bônus de Senjutsu já está ativo (não acumula).');
      return false;
    }
    if (jutsu.efeito.modoEremita && strict && Number(eremita?.pontos || 0) > 0) {
      alert('Ainda tem Chakra Senjutsu: só recarrega quando todos os pontos forem gastos.');
      return false;
    }
    // Taijutsus do Hachimon (págs. 209–212): o portão exigido precisa estar aberto.
    if (jutsu.efeito.portaoMin && strict) {
      const aberto = Math.max(0, ...(fresh?.active_modes || []).map((m) => Number(m.portao || 0)));
      if (aberto < jutsu.efeito.portaoMin) {
        alert(`${jutsu.nome} precisa de pelo menos o ${jutsu.efeito.portaoMin}º portão do Hachimon aberto.`);
        return false;
      }
    }
    // Modos em sequência (Jinchuuriki: Presença → Manto → Modo Bijuu, pág. 214).
    if (jutsu.efeito.requer && strict) {
      const re = new RegExp(`^(${jutsu.efeito.requer})`, 'i');
      if (!(fresh?.active_modes || []).some((m) => re.test(m.name || ''))) {
        alert(`${jutsu.nome}: precisa antes de ${jutsu.efeito.requer.replace(/[()^]/g, '').replace(/\|/g, ' ou ')} ativo.`);
        return false;
      }
    }
    // Kuchiyose (pág. 224): uma vez por cena.
    if (jutsu.efeito.umaPorCena && strict && (fresh?.active_modes || []).some((m) => m.name === jutsu.efeito.umaPorCena)) {
      alert(`${jutsu.nome} já foi usado nesta cena.`);
      return false;
    }
    let next = actionState;
    for (const type of acoesUsadas(jutsu.efeito)) {
      next = registerAction(type, next, strict);
      if (!next) {
        alert(`Sem ação ${ACTION_TYPES[type]?.label || type} disponível nesta rodada.`);
        return false;
      }
    }
    await onActionsSaved(currentCombatant, next);
    const patch = { chakra_current: current - params.custo };
    const ef = jutsu.efeito;
    let modes = Array.isArray(fresh?.active_modes) ? fresh.active_modes : [];
    let modoLigado = null; // para o cartão que explica o poder (todos veem)
    if (FICA_ATIVO.has(ef.id)) {
      const nome = `${ef.nome} (${jutsu.poderNome})`;
      const idModo = uid();
      ultimoModoRef.current = idModo;
      modes = [...modes.filter((m) => m.name !== nome), { id: idModo, name: nome, turns: null, drain: { chakra: 0, hp: 0 } }];
      patch.active_modes = modes;
      modoLigado = { nome, turnos: null };
    }
    if (ef.modoEremita) {
      modes = [...modes.filter((m) => !m.modoEremita), { id: uid(), name: `Modo Eremita (${jutsu.nivelPoder} pts)`, turns: null, drain: { chakra: 0, hp: 0 }, modoEremita: true, pontos: Number(jutsu.nivelPoder) }];
      patch.active_modes = modes;
    }
    if (ef.senjutsu) {
      const atual = modes.find((m) => m.modoEremita);
      const resto = Number(atual?.pontos || 0) - 1;
      modes = modes.filter((m) => !m.modoEremita);
      if (atual && resto > 0) modes = [...modes, { ...atual, pontos: resto, name: `Modo Eremita (${resto} pts)` }];
      patch.active_modes = modes;
    }
    if (ef.umaPorCena) {
      modes = [...modes, { id: uid(), name: ef.umaPorCena, turns: null, drain: { chakra: 0, hp: 0 }, cena: true }];
      patch.active_modes = modes;
    }
    // Técnicas de clã (data/Clas.js): modo ativo, dreno por turno, tamanho, Vitalidade/chakra.
    if (ef.tecnica) {
      // Valor por nível: 'nivel', 'dobroNivel', 'meioNivel', número, ou faixas [[nível, valor], …] (ex.: Espelhos Demoníacos 3 → 4 no Nv 8).
      const porNivel = (v) => (Array.isArray(v) ? ([...v].reverse().find(([nv]) => nivel >= nv)?.[1] || 0)
        : v === 'nivel' ? nivel : v === 'dobroNivel' ? 2 * nivel : v === 'meioNivel' ? Math.ceil(nivel / 2) : Number(v || 0));
      if (ef.tira) {
        const re = new RegExp(`^(${ef.tira})`, 'i');
        const fechados = modes.filter((m) => re.test(m.name || ''));
        modes = modes.filter((m) => !re.test(m.name || ''));
        // Hachimon (pág. 203): fechar os portões deixa fatigado 4 turnos, −1 por nível acima do portão.
        if (ef.fadiga && fechados.length) {
          const portao = Math.max(...fechados.map((m) => Number(m.portao || 1)));
          modes = [...modes, novaCondicao('fatigado', Math.max(1, 4 - (jutsu.nivelPoder - portao)), uid)];
        }
      }
      if (ef.fica) {
        modoLigado = { nome: ef.fica, turnos: ef.turnosFica ?? ef.duracao ?? null, drenoCk: porNivel(ef.drenoTurno), drenoHp: porNivel(ef.drenoHp) };
        const condicao = ef.modo === 'acelerado' ? 'acelerado' : ef.modo === 'superAcelerado' ? 'super_acelerado' : undefined;
        modes = [...modes.filter((m) => m.name !== ef.fica), {
          id: uid(), name: ef.fica, turns: ef.turnosFica ?? ef.duracao ?? null, ...(ef.turnosFica === 1 ? { ateInicio: true } : {}), // duracao: limite de turnos sem ser portão do Hachimon
          drain: { chakra: porNivel(ef.drenoTurno), hp: porNivel(ef.drenoHp) },
          ...(ef.modo && !condicao ? { [ef.modo]: true } : {}),
          ...(condicao ? { condicao } : {}),
          ...(ef.danoBonus ? { danoBonus: porNivel(ef.danoBonus) } : {}),
          ...(ef.bonusAtaque ? { bonusAtaque: ef.bonusAtaque } : {}),
          ...(ef.forcaBonus || ef.forcaPorNivel ? { forcaBonus: ef.forcaBonus || [...ef.forcaPorNivel].reverse().find(([nv]) => nivel >= nv)?.[1] || 0 } : {}),
          ...(ef.resGenjutsu ? { resGenjutsu: ef.resGenjutsu } : {}),
          ...(ef.kyoudo ? { kyoudo: true } : {}),
          ...(ef.durezaCorpo ? { durezaCorpo: porNivel(ef.durezaCorpo) } : {}), // número ou faixas por nível (ex.: Pó de Ouro 2→3→4)
          ...(ef.juuinka ? bonusJuuinka() : {}),
          ...(ef.durezaBonus ? { durezaBonus: ef.durezaBonus } : {}),
          ...(ef.bonusDefesa ? { bonusDefesa: ef.bonusDefesa } : {}),
          ...(ef.turnosFica ? { portao: ef.nivel } : {}),
          // Magen: Falsa Posição (pág. 237) — camuflagem parcial (2) ou total (4) a partir do Nv 7.
          ...(ef.camuflagemNv ? { camuflagem: [...ef.camuflagemNv].reverse().find(([nv]) => jutsu.nivelPoder >= nv)?.[1] || 2 } : {}),
        }];
        // O dano do portão entra já ao abrir (pág. 203).
        if (ef.drenoHp) {
          const { data: me } = await supabase.from('characters').select('hp_current').eq('id', actor.id).single();
          patch.hp_current = Number(me?.hp_current ?? 0) - porNivel(ef.drenoHp);
        }
      }
      if (ef.tira || ef.fica) patch.active_modes = modes;
      if (ef.tamanho !== undefined) {
        const overrides = { ...(actor.overrides || {}) };
        if (ef.tamanho) overrides.tamanho = ef.tamanho; else delete overrides.tamanho;
        patch.overrides = overrides;
      }
      if (ef.custoVit) {
        const { data: me } = await supabase.from('characters').select('hp_current').eq('id', actor.id).single();
        patch.hp_current = Number(me?.hp_current ?? 0) - ef.custoVit;
      }
      if (ef.ganhoVit) {
        const { data: me } = await supabase.from('characters').select('hp_current').eq('id', actor.id).single();
        patch.hp_current = Math.min(Number(actor.hp_max || 0) || Infinity, Number(me?.hp_current ?? 0) + ef.ganhoVit);
      }
      if (ef.ganhoChakra) {
        const ganho = ef.ganhoChakra === 'tresPorNivel' ? 3 * nivel : Number(ef.ganhoChakra);
        patch.chakra_current = Math.min(Number(actor.chakra_max || 0) || Infinity, patch.chakra_current + ganho);
      }
    }
    if (ef.modoEremita) modoLigado = { nome: 'Modo Eremita', turnos: null };
    // Kujaku Myoho (Hijutsus Vol. 2 pág. 15): todo efeito custa 1 Ponto de Saúde (10 ao comprar).
    // O 10º gasto tira 1 de Vigor para sempre e reinicia os 10 — o site avisa; o Mestre ajusta o Vigor na ficha.
    let avisoSaude = '';
    if (jutsu.poderId === 'kujaku_myoho') {
      const at = fresh?.attributes || {};
      let saude = Number(at.saude_kujaku ?? 10) - 1;
      const perdeu = saude <= 0;
      if (perdeu) saude = 10;
      patch.attributes = { ...at, saude_kujaku: saude, kujaku_vigor_perdido: Number(at.kujaku_vigor_perdido || 0) + (perdeu ? 1 : 0) };
      avisoSaude = perdeu
        ? ' · ⚠️ 10º ponto de Saúde: perdeu 1 de Vigor PARA SEMPRE (manchas roxas, tosse, febre) e fica fatigado após o combate — Saúde volta a 10'
        : ` · −1 Saúde (${saude}/10)`;
      if (perdeu) alert(`${actor.name} gastou o 10º ponto de Saúde do Kujaku Myoho: perde 1 de Vigor para sempre (e 3 de Vitalidade) e fica fatigado depois do combate. A Saúde volta a 10.`);
    }
    const { error } = await trackedUpdate(actor.id, patch, `${actor.name}: ${jutsu.nome} (−${params.custo} CK)${avisoSaude}`);
    if (error) alert('Erro ao gastar o chakra: ' + error.message);
    else if (modoLigado) {
      // O que mudou nos números (antes → depois) e a mesma coisa em palavras simples.
      const antes = { ...actor, active_modes: modosAntes };
      const depois = { ...actor, active_modes: patch.active_modes || modes };
      const { tecnico, facil } = explicarMudanca(antes, depois, { nome: actor.name, modoNome: modoLigado.nome });
      broadcastFx({
        tokenId: actorTokenId,
        cartao: {
          titulo: jutsu.nome, quem: actor.name, poder: jutsu.poderNome, modo: modoLigado.nome,
          tecnico, facil,
          texto: limparTexto(ef.resumo || ''), pagina: ef.pagina || null, custo: params.custo,
          dura: modoLigado.turnos ? `${modoLigado.turnos} turno${modoLigado.turnos > 1 ? 's' : ''}` : 'até desligar ou o fim da cena',
          dreno: [modoLigado.drenoCk ? `−${modoLigado.drenoCk} chakra` : '', modoLigado.drenoHp ? `−${modoLigado.drenoHp} Vitalidade` : ''].filter(Boolean).join(' e '),
        },
      });
    }
    return true;
  };

  // ---------- Iryou Ninjutsu: cura por toque (pág. 120) ----------
  const [patientId, setPatientId] = useState('');
  const patients = useMemo(() => {
    const engine = engineRef.current;
    const me = engine?.tokens[actorTokenId];
    if (!me || !jutsu?.efeito.cura) return [];
    const g = engine.gridSize || 64;
    const cell = (t) => ({ c: Math.floor(t.container.x / g), r: Math.floor(t.container.y / g) });
    const a = cell(me);
    return Object.values(engine.tokens)
      .filter((t) => t.data.character_id && t.mode !== 'prop')
      .filter((t) => { const c = cell(t); return Math.max(Math.abs(a.c - c.c), Math.abs(a.r - c.r)) <= 1; })
      .map((t) => ({ tokenId: t.data.id, characterId: t.data.character_id, name: engine.characters[t.data.character_id]?.name || t.data.name, self: t === me }));
  }, [engineRef, actorTokenId, jutsu, step]); // eslint-disable-line react-hooks/exhaustive-deps
  const patient = patients.find((p) => p.tokenId === patientId) || patients.find((p) => p.self) || patients[0] || null;

  /** Vitalidade recuperada por turno de tratamento. */
  const healAmount = (self) => {
    const medApts = [...(actor.attributes?.aptidoes_gratuitas_list || []), ...(actor.attributes?.aptidoes_extra_list || [])]
      .filter((item) => /medicina/i.test(item?.complemento || ''))
      .map((item) => item.id);
    const bonus = (medApts.includes('perito') ? 1 : 0) + (medApts.includes('pericia_inata') ? 1 : 0);
    const total = nivel + Math.ceil(Number(jutsu?.medicina || 0) / 2) + bonus;
    return self && nivel < 4 ? Math.ceil(total / 2) : total; // em si mesmo: metade até o nível 4
  };

  const useHeal = async () => {
    if (busy || !patient) return;
    setBusy(true);
    if (await pay()) {
      const { data: target } = await supabase.from('characters').select('hp_current, hp_max, active_modes, name').eq('id', patient.characterId).single();
      const amount = healAmount(patient.self);
      const before = Number(target?.hp_current ?? 0);
      const after = Math.min(Number(target?.hp_max ?? before + amount), before + amount);
      const modes = Array.isArray(target?.active_modes) ? target.active_modes : [];
      const stillBleeding = modosComVida(modes, after).filter((m) => !/^sangrando/i.test(m.name || ''));
      const curouSangue = stillBleeding.length !== modes.length;
      await trackedUpdate(patient.characterId, { hp_current: after, active_modes: stillBleeding }, `${target?.name || patient.name}: cura +${after - before} VIT`);
      broadcastFx({ tokenId: patient.tokenId, text: `+${after - before}`, color: 0x4ade80 });
      playSound('cura');
      await postChat(`💚 ${actor.name} usou Iryou Ninjutsu (Nv ${nivel}) em ${target?.name || patient.name}: +${after - before} de Vitalidade (${before} → ${after})${curouSangue ? ', sangramento curado' : ''}. Para continuar o tratamento, repita no próximo turno (os dois parados).`);
      setResult({ support: true });
      setStep('result');
    }
    setBusy(false);
  };

  // ---------- Uso sem teste automático ----------
  const useSupport = async (alvo) => {
    if (busy) return;
    setBusy(true);
    const alvoId = typeof alvo === 'string' ? alvo : null; // onClick passa o evento: ignora
    if (await pay()) {
      const parts = [`custo ${params.custo} chakra`];
      const feito = await tocarVisual(alvoId);
      if (feito) parts.push(feito);
      if (alvoId && alvoId !== actorTokenId) {
        const nomeAlvo = engineRef.current?.tokens?.[alvoId]?.data?.name;
        if (nomeAlvo) parts.push(`em ${nomeAlvo}`);
      }
      if (jutsu.efeito.tecnica) {
        if (jutsu.efeito.custoVit) parts.push(`−${jutsu.efeito.custoVit} Vit`);
        if (jutsu.efeito.ganhoChakra) parts.push(`+${jutsu.efeito.ganhoChakra === 'tresPorNivel' ? 3 * nivel : jutsu.efeito.ganhoChakra} chakra`);
        if (params.alcanceM) parts.push(`alcance ${params.alcanceM} m`);
        if (jutsu.efeito.danoTexto) parts.push(`dano base ${jutsu.efeito.danoTexto === 'triploNivel' ? 3 * nivel : 2 * nivel}`);
        if (jutsu.efeito.kuchiyose) {
          const nomes = await colocarInvocacoes();
          parts.push(nomes.length
            ? `invocou ${nomes.join(' e ')}`
            : `invoca 1 criatura de NC até ${2 * nivel} ou 2 de NC até ${Math.max(1, 2 * nivel - 2)} — sem ficha de criatura: Mestre, coloque a invocação no mapa`);
        }
        carimbarCla(jutsu);
        await postChat(`🌀 ${actor.name} usou ${jutsu.nome} (${jutsu.poderNome}) — ${parts.join(' · ')}. ${jutsu.efeito.resumo}`);
        setResult({ support: true });
        setStep('result');
        setBusy(false);
        return;
      }
      if (params.dano != null) parts.push(`dano base ${params.dano}`);
      parts.push(`Dif ${params.dif}`, `dureza ${params.dureza}`);
      if (params.alcanceM) parts.push(`alcance ${params.alcanceM} m`);
      if (jutsu.efeito.area) parts.push(`área: ${jutsu.efeito.area} (até ${params.tamanhoM} m)`);
      await postChat(`🌀 ${actor.name} usou ${jutsu.nome} (Nv ${nivel}) — ${parts.join(' · ')}. ${jutsu.efeito.resumo}`);
      setResult({ support: true });
      setStep('result');
    }
    setBusy(false);
  };

  // Juuinka (Hijutsus pág. 56): os 2 bônus escolhidos ficam no complemento da aptidão Juuinka - Ichi.
  const bonusJuuinka = () => {
    const lista = [...(actor.attributes?.aptidoes_gratuitas_list || []), ...(actor.attributes?.aptidoes_extra_list || [])];
    const texto = String(lista.find((a) => a?.id === 'juuinka_ichi')?.complemento || '').toLowerCase();
    return {
      ...(/for[cç]a/.test(texto) ? { forcaBonus: 4 } : {}),
      ...(/dano/.test(texto) ? { danoBonus: 2 } : {}),
      ...(/ataque/.test(texto) ? { bonusAtaque: 1 } : {}),
      ...(/defesa/.test(texto) ? { bonusDefesa: 1 } : {}),
      ...(/dureza/.test(texto) ? { durezaBonus: 1 } : {}),
    };
  };

  // ---------- Genjutsu do Magen (págs. 233–238): sem teste de precisão, o alvo resiste com Inteligência ----------
  const ehGenjutsu = Boolean(jutsu?.efeito.genjutsu);
  const intDe = (c) => Number(c?.attributes?.attributes?.inteligencia ?? c?.attributes?.npc?.atributos?.inteligencia ?? 0);
  const difGenjutsu = (alvo) => {
    // Ilusão Fluida (pág. 238): usa a Int do alvo se a sua for pelo menos o dobro do Magen.
    const aptsAtor = [...(actor?.attributes?.aptidoes_gratuitas_list || []), ...(actor?.attributes?.aptidoes_extra_list || [])].map((a) => a?.id);
    // Ilusão Profunda (pág. 64): +1 na Dif de Fascinar e Magen.
    const profunda = aptsAtor.includes('ilusao_profunda') ? 1 : 0;
    if (jutsu.efeito.difFascinar) return 6 + intDe(actor) + profunda; // Fascinar (pág. 80)
    const fluida = alvo && aptsAtor.includes('ilusao_fluida') && intDe(actor) >= 2 * Number(jutsu.nivelPoder);
    const base = 9 + Number(jutsu.nivelPoder) + Math.ceil((fluida ? Math.max(intDe(alvo), intDe(actor)) : intDe(actor)) / 2);
    // Hachimon aberto (pág. 203): reduz a Dif de resistência a genjutsus.
    const reducao = (Array.isArray(alvo?.active_modes) ? alvo.active_modes : []).reduce((max, m) => Math.max(max, Number(m.resGenjutsu || 0)), 0);
    return base + profunda + (alvo?.attributes?.npc?.type === 'capanga' ? 3 : 0) - reducao;
  };
  const efeitosGenjutsu = () => {
    const ef = jutsu.efeito;
    const nv = Number(jutsu.nivelPoder);
    const conds = [...(ef.porNivel || [])].reverse().find(([n]) => nv >= n)?.[1] || ef.ilusao || [];
    const turnosEvo = [...(ef.porNivelTurnos || [])].reverse().find(([n]) => nv >= n)?.[1];
    const turnos = turnosEvo ?? ef.turnosAplica ?? (ef.genjutsu === 'aflicao' ? 2 : null); // Aflição: 2 turnos; Compulsão: até se libertar
    return { conds, turnos };
  };

  const startGenjutsu = () => {
    if (!actorTokenId) { alert('O token deste personagem não está no mapa.'); return; }
    if (!actionsOk(jutsu.efeito)) { alert('Sem a ação necessária nesta rodada.'); return; }
    if (strict && params.custo > chakra) { alert(`Chakra insuficiente: precisa de ${params.custo}, tem ${chakra}.`); return; }
    setStep('targeting');
    engineRef.current?.startTargeting({
      attackerTokenId: actorTokenId,
      rangeBlocks: Math.max(1, Math.floor(params.alcanceM / 2)),
      multi: false,
      selected: [],
      isValid: (tokenData) => Boolean(tokenData.character_id) && tokenData.id !== actorTokenId,
      onToggle: () => {},
      onPick: (tokenData) => launchGenjutsu(tokenData),
      onCancel: () => setStep('config'),
    });
  };

  const launchGenjutsu = async (tokenData) => {
    if (busy) return;
    setBusy(true);
    const { data: alvo } = await supabase.from('characters').select('*').eq('id', tokenData.character_id).single();
    if (!alvo) { setBusy(false); setStep('config'); return; }
    if (!(await pay())) { setBusy(false); setStep('config'); return; }
    const ef = jutsu.efeito;
    const dif = difGenjutsu(alvo);
    const precisao = intDe(alvo);
    const aptAlvo = [...(alvo.attributes?.aptidoes_gratuitas_list || []), ...(alvo.attributes?.aptidoes_extra_list || [])].map((a) => String(a?.nome || a?.name || ''));
    const imune = ef.imuneApt && Number(jutsu.nivelPoder) < Number(ef.imuneAte || 99) && aptAlvo.some((n) => n.toLowerCase() === ef.imuneApt.toLowerCase());
    const semResistencia = ef.semResistenciaNv && Number(jutsu.nivelPoder) >= ef.semResistenciaNv;
    const dados = rollDice(2, 8);
    const soma = dados[0] + dados[1];
    const total = soma + precisao;
    // 15–16 é sempre sucesso e 2–3 sempre falha (pág. 250).
    const resistiu = !semResistencia && (soma >= 15 || (soma > 3 && total >= dif));
    const label = `${alvo.name} resiste a ${jutsu.nome} (Inteligência)`;
    const row = buildRollRow({ roomId, playerId, playerName, label, sides: 8, dice: dados, modifier: precisao, isSecret: secreto });
    onTriggerRoll?.({ label, formula: row.formula, sides: 8, rolls: dados, finalResult: row.total, playerName: row.player_name });
    await supabase.from('room_rolls').insert(row);
    carimbarCla(jutsu);
    broadcastFx({ tokenId: actorTokenId, text: jutsu.nome, color: 0xa855f7 });

    let texto;
    if (imune) {
      texto = `${alvo.name} tem ${ef.imuneApt}: imune a ${jutsu.nome}.`;
    } else if (resistiu) {
      texto = `${alvo.name} resistiu: ${dados.join('+')} + ${precisao} = ${total} contra ${dif}.`;
      broadcastFx({ tokenId: tokenData.id, text: 'Resistiu!', color: 0xd4d4d8 });
    } else {
      const { conds, turnos } = efeitosGenjutsu();
      const atuais = Array.isArray(alvo.active_modes) ? alvo.active_modes : [];
      // Sobreposição (pág. 235): um genjutsu novo cancela o anterior na mesma vítima.
      const semAnterior = atuais.filter((m) => !m.genjutsu);
      const novos = conds.map((id) => ({ ...novaCondicao(id, turnos, uid), name: `${findCondicao(id).nome} (${jutsu.nome})`, genjutsu: ef.genjutsu, difGenjutsu: dif }));
      if (ef.adormecer) novos.push({ id: uid(), name: `Adormecendo (${jutsu.nome}): inconsciente ao fim`, turns: turnos, drain: { chakra: 0, hp: 0 }, genjutsu: ef.genjutsu });
      if (novos.length) await trackedUpdate(alvo.id, { active_modes: [...semAnterior, ...novos] }, `${alvo.name}: ${jutsu.nome}`);
      const nomes = conds.map((id) => findCondicao(id).nome.toLowerCase()).join(' e ');
      const duracao = turnos ? ` por ${turnos} turno(s)` : ef.genjutsu === 'compulsao' ? ' até se libertar' : '';
      texto = `${alvo.name} ${semResistencia ? 'não pode resistir' : `falhou (${dados.join('+')} + ${precisao} = ${total} contra ${dif})`}${nomes ? `: fica ${nomes}${duracao}` : ''}.`;
      broadcastFx({ tokenId: tokenData.id, text: 'Iludido!', color: 0xa855f7, genjutsu: true });
    }
    const dica = ef.genjutsu === 'compulsao' || ef.genjutsu === 'fantasma'
      ? ' A partir do 2º turno, a vítima pode tentar Notar Genjutsu (Inteligência, Dif −1, −1 por tentativa).'
      : '';
    await postChat(`🌀 ${actor.name} usou ${jutsu.poderNome === 'Fascinar' ? '' : 'Magen: '}${jutsu.nome} (${params.custo} chakra) em ${alvo.name} — ${texto}${dica} ${ef.resumo}`);
    setResult({ dice: dados, total, outcomes: [{ id: uid(), targetName: alvo.name, hit: !resistiu && !imune, applied: true, dano: 0, extra: ` · ${texto}`, reason: texto }] });
    setStep('result');
    setBusy(false);
  };

  // ---------- Mira ----------
  const multi = jutsu?.efeito.ataque === 'area' || jutsu?.efeito.ataque === 'cadeia';
  const maxTargets = jutsu?.efeito.ataque === 'cadeia' ? 1 + params.alvosExtras : 99;

  const loadTarget = async (tokenData) => {
    const { data } = await supabase.from('characters').select('*').eq('id', fichaDoToken(tokenData)).single();
    return data ? { token: tokenData, character: data, flanked: isFlanked(tokenData.id), defense: 'esquiva' } : null;
  };

  const startTargeting = () => {
    if (!actorTokenId) { alert('O token deste personagem não está no mapa.'); return; }
    if (!actionsOk(jutsu.efeito)) { alert('Sem a ação necessária nesta rodada.'); return; }
    if (strict && params.custo > chakra) { alert(`Chakra insuficiente: precisa de ${params.custo}, tem ${chakra}.`); return; }
    setStep('targeting');
    engineRef.current?.startTargeting({
      attackerTokenId: actorTokenId,
      rangeBlocks: modo.alcanceBlocos,
      multi,
      selected: pickedIds,
      isValid: (tokenData) => Boolean(fichaDoToken(tokenData)) && tokenData.id !== actorTokenId,
      onToggle: (ids) => setPickedIds(ids.slice(0, maxTargets)),
      onPick: async (tokenData) => {
        const t = await loadTarget(tokenData);
        if (!t) { setStep('config'); return; }
        setTargets([t]);
        setStep('forecast');
      },
      onCancel: () => setStep('config'),
    });
  };

  const confirmTargets = async () => {
    engineRef.current?.cancelTargeting();
    const tokens = engineRef.current?.tokens || {};
    const loaded = (await Promise.all(pickedIds.map((id) => (tokens[id] ? loadTarget(tokens[id].data) : null)))).filter(Boolean);
    if (!loaded.length) { setStep('config'); return; }
    setTargets(loaded);
    setStep('forecast');
  };

  // ---------- Previsão por alvo ----------
  const situations = useMemo(() => {
    if (!modo || !targets.length) return [];
    return targets.map((t) => {
      const targetProfile = cloneDoToken(t.token)?.tipo === 'solido' ? perfilDeClone(combatProfile(t.character)) : combatProfile(t.character);
      const sit = applySituation(profile, modo, targetProfile, { flanked: t.flanked });
      const def = jutsuDefenses(jutsu, sit.target, t.character);
      const defense = def.target.defenses.bloqueio.possivel || t.defense !== 'bloqueio' ? t.defense : 'esquiva';
      const f = forecast({ modo: sit.modo, maxGrau: profile.maxGrau, target: def.target, defense });
      // Confronto de Elementos (pág. 89): o alvo tem uma técnica ativa de elemento rival?
      const confrontos = (Array.isArray(t.character.active_modes) ? t.character.active_modes : [])
        .map((m) => confrontoElemental(jutsu?.elemento || jutsu?.poderId, elementoNoTexto(m.name)))
        .filter(Boolean)
        .map((c) => c.texto);
      return { ...t, defense, modo: sit.modo, targetProfile: def.target, notes: [...sit.notes, ...def.notes, ...new Set(confrontos)], f };
    });
  }, [modo, targets, profile, jutsu]);

  const setDefense = (index, defense) => setTargets((list) => list.map((t, i) => (i === index ? { ...t, defense } : t)));

  // ---------- Resolver ----------
  const launch = async () => {
    if (busy || !situations.length) return;
    setBusy(true);
    try {
      await resolverJutsu();
    } catch (e) {
      console.error('Erro no jutsu:', e);
      alert('O jutsu deu erro: ' + (e?.message || e));
      setStep('config');
    } finally {
      setBusy(false);
    }
  };

  const resolverJutsu = async () => {
    if (!(await pay())) { setBusy(false); return; }

    // Cada alvo escolhe a própria defesa (ou a escolha da previsão, se eu controlo o alvo).
    setStep('waiting');
    // Kawarimi também escapa de técnica de projétil ou de toque, mas não de área (pág. 125).
    const kawarimis = await Promise.all(situations.map((s) => (jutsu.efeito.ataque === 'area' || cloneDoToken(s.token) || !podeUsarKawarimi ? false : podeUsarKawarimi(s.character))));
    // Clone ilusório não se defende: é só imagem e some ao ser tocado (pág. 123).
    const chosen = await Promise.all(situations.map((s, i) => (cloneDoToken(s.token)?.tipo === 'ilusorio' ? Promise.resolve('esquiva') : askDefense({
      targetCharacter: s.character,
      attackerName: actor.name,
      attackName: jutsu.nome,
      chosen: s.defense,
      options: [...DEFENSES.map((d) => {
        const possivel = d.key !== 'bloqueio' || s.targetProfile.defenses.bloqueio.possivel;
        const f = possivel ? forecast({ modo: s.modo, maxGrau: profile.maxGrau, target: s.targetProfile, defense: d.key }) : null;
        return { key: d.key, label: d.label, possivel, hit: f ? f.hit : 1 };
      }), { key: 'kawarimi', label: 'Kawarimi', possivel: kawarimis[i], hit: 0 }],
    }))));
    for (let i = 0; i < chosen.length; i += 1) {
      if (chosen[i] !== 'kawarimi') continue;
      if (await gastarKawarimi(situations[i].character)) broadcastFx({ tokenId: situations[i].token.id, visual: { tipo: 'fumaca', variante: 'tronco' } });
      else chosen[i] = 'esquiva';
    }
    const soKawarimi = chosen.every((d) => d === 'kawarimi');

    const dice = rollDice(2, 8);
    const label = `${jutsu.nome} (Nv ${nivel})`;
    const row = buildRollRow({ roomId, playerId, playerName, label, sides: 8, dice, modifier: modo.precisao, isSecret: secreto });
    // NPC: ataque simples fica guardado com o Mestre (aplicar ou rerolar) e os jogadores só veem o resultado final.
    const guardar = Boolean(segurarDano) && !chosen.includes('kawarimi') && !params.testesExtras && !jutsu.efeito.aplica && !jutsu.efeito.explosaoM && !jutsu.efeito.colateral
      && jutsu.efeito.ataque !== 'cadeia' && !situations.some((s) => cloneDoToken(s.token));
    if (!guardar && !soKawarimi) { // só Kawarimi: ninguém rola
      onTriggerRoll?.({ label, formula: row.formula, sides: 8, rolls: dice, finalResult: row.total, playerName: row.player_name });
      await supabase.from('room_rolls').insert(row);
    }
    carimbarCla(jutsu);
    broadcastFx({ tokenId: actorTokenId, text: jutsu.efeito.nome, color: 0x60a5fa });

    const outcomes = [];
    const ricochete9 = jutsu.efeito.id === 'ricochete' && jutsu.evolucoes.some((e) => e.nivel === 9);
    for (let i = 0; i < situations.length; i += 1) {
      const s = { ...situations[i], defense: chosen[i] };
      const bonusCadeia = ricochete9 ? Math.min(5, i) : 0;
      const mode = bonusCadeia ? { ...s.modo, danoBase: s.modo.danoBase + bonusCadeia } : s.modo;
      const res = s.defense === 'kawarimi'
        ? { attackDice: dice, attackTotal: 0, defenseRolls: [], defenseTotal: null, hit: false, critico: false, falhaCritica: false, grau: 0, dano: 0, kawarimi: true, reason: 'Kawarimi! Trocou de lugar com um tronco e pode andar.' }
        : resolveAttack({ modo: mode, maxGrau: profile.maxGrau, target: s.targetProfile, defense: s.defense, presetDice: dice });
      let dano = res.dano;
      let extra = '';
      if (res.hit && params.testesExtras) {
        const rolls = extraHits({ modo: mode, defense: s.defense, defenseTotal: res.defenseTotal, vezes: params.testesExtras });
        const acertos = rolls.filter((r) => r.hit).length;
        if (acertos) dano = (mode.danoBase + acertos) * res.grau;
        extra = ` · testes extras ${rolls.map((r) => `${r.total}${r.hit ? '✓' : '✗'}`).join(' ')} (+${acertos} de dano base)`;
      }
      // Rasengan Elemental: Dano Irresistível — grau mínimo 2 no alvo direto (pág. 123).
      if (jutsu.efeito.grauMinimo && res.hit && res.grau && res.grau < jutsu.efeito.grauMinimo) {
        dano = Math.ceil((dano / res.grau) * jutsu.efeito.grauMinimo);
        extra += ` · Dano Irresistível (grau ${jutsu.efeito.grauMinimo})`;
      }
      // Técnica Poderosa (pág. 74): grau +0,5, arredondando o dano para cima.
      if ((metaValida === 'poderosa' || jutsu.efeito.tecnicaPoderosa) && res.hit && res.grau) {
        dano = Math.ceil((dano / res.grau) * (res.grau + 0.5));
        extra += ` · Técnica Poderosa (grau ${res.grau + 0.5})`;
      }
      // Comandar Parceiro (pág. 269): dano dividido pelas ações Padrão usadas na rodada.
      if (divisorDano > 1 && dano) { dano = Math.floor(dano / divisorDano); extra += ` · dano ÷ ${divisorDano} (parceiro na rodada)`; }
      const full = {
        ...res, dano, id: uid(), attackerName: actor.name, targetName: s.character.name,
        targetCharacterId: s.character.id, targetTokenId: s.token.id, attackerTokenId: actorTokenId, weapon: jutsu.nome, danoBase: mode.danoBase,
        // Crítico que já causa outra condição: 1 sangramento a cada 4 de dano base (pág. 278).
        sangramentos: jutsu.efeito.aplica ? Math.max(1, Math.floor(mode.danoBase / 4)) : 1,
        drenar: res.hit ? params.drena : 0, // Kikai Ninpou / Kikaichuu: chakra drenado do alvo
      };
      // Dokujutsu (pág. 201): ao ferir, o veneno escolhido entra (resistência 8 + Venefício).
      if (ELEMENTOS[jutsu.poderId]?.veneno && res.hit && dano > 0) {
        extra += ` · se usou veneno: resistência Dif ${8 + Number(actor.attributes?.skill_totals?.veneficio || 0)}`;
      }
      outcomes.push({ ...full, extra, defense: s.defense, clone: cloneDoToken(s.token) });
      if (!res.hit && jutsu.efeito.ataque === 'cadeia') break; // Ricochete para no primeiro que se defende
    }

    if (guardar) {
      const visual = fxFor({ poderId: jutsu.poderId, efeitoId: jutsu.efeito.regras || jutsu.efeito.id, ataque: jutsu.efeito.ataque, elemento: jutsu.elemento });
      outcomes.forEach(({ clone: _clone, ...o }, i) => segurarDano({
        ...o,
        anim: { from: actorTokenId, to: [o.targetTokenId], ...visual },
        defesaUsada: o.defense,
        rerolar: dadosParaRerolar({ modo: situations[i].modo, maxGrau: profile.maxGrau, target: situations[i].targetProfile, defense: o.defense,
          ajustes: { grauMinimo: jutsu.efeito.grauMinimo || 0, poderosa: metaValida === 'poderosa' || Boolean(jutsu.efeito.tecnicaPoderosa), divisor: divisorDano, drena: params.drena || 0 } }),
      }));
      await postChat(`🌀 ${actor.name} usou ${jutsu.nome}${secreto ? '' : ` (Nv ${nivel}, ${params.custo} chakra)`}.`);
      setBusy(false);
      onClose?.();
      return;
    }

    // Animação para todos (o jutsu "chega" antes do dano aparecer).
    await playAnim?.({
      from: actorTokenId,
      to: outcomes.map((o) => o.targetTokenId),
      ...fxFor({ poderId: jutsu.poderId, efeitoId: jutsu.efeito.regras || jutsu.efeito.id, ataque: jutsu.efeito.ataque, elemento: jutsu.elemento }),
      hit: outcomes.map((o) => o.hit),
    });

    for (const o of outcomes) {
      // Clones (págs. 77 e 123): o ilusório some ao ser tocado; o sólido some com qualquer dano.
      if (o.clone && (o.clone.tipo === 'ilusorio' || (o.hit && o.dano > 0))) {
        o.hit = true;
        o.applied = true;
        o.extra = `${o.extra || ''} · era um clone: sumiu na fumaça`;
        broadcastFx({ tokenId: o.targetTokenId, visual: { tipo: 'fumaca' } });
        await supabase.from('map_tokens').delete().eq('id', o.targetTokenId);
        continue;
      }
      if (!o.hit) {
        broadcastFx({ tokenId: o.targetTokenId, text: o.kawarimi ? 'Kawarimi!' : o.falhaCritica ? 'Falha crítica!' : o.defense === 'esquiva' ? 'Esquivou!' : o.defense === 'bloqueio' ? 'Bloqueou!' : 'Antecipou!', color: 0xd4d4d8 });
      } else if (segurarDano) {
        segurarDano(o); // o Mestre aprova (ou anula) o dano no cartão laranja
        o.applied = false;
        o.extra = `${o.extra || ''} · Mestre decidindo o dano`;
      } else if (autoDamage || isGM) {
        const update = await applyResult(o);
        o.hpAfter = update?.hpAfter;
        o.applied = Boolean(update);
      } else {
        sendPending(o);
      }
    }

    // Técnicas que prendem (Kage Shibari, Kongou Fuusa…): quem foi acertado recebe a condição.
    if (jutsu.efeito.aplica) {
      const turnos = jutsu.efeito.duracaoAplica === 'shibari'
        ? Math.min(6, 1 + nivel) // Kage Shibari: 1 + nível de turnos, máx. 6 (pág. 169)
        : Number(jutsu.efeito.duracaoAplica) || null;
      for (const o of outcomes.filter((x) => x.hit && !x.clone)) {
        const { data: alvo } = await supabase.from('characters').select('active_modes, name').eq('id', o.targetCharacterId).single();
        const atuais = Array.isArray(alvo?.active_modes) ? alvo.active_modes : [];
        await trackedUpdate(o.targetCharacterId, { active_modes: [...atuais, { ...novaCondicao(jutsu.efeito.aplica, turnos, uid), name: `${findCondicao(jutsu.efeito.aplica).nome} (${jutsu.nome})` }] }, `${o.targetName}: ${jutsu.nome}`);
        o.extra = `${o.extra || ''} · ${findCondicao(jutsu.efeito.aplica).nome.toLowerCase()}${turnos ? ` por ${turnos} turno(s)` : ''}`;
      }
    }

    // Rasengan Elemental: explosão de 10 m em volta do alvo e dano colateral em quem usou (pág. 123).
    let explosao = '';
    if (jutsu.efeito.explosaoM && outcomes.some((o) => o.hit)) {
      const engine = engineRef.current;
      const g = engine?.gridSize || 64;
      const raio = (jutsu.efeito.explosaoM / 2) * g; // 2 m por bloco
      const alvo = engine?.tokens[outcomes[0].targetTokenId];
      if (alvo) {
        const pegos = Object.values(engine.tokens)
          .filter((t) => t !== alvo && t.data.id !== actorTokenId && t.data.character_id && t.mode !== 'prop')
          .filter((t) => Math.hypot(t.container.x - alvo.container.x, t.container.y - alvo.container.y) <= raio + g / 2)
          .map((t) => engine.characters[t.data.character_id]?.name || t.data.name);
        explosao = pegos.length ? ` 💥 A explosão (10 m) também atinge: ${pegos.join(', ')} — cada um se defende de um ataque com dano base ${params.dano}.` : ' 💥 A explosão (10 m) não pegou mais ninguém.';
      }
    }
    if (jutsu.efeito.colateral && params.dano) {
      const { data: me } = await supabase.from('characters').select('hp_current, hp_max').eq('id', actor.id).single();
      const before = Number(me?.hp_current ?? 0);
      const after = Math.max(0, before - params.dano);
      await trackedUpdate(actor.id, { hp_current: after }, `${actor.name}: dano colateral do ${jutsu.nome} (−${params.dano})`);
      broadcastFx({ tokenId: actorTokenId, text: `−${params.dano}`, color: 0xff4444 });
      explosao += ` Dano colateral em ${actor.name}: −${params.dano} (Vitalidade ${before} → ${after}).`;
    }

    const resumo = secreto
      ? outcomes.map((o) => `${o.targetName}: ${o.kawarimi ? 'escapou com Kawarimi' : o.hit ? 'acertou' : 'errou'}${o.clone ? ' (era um clone)' : ''}`).join(' | ')
      : outcomes.map((o) => `${o.targetName}: ${o.hit ? `${o.reason}${o.dano ? ` Grau ${o.grau} → ${o.dano}` : ''}${o.drenar ? ` · drena ${o.drenar} de chakra` : ''}${o.extra}` : o.reason}`).join(' | ');
    const comboTxt = comboJutsu ? ` Combo com ${comboJutsu.nome}: soma o efeito dele (${comboJutsu.efeito.resumo || comboJutsu.efeito.nome}); resistências separadas.` : '';
    await postChat(`🌀 ${actor.name} usou ${jutsu.nome}${comboJutsu ? ` + ${comboJutsu.efeito.nome}` : ''} (Nv ${nivel}, ${params.custo} chakra)${secreto ? '' : `: [${dice.join(', ')}]+${modo.precisao}`}. ${resumo}${comboTxt}${!autoDamage && !isGM && outcomes.some((o) => o.hit) ? ' (aguardando o Mestre)' : ''}${explosao}`);
    setResult({ dice, total: dice[0] + dice[1] + modo.precisao, outcomes });
    setStep('result');
    setBusy(false);
  };

  // ---------------------------------------------------------------
  // Tela
  // ---------------------------------------------------------------

  if (step === 'list') {
    const comCat = jutsus.map((item) => ({ item, cat: categoriaJutsu(item) }));
    const contagem = Object.fromEntries(CATEGORIAS_JUTSU.map((c) => [c.id, c.id === 'todos' ? comCat.length : comCat.filter((x) => x.cat === c.id).length]));
    const termo = busca.trim().toLowerCase();
    const visiveis = comCat.filter(({ item, cat }) => (aba === 'todos' || cat === aba)
      && (!termo || `${item.nome} ${item.efeito.nome} ${item.poderNome} ${item.efeito.resumo || ''}`.toLowerCase().includes(termo)));
    // Agrupa por poder (Katon, Bakuton, Juuken…), cada grupo em ordem de nível.
    const grupos = [];
    visiveis.forEach(({ item, cat }) => {
      let g = grupos.find((x) => x.nome === item.poderNome);
      if (!g) { g = { nome: item.poderNome, itens: [] }; grupos.push(g); }
      g.itens.push({ item, cat });
    });
    grupos.forEach((g) => g.itens.sort((x, y) => ordemJutsu(x.item, y.item)));
    const icone = Object.fromEntries(CATEGORIAS_JUTSU.map((c) => [c.id, c.icone]));
    return (
      <div className="space-y-1.5">
        <Back onClick={onClose} />
        {jutsus.length > 0 && (
          <>
            <div className="flex flex-wrap gap-1">
              {CATEGORIAS_JUTSU.filter((c) => c.id === 'todos' || contagem[c.id]).map((c) => (
                <button key={c.id} type="button" onClick={() => setAba(c.id)}
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${aba === c.id ? 'border-sky-500 bg-sky-800 text-white' : 'border-zinc-700 text-zinc-400 hover:text-white'}`}>
                  {c.icone} {c.rotulo} <span className="opacity-60">{contagem[c.id]}</span>
                </button>
              ))}
            </div>
            {jutsus.length > 6 && (
              <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="🔍 Procurar jutsu…"
                className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-100 placeholder:text-zinc-500" />
            )}
          </>
        )}
        {grupos.map((g) => (
          <div key={g.nome} className="space-y-1">
            <p className="pt-1 text-[10px] font-black uppercase tracking-wider text-zinc-500">{g.nome}</p>
            {g.itens.map(({ item, cat }) => {
              const p = jutsuParams(item, item.nivelPoder);
              const ok = actionsOk(item.efeito);
              const semChakraAgora = strict && p.custo > chakra;
              const nome = nomeSimples(item.nome);
              const acao = acoesDoEfeito(item.efeito).map((x) => ACTION_TYPES[x]?.label).join(' + ');
              const oQueFaz = resumoCurto(item.efeito, 120);
              return (
                <button key={item.key} type="button" onClick={() => choose(item)}
                  className={`flex w-full items-start justify-between gap-2 rounded-lg border bg-zinc-900 px-3 py-2 text-left hover:border-sky-500 ${ok && !semChakraAgora ? 'border-zinc-700' : 'border-zinc-800 opacity-60'}`}>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-bold">{icone[cat]} {nome.principal}</span>
                    {nome.original && <span className="block truncate text-[10px] italic text-zinc-500">{nome.original}</span>}
                    {oQueFaz && <span className="mt-0.5 block text-[11px] leading-snug text-zinc-300">{oQueFaz}</span>}
                    <span className="mt-0.5 block truncate text-[10px] text-zinc-500">
                      {acao}{item.efeito.area ? ` · área: ${item.efeito.area}` : ''}{!ok ? ' · sem ação livre neste turno' : ''}{semChakraAgora ? ' · chakra insuficiente' : ''}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-sm font-black text-sky-300">{p.custo} CK</span>
                    <span className="block text-[11px] text-zinc-400">{p.dano != null ? `dano ${p.dano}` : p.drena ? `drena ${p.drena}` : ''}</span>
                  </span>
                </button>
              );
            })}
          </div>
        ))}
        {jutsus.length > 0 && !visiveis.length && <p className="text-xs text-zinc-500">Nenhum jutsu aqui.</p>}
        {!jutsus.length && (
          <p className="rounded border border-zinc-800 p-2 text-xs text-zinc-500">
            Nenhum jutsu na ficha. Na ficha completa, aba Poderes, adicione Ninpou ou um elemento e escolha os efeitos de cada nível.
          </p>
        )}
      </div>
    );
  }

  if (step === 'config' && jutsu && params) {
    const niveis = Array.from({ length: jutsu.nivelPoder - jutsu.nivelMin + 1 }, (_, i) => jutsu.nivelMin + i);
    const canFree = jutsu.efeito.id === 'canhao' && jutsu.nivelPoder >= 2;
    return (
      <div className="space-y-2">
        <Back onClick={() => setStep('list')} />
        <div className="rounded-lg border border-sky-800 bg-sky-950/30 p-2">
          <p className="text-sm font-black text-sky-200">{nomeSimples(jutsu.nome).principal}</p>
          <p className="text-[11px] text-zinc-400">{nomeSimples(jutsu.nome).original ? `${nomeSimples(jutsu.nome).original} · ` : ''}{jutsu.efeito.tecnica ? '' : `${jutsu.efeito.nome} · `}{jutsu.poderNome}{jutsu.efeito.tecnica ? '' : ` ${jutsu.nivelPoder}`}{jutsu.efeito.pagina ? ` · pág. ${jutsu.efeito.pagina}` : ''}</p>
          <p className="mt-1 text-xs font-semibold text-zinc-100">{resumoCurto(jutsu.efeito, 200)}</p>
          {limparTexto(jutsu.efeito.resumo || '').length > resumoCurto(jutsu.efeito, 200).length + 5 && (
            <details className="mt-1 text-[11px] text-zinc-400">
              <summary className="cursor-pointer select-none font-bold text-zinc-500 hover:text-zinc-300">Ler regra completa</summary>
              <p className="mt-1 whitespace-pre-line">{jutsu.efeito.resumo}</p>
            </details>
          )}
          {jutsu.evolucoes.map((e) => <p key={e.nivel} className="text-[11px] text-emerald-300">↑ Nv {e.nivel}: {e.texto}</p>)}
          {(jutsu.nota || ELEMENTOS[jutsu.poderId]?.nota) && <p className="text-[11px] text-amber-200">{jutsu.nota || ELEMENTOS[jutsu.poderId].nota}</p>}
          {params.drena > 0 && <p className="text-[11px] font-bold text-violet-300">Ao acertar: drena {params.drena} de chakra do alvo.</p>}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <span className="text-[11px] font-bold text-zinc-400">{jutsu.efeito.rotuloNivel || 'Nível usado'}:</span>
          {niveis.map((n) => (
            <button key={n} type="button" onClick={() => setNivel(n)}
              className={`rounded border px-2 py-0.5 text-xs font-bold ${nivel === n ? 'border-sky-500 bg-sky-800 text-white' : 'border-zinc-700 text-zinc-400 hover:text-white'}`}>{n}</button>
          ))}
          {canFree && (
            <label className="ml-2 flex items-center gap-1 text-[11px] text-zinc-400" title="Pág. 95: sem custo de chakra, dano pela metade">
              <input type="checkbox" checked={semChakra} onChange={(e) => setSemChakra(e.target.checked)} /> Sem chakra (½ dano)
            </label>
          )}
        </div>
        {comboOpcoes.length > 0 && (
          <label className="block text-[11px] text-zinc-400" title="Combo de Elementos (pág. 90): precisa da aprovação do Mestre; ação completa sozinho">
            🔥💧 Combo de elementos <span className="text-zinc-600">(ação completa · paga os dois)</span>
            <select value={comboJutsu ? combo : ''} onChange={(e) => setCombo(e.target.value)}
              className="mt-0.5 w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-100">
              <option value="">Não usar</option>
              {comboOpcoes.map((j) => <option key={j.key} value={j.key}>+ {j.nome} (+{jutsuParams(j, j.efeito.nivel).custo} CK)</option>)}
            </select>
            {comboJutsu && <span className="text-[10px] text-amber-200">O {comboJutsu.efeito.nome} só soma o efeito dele; dano, alcance e Dif são do principal. Cada efeito pede o seu teste de resistência.</span>}
          </label>
        )}
        {metaOpcoes.length > 0 && (
          <label className="block text-[11px] text-zinc-400" title="Meta-aptidão (pág. 69): gasta a ação de Movimento; uma por técnica">
            ⚡ Meta-aptidão <span className="text-zinc-600">(+ ação de Movimento)</span>
            <select value={metaValida} onChange={(e) => setMeta(e.target.value)}
              className="mt-0.5 w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-100">
              <option value="">Não usar</option>
              {metaOpcoes.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
        )}

        <div className="grid grid-cols-3 gap-1 text-center text-[11px]">
          <Stat label="Custo" value={`${params.custo} CK`} warn={params.custo > chakra} sub={`tem ${chakra}`} />
          {jutsu.efeito.tecnica
            ? <Stat label="Ação" value={ACTION_TYPES[jutsu.efeito.acao]?.label || jutsu.efeito.acao} sub={jutsu.efeito.custoVit ? `−${jutsu.efeito.custoVit} Vit` : jutsu.efeito.ganhoChakra ? `+${jutsu.efeito.ganhoChakra === 'tresPorNivel' ? 3 * nivel : jutsu.efeito.ganhoChakra} CK` : ''} />
            : <Stat label={params.dano != null ? 'Dano base' : params.drena ? 'Drena' : 'Dif padrão'} value={params.dano != null ? params.dano : params.drena ? `${params.drena} CK` : params.dif} />}
          <Stat label="Alcance" value={jutsu.efeito.alcance === 'toque' ? 'Toque' : jutsu.efeito.alcance === 'pessoal' ? 'Pessoal' : `${params.alcanceM} m`} sub={modo ? `${modo.alcanceBlocos} bl.` : ''} />
          {modo && <Stat label="Teste" value={`2d8+${modo.precisao}`} sub={modo.rotulo} />}
          {jutsu.efeito.id !== 'ataque_kikaichuu' && !jutsu.efeito.tecnica && <Stat label="Dif / Dureza" value={`${params.dif} / ${params.dureza}`} />}
          {jutsu.efeito.area && <Stat label="Área" value={`${params.tamanhoM} m`} sub={jutsu.efeito.area} />}
        </div>
        {modo?.avisos.map((a) => <p key={a} className="text-[11px] font-bold text-amber-300">⚠ {a}</p>)}
        {/* Aviso ANTES de clicar: quem nunca leu o sistema entende por que não dá. */}
        {strict && !actionsOk(jutsu.efeito) && (
          <p className="rounded border border-red-900 bg-red-950/50 px-2 py-1.5 text-[11px] font-bold text-red-200">
            ⛔ Não dá neste turno: este jutsu usa a ação {acoesUsadas(jutsu.efeito).map((x) => ACTION_TYPES[x]?.label || x).join(' + ')}
            {acoesUsadas(jutsu.efeito).includes('completa') ? ' (Completa = Padrão + Movimento juntos, sem ter gasto nenhuma das duas)' : ''}, e você já gastou. Use no próximo turno.
          </p>
        )}
        {strict && params.custo > chakra && (
          <p className="rounded border border-red-900 bg-red-950/50 px-2 py-1.5 text-[11px] font-bold text-red-200">⛔ Chakra insuficiente: precisa de {params.custo}, você tem {chakra}.</p>
        )}

        {jutsu.efeito.cura ? (
          <div className="space-y-1">
            <label className="block text-[11px] text-zinc-400">
              Paciente (encostado em você)
              <select value={patient?.tokenId || ''} onChange={(e) => setPatientId(e.target.value)}
                className="mt-0.5 w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-100">
                {patients.map((p) => <option key={p.tokenId} value={p.tokenId}>{p.name}{p.self ? ' (você)' : ''}</option>)}
              </select>
            </label>
            {patient && <p className="text-[11px] text-emerald-300">Recupera {healAmount(patient.self)} de Vitalidade neste turno{patient.self && nivel < 4 ? ' (metade: em si mesmo até o Nv 4)' : ''}.</p>}
            <button type="button" disabled={busy || !patient} onClick={useHeal} className="w-full rounded-lg bg-emerald-700 py-2 text-sm font-black hover:bg-emerald-600 disabled:opacity-50">
              💚 Curar (gasta {params.custo} chakra e a ação Padrão)
            </button>
          </div>
        ) : ehGenjutsu && jutsu.efeito.genjutsu !== 'fantasma' || jutsu.efeito.notar ? (
          <div className="space-y-1">
            <p className="text-[11px] text-purple-300">O alvo testa Inteligência contra Dif {difGenjutsu(null)}{jutsu.efeito.difFascinar ? '' : ' (+3 se for capanga)'}. Sem teste de precisão.</p>
            <button type="button" onClick={startGenjutsu} className="w-full rounded-lg bg-purple-700 py-2 text-sm font-black hover:bg-purple-600">
              👁️ Escolher o alvo da ilusão
            </button>
          </div>
        ) : modo ? (
          <button type="button" onClick={startTargeting} className="w-full rounded-lg bg-sky-700 py-2 text-sm font-black hover:bg-sky-600">
            🎯 {multi ? (jutsu.efeito.ataque === 'cadeia' ? `Escolher até ${maxTargets} alvos (em ordem)` : 'Escolher os alvos na área') : 'Escolher o alvo'}
          </button>
        ) : (
          <div className="space-y-1">
            {visual?.tipo === 'clones' && (
              <label className="flex items-center gap-2 rounded border border-zinc-800 bg-zinc-950 p-1.5 text-[11px] text-zinc-300">
                👥 Quantos clones?
                <input type="number" min={1} max={10} value={clonesQtd} onChange={(e) => setClonesQtd(e.target.value)}
                  className="w-14 rounded border border-zinc-700 bg-zinc-900 px-1 py-0.5 text-xs text-zinc-100" />
                <span className="text-zinc-500">aparecem do seu lado, numa nuvem de fumaça</span>
              </label>
            )}
            {jutsu.efeito.id === 'criar_arma' && (
              <div className="rounded border border-zinc-800 bg-zinc-950 p-1.5">
                <p className="mb-1 text-[11px] font-bold text-zinc-300">🗡️ Que arma criar? <span className="font-normal text-zinc-500">dano normal da arma · vai para a mão</span></p>
                <div className="grid max-h-40 grid-cols-3 gap-1 overflow-y-auto">
                  {armasCriaveis.map((a) => (
                    <button key={a.id} type="button" onClick={() => setArmaCriada(a.id)}
                      className={`flex flex-col items-center rounded border p-1 text-[10px] ${(armaCriada || armasCriaveis[0]?.id) === a.id ? 'border-sky-500 bg-sky-950/40 text-sky-100' : 'border-zinc-800 text-zinc-400 hover:border-zinc-600'}`}>
                      <ArteArma arma={a} tamanho={30} />
                      <span className="leading-tight">{a.nome}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {ehKuchiyose && (
              <div className="rounded border border-zinc-800 bg-zinc-950 p-1.5">
                <p className="text-[11px] font-bold text-zinc-300">🐸 Quem vem? <span className="font-normal text-zinc-500">1 de NC até {limiteInv.uma} ou 2 de NC até {limiteInv.duas}</span></p>
                {criaturas.map((c) => {
                  const marcada = invocadas.includes(c.id);
                  const naCena = Object.values(engineRef.current?.tokens || {}).some((t) => t.data.character_id === c.id);
                  return (
                    <label key={c.id} className={`mt-0.5 flex items-center gap-2 text-[11px] ${naCena ? 'text-zinc-600' : 'text-zinc-200'}`}>
                      <input type="checkbox" disabled={naCena} checked={marcada} onChange={() => alternarInvocada(c.id)} />
                      {c.name} <span className="text-zinc-500">· NC {c.attributes.criatura.nc}{naCena ? ' · já está no mapa' : ''}</span>
                    </label>
                  );
                })}
                {!criaturas.length && (
                  <div className="mt-1 space-y-1 text-[11px]">
                    {!contratoDe(actor, criaturas) && (
                      <label className="block text-zinc-300">📜 Contrato de sangue (só um, pág. 225)
                        <select value={contratoNovo} onChange={(e) => setContratoNovo(e.target.value)}
                          className="mt-0.5 w-full rounded border border-zinc-700 bg-zinc-900 px-1 py-1 text-xs text-zinc-100">
                          <option value="">Escolha a espécie…</option>
                          {Object.entries(CREATURE_SPECIES).map(([key, sp]) => <option key={key} value={key}>{sp.label}</option>)}
                        </select>
                      </label>
                    )}
                    {contrato && (
                      <div className="flex items-center gap-2">
                        <img src={APARENCIAS_PADRAO.criatura[contrato]} alt="" className="h-12 w-12 object-contain" />
                        <div className="space-y-0.5 text-zinc-200">
                          <label className="flex items-center gap-1.5"><input type="radio" checked={rapido === 1} onChange={() => setRapido(1)} /> 1 {NOME_UM[contrato]} · NC {Math.max(4, limiteInv.uma)}</label>
                          {limiteInv.duas >= 4 && <label className="flex items-center gap-1.5"><input type="radio" checked={rapido === 2} onChange={() => setRapido(2)} /> 2 {NOME_UM[contrato]}s · NC {limiteInv.duas}</label>}
                        </div>
                      </div>
                    )}
                    <p className="text-zinc-500">Ficha montada pelas regras da espécie (págs. 225–229). Depois dá para renomear e trocar a imagem em Ficha → Poderes → Invocações.</p>
                  </div>
                )}
                {!invocacaoValida(invocadas) && <p className="text-[11px] font-bold text-amber-300">⚠ NC alto demais para este nível. Suba o nível usado ou escolha outra.</p>}
              </div>
            )}
            {visual?.alvo === 'token' && (
              <div className="grid grid-cols-[1fr_auto] gap-1">
                <button type="button" disabled={busy} onClick={escolherAlvoVisual} className="rounded-lg bg-sky-700 py-2 text-sm font-black hover:bg-sky-600 disabled:opacity-50">
                  🎯 Escolher {visual.tipo === 'nuvem' || visual.tipo === 'tremor' ? 'o centro' : 'o alvo'} no mapa
                </button>
                <button type="button" disabled={busy} onClick={() => useSupport(actorTokenId)} title="Usar em você mesmo"
                  className="rounded-lg border border-zinc-700 px-3 text-xs font-bold text-zinc-300 hover:text-white disabled:opacity-50">Em mim</button>
              </div>
            )}
            <button type="button" disabled={busy || (ehKuchiyose && strict && !invocacaoValida(invocadas))} onClick={useSupport} className={`${visual?.alvo === 'token' ? 'hidden' : ''} w-full rounded-lg bg-sky-700 py-2 text-sm font-black hover:bg-sky-600 disabled:opacity-50`}>
              🌀 {ehKuchiyose && (invocadas.length || (!criaturas.length && contrato)) ? 'Invocar' : 'Usar'} (gasta {params.custo} chakra e a ação)
            </button>
          </div>
        )}
      </div>
    );
  }

  if (step === 'targeting') {
    return (
      <div className="space-y-2">
        <p className="text-sm">
          <b className="text-amber-300">{multi ? 'Toque nos alvos' : 'Escolha o alvo'} no mapa.</b>{' '}
          <span className="text-zinc-400">
            Vermelho = alcance ({modo?.alcanceBlocos ?? Math.max(1, Math.floor((params?.alcanceM || 0) / 2))} bl.).
            {jutsu.efeito.area ? ` Marque quem está na área (${jutsu.efeito.area}, até ${params.tamanhoM} m).` : ''}
            {jutsu.efeito.ataque === 'cadeia' ? ` Na ordem dos saltos, até ${maxTargets}, a até 10 m um do outro.` : ''}
          </span>
        </p>
        <div className="flex gap-2">
          {multi && (
            <button type="button" disabled={!pickedIds.length} onClick={confirmTargets} className="flex-1 rounded-lg bg-emerald-700 py-2 text-sm font-black hover:bg-emerald-600 disabled:opacity-40">
              ✓ Confirmar {pickedIds.length} alvo{pickedIds.length === 1 ? '' : 's'}
            </button>
          )}
          <button type="button" onClick={() => { engineRef.current?.cancelTargeting(); setStep('config'); }} className="rounded-lg border border-zinc-700 px-3 py-2 text-xs text-zinc-300 hover:text-white">Cancelar</button>
        </div>
      </div>
    );
  }

  if (step === 'forecast') {
    return (
      <div className="space-y-2">
        <Back onClick={() => setStep('config')} />
        <p className="text-xs text-zinc-400">
          <b className="text-sky-200">{jutsu.nome}</b> · Nv {nivel} · 2d8+{modo.precisao} · dano base {modo.danoBase} · {params.custo} chakra
          {situations.length > 1 ? ' · um teste só, cada alvo se defende' : ''}
        </p>
        <div className="max-h-64 space-y-1 overflow-y-auto">
          {situations.map((s, index) => {
            const hp = Number(s.character.hp_current ?? s.character.hp_max ?? 0);
            return (
              <div key={s.token.id} className="rounded-lg border border-red-900 bg-red-950/30 p-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate font-bold text-red-200">{index + 1}. {s.character.name}</span>
                  <span className="shrink-0 text-zinc-300">acerto <b>{pct(s.f.hit)}</b> · crít {pct(s.f.crit)} · {hp} → {hp - s.f.likelyDamage}</span>
                </div>
                {quemDefende?.(s.character) ? (
                  <p className="mt-1 text-[10px] text-sky-300">🛡️ Defesa escolhida por {quemDefende(s.character)}.</p>
                ) : (
                  <div className="mt-1 grid grid-cols-3 gap-1">
                    {DEFENSES.map((d) => {
                      const disabled = d.key === 'bloqueio' && !s.targetProfile.defenses.bloqueio.possivel;
                      return (
                        <button key={d.key} type="button" disabled={disabled} onClick={() => setDefense(index, d.key)}
                          className={`rounded border py-0.5 text-[11px] font-bold disabled:opacity-30 ${s.defense === d.key ? 'border-red-500 bg-red-900/60' : 'border-zinc-700 text-zinc-400'}`}>{d.label}</button>
                      );
                    })}
                  </div>
                )}
                {s.notes.length > 0 && <p className="mt-1 text-[10px] text-violet-300">{s.notes.join(' · ')}</p>}
              </div>
            );
          })}
        </div>
        <button type="button" disabled={busy} onClick={launch} className="w-full rounded-lg bg-red-700 py-2 text-sm font-black hover:bg-red-600 disabled:opacity-50">
          🌀 Lançar {jutsu.efeito.nome}
        </button>
      </div>
    );
  }

  if (step === 'waiting') {
    return <p className="text-center text-xs text-zinc-400">Rolando {jutsu?.nome}…</p>;
  }

  if (step === 'result' && result) {
    return (
      <div className="space-y-2">
        {result.support ? (
          <p className="rounded-lg border border-sky-800 bg-sky-950/30 p-3 text-sm">{jutsu.nome} usado. Os valores foram para o chat.</p>
        ) : (
          <div className="rounded-lg border border-zinc-700 bg-zinc-900 p-3 text-sm">
            <p className="text-xs text-zinc-400">Dados [{result.dice.join(', ')}] → {result.total}</p>
            {result.outcomes.map((o) => (
              <p key={o.id} className={o.critico ? 'text-amber-300' : o.hit ? 'text-red-300' : 'text-zinc-400'}>
                <b>{o.targetName}:</b> {o.hit ? `${o.dano ? `Grau ${o.grau} → ${o.dano} de dano` : 'Acertou'}${o.drenar ? ` · −${o.drenar} de chakra` : ''}${o.extra}` : o.reason}
                {o.hit && !o.applied && !isGM && !autoDamage ? ' (aguardando o Mestre)' : ''}
              </p>
            ))}
          </div>
        )}
        <button type="button" onClick={onClose} className="w-full rounded-lg bg-zinc-800 py-2 text-sm font-bold hover:bg-zinc-700">OK</button>
      </div>
    );
  }

  return null;
}

function Back({ onClick }) {
  return <button type="button" onClick={onClick} className="mb-1 text-xs font-bold text-zinc-400 hover:text-white">← Voltar</button>;
}

function Stat({ label, value, sub, warn = false }) {
  return (
    <div className={`rounded border px-1 py-1 ${warn ? 'border-amber-700 bg-amber-950/40' : 'border-zinc-800 bg-zinc-900'}`}>
      <p className="text-[9px] uppercase tracking-wider text-zinc-500">{label}</p>
      <p className="text-sm font-black">{value}</p>
      {sub && <p className="truncate text-[9px] text-zinc-500">{sub}</p>}
    </div>
  );
}
