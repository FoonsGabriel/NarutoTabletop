import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../../services/supabase/client';
import { trackedUpdate } from '../../../services/Undo';
import { rollDice } from '../../../services/Rolls';
import { uid } from '../../../services/Uid';
import { slotsFor, useAction as registerAction } from '../services/Combat';
import { deslocamentoBlocos } from '../services/Movement';
import { applySituation, combatProfile, forecast, resolveAttack } from '../services/Attack';
import { condicoesDe, novaCondicao } from '../data/Condicoes';
import { sizeAttackBonus, sizeInfo, sizeOf } from '../data/Tamanhos';
import { areaDoToken, celulasDaArea } from '../../../canvas/Footprint';
import ArteArma from './ArteArma.jsx';
import { getEngine, pontosPerto } from '../../../canvas/Spawn';
import { armasDaFicha, guardar, maosLivres, motivoNaoSaca, sacar, salvarMaos } from '../services/Maos';

// =====================================================================
// Manobras de combate (Livro Básico, págs. 261–268) que não são um ataque comum.
// Cada uma gasta a ação do livro e aplica a condição certa no alvo ou em quem usou.
// =====================================================================

const MANOBRAS = [
  { id: 'defesa_total', nome: 'Defesa total', icone: '🧱', acao: 'padrao', pagina: 265,
    texto: '+3 na Esquiva e no Antecipar até o seu próximo turno. Não ataca e só anda com Passo Seguro.' },
  { id: 'fintar', nome: 'Fintar', icone: '🎭', acao: 'padrao', alvo: true, pagina: 263,
    texto: 'Agilidade contra a Prontidão do alvo. Se ganhar, ele fica fintado (−2 na defesa) contra o seu próximo ataque corpo a corpo. Uma vez por rodada.' },
  { id: 'agarrar', nome: 'Agarrar', icone: '🤼', acao: 'padrao', alvo: true, especial: true, pagina: 268,
    texto: 'CC −2 contra a defesa do alvo (mãos livres). Ele fica agarrado (impedido); você fica lento e gasta a Padrão para manter.' },
  { id: 'derrubar', nome: 'Derrubar', icone: '🦵', acao: 'padrao', alvo: true, especial: true, pagina: 268,
    texto: 'CC −2 contra a defesa do alvo. Ele fica caído.' },
  { id: 'empurrar', nome: 'Empurrar', icone: '👐', acao: 'padrao', alvo: true, especial: true, pagina: 268,
    texto: 'CC −2 contra a defesa. Empurra 1 m, +1 m a cada 4 pontos de diferença (você avança junto).' },
  { id: 'desarmar', nome: 'Desarmar', icone: '🗡️', acao: 'padrao', alvo: true, especial: true, pagina: 268,
    texto: 'CC −2 contra a defesa. O item cai a 3 m, +1 m a cada 4 pontos de diferença. Pegar do chão = ação Parcial.' },
  { id: 'levantar', nome: 'Levantar', icone: '🧍', acao: 'movimento', requer: 'caido', pagina: 277,
    texto: 'Fica de pé (tira a condição caído).' },
  { id: 'soltar_se', nome: 'Soltar-se', icone: '⛓️', acao: 'padrao', requer: 'agarrado', pagina: 268,
    texto: 'Teste resistido de CC (ou Força) contra quem segura. Ganhando, fica livre.' },
  { id: 'soltar', nome: 'Soltar quem segura', icone: '✋', acao: 'livre', requer: 'segurando', pagina: 268,
    texto: 'Larga a pessoa agarrada.' },
  { id: 'preparar', nome: 'Preparar ação', icone: '⏳', acao: 'padrao', pagina: 265,
    texto: 'Diga o que vai fazer e quando. A ação acontece como reação antes do seu próximo turno.' },
  { id: 'sacar', nome: 'Trocar arma', icone: '🎒', acao: 'parcial', pagina: 266,
    texto: 'Sacar ou guardar arma, kunais (3 por mão), explosivos ou munição. Escolha a arma abaixo. Com "📖 regras do livro", só ataca com a arma que está na mão.' },
];

// Jutsus básicos (págs. 123–125): todo genin sabe, de graça. Kawarimi fica na defesa.
const JUTSUS_BASICOS = [
  { id: 'bunshin', nome: 'Bunshin no Jutsu', icone: '👥', acao: 'movimento', custo: 1, pagina: 123,
    texto: 'Cria 1 ou 2 clones ilusórios (só imagem: não atacam nem usam jutsus; somem ao serem tocados).' },
  { id: 'bunshin_finta', nome: 'Bunshin (fintar)', icone: '👥', acao: 'padrao', custo: 4, alvo: true, pagina: 124,
    texto: 'Prestidigitação contra a Prontidão do alvo. Ganhando, ele fica fintado contra seu próximo ataque corporal ou arremesso.' },
  { id: 'henge', nome: 'Henge no Jutsu', icone: '🎭', acao: 'movimento', custo: 1, pagina: 124,
    texto: 'Vira outra pessoa, animal ou objeto do seu tamanho. Quem interagir testa Percepção (Dif 7 + seus Disfarces) para notar.' },
  { id: 'shunshin', nome: 'Shunshin no Jutsu', icone: '💨', acao: 'livre', custo: 1, pagina: 125,
    texto: 'Movimento em alta velocidade (só aparência): pague e arraste o token usando o seu Movimento.' },
  { id: 'kinobori', nome: 'Kinobori', icone: '🌳', acao: 'livre', custo: 1, pagina: 125,
    texto: 'Anda em paredes, árvores e teto pela cena toda.' },
  { id: 'tadayou', nome: 'Tadayou', icone: '🌊', acao: 'livre', custo: 1, pagina: 126,
    texto: 'Anda sobre a água (ou líquido não inflamável nem ácido) enquanto quiser.' },
  { id: 'kai', nome: 'Kai', icone: '✋', acao: 'padrao', custo: 0, pagina: 124,
    texto: 'Liberta alguém de um Genjutsu: Espírito ou Inteligência contra a dificuldade dele; custa o mesmo chakra do Genjutsu (em si mesmo, de graça, depois de notar o Genjutsu).' },
  { id: 'pilula', nome: 'Pílula do soldado', icone: '💊', acao: 'parcial', custo: 0, pagina: 260,
    texto: 'Recupera chakra = metade do Espírito. Depois de 1 hora: 1 pílula = fatigado, 2 = exausto, 3 = inconsciente. Mais de 3: intoxicação.' },
];

// Menu "Mais": as de sempre, as que só aparecem quando servem e as raras.
// Andar na parede ou na água, Henge e Shunshin ficam na ficha ("Jutsus básicos"): não mudam nada na luta.
const PRINCIPAIS = ['fintar', 'derrubar', 'agarrar', 'desarmar', 'bunshin', 'sacar'];
const RARAS = ['empurrar', 'bunshin_finta', 'preparar'];
/** Primeira frase do texto: o "pra que serve" em uma linha. */
const fraseCurta = (t) => String(t || '').split(/(?<=\.)\s/)[0];
// O "pra que serve" das mais usadas, em palavras simples (resumo do texto do livro de cada uma).
const SIMPLES = {
  fintar: 'Engana: −2 na defesa dele no seu próximo golpe.',
  agarrar: 'Segura: ele fica preso no lugar.',
  derrubar: 'Joga no chão: ele fica caído.',
  desarmar: 'Derruba a arma dele.',
  sacar: 'Saca ou guarda uma arma.',
  bunshin: 'Cria 2 cópias falsas para confundir.',
  empurrar: 'Empurra e você avança junto.',
  bunshin_finta: 'Finta com clones: vale para arremesso também.',
  preparar: 'Guarda a ação para reagir depois.',
  pilula: 'Recupera chakra; cobra o cansaço depois.',
  kai: 'Solta alguém de um genjutsu.',
};

const ACAO_LABEL = { padrao: 'Padrão', movimento: 'Movimento', parcial: 'Parcial', livre: 'Livre' };

const precisaoCC = (profile) => Number(profile?.combat?.cc ?? profile?.attacks?.find((a) => a.modo.tipo === 'cc')?.modo.precisao ?? 0);
const atributo = (character, key) => Number(character?.attributes?.attributes?.[key] ?? 0);
const pericia = (character, key) => Number(character?.attributes?.skill_totals?.[key] ?? character?.attributes?.npc?.pericias?.[key] ?? 0);

/** Teste resistido 2d8 + precisão (empate: maior precisão; persistindo, rola de novo — pág. 249). */
function resistido(precA, precB) {
  for (let i = 0; i < 6; i += 1) {
    const a = rollDice(2, 8);
    const b = rollDice(2, 8);
    const ta = a[0] + a[1] + precA;
    const tb = b[0] + b[1] + precB;
    if (ta !== tb || precA !== precB) return { a, b, ta, tb, venceu: ta > tb || (ta === tb && precA > precB) };
  }
  return { a: [0, 0], b: [0, 0], ta: 0, tb: 0, venceu: false };
}

/** Alcance em blocos: manobras de contato usam o do golpe desarmado (o tamanho do corpo já entra na conta). */
const alcanceDe = (m, profile) => {
  if (m.id === 'fintar' || m.id === 'bunshin_finta') return 15; // o livro não limita a distância da finta (págs. 124 e 263)
  const ccs = (profile?.attacks || []).filter((a) => a.modo.tipo === 'cc');
  const mao = ccs.find((a) => /desarmado/i.test(a.nome || '')) || ccs[0];
  return Math.max(1, Number(mao?.modo.alcanceBlocos) || 1);
};

/**
 * Empurrar: anda os dois no mapa, na direção do golpe, até `blocos` ou até bater em alguém.
 * Devolve quantos blocos o alvo andou de verdade.
 */
async function empurrarNoMapa(atacanteId, alvoId, blocos) {
  const engine = getEngine();
  const a = engine?.tokens?.[atacanteId];
  const b = engine?.tokens?.[alvoId];
  if (!a || !b) return 0;
  const g = engine.gridSize;
  const A = areaDoToken(a, g, engine.characters);
  const B = areaDoToken(b, g, engine.characters);
  const lado = (menor, maior, menor2, maior2) => (menor2 > maior ? 1 : maior2 < menor ? -1 : 0);
  const dx = lado(A.c0, A.c1, B.c0, B.c1);
  const dy = lado(A.r0, A.r1, B.r0, B.r1);
  if (!dx && !dy) return 0;
  const ocupadas = new Set(Object.values(engine.tokens)
    .filter((t) => t !== a && t !== b && t.mode !== 'prop')
    .flatMap((t) => celulasDaArea(areaDoToken(t, g, engine.characters)).map((c) => `${c.col},${c.row}`)));
  const livre = (n) => celulasDaArea({ c0: B.c0 + dx * n, c1: B.c1 + dx * n, r0: B.r0 + dy * n, r1: B.r1 + dy * n })
    .every((c) => c.col >= 0 && c.row >= 0 && !ocupadas.has(`${c.col},${c.row}`));
  let n = 0;
  while (n < blocos && livre(n + 1)) n += 1;
  if (!n) return 0;
  const mover = (t) => {
    const col = Math.floor(t.container.x / g);
    const row = Math.floor(t.container.y / g);
    const pontos = Array.from({ length: n }, (_, i) => [(col + dx * (i + 1)) * g + g / 2, (row + dy * (i + 1)) * g + g / 2]);
    const [x, y] = pontos[n - 1];
    return supabase.from('map_tokens').update({ x, y, move_path: pontos }).eq('id', t.data.id);
  };
  const [r1, r2] = await Promise.all([mover(b), mover(a)]); // o alvo sai e quem empurrou avança junto
  if (r1.error || r2.error) console.error('Empurrar: não moveu', r1.error || r2.error);
  return r1.error ? 0 : n;
}

export default function ManobrasPanel({ actor, profile, engineRef, actorTokenId = null, actionState, strict, currentCombatant, onActionsSaved, postChat, onBack, broadcastFx, semJutsus = false, pedido = null, livre = false, onFeito = null }) {
  // Token de quem age (para as animações dos jutsus básicos).
  const meuTokenId = () => actorTokenId || Object.values(engineRef.current?.tokens || {}).find((t) => t.data.character_id === actor.id && !t.data.is_clone)?.data.id || null;
  const animar = (visual) => { const id = meuTokenId(); if (id) broadcastFx?.({ tokenId: id, visual }); };
  /** Bunshin (pág. 123): 1 ou 2 clones ilusórios — tokens iguais ao seu, ao lado, saindo da fumaça. */
  const clonesIlusorios = async (qtd) => {
    const me = engineRef.current?.tokens?.[meuTokenId()];
    if (!me) return;
    const spots = pontosPerto(me.container.x, me.container.y, qtd).slice(0, qtd);
    animar({ tipo: 'fumaca', pontos: spots });
    await new Promise((r) => setTimeout(r, 200));
    await supabase.from('map_tokens').insert(spots.map((p) => ({
      room_id: me.data.room_id, character_id: null, name: actor.name, image_url: me.data.image_url || null,
      x: p.x, y: p.y, width: 1, height: 1, rotation: 0, layer: 'token', is_hidden: false, is_clone: true,
      sprite: { ...(me.data.sprite || {}), clone: { dono: actor.id, tipo: 'ilusorio' } },
    })));
  };
  const [escolha, setEscolha] = useState(null);
  const [mirando, setMirando] = useState(false); // esperando o toque no alvo, no mapa
  const [busy, setBusy] = useState(false);
  const [resultado, setResultado] = useState('');
  const [armaUid, setArmaUid] = useState(''); // Sacar: qual arma sacar ou guardar

  const minhas = condicoesDe(actor).map((c) => c.id);
  const modes = Array.isArray(actor.active_modes) ? actor.active_modes : [];
  const minhasPosturas = modes.map((m) => m.condicao);

  const chakra = Number(actor.chakra_current ?? 0);
  const disponivel = (m) => {
    if (m.custo && chakra < m.custo) return false;
    if (m.requer && !minhas.includes(m.requer) && !minhasPosturas.includes(m.requer)) return false;
    if (m.acao === 'livre' || !strict) return true;
    return slotsFor(m.acao, actionState) !== null;
  };

  const gastarAcao = async (m) => {
    if (m.acao === 'livre') return true;
    const next = registerAction(m.acao, actionState, strict);
    if (!next) return false;
    await onActionsSaved(currentCombatant, next);
    return true;
  };

  const lerModes = async (id) => {
    const { data } = await supabase.from('characters').select('active_modes, name').eq('id', id).single();
    return Array.isArray(data?.active_modes) ? data.active_modes : [];
  };
  const comCondicao = async (character, id, extra = {}, turns = null) => {
    const atuais = await lerModes(character.id);
    await trackedUpdate(character.id, { active_modes: [...atuais, { ...novaCondicao(id, turns, uid), ...extra }] }, `${character.name}: ${id}`);
  };
  const semCondicao = async (character, filtro) => {
    const atuais = await lerModes(character.id);
    await trackedUpdate(character.id, { active_modes: atuais.filter((m) => !filtro(m)) }, `${character.name}: condição removida`);
  };

  /** Manobra especial: CC −2 contra a melhor defesa do alvo (alvo maior: +1, +1 por categoria acima). */
  const especial = (alvo) => {
    const tProfile = combatProfile(alvo.character);
    const modoBase = { tipo: 'cc', precisao: precisaoCC(profile) - 2, danoBase: 0, critico: 15 };
    const sit = applySituation(profile, modoBase, tProfile);
    const diff = sizeInfo(sizeOf(alvo.character)).ordem - sizeInfo(sizeOf(actor)).ordem;
    const bonusAlvo = diff > 0 ? 1 + diff : 0;
    const modo = { ...sit.modo, precisao: sit.modo.precisao - sizeAttackBonus(sizeOf(actor), sizeOf(alvo.character)) };
    const d = sit.target.defenses;
    const target = {
      ...sit.target,
      defenses: {
        esquiva: { ...d.esquiva, dificuldade: d.esquiva.dificuldade + bonusAlvo },
        bloqueio: { ...d.bloqueio, precisao: d.bloqueio.precisao + bonusAlvo },
        antecipar: { ...d.antecipar, precisao: d.antecipar.precisao + bonusAlvo },
      },
    };
    // O alvo usa a defesa em que tem mais chance.
    const opcoes = ['esquiva', 'antecipar', ...(target.defenses.bloqueio.possivel ? ['bloqueio'] : [])];
    const defesa = opcoes.sort((x, y) => forecast({ modo, target, defense: x }).hit - forecast({ modo, target, defense: y }).hit)[0];
    const res = resolveAttack({ modo, target, defense: defesa });
    // Acerto automático (16 nos dados, alvo indefeso): o alvo não rolou; conta a defesa média dele (9 + precisão).
    const daDefesa = target.defenses[defesa];
    const defTotal = res.defenseTotal ?? 9 + Number(daDefesa.precisao ?? 0);
    return { res, defesa, diferenca: Math.max(0, res.attackTotal - defTotal), bonusAlvo };
  };

  const alvoDoToken = (tokenData) => {
    const character = engineRef.current?.characters?.[tokenData?.character_id];
    return character && character.id !== actor.id ? { tokenId: tokenData.id, character } : null;
  };
  /** Escolher quem sofre a manobra: um toque no mapa, só em quem está ao alcance, e já rola. */
  const mirar = (m) => {
    const engine = engineRef.current;
    setResultado('');
    const ok = engine?.startTargeting({
      attackerTokenId: meuTokenId(),
      rangeBlocks: alcanceDe(m, profile),
      isValid: (t) => Boolean(alvoDoToken(t)),
      onPick: (t) => { setMirando(false); executar(m, alvoDoToken(t)); },
      onCancel: () => { setMirando(false); setEscolha(null); },
    });
    if (!ok) { setEscolha(null); setResultado(`${actor.name} não está no mapa.`); return; }
    if (!Object.values(engine.tokens).some((t) => engine.targeting.isValid(t))) {
      engine.cancelTargeting();
      setEscolha(null);
      setResultado(`Ninguém ao alcance para ${m.nome}: chegue mais perto.`);
      return;
    }
    setMirando(true);
  };
  // Sem nada para escolher (Bunshin, Preparar, Levantar…): o toque já usa. Trocar arma abre a lista; com alvo, abre a mira.
  const escolher = (m) => {
    setResultado('');
    if (m.alvo) { setEscolha(m); mirar(m); } else if (m.id === 'sacar') setEscolha(m); else executar(m);
  };
  const pararMira = () => { engineRef.current?.cancelTargeting(); setMirando(false); setEscolha(null); };
  // Fechou o painel no meio da mira: solta o mapa.
  const mirandoRef = useRef(false);
  useEffect(() => { mirandoRef.current = mirando; }, [mirando]);
  useEffect(() => () => { if (mirandoRef.current) engineRef.current?.cancelTargeting(); }, [engineRef]);

  const executar = async (m = escolha, alvo = null) => {
    if (!m || busy) return;
    if (m.alvo && !alvo) { mirar(m); return; }
    setBusy(true);
    setResultado('');
    try {
      const armaEscolhida = m.id === 'sacar' ? armasDaFicha(actor).find((x) => x.uid === armaUid) : null;
      if (m.id === 'sacar') {
        if (!armaEscolhida) { setResultado('Escolha a arma.'); return; }
        const motivo = armaEscolhida.naMao ? '' : motivoNaoSaca(actor, armaUid);
        if (motivo) { setResultado(motivo); return; }
      }
      // Lê o chakra de agora antes de gastar: a ficha desta tela pode estar atrasada.
      let chakraAgora = chakra;
      if (m.custo) {
        const { data: fresh } = await supabase.from('characters').select('chakra_current').eq('id', actor.id).single();
        chakraAgora = Number(fresh?.chakra_current ?? chakra);
        if (chakraAgora < m.custo) { setResultado(`Sem chakra para ${m.nome} (custa ${m.custo}).`); return; }
      }
      if (!(await gastarAcao(m))) { setResultado(`Sem ação ${ACAO_LABEL[m.acao]} disponível.`); return; }
      let texto = '';
      if (m.custo) await trackedUpdate(actor.id, { chakra_current: chakraAgora - m.custo }, `${actor.name}: ${m.nome} (−${m.custo} CK)`);
      const marcar = async (nome, turns = null) => {
        const atuais = await lerModes(actor.id);
        await trackedUpdate(actor.id, { active_modes: [...atuais.filter((x) => x.name !== nome), { id: uid(), name: nome, turns, drain: { chakra: 0, hp: 0 } }] }, `${actor.name}: ${nome}`);
      };

      if (m.id === 'sacar') {
        if (armaEscolhida.naMao) {
          await guardar(actor.id, armaUid);
          texto = `${actor.name} guardou ${armaEscolhida.arma.nome} (ação Parcial).`;
        } else {
          await sacar(actor.id, armaUid);
          texto = `${actor.name} sacou ${armaEscolhida.arma.nome} (ação Parcial).`;
        }
        setArmaUid('');
      } else if (m.id === 'bunshin') {
        await marcar('Bunshin (clones ilusórios)');
        await clonesIlusorios(2);
        texto = `${actor.name} criou 2 clones ilusórios (−1 CK). Só imagens: somem quando alguém ataca ou encosta neles.`;
      } else if (m.id === 'bunshin_finta') {
        const precA = pericia(actor, 'prestidigitacao');
        const precB = pericia(alvo.character, 'prontidao');
        const r = resistido(precA, precB);
        animar({ tipo: 'fumaca' });
        texto = `${actor.name} usou Bunshin para fintar ${alvo.character.name} (−4 CK): ${r.ta} contra ${r.tb} → ${r.venceu ? 'fintado' : 'não caiu'}.`;
        if (r.venceu) await comCondicao(alvo.character, 'fintado', { por: actor.id, arremesso: true }, 2);
      } else if (m.id === 'henge') {
        await marcar('Henge (transformado)');
        animar({ tipo: 'fumaca' });
        texto = `${actor.name} usou Henge (−1 CK). Para notar: Percepção Dif ${7 + pericia(actor, 'disfarces')}.`;
      } else if (m.id === 'kinobori') {
        await marcar('Kinobori (cena)');
        animar({ tipo: 'energia', cor: 0x60a5fa });
        texto = `${actor.name} usou Kinobori (−1 CK): anda em paredes e árvores nesta cena.`;
      } else if (m.id === 'tadayou') {
        await marcar('Tadayou (sobre a água)');
        animar({ tipo: 'energia', cor: 0x38bdf8 });
        texto = `${actor.name} usou Tadayou (−1 CK): anda sobre a água.`;
      } else if (m.id === 'shunshin') {
        animar({ tipo: 'fumaca', variante: 'folhas' });
        texto = `${actor.name} usou Shunshin no Jutsu (−1 CK). Arraste o token usando o Movimento.`;
      } else if (m.id === 'pilula') {
        const atuais = await lerModes(actor.id);
        const antes = atuais.find((x) => x.pilulas);
        const total = Number(antes?.pilulas || 0) + 1;
        const ganho = total > 3 ? 0 : Math.ceil(atributo(actor, 'espirito') / 2);
        const { data: fresh } = await supabase.from('characters').select('chakra_current').eq('id', actor.id).single();
        await trackedUpdate(actor.id, {
          chakra_current: Number(fresh?.chakra_current ?? chakra) + ganho,
          active_modes: [...atuais.filter((x) => !x.pilulas), { id: uid(), name: `Pílulas do soldado ×${total}`, turns: null, drain: { chakra: 0, hp: 0 }, pilulas: total }],
        }, `${actor.name}: pílula do soldado`);
        const efeito = total > 3 ? 'intoxicação: inconsciente por 1 hora e exausto por 20 dias' : `daqui a 1 hora fica ${['', 'fatigado', 'exausto', 'inconsciente'][total]}`;
        texto = `${actor.name} tomou uma pílula do soldado (${total}ª): +${ganho} CK; ${efeito}.`;
      } else if (m.id === 'kai') {
        animar({ tipo: 'kai', ...(alvo ? { alvoId: alvo.tokenId } : {}) });
        texto = `${actor.name} usou Kai (o Mestre diz a dificuldade e o custo do Genjutsu).`;
      } else if (m.id === 'defesa_total') {
        await comCondicao(actor, 'defesa_total', {}, 1);
        texto = `${actor.name} entrou em Defesa total (+3 Esquiva e Antecipar até o próximo turno).`;
      } else if (m.id === 'fintar') {
        const precA = atributo(actor, 'agilidade');
        const precB = pericia(alvo.character, 'prontidao');
        const r = resistido(precA, precB);
        texto = `${actor.name} fintou ${alvo.character.name}: Agilidade ${r.a.join('+')}+${precA}=${r.ta} contra Prontidão ${r.b.join('+')}+${precB}=${r.tb} → ${r.venceu ? 'fintado (−2 na defesa contra o próximo ataque corpo a corpo)' : 'não caiu'}.`;
        // Vale até o fim do próximo turno de quem fintou (pág. 263): passa por até 2 turnos do alvo.
        if (r.venceu) await comCondicao(alvo.character, 'fintado', { por: actor.id }, 2);
      } else if (m.especial) {
        const { res, defesa, diferenca, bonusAlvo } = especial(alvo);
        const nomeDef = { esquiva: 'Esquiva', bloqueio: 'Bloqueio', antecipar: 'Antecipar' }[defesa];
        const base = `${actor.name} tentou ${m.nome.toLowerCase()} ${alvo.character.name}: ${res.attackDice.join('+')} → ${res.attackTotal} contra ${nomeDef}${res.defenseTotal != null ? ` ${res.defenseTotal}` : ' (acerto automático)'}${bonusAlvo ? ` (alvo maior: +${bonusAlvo})` : ''}`;
        if (!res.hit) {
          texto = `${base} → falhou.`;
        } else if (m.id === 'agarrar') {
          await comCondicao(alvo.character, 'agarrado', { por: actor.id });
          await comCondicao(actor, 'segurando', { alvo: alvo.character.id });
          texto = `${base} → agarrou! ${alvo.character.name} está agarrado (impedido).`;
        } else if (m.id === 'derrubar') {
          await comCondicao(alvo.character, 'caido');
          texto = `${base} → derrubou! ${alvo.character.name} está caído.`;
        } else if (m.id === 'empurrar') {
          const metros = 1 + Math.floor(diferenca / 4);
          // 1 bloco = 2 m, arredondado para cima; quem empurra avança junto, até o deslocamento dele (pág. 268).
          const pedidos = Math.min(Math.ceil(metros / 2), Math.max(1, deslocamentoBlocos(actor)));
          const andou = await empurrarNoMapa(meuTokenId(), alvo.tokenId, pedidos);
          texto = `${base} → empurrou ${metros} m (${andou} ${andou === 1 ? 'bloco' : 'blocos'}${andou < pedidos ? ', parou no caminho' : ''}).`;
        } else if (m.id === 'desarmar') {
          // Tira da mão do alvo a arma empunhada (a primeira); ela continua na ficha, mas caída.
          const caiu = armasDaFicha(alvo.character).find((x) => x.naMao);
          if (caiu) await salvarMaos(alvo.character.id, (lista) => lista.filter((x) => x !== caiu.uid), 'desarmado');
          texto = `${base} → desarmou!${caiu ? ` ${caiu.arma.nome} caiu` : ' O item caiu'} a ${3 + Math.floor(diferenca / 4)} m (pegar do chão = ação Parcial: Sacar).`;
        }
      } else if (m.id === 'levantar') {
        await semCondicao(actor, (x) => x.condicao === 'caido');
        texto = `${actor.name} se levantou.`;
      } else if (m.id === 'soltar_se') {
        const preso = modes.find((x) => x.condicao === 'agarrado');
        const quem = preso?.por ? engineRef.current?.characters?.[preso.por] : null;
        const minha = Math.max(precisaoCC(profile), atributo(actor, 'forca'));
        const dele = quem ? precisaoCC(combatProfile(quem)) : 0;
        const r = resistido(minha, dele);
        texto = `${actor.name} tentou se soltar${quem ? ` de ${quem.name}` : ''}: ${r.ta} contra ${r.tb} → ${r.venceu ? 'livre!' : 'continua preso'}.`;
        if (r.venceu) {
          await semCondicao(actor, (x) => x.condicao === 'agarrado');
          if (quem) await semCondicao(quem, (x) => x.condicao === 'segurando' && x.alvo === actor.id);
        }
      } else if (m.id === 'soltar') {
        const segurando = modes.find((x) => x.condicao === 'segurando');
        await semCondicao(actor, (x) => x.condicao === 'segurando');
        const vitima = segurando?.alvo ? engineRef.current?.characters?.[segurando.alvo] : null;
        if (vitima) await semCondicao(vitima, (x) => x.condicao === 'agarrado' && x.por === actor.id);
        texto = `${actor.name} soltou ${vitima?.name || 'quem segurava'}.`;
      } else if (m.id === 'preparar') {
        const atuais = await lerModes(actor.id);
        await trackedUpdate(actor.id, { active_modes: [...atuais, { id: uid(), name: 'Ação preparada', turns: 1, ateInicio: true, drain: { chakra: 0, hp: 0 } }] }, `${actor.name}: preparou`);
        texto = `${actor.name} preparou uma ação (acontece como reação antes do próximo turno dele).`;
      } else {
        texto = `${actor.name}: ${m.nome}.`;
      }
      if (onFeito && !livre) onFeito(texto); // volta para o menu do turno com o resultado
      setResultado(texto);
      setEscolha(null); // volta para a lista: um segundo toque em "Usar" não gasta de novo
      await postChat(texto);
    } finally {
      setBusy(false);
    }
  };

  // Botão de fora (caixa de efeitos, "Defender"): já abre a manobra e, se pediu, já usa.
  const usouPedido = useRef(null);
  const [pedidoVisto, setPedidoVisto] = useState(null);
  if (pedido?.n && pedidoVisto !== pedido.n) {
    setPedidoVisto(pedido.n);
    setEscolha([...MANOBRAS, ...JUTSUS_BASICOS].find((x) => x.id === pedido.id) || null);
    setResultado('');
  }
  useEffect(() => {
    if (!pedido?.auto || !escolha || escolha.id !== pedido.id || usouPedido.current === pedido.n) return;
    usouPedido.current = pedido.n;
    // Usar na hora é o pedido do botão (ex.: Levantar): é uma ação do jogador, não um efeito em cascata.
    if (disponivel(escolha)) executar(escolha);
  });

  const podeJutsuBasico = !(semJutsus || actor?.attributes?.criatura || actor?.attributes?.npc?.type === 'criatura');
  const todas = [...MANOBRAS, ...(podeJutsuBasico ? JUTSUS_BASICOS : [])];
  const pegar = (ids) => ids.map((id) => todas.find((m) => m.id === id)).filter(Boolean);
  const urgentes = todas.filter((m) => m.requer && (minhas.includes(m.requer) || minhasPosturas.includes(m.requer)));
  // Só quando serve: pílula com menos da metade do chakra; Kai se alguém está num genjutsu.
  const quandoServe = [
    ...(chakra < Number(actor.chakra_max || 0) / 2 ? ['pilula'] : []),
    ...(Object.values(engineRef.current?.characters || {}).some((c) => (c.active_modes || []).some((x) => x.genjutsu)) ? ['kai'] : []),
  ];
  const principais = pegar([...PRINCIPAIS, ...quandoServe]);
  const raras = pegar(RARAS);
  const cartao = (m) => {
    const ok = disponivel(m);
    const motivo = !ok ? (m.custo && chakra < m.custo ? 'sem chakra' : 'sem ação sobrando') : '';
    return (
      <button key={m.id} type="button" disabled={!ok} onClick={() => escolher(m)}
        className={`rounded-lg border p-2 text-left text-xs ${m.requer ? 'border-amber-600 bg-amber-950/40' : 'border-zinc-700 bg-zinc-900 hover:border-red-600'} disabled:opacity-40`}>
        <span className="font-bold">{m.icone} {m.nome}</span>
        <span className="block text-[10px] leading-tight text-zinc-300">{SIMPLES[m.id] || fraseCurta(m.texto)}</span>
        <span className="block text-[10px] text-zinc-500">Ação {ACAO_LABEL[m.acao]}{m.custo ? ` · ${m.custo} de chakra` : ''}{motivo ? ` · ${motivo}` : ''}</span>
      </button>
    );
  };

  if (mirando && escolha) {
    return (
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm"><b className="text-amber-300">{escolha.icone} {escolha.nome}: toque no alvo no mapa.</b> <span className="text-zinc-400">Só quem está nos blocos vermelhos.</span></p>
        <button type="button" onClick={pararMira} className="shrink-0 rounded border border-zinc-700 px-2 py-1.5 text-xs font-bold text-zinc-300">Cancelar</button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {resultado && <p className="rounded border border-amber-700 bg-zinc-950 p-2 text-xs text-zinc-200">{resultado}</p>}
      {!escolha && !livre && <>
        {urgentes.length > 0 && <>
          <p className="text-[10px] font-bold uppercase tracking-wider text-amber-400">⚠️ Para agora</p>
          <div className="grid grid-cols-2 gap-1.5">{urgentes.map(cartao)}</div>
        </>}
        <div className="grid grid-cols-2 gap-1.5">{principais.map(cartao)}</div>
        <details className="rounded-lg border border-zinc-800">
          <summary className="cursor-pointer px-2 py-1.5 text-xs font-bold text-zinc-400">Raras</summary>
          <div className="grid grid-cols-2 gap-1.5 p-1.5">{raras.map(cartao)}</div>
        </details>
      </>}

      {escolha && (
        <div className="space-y-1.5 rounded-lg border border-zinc-700 bg-zinc-900/80 p-2 text-xs">
          <button type="button" onClick={() => { setEscolha(null); setResultado(''); }} className={livre ? 'hidden' : 'text-[11px] font-bold text-zinc-400 hover:text-white'}>← Ver todas as ações</button>
          <p><b>{escolha.icone} {escolha.nome}</b> <span className="text-zinc-500">(ação {ACAO_LABEL[escolha.acao]}{escolha.custo ? `, ${escolha.custo} de chakra` : ''}, pág. {escolha.pagina})</span></p>
          <p className="text-zinc-300">{escolha.texto}</p>
          {escolha.id === 'sacar' && <EscolherArma actor={actor} valor={armaUid} onEscolher={setArmaUid} />}
          <button type="button" disabled={busy || (escolha.id === 'sacar' && !armaUid)} onClick={() => executar(escolha)}
            className="w-full rounded-lg bg-red-700 py-2 font-bold text-white hover:bg-red-600 disabled:opacity-40">
            {busy ? 'Rolando…' : escolha.id === 'sacar' && armaUid
              ? `${armasDaFicha(actor).find((x) => x.uid === armaUid)?.naMao ? 'Guardar' : 'Sacar'} (ação Parcial)`
              : `Usar ${escolha.nome}`}
          </button>
        </div>
      )}
      <button type="button" onClick={onBack} className="w-full rounded-lg bg-zinc-800 py-1.5 text-xs font-bold hover:bg-zinc-700">{livre ? 'Fechar' : '← Voltar'}</button>
    </div>
  );
}

/** Sacar ou guardar: as armas da ficha com desenho, separadas entre "na mão" e "guardadas". */
function EscolherArma({ actor, valor, onEscolher }) {
  const armas = armasDaFicha(actor);
  if (!armas.length) return <p className="text-[11px] text-zinc-500">Nenhuma arma na ficha (aba Equipamento).</p>;
  const livres = maosLivres(actor);
  return (
    <div className="space-y-1">
      <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">✋ Mãos livres: {livres} de 2 · toque na arma</p>
      <div className="grid grid-cols-3 gap-1.5">
        {armas.map((x) => {
          const motivo = x.naMao ? '' : motivoNaoSaca(actor, x.uid);
          return (
            <button key={x.uid} type="button" disabled={Boolean(motivo)} onClick={() => onEscolher(x.uid)} title={motivo || (x.naMao ? 'Guardar' : 'Sacar')}
              className={`flex flex-col items-center rounded-lg border p-1 text-center disabled:opacity-40 ${valor === x.uid ? 'border-red-500 bg-red-950/50' : x.naMao ? 'border-red-800 bg-zinc-900' : 'border-dashed border-zinc-600 bg-zinc-950'}`}>
              <ArteArma arma={x.arma} tamanho={40} />
              <span className="w-full truncate text-[10px] font-bold">{x.arma.nome}</span>
              <span className={`text-[9px] font-bold ${x.naMao ? 'text-red-300' : 'text-zinc-500'}`}>{x.naMao ? '✋ na mão' : `🎒 guardada${x.ocupa > 1 ? ' · 2 mãos' : ''}`}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
