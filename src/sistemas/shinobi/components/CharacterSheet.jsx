import { TESTES_SOCIAIS, valoresSociais } from '../data/Sociais';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import InvocacoesPanel from './InvocacoesPanel.jsx';
import FichaComIA from './FichaComIA.jsx';
import { IA_LIGADA } from '../../../services/IA';
import VersoesFicha from './VersoesFicha.jsx';
import { ehCriatura } from '../services/Invocacao';
import { supabase } from '../../../services/supabase/client';
import { normalizeModes } from '../services/Combat';
import { modosComVida } from '../data/Condicoes';
import AppearanceEditor from './AppearanceEditor.jsx';
import {
  PODERES_COMUNS,
  PODERES_RESTRITOS,
  TIPOS_DE_PODER,
  NOMES_DE_ATRIBUTOS,
  findPower,
  powerFromCatalogRow,
  maxPowerLevel,
  powersCost,
  describeRequirements,
  validatePower,
  validatePowerList,
} from '../data/Poderes';
import {
  APTIDOES_COMUNS,
  APTIDOES_RESTRITAS,
  CATEGORIAS_APTIDAO,
  findAptitude,
  aptitudeFromCatalogRow,
  migrateLegacyAptitudes,
  aptitudeNames,
  validateAptitudes,
} from '../data/Aptidoes';
import { ARMAS, ARMADURAS, GRUPOS_DE_ARMA, METROS_POR_BLOCO, findArmor, isProficient, resolveWeapon, attackModes, damageGrade, finalDamage, defenses as computeDefenses } from '../data/Armas';
import { figureFor } from '../data/Aparencias';
import { baseDeCombate } from '../services/Attack';
import { ELEMENTOS, PODERES_VERSATEIS, efeitosDoPoder, findEfeito, nomeVersatil, usaEfeitos, validarEfeitos, validarVersatilidade } from '../data/Efeitos';
import { APTIDOES_CLAS, PODERES_CLAS, PODERES_HIJUTSU, TECNICAS_PODERES } from '../data/Clas';
import { getEngine, spawnPoints } from '../../../canvas/Spawn';
import { estadoGravacao, onGravacao } from '../../../services/Gravacao';
import ArteArma from './ArteArma.jsx';
import { uid } from '../../../services/Uid';
import { CLAS_E_HIJUTSUS, GRADUACOES, TODOS_CLAS, VILAS } from '../data/Ficha';
import { missingPrereqs, requisitosDe } from '../data/PreRequisitos';
import CatalogoFicha from './CatalogoFicha.jsx';
import { trackedUpdate } from '../../../services/Undo';
import { mesclarFicha, mesclarRascunho } from '../../../services/MesclarFicha';
import { useLiberacoes } from '../../../services/RegrasMesa';
import { LiberacoesFicha, idsDosClas } from '../../../components/Liberacoes';
import EnviarFicha from '../../../components/EnviarFicha.jsx';
import VersoesSkinEditor from './VersoesSkinEditor';
import { figuraAtualUrl } from '../../../canvas/VersoesSkin';
import { jutsuList, jutsuParams, kikaichuuStatus } from '../services/Jutsus';
import { limparTexto } from '../services/JutsuTexto';
import { deslocamentoMetros } from '../services/Movement';
import { ITENS_GERAIS, SERVICOS, compartimentos, findItem } from '../data/Itens';

const NC_DEFAULT = 4;
const ATTRIBUTE_POINTS = 12;
const SKILL_POINTS = 8;
const SOCIAL_POINTS = 2;
const POWER_POINTS = 4;

const ATTRIBUTES = [
  { key: 'forca', label: 'Força', short: 'FOR' },
  { key: 'destreza', label: 'Destreza', short: 'DES' },
  { key: 'agilidade', label: 'Agilidade', short: 'AGI' },
  { key: 'percepcao', label: 'Percepção', short: 'PER' },
  { key: 'inteligencia', label: 'Inteligência', short: 'INT' },
  { key: 'vigor', label: 'Vigor', short: 'VIG' },
  { key: 'espirito', label: 'Espírito', short: 'ESP' },
];

// Para que serve cada Habilidade de Combate, em palavras simples.
const COMBATE_SERVE = {
  cc: 'Acertar golpes corpo a corpo (soco, espada…).',
  cd: 'Acertar à distância (kunai, shuriken, jutsus de projétil).',
  esq: 'Desviar: deixa mais difícil te acertarem.',
  lm: 'Ler Movimento: prever o golpe e antecipar.',
};
// Para que serve cada atributo, em palavras simples.
const ATRIBUTO_SERVE = {
  forca: 'Força física: bater corpo a corpo (acerto e dano) e façanhas de força.',
  destreza: 'Mira e mãos habilidosas: atacar à distância (arremessos, armas de disparo).',
  agilidade: 'Reflexos: desviar de ataques (Esquiva) e agir primeiro (Iniciativa).',
  percepcao: 'Atenção: Ler Movimento (prever e antecipar o ataque do inimigo) e notar coisas ao redor.',
  inteligencia: 'Conhecimento e raciocínio: perícias de estudo (Medicina, Cultura, Mecanismos…).',
  vigor: 'Resistência do corpo: mais Vitalidade (vida) e aguentar venenos e cansaço.',
  espirito: 'Força do chakra: mais Chakra para jutsus, e jutsus mais fortes e com mais alcance.',
};
// O que cada perícia faz, em palavras simples (Livro Básico, págs. 37–46).
const PERICIA_FAZ = {
  acrobacia: 'Equilíbrio, cambalhotas, cair sem se machucar e passar por um inimigo.',
  arte: 'Criar arte (pintura, escultura, escrita…), avaliar o valor de itens e ganhar dinheiro com isso.',
  atletismo: 'Correr, escalar, nadar e saltar.',
  ciencias_naturais: 'Saber sobre animais, corpo humano, plantas e ervas, terrenos e clima.',
  concentracao: 'Manter o foco quando algo atrapalha (como levar dano no meio de um jutsu).',
  cultura: 'Conhecimento do mundo e do mundo ninja: história, vilas, líderes, clãs e jutsus famosos.',
  disfarces: 'Mudar a sua aparência ou a de outra pessoa com maquiagem e truques.',
  escapar: 'Se soltar de cordas, redes, algemas e de quem te agarrou.',
  furtividade: 'Se esconder, andar sem barulho e seguir alguém sem ser notado.',
  lidar_animais: 'Conduzir, acalmar e treinar animais.',
  mecanismos: 'Montar, desarmar ou sabotar armadilhas, fechaduras e mecanismos.',
  medicina: 'Primeiros socorros (parar sangramento) e, com a aptidão Ninja Médico, tratar ferimentos, doenças e venenos.',
  ocultismo: 'Saber segredos e informações difíceis: técnicas proibidas ou de clãs, lendas e segredos de famílias.',
  prestidigitacao: 'Mãos rápidas: pegar ou plantar coisas sem a pessoa perceber, e fintar com o Bunshin.',
  procurar: 'Procurar de propósito: achar pistas, objetos e coisas escondidas.',
  prontidao: 'Perceber sem procurar: notar quem se aproxima escondido. Também entra na Iniciativa.',
  rastrear: 'Seguir rastros e guiar o grupo na natureza, evitando perigos.',
  veneficio: 'Conhecer, preparar e usar venenos (precisa da aptidão Químico).',
};
const SKILLS = [
  { key: 'acrobacia', label: 'Acrobacia', attr: 'agilidade' },
  { key: 'arte', label: 'Arte', attr: 'inteligencia' },
  { key: 'atletismo', label: 'Atletismo', attr: 'forca' },
  { key: 'ciencias_naturais', label: 'Ciências Naturais', attr: 'inteligencia' },
  { key: 'concentracao', label: 'Concentração', attr: 'inteligencia' },
  { key: 'cultura', label: 'Cultura', attr: 'inteligencia' },
  { key: 'disfarces', label: 'Disfarces', attr: 'percepcao' },
  { key: 'escapar', label: 'Escapar', attr: 'destreza' },
  { key: 'furtividade', label: 'Furtividade', attr: 'agilidade' },
  { key: 'lidar_animais', label: 'Lidar com animais', attr: 'percepcao', trained: true },
  { key: 'mecanismos', label: 'Mecanismos', attr: 'inteligencia', trained: true },
  { key: 'medicina', label: 'Medicina', attr: 'inteligencia', trained: true },
  { key: 'ocultismo', label: 'Ocultismo', attr: 'inteligencia', trained: true },
  { key: 'prestidigitacao', label: 'Prestidigitação', attr: 'destreza' },
  { key: 'procurar', label: 'Procurar', attr: 'percepcao' },
  { key: 'prontidao', label: 'Prontidão', attr: 'percepcao' },
  { key: 'rastrear', label: 'Rastrear', attr: 'percepcao' },
  { key: 'veneficio', label: 'Venefício', attr: 'inteligencia', trained: true, unavailableAtNc4: true },
];

const aptIdsDe = (d) => [...(d?.aptidoes_gratuitas_list || []), ...(d?.aptidoes_extra_list || [])].map((item) => item?.id);

// ---------------------------------------------------------------------
// Tensai (Livro Básico págs. 241–247)
// ---------------------------------------------------------------------
const TENSAI_RESTRITAS = ['aprendizagem_rapida', 'talento_natural', 'tecnica_avancada'];
const TENSAI_ESPECIAIS = new Set([
  ...APTIDOES_CLAS.filter((a) => {
    const clas = Array.isArray(a.cla) ? a.cla : [a.cla];
    return (clas.includes('Tensai') || /especial do Tensai/i.test(a.resumo || '')) && !TENSAI_RESTRITAS.includes(a.id);
  }).map((a) => a.id),
  'presa_de_prata', 'vontade_do_fogo', 'maximizar',
]);
/** Avisos das regras do Tensai: até 2 especiais diferentes, Aprendizagem Rápida, Talento Natural. */
function problemasTensai(data, powerList) {
  const ids = aptIdsDe(data);
  const problemas = [];
  const especiais = [...new Set(ids.filter((id) => TENSAI_ESPECIAIS.has(id)))];
  if (especiais.length > 2) problemas.push(`Tensai: no máximo 2 aptidões especiais diferentes (o nível 2 não conta). Você tem ${especiais.length}.`);
  const versats = (powerList || []).filter((p) => p.id === 'versatilidade');
  const aprendizagem = ids.filter((id) => id === 'aprendizagem_rapida').length;
  if (versats.length > 1 + aprendizagem) problemas.push('Versatilidade só pode ser comprada de novo com Aprendizagem Rápida (uma vez por compra da aptidão).');
  if (aprendizagem && !versats.some((p) => Number(p.level || 0) >= 5)) problemas.push('Aprendizagem Rápida pede Versatilidade 5.');
  if (ids.includes('talento_natural') && !(data.talento_natural?.poder && data.talento_natural?.efeito)) problemas.push('Talento Natural: escolha o poder e o efeito (aba Poderes).');
  return problemas;
}

/** Talento Natural (pág. 243): um efeito (não exclusivo) para um poder versátil ou Hibon Ninpou. */
function TalentoNaturalPicker({ valor, powerList, onChange }) {
  const poderes = [];
  (powerList || []).forEach((p) => {
    if (p.id === 'hibon_ninpou') poderes.push({ id: 'hibon_ninpou', nome: p.name || 'Hibon Ninpou' });
    if (p.id === 'versatilidade') (p.versateis || []).filter((v) => ELEMENTOS[v]).forEach((v) => poderes.push({ id: v, nome: `${nomeVersatil(v)} versátil` }));
  });
  const poder = valor?.poder || '';
  const exclusivos = ELEMENTOS[poder]?.exclusivos || [];
  const efeitos = poder ? efeitosDoPoder(poder).filter((e) => !exclusivos.includes(e.id)) : [];
  return <div className="mt-2 space-y-1 rounded border border-amber-900/60 bg-amber-950/20 p-2">
    <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300">🌟 Talento Natural (pág. 243)</p>
    <p className="text-[10px] text-zinc-400">Um efeito extra, com todas as evoluções de graça quando o poder chega no nível delas. Não conta no limite de escolhas.</p>
    {!poderes.length && <p className="text-[10px] text-amber-300">Precisa de Versatilidade ou Hibon Ninpou.</p>}
    {poderes.length > 0 && <div className="grid grid-cols-2 gap-1">
      <select value={poder} onChange={(e) => onChange({ poder: e.target.value, efeito: '' })} className={`${inputClass} px-1 py-1 text-xs`}>
        <option value="">— poder —</option>
        {poderes.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
      </select>
      <select value={valor?.efeito || ''} onChange={(e) => onChange({ poder, efeito: e.target.value })} disabled={!poder} className={`${inputClass} px-1 py-1 text-xs`}>
        <option value="">— efeito —</option>
        {efeitos.map((e) => <option key={e.id} value={e.id}>{e.nome} (Nv {e.nivel})</option>)}
      </select>
    </div>}
  </div>;
}

const COMBAT = [
  { key: 'cc', label: 'Combate Corporal', short: 'CC', attr: 'forca' },
  { key: 'cd', label: 'Combate à Distância', short: 'CD', attr: 'destreza' },
  { key: 'esq', label: 'Esquiva', short: 'ESQ', attr: 'agilidade' },
  { key: 'lm', label: 'Ler Movimento', short: 'LM', attr: 'percepcao' },
];

// Ajuda de cada aba da ficha: frases curtas, sem jargão (regras do Livro Básico).
const AJUDA = {
  identidade: [
    'Aqui você diz quem é o seu ninja: nome, clã e vila.',
    'Clã ou Hijutsu é a família ou técnica secreta do ninja. Ela libera poderes e aptidões especiais. Sem clã? Deixe "Nenhum".',
    'Graduação é o posto do ninja (Genin, Chuunin…). O Nível de Campanha (NC) é controlado pelo Mestre.',
    'Conceito e História são livres: escreva do seu jeito, ajuda o Mestre a criar a aventura.',
  ],
  atributos: [
    'Atributos são o corpo e a mente do ninja. Toque em + e − para colocar os pontos.',
    'Força = golpes corpo a corpo · Destreza = arremessos e armas à distância · Agilidade = velocidade e esquiva · Percepção = notar coisas e ler o movimento do inimigo.',
    'Inteligência = estudo e estratégia · Vigor = aguentar dano (mais Vitalidade) · Espírito = energia (mais Chakra).',
    'Nenhum atributo passa do NC. Pontos Sociais são separados: Carisma (convencer, inspirar) e Manipulação (enganar, pressionar).',
  ],
  pericias: [
    'Perícias são o que o ninja sabe fazer: se esconder, escalar, rastrear, cuidar de feridos…',
    'O valor de cada perícia = metade do atributo ligado a ela (arredondado para cima) + os pontos que você colocar.',
    'Perícias "TREINADAS" só funcionam se você colocar pelo menos 1 ponto nelas.',
    'Cada perícia pode receber até metade do NC em pontos.',
  ],
  combate: [
    'Habilidades de Combate: Combate Corporal (CC), à Distância (CD), Esquiva (ESQ) e Ler Movimento (LM). O total é o atributo + uma base que começa em 3.',
    'Você pode tirar até 2 pontos de uma base e colocar em outra, se quiser se especializar.',
    'A Iniciativa (quem age primeiro) também se rola aqui.',
  ],
  poderes: [
    'Aptidões são talentos (ex.: Diligente, Acuidade). Você ganha 3 de graça; outras custam 2 pontos de Poder.',
    'Poderes são os jutsus e estilos do ninja (Ninjutsu, Taijutsu, elementos…). Cada nível custa 1 ponto de Poder e libera técnicas.',
    'Elementos (Katon, Doton…): a cada nível você escolhe 1 efeito (Canhão, Barreira…). É isso que aparece no botão 🌀 Jutsus do combate.',
    'Poderes de clã exigem o clã certo na aba Identidade, a não ser que o Mestre libere as regras.',
  ],
  equipamento: [
    'Escolha as armas e a armadura. A ficha calcula sozinha o ataque e as defesas.',
    'Genin começa com 100 Ryos para comprar equipamento.',
    'Depois de mudar o equipamento, salve a ficha.',
  ],
  recursos: [
    'Vitalidade é a sua vida: 10 + 3 × Vigor + 5 × NC. Chakra é a energia dos jutsus: 10 + 3 × Espírito.',
    'Em 0 de Vitalidade o ninja cai e fica fora de combate. Abaixo disso fica inconsciente, depois morrendo; em −21 morre.',
    'Experiência (EXP) e recompensas que o Mestre der aparecem aqui.',
  ],
};

const emptyAttributes = () => Object.fromEntries(ATTRIBUTES.map(({ key }) => [key, 0]));
const emptySkillSpending = () => Object.fromEntries(SKILLS.map(({ key }) => [key, 0]));
const emptyCharacter = (playerName) => ({
  name: `${playerName || 'Novo'} — Genin`,
  clan: '',
  village: 'Konohagakure',
  rank: 'Genin',
  level: NC_DEFAULT,
  xp: 0,
  ryo: 100,
  hp_max: 30,
  hp_current: 30,
  chakra_max: 10,
  chakra_current: 10,
  stamina_max: 0,
  stamina_current: 0,
  attributes: {
    nc: NC_DEFAULT,
    attributes: emptyAttributes(),
    skill_spending: emptySkillSpending(),
    social: { carisma: 0, manipulacao: 0 },
    combat_base: { cc: 3, cd: 3, esq: 3, lm: 3 },
    concept: '',
    history: '',
    aptidoes_gratuitas: ['', '', ''],
    powers: '',
    extra_aptidoes: '',
  },
  active_modes: [],
  overrides: {},
  is_npc: false,
});

const getPointTotal = (values) => Object.values(values || {}).reduce((sum, value) => sum + Number(value || 0), 0);
const halfRoundedUp = (value) => Math.ceil(Number(value || 0) / 2);
const formatError = (error) => error?.message || 'Não foi possível salvar a ficha.';

/**
 * Ficha do Shinobi.
 *  - Na mesa (roomId): painel compacto + ficha completa sobreposta.
 *  - Fora da mesa (foraDaMesa): só a ficha completa, numa página (Minhas fichas).
 *    fichaId = ficha salva para editar; sem fichaId = ficha nova.
 */
export default function CharacterSheet({ roomId, playerId, playerName, onRoll, foraDaMesa = false, fichaId = null, onFechar, onSalvo, abaPedida = null, modo = null }) {
  const [character, setCharacter] = useState(null);
  const [draft, setDraft] = useState(null);
  const [activeTab, setActiveTab] = useState(abaPedida?.aba || 'identidade');
  const [verClas, setVerClas] = useState(false);
  // 🙂 Modo simples: mostra só o essencial; o resto fica em "▸ mais detalhes". O site lembra a escolha.
  const [simplesSalvo, setSimplesSalvo] = useState(() => { try { const v = localStorage.getItem('vtt_ficha_simples'); return v === null ? null : v === '1'; } catch { return null; } });
  // Painel da direita: a aba Jutsus abre a ficha em Poderes; a aba Ficha volta para o começo.
  // Ajuda nas abas: começa ligada; quem já conhece pode desligar (vale só neste aparelho).
  const [ajuda, setAjuda] = useState(() => {
    try { return window.localStorage.getItem('vtt_ficha_ajuda') !== '0'; } catch { return true; }
  });
  const alternarAjuda = () => setAjuda((on) => {
    try { window.localStorage.setItem('vtt_ficha_ajuda', on ? '0' : '1'); } catch { /* sem localStorage */ }
    return !on;
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [gerandoPdf, setGerandoPdf] = useState(false); // ficha oficial em PDF
  const [placing, setPlacing] = useState(false);
  const [figureDraft, setFigureDraft] = useState({}); // aparência de corpo inteiro (ainda não aplicada)
  const [savingFigure, setSavingFigure] = useState(false);
  const [expanded, setExpanded] = useState(false); // ficha completa sobreposta ao tabuleiro
  // Ficha completa cobre a tela: pausa o desenho do mapa por trás (deixa a ficha e os 📖 catálogos leves).
  // Gravando, não pausa (o vídeo congelaria).
  useEffect(() => {
    if (!(expanded || foraDaMesa)) return undefined;
    const aplicar = (g) => getEngine()?.pausarDesenho?.('ficha', g?.estado !== 'gravando');
    aplicar(estadoGravacao());
    const sair = onGravacao(aplicar);
    return () => { sair?.(); getEngine()?.pausarDesenho?.('ficha', false); };
  }, [expanded, foraDaMesa]);
  // Painel da direita: Jutsus abre a ficha completa já em Poderes (onde ficam as técnicas).
  useEffect(() => {
    if (!abaPedida?.aba) return;
    setActiveTab(abaPedida.aba);
    if (abaPedida.aba === 'poderes') setExpanded(true);
  }, [abaPedida]);
  const [comIA, setComIA] = useState(false); // ajuda da IA (sugestão vai para o rascunho)
  const [verVersoes, setVerVersoes] = useState(false); // histórico de versões salvas
  const [roomInfo, setRoomInfo] = useState(null); // gm_id e grid_size da mesa
  const [catalogRows, setCatalogRows] = useState([]); // poderes/aptidões criados pelo Mestre

  const isGM = Boolean(roomInfo && playerId && roomInfo.gm_id === playerId);
  const simples = simplesSalvo ?? !isGM; // padrão: jogador no simples, Mestre no completo
  const mudarSimples = () => { const v = !simples; setSimplesSalvo(v); try { localStorage.setItem('vtt_ficha_simples', v ? '1' : '0'); } catch { /* ignore */ } };
  // Jogador na mesa pode gastar (tirar) Vida e Chakra, mas não aumentar: isso é com o Mestre.
  const podeSubirRecursos = isGM || !roomInfo;
  // O Mestre pode abrir a ficha de qualquer jogador da mesa (para conferir, liberar regras, ajustar).
  // Várias fichas na mesma mesa (o Mestre com os personagens dele, ou um jogador com mais de um):
  // a escolhida fica guardada neste navegador, por mesa.
  const chaveFicha = `vtt_minha_ficha_${roomId}`;
  const [verFichaId, setVerFichaIdBruto] = useState(() => {
    try { return (!foraDaMesa && roomId && window.localStorage.getItem(`vtt_minha_ficha_${roomId}`)) || ''; } catch { return ''; }
  });
  const setVerFichaId = (id) => {
    setVerFichaIdBruto(id);
    // Só guarda a escolha entre os SEUS personagens (abrir a ficha de um jogador não fica guardado).
    const minha = !id || fichasMesa.some((f) => f.id === id && f.owner_id === playerId);
    try { if (id && minha) window.localStorage.setItem(chaveFicha, id); else if (minha) window.localStorage.removeItem(chaveFicha); } catch { /* sem localStorage */ }
  };
  const [fichasMesa, setFichasMesa] = useState([]);
  // "➕ Criar outra ficha para esta mesa": abre a ficha em branco aqui mesmo (não sai da mesa).
  const [criandoNova, setCriandoNova] = useState(false);
  const carregarFichasMesa = useCallback(() => {
    if (!roomId || foraDaMesa || !playerId) return;
    let query = supabase.from('characters').select('id, name, owner_id, attributes').eq('room_id', roomId).eq('is_npc', false);
    if (!isGM) query = query.eq('owner_id', playerId); // jogador só escolhe entre as próprias
    query.order('created_at', { ascending: true })
      .then(({ data: rows }) => setFichasMesa((rows || []).filter((row) => !ehCriatura(row))));
  }, [isGM, roomId, playerId, foraDaMesa]);
  useEffect(() => { carregarFichasMesa(); }, [carregarFichasMesa, character?.id]);
  // A ficha guardada saiu da mesa (ou foi apagada): volta para a primeira.
  useEffect(() => {
    if (verFichaId && fichasMesa.length && !fichasMesa.some((f) => f.id === verFichaId)) setVerFichaId('');
  }, [fichasMesa]); // eslint-disable-line react-hooks/exhaustive-deps
  const minhasNaMesa = fichasMesa.filter((f) => f.owner_id === playerId);
  const dosOutros = fichasMesa.filter((f) => f.owner_id !== playerId);

  // Carrega a mesa (para saber quem é o Mestre) e o catálogo personalizado,
  // e acompanha em tempo real quando o Mestre cria algo novo.
  useEffect(() => {
    if (!roomId) return undefined;
    let active = true;

    supabase.from('rooms').select('gm_id, grid_size').eq('id', roomId).single()
      .then(({ data }) => { if (active) setRoomInfo(data); });

    supabase.from('room_catalog').select('*').eq('room_id', roomId).order('nome')
      .then(({ data, error: catalogError }) => {
        if (!active) return;
        if (catalogError) console.warn('Catálogo personalizado indisponível:', catalogError.message);
        else setCatalogRows(data || []);
      });

    const channel = supabase
      .channel(`catalog_${roomId}_${uid()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_catalog', filter: `room_id=eq.${roomId}` }, (payload) => {
        setCatalogRows((current) => {
          if (payload.eventType === 'DELETE') return current.filter((row) => row.id !== payload.old.id);
          return [...current.filter((row) => row.id !== payload.new.id), payload.new];
        });
      })
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [roomId]);

  const powersCatalog = useMemo(
    () => [...PODERES_COMUNS, ...PODERES_RESTRITOS, ...catalogRows.filter((row) => row.kind === 'poder').map(powerFromCatalogRow)],
    [catalogRows]
  );
  const aptitudesCatalog = useMemo(
    () => [...APTIDOES_COMUNS, ...APTIDOES_RESTRITAS, ...catalogRows.filter((row) => row.kind === 'aptidao').map(aptitudeFromCatalogRow)],
    [catalogRows]
  );

  // Mestre cria um poder/aptidão novo para esta mesa. Retorna o id usado na ficha.
  const createCatalogEntry = async (entry) => {
    const { data: row, error: insertError } = await supabase
      .from('room_catalog')
      .insert({ ...entry, room_id: roomId, created_by: playerId })
      .select('*')
      .single();

    if (insertError) {
      setError(`Erro ao criar no catálogo: ${insertError.message}`);
      return null;
    }

    setCatalogRows((current) => [...current.filter((item) => item.id !== row.id), row]);
    return `custom:${row.id}`;
  };

  const characterId = character?.id;
  const characterRef = useRef(null); // a ficha do banco de onde o rascunho partiu
  useEffect(() => { characterRef.current = character; }, [character]);

  // Carrega a aparência salva quando a ficha abre (ou muda de personagem).
  useEffect(() => {
    setFigureDraft(character?.attributes?.figure || {});
  }, [characterId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Esc fecha a ficha completa.
  useEffect(() => {
    if (!expanded) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expanded]);

  const loadCharacter = useCallback(async () => {
    setLoading(true);
    setError('');
    if (foraDaMesa) {
      // Ficha salva fora da mesa (ou nova).
      if (!fichaId) {
        setCharacter(null);
        setDraft(emptyCharacter(playerName));
        setLoading(false);
        return;
      }
      const { data: row, error: rowError } = await supabase.from('characters').select('*').eq('id', fichaId).maybeSingle();
      if (rowError || !row) {
        setError(`Erro ao carregar a ficha: ${rowError?.message || 'não encontrada'}`);
        setCharacter(null);
        setDraft(emptyCharacter(playerName));
      } else {
        setCharacter(row);
        setDraft(row);
      }
      setLoading(false);
      return;
    }
    if (criandoNova) {
      setCharacter(null);
      setDraft(emptyCharacter(playerName));
      setLoading(false);
      return;
    }
    let query = supabase.from('characters').select('*').eq('room_id', roomId).eq('is_npc', false);
    if (verFichaId) query = query.eq('id', verFichaId);
    else if (playerId) query = query.eq('owner_id', playerId);
    // Fichas de criatura (Kuchiyose) também são do jogador: pula elas, a ficha dele é a primeira de ninja.
    const { data: linhas, error: fetchError } = await query.order('created_at', { ascending: true });
    const data = (linhas || []).find((row) => !ehCriatura(row)) || null;
    if (fetchError) {
      setError(`Erro ao carregar personagem: ${fetchError.message}`);
      setCharacter(null);
      setDraft(null);
    } else if (data) {
      setCharacter(data);
      setDraft(data);
    } else {
      setCharacter(null);
      setDraft(emptyCharacter(playerName));
    }
    setLoading(false);
  }, [roomId, playerId, playerName, verFichaId, foraDaMesa, fichaId, criandoNova]);

  useEffect(() => { loadCharacter(); }, [loadCharacter]);
  // Fechou a ficha nova sem criar: volta para a ficha em uso.
  useEffect(() => { if (!expanded && criandoNova) setCriandoNova(false); }, [expanded, criandoNova]);
  // Aceitou uma ficha enviada pelo Mestre: recarrega (pode ser a primeira ficha do jogador).
  useEffect(() => {
    const recarregar = () => { carregarFichasMesa(); loadCharacter(); };
    window.addEventListener('vtt:ficha-recebida', recarregar);
    return () => window.removeEventListener('vtt:ficha-recebida', recarregar);
  }, [loadCharacter, carregarFichasMesa]);

  // Quando o Mestre altera Vitalidade/Chakra ou concede EXP/recompensas, a ficha aberta acompanha.
  useEffect(() => {
    if (!characterId) return undefined;

    const channel = supabase
      .channel(`character_${characterId}_${uid()}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'characters', filter: `id=eq.${characterId}` },
        (payload) => {
          // O que a pessoa não mexeu acompanha o banco; o que ela está editando fica como está.
          const base = characterRef.current;
          const fresh = mesclarFicha(base, payload.new);
          characterRef.current = fresh;
          setCharacter(fresh);
          setDraft((current) => (current ? mesclarRascunho(current, base, fresh) : current));
        }
      )
      .subscribe();

    const onRefresh = () => loadCharacter();
    window.addEventListener('vtt:character-refresh', onRefresh);

    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener('vtt:character-refresh', onRefresh);
    };
  }, [characterId, loadCharacter]);

  const data = draft?.attributes || {};
  // Evolução (pág. 31): EXP recebido do Mestre soma aos pontos da criação.
  // Na evolução pode guardar pontos para depois (não precisa gastar tudo).
  const ganho = data.exp_ganho || {};
  const evolucao = ['atributos', 'pericias', 'poderes'].some((k) => Number(ganho[k] || 0) > 0);
  // Liberações do Mestre (Regras da mesa): pontos a mais, nível de poder acima do NC, clãs e poderes de outro clã.
  const { liberados: liberadosRegras, extras, pedidos: pedidosLiberacao, regras: regrasLiberar, gmId: gmDaMesa } = useLiberacoes(character?.room_id || (foraDaMesa ? null : roomId), character?.id); // ficha de uma mesa usa as liberações dela, mesmo aberta em Minhas fichas
  const bonus = extras.pontos;
  // Os pontos dados pelo Mestre contam como pontos da criação (precisam ser gastos como os outros).
  const ATTR_BASE = ATTRIBUTE_POINTS + bonus.atributos;
  const SKILL_BASE = SKILL_POINTS + bonus.pericias;
  const POWER_BASE = POWER_POINTS + bonus.poderes;
  const ATTR_TOTAL = ATTR_BASE + Math.floor(Number(ganho.atributos || 0));
  const SKILL_TOTAL = SKILL_BASE + Math.floor(Number(ganho.pericias || 0));
  const POWER_TOTAL = POWER_BASE + Math.floor(Number(ganho.poderes || 0));
  // Tabela de Evolução (págs. 31–32): o atributo mínimo começa em 0 e sobe 1 a cada NC ímpar;
  // a partir do NC 7, cada novo mínimo dá +2 pontos para Carisma ou Manipulação.
  const ncAtual = Number(draft?.level || NC_DEFAULT);
  const minAtributo = Math.max(0, Math.floor((ncAtual - 3) / 2));
  const SOCIAL_TOTAL = SOCIAL_POINTS + bonus.sociais + (ncAtual >= 7 ? 2 * Math.floor((ncAtual - 5) / 2) : 0);
  const limiteMetade = Math.floor(ncAtual / 2); // perícias e sociais: até metade do NC
  const attributes = data.attributes || emptyAttributes();
  const skillSpending = data.skill_spending || emptySkillSpending();
  const social = data.social || { carisma: 0, manipulacao: 0 };
  const combatBase = data.combat_base || { cc: 3, cd: 3, esq: 3, lm: 3 };

  const attributeSpent = getPointTotal(attributes);
  const skillSpent = getPointTotal(skillSpending);
  const socialSpent = getPointTotal(social);
  const combatMoved = Object.values(combatBase).reduce((sum, value) => sum + Math.max(0, Number(value) - 3), 0);
  // Aptidões: listas estruturadas [{ id, complemento }] escolhidas por combo box.
  // Fichas antigas (texto livre) são convertidas automaticamente pelo nome.
  const freeAptList = (() => {
    const list = Array.isArray(data.aptidoes_gratuitas_list)
      ? data.aptidoes_gratuitas_list
      : migrateLegacyAptitudes(data.aptidoes_gratuitas, aptitudesCatalog);
    return [0, 1, 2].map((index) => list[index] || { id: '', complemento: '' });
  })();
  const extraAptList = Array.isArray(data.aptidoes_extra_list)
    ? data.aptidoes_extra_list
    : migrateLegacyAptitudes(String(data.extra_aptidoes || '').split('\n').filter((line) => line.trim()), aptitudesCatalog);
  const chosenAptitudeNames = aptitudeNames([...freeAptList, ...extraAptList], aptitudesCatalog);
  // O Mestre libera/bloqueia na hora (não depende de a ficha estar completa para salvar).
  const liberarRegras = async (valor) => {
    updateData('regras_livres_mestre', valor);
    if (!character) return;
    const { data: atual } = await supabase.from('characters').select('attributes').eq('id', character.id).single();
    const { error: erro } = await supabase.from('characters')
      .update({ attributes: { ...(atual?.attributes || character.attributes || {}), regras_livres_mestre: valor } }).eq('id', character.id);
    if (erro) setError(`Erro ao liberar regras: ${formatError(erro)}`);
    else setNotice(valor ? 'Regras liberadas para esta ficha.' : 'Regras normais de novo nesta ficha.');
  };
  const regrasLivresMestre = Boolean(data?.regras_livres_mestre || draft?.overrides?.regras_livres);
  const allClans = [draft?.clan, data?.segundo_cla].filter(Boolean).join(' / ');
  // Regras da mesa: poderes/aptidões de outro clã que o Mestre liberou (ex.: roleta de poderes).
  const liberaveisSistema = useMemo(() => [
    ...PODERES_RESTRITOS.filter((p) => p.requisitos?.cla).map((p) => ({ id: p.id, nome: p.nome, tipo: 'poder', cla: p.requisitos.cla })),
    ...APTIDOES_RESTRITAS.filter((a) => a.cla && !a.apenasNpc).map((a) => ({ id: a.id, nome: a.nome, tipo: 'aptidao', cla: a.cla })),
  ], []);
  // Clã inteiro liberado = todos os poderes e aptidões dele.
  const liberados = useMemo(() => new Set([...liberadosRegras, ...idsDosClas(liberaveisSistema, extras.clas)]), [liberadosRegras, extras.clas, liberaveisSistema]);
  const aptitudeIssues = validateAptitudes(freeAptList, extraAptList, aptitudesCatalog, allClans, { regrasLivres: regrasLivresMestre, liberados });
  const freeAptitudes = freeAptList.filter((item) => item.id);
  const extraAptitudes = extraAptList.filter((item) => item.id); // vaga vazia não custa nada
  // Poderes: lista estruturada [{ id, level, name }] escolhida por combo box.
  const powerList = Array.isArray(data.powers_list) ? data.powers_list : [];
  const legacyPowers = String(data.powers || '').trim(); // texto livre da versão antiga
  const currentNc = Number(draft?.level || NC_DEFAULT);
  const powerContext = {
    nc: currentNc,
    attributes,
    aptitudes: chosenAptitudeNames,
    catalog: powersCatalog,
    clan: allClans,
    regrasLivres: regrasLivresMestre,
    liberados,
    nivelExtra: extras.nivelPoder, // o Mestre liberou nível de poder acima do limite do NC
    aprendizagemRapida: aptIdsDe(data).filter((id) => id === 'aprendizagem_rapida').length,
  };
  const powerIssues = validatePowerList(powerList, powerContext);
  // Técnica Avançada (Tensai, pág. 243): duas aptidões de técnica de graça.
  const tecnicasGratis = aptIdsDe(data).includes('tecnica_avancada')
    ? Math.min(2, extraAptitudes.filter((item) => findAptitude(item.id, aptitudesCatalog)?.categoria === 'tecnicas').length) : 0;
  const powerSpent = powersCost(powerList) + (extraAptitudes.length - tecnicasGratis) * 2;
  // Corpulência (Akimichi, pág. 150): +3 × Vigor de Vitalidade. Chakra Expandido (Uzumaki, pág. 193): +50% de chakra.
  const aptIdsFicha = [...(data.aptidoes_gratuitas_list || []), ...(data.aptidoes_extra_list || [])].map((item) => item?.id);
  const vitalityMax = 10 + 3 * Number(attributes.vigor || 0) + 5 * Number(draft?.level || NC_DEFAULT)
    + (aptIdsFicha.includes('corpulencia') ? 3 * Number(attributes.vigor || 0) : 0);
  // Chakra Expandido ×1,5 (pág. 193); Rinnegan sempre ativo: −10% (Hijutsus pág. 65).
  // Controle Perfeito (Tensai, pág. 244): Inteligência no lugar do Espírito em tudo que usa Espírito,
  // inclusive o chakra; Nível 2 (comprado de novo, Int 12): + Inteligência de chakra.
  const intFicha = Number(attributes.inteligencia || 0);
  const controlePerfeito = aptIdsFicha.filter((id) => id === 'controle_perfeito').length;
  const espChakra = controlePerfeito ? Math.max(Number(attributes.espirito || 0), intFicha) : Number(attributes.espirito || 0);
  const chakraMax = Math.floor((10 + 3 * espChakra) * (aptIdsFicha.includes('chakra_expandido') ? 1.5 : 1) * (aptIdsFicha.includes('rinnegan') ? 0.9 : 1))
    + (controlePerfeito >= 2 && intFicha >= 12 ? intFicha : 0);

  // ---------- Combate: precisões, equipamento e defesas ----------
  // Precisão de combate = atributo + valor base (CC/FOR, CD/DES, ESQ/AGI, LM/PER).
  const baseComInstinto = baseDeCombate(data); // Instinto de Batalha (Tensai): +1 na base escolhida
  const combatTotals = Object.fromEntries(COMBAT.map((item) => [
    item.key, Number(attributes[item.attr] || 0) + Number(baseComInstinto[item.key] ?? 3),
  ]));
  const equipment = data.equipment || { weapons: [], armor: 'nenhuma' };
  const weaponItems = Array.isArray(equipment.weapons) ? equipment.weapons : [];
  const armor = findArmor(equipment.armor);
  // Aptidões com nome + complemento (Usar Arma: Katana, por exemplo).
  const aptitudeDetails = [...freeAptList, ...extraAptList]
    .filter((item) => item.id)
    .map((item) => ({ nome: findAptitude(item.id, aptitudesCatalog)?.nome, complemento: item.complemento }));
  const hasHeavyArmorAptitude = armor.exigeApt ? aptitudeDetails.some((apt) => apt.nome === armor.exigeApt) : aptitudeDetails.some((apt) => apt.nome === 'Usar Armaduras Pesadas' || apt.nome === 'Armadura Samurai');
  const weaponsResolved = [
    { uid: 'desarmado', item: { uid: 'desarmado', id: 'ataque-desarmado' }, arma: resolveWeapon({ uid: 'desarmado', id: 'ataque-desarmado' }) },
    ...weaponItems.map((item) => ({ uid: item.uid, item, arma: resolveWeapon(item) })).filter((entry) => entry.arma),
  ];
  const attackContext = { attributes, combat: combatTotals, aptitudes: aptitudeDetails };
  const defenseValues = computeDefenses({
    combat: combatTotals,
    armor,
    hasHeavyArmorAptitude,
    weapons: weaponsResolved.map((entry) => entry.arma),
    aptitudes: aptitudeDetails,
  });

  const derivedSkills = useMemo(() => Object.fromEntries(SKILLS.map((skill) => {
    const trained = Number(skillSpending[skill.key] || 0);
    return [skill.key, skill.trained && trained < 1 ? null : halfRoundedUp(attributes[skill.attr]) + trained];
  })), [attributes, skillSpending]);

  // Contexto dos pré-requisitos (aviso e catálogo "Ver todas"); o Mestre pode liberar exceções.
  const ctxRequisitos = {
    attributes, skills: derivedSkills, combat: combatTotals, aptitudes: chosenAptitudeNames, powers: powerList, clan: draft?.clan,
    regrasLivres: regrasLivresMestre, liberados,
  };
  // Pré-requisitos das aptidões escolhidas (aviso; o Mestre pode liberar exceções).
  const prereqWarnings = [...freeAptList, ...extraAptList]
    .filter((item) => item.id)
    .map((item) => findAptitude(item.id, aptitudesCatalog)?.nome)
    .filter(Boolean)
    .map((nome) => ({ nome, falta: missingPrereqs(nome, {
      attributes, skills: derivedSkills, combat: combatTotals, aptitudes: chosenAptitudeNames, powers: powerList, clan: draft?.clan,
    }) }))
    .filter((w) => w.falta.length);

  const updateDraft = (field, value) => setDraft((current) => ({ ...current, [field]: value }));
  const updateData = (field, value) => setDraft((current) => ({
    ...current,
    attributes: { ...(current.attributes || {}), [field]: value },
  }));
  // Mestre sobe (ou desfaz) um Nível de Campanha: +6 atributos, +4 perícias, +2 poderes (pág. 31).
  const mudarNc = (delta) => setDraft((current) => {
    const nivel = Math.max(NC_DEFAULT, Number(current.level || NC_DEFAULT) + delta);
    const passo = nivel - Number(current.level || NC_DEFAULT);
    if (!passo) return current;
    const atual = current.attributes?.exp_ganho || {};
    const exp_ganho = {
      atributos: Math.max(0, Number(atual.atributos || 0) + 6 * passo),
      pericias: Math.max(0, Number(atual.pericias || 0) + 4 * passo),
      poderes: Math.max(0, Number(atual.poderes || 0) + 2 * passo),
    };
    return { ...current, level: nivel, attributes: { ...(current.attributes || {}), exp_ganho } };
  });
  const updateNested = (group, field, value) => setDraft((current) => ({
    ...current,
    attributes: {
      ...(current.attributes || {}),
      [group]: { ...((current.attributes || {})[group] || {}), [field]: value },
    },
  }));

  const validation = useMemo(() => {
    const issues = [];
    if (!draft?.name?.trim()) issues.push('Informe o nome do personagem.');
    // Pontos podem SOBRAR (ficam guardados para gastar depois — pedido do Mestre: começar sem
    // jutsus e ir pegando). Só gastar A MAIS do que tem é que trava.
    const conta = (spent, _base, total, nome) => {
      if (spent > total) issues.push(`Você usou ${spent - total} ponto(s) de ${nome} a mais (tem ${total}).`);
    };
    conta(attributeSpent, ATTR_BASE, ATTR_TOTAL, 'atributos');
    if (ATTRIBUTES.some(({ key }) => Number(attributes[key]) < 0 || Number(attributes[key]) > Number(draft?.level || NC_DEFAULT))) issues.push('Cada atributo deve ficar entre 0 e o NC da campanha.');
    conta(skillSpent, SKILL_BASE, SKILL_TOTAL, 'perícia');
    if (SKILLS.some(({ key }) => Number(skillSpending[key]) < 0 || Number(skillSpending[key]) > Math.floor(Number(draft?.level || NC_DEFAULT) / 2))) issues.push('Cada perícia respeita o limite de metade do NC, arredondado para baixo.');
    if (socialSpent > SOCIAL_TOTAL) issues.push(`Você usou pontos sociais a mais: ${socialSpent - SOCIAL_TOTAL} (tem ${SOCIAL_TOTAL}).`);
    if (Object.values(social).some((value) => Number(value) < 0 || Number(value) > Math.floor(Number(draft?.level || NC_DEFAULT) / 2))) issues.push('Carisma e Manipulação respeitam o limite de metade do NC.')
    if (combatMoved > 2) issues.push('Você só pode redistribuir até 2 pontos entre as bases de combate.');
    if (freeAptitudes.length > 3) issues.push('São no máximo 3 aptidões gratuitas.');
    issues.push(...aptitudeIssues);
    if (powerSpent > POWER_TOTAL) issues.push(`Você usou ${powerSpent - POWER_TOTAL} ponto(s) de Poder a mais (tem ${POWER_TOTAL}). Cada nível de poder custa 1 e cada aptidão adicional custa 2.`);
    issues.push(...powerIssues);
    issues.push(...problemasTensai(data, powerList));
    if (Number(attributes.vigor || 0) > Number(draft?.level || NC_DEFAULT)) issues.push('Vigor ultrapassa o limite do NC.');
    return issues;
  }, [draft, attributes, attributeSpent, skillSpent, skillSpending, socialSpent, combatMoved, freeAptitudes, extraAptList, aptitudeIssues, powerSpent, powerIssues, evolucao, ATTR_BASE, SKILL_BASE, POWER_BASE, ATTR_TOTAL, SKILL_TOTAL, POWER_TOTAL, SOCIAL_TOTAL, minAtributo, ncAtual]);

  // 💰 Pontos guardados (não travam nada: dá pra gastar quando quiser).
  const guardados = [
    [Math.max(0, ATTR_TOTAL - attributeSpent), 'de atributo', 'atributos'],
    [Math.max(0, SKILL_TOTAL - skillSpent), 'de perícia', 'pericias'],
    [Math.max(0, SOCIAL_TOTAL - socialSpent), 'sociais', 'atributos'],
    [Math.max(0, POWER_TOTAL - powerSpent), 'de Poder', 'poderes'],
    [Math.max(0, 3 - freeAptitudes.length), freeAptitudes.length === 2 ? 'aptidão gratuita' : 'aptidões gratuitas', 'poderes'],
  ].filter(([n]) => n > 0).map(([n, nome, aba]) => ({ n, nome, aba }));
  // Avisos que não travam: atributo mínimo do NC (pág. 31).
  const avisosFicha = (() => {
    if (!(minAtributo > 0)) return [];
    const abaixo = ATTRIBUTES.filter(({ key }) => Number(attributes[key] || 0) < minAtributo).map((a) => a.label);
    return abaixo.length ? [`No NC ${ncAtual} o livro pede todo atributo pelo menos ${minAtributo}: ${abaixo.join(', ')}.`] : [];
  })();

  // Em qual aba cada pendência se resolve (selo ✓ / número em cada aba e o botão "Próximo passo").
  const tabOfIssue = (issue) => {
    if (/perícia/i.test(issue)) return 'pericias';
    if (/atributo|sociais|carisma|vigor/i.test(issue)) return 'atributos';
    if (powerIssues.includes(issue) || aptitudeIssues.includes(issue) || /poder|aptid|afinidade|ninpou|elemento|restrit|clã|hijutsu/i.test(issue)) return 'poderes';
    if (/combate/i.test(issue)) return 'combate';
    return 'identidade';
  };
  const issuesByTab = validation.reduce((acc, issue) => {
    const tab = tabOfIssue(issue);
    (acc[tab] ||= []).push(issue);
    return acc;
  }, {});

  const saveCharacter = async () => {
    if (validation.length) {
      setError(validation[0]);
      setActiveTab(tabOfIssue(validation[0]));
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    // Confere se alguém mudou a ficha e o aviso não chegou (internet oscilou): junta antes de gravar.
    if (character) {
      const { data: agora, error: lerErro } = await supabase.from('characters').select('*').eq('id', character.id).single();
      if (lerErro || !agora) { setError(`Não salvou: ${lerErro ? formatError(lerErro) : 'ficha não encontrada'}`); setSaving(false); return; }
      const junto = mesclarRascunho(draft, character, agora);
      const mudou = ['attributes', 'overrides', 'level', 'xp', 'ryo', 'hp_current', 'chakra_current'].some((k) => JSON.stringify(junto[k]) !== JSON.stringify(draft[k]));
      if (mudou) {
        setCharacter(agora);
        setDraft(junto);
        setError('A ficha mudou enquanto você editava. Já juntei as mudanças: confira e clique em Salvar de novo.');
        setSaving(false);
        return;
      }
    }
    const payload = {
      // Fora da mesa: a ficha fica sem mesa (ou continua na mesa onde a original está).
      room_id: foraDaMesa ? (character?.room_id ?? null) : roomId,
      owner_id: character ? character.owner_id : (playerId || null), // o Mestre editando não vira dono da ficha
      name: draft.name.trim(),
      clan: draft.clan || null,
      village: draft.village || null,
      rank: draft.rank || 'Genin',
      level: Number(draft.level || NC_DEFAULT),
      xp: Number(draft.xp || 0),
      ryo: Number(draft.ryo ?? 100),
      // Campos legados da antiga ficha simplificada; os atributos oficiais ficam no JSONB.
      ninjutsu: 0,
      taijutsu: 0,
      genjutsu: 0,
      hp_max: vitalityMax,
      // NPC do Mestre ainda em montagem (não foi ao mapa): vida e chakra acompanham o máximo.
      hp_current: character && !character.attributes?.npc_novo ? Math.min(Number(draft.hp_current ?? vitalityMax), vitalityMax) : vitalityMax,
      chakra_max: chakraMax,
      chakra_current: character && !character.attributes?.npc_novo ? Math.min(Number(draft.chakra_current ?? chakraMax), chakraMax) : chakraMax,
      stamina_max: Number(draft.stamina_max || 0),
      stamina_current: Number(draft.stamina_current || 0),
      attributes: {
        ...data,
        nc: Number(draft.level || NC_DEFAULT),
        attributes,
        skill_spending: skillSpending,
        social,
        combat_base: combatBase,
        skill_totals: derivedSkills,
        combat_totals: combatTotals,
        defenses: {
          esquiva_dificuldade: defenseValues.esquiva.dificuldade,
          bloqueio: defenseValues.bloqueio.possivel ? defenseValues.bloqueio.precisao : null,
          antecipar: defenseValues.antecipar.precisao,
        },
        equipment,
        // Ficha criada em "Minhas fichas" (fora de mesa): aparece lá mesmo quando a original está numa mesa.
        ...(foraDaMesa && !character?.is_npc ? { ficha_salva: true, sistema: 'shinobi' } : {}),
        // Histórico: a versão que estava salva antes desta vira uma versão (as últimas 10).
        salva_em: new Date().toISOString(),
        versoes: character ? comVersao(data.versoes, versaoDe(character, 'Versão salva')) : (data.versoes || []),
      },
      active_modes: normalizeModes(character?.active_modes ?? draft.active_modes),
      overrides: draft.overrides || {},
      // NPC com ficha do Mestre continua NPC ao salvar (antes virava ficha de jogador).
      is_npc: Boolean(character?.is_npc),
    };
    const request = character
      ? supabase.from('characters').update(payload).eq('id', character.id).select().single()
      : supabase.from('characters').insert(payload).select().single();
    const { data: saved, error: saveError } = await request;
    if (saveError) {
      setError(`Erro ao salvar: ${formatError(saveError)}`);
    } else {
      setCharacter(saved);
      setDraft(saved);
      setNotice(foraDaMesa ? 'Ficha salva!' : 'Ficha salva no Supabase!');
      onSalvo?.(saved);
      // Ficha nova criada dentro da mesa: passa a ser a ficha em uso.
      if (criandoNova && !foraDaMesa) {
        setCriandoNova(false);
        setVerFichaIdBruto(saved.id);
        try { window.localStorage.setItem(chaveFicha, saved.id); } catch { /* sem localStorage */ }
        carregarFichasMesa();
      }
    }
    setSaving(false);
  };

  // Cria o token do personagem no mapa, ligado à ficha (character_id).
  const placeOnMap = async () => {
    if (!character || placing) return;

    setPlacing(true);
    setError('');
    setNotice('');

    const { data: existing, error: findError } = await supabase
      .from('map_tokens')
      .select('id')
      .eq('character_id', character.id)
      .limit(1);

    if (findError) {
      setError(`Erro ao verificar o mapa: ${findError.message}`);
      setPlacing(false);
      return;
    }

    if (existing?.length) {
      setNotice('Seu personagem já está no mapa.');
      setPlacing(false);
      return;
    }

    const { data: room } = await supabase.from('rooms').select('grid_size').eq('id', roomId).single();
    const gridSize = room?.grid_size || 64;
    const [spot] = spawnPoints(1, gridSize); // no meio da tela, num bloco livre

    const { error: insertError } = await supabase.from('map_tokens').insert({
      room_id: roomId,
      character_id: character.id,
      name: character.name,
      image_url: character.avatar_url || `https://api.dicebear.com/7.x/adventurer/png?seed=${character.id}`,
      x: spot.x,
      y: spot.y,
      width: 1,
      height: 1,
      rotation: 0,
      layer: 'token',
      is_hidden: Boolean(character.is_npc && isGM), // NPC nasce oculto (o Mestre revela)
      is_clone: false,
      sprite: figureFor(character), // corpo inteiro da ficha, ou o Genin padrão
    });

    if (insertError) {
      setError(`Erro ao colocar no mapa: ${insertError.message}`);
    } else {
      setNotice('Personagem colocado no mapa!');
    }

    setPlacing(false);
  };

  // Ajuste rápido de Vitalidade/Chakra no modo compacto (salva na hora).
  const adjustResource = async (field, maxField, delta) => {
    if (!character) return;
    // Na mesa, só o Mestre aumenta Vida e Chakra à mão (cura, descanso e pílula sobem sozinhos).
    if (delta > 0 && !podeSubirRecursos) { setError('Só o Mestre aumenta Vida e Chakra. Cura, descanso e pílula do soldado já sobem sozinhos.'); return; }

    const max = Number(character[maxField] ?? 0);
    // A Vitalidade pode ficar negativa (inconsciente, morrendo). Travar em 0 curava quem estava caído.
    const atual = Number(character[field] ?? 0);
    const next = Math.max(field === 'hp_current' ? Math.min(-21, atual) : 0, Math.min(max, atual + delta));
    if (next === character[field]) return;

    setCharacter((current) => ({ ...current, [field]: next }));
    setDraft((current) => ({ ...current, [field]: next }));

    const sigla = field === 'hp_current' ? 'VIT' : field === 'chakra_current' ? 'CK' : field;
    const { error: updateError } = await trackedUpdate(character.id, { [field]: next, ...(field === 'hp_current' ? { active_modes: modosComVida(character.active_modes, next) } : {}) }, `${character.name}: ${sigla} ${Number(character[field] ?? 0)} → ${next} (ficha)`);
    if (updateError) setError(`Erro ao atualizar recurso: ${updateError.message}`);
  };

  // Modos e efeitos ativos: salvam direto no banco (o combate desconta a cada turno).
  // Aparência no mapa: salva na ficha e aplica em todos os tokens deste personagem.
  const savedFigure = character?.attributes?.figure || {};
  const figureChanged = JSON.stringify(savedFigure) !== JSON.stringify(figureDraft || {});

  /**
   * Salva só alguns campos da ficha, em cima do que está no banco AGORA (nunca da cópia da tela,
   * que pode estar velha ou incompleta). Se não der para ler a ficha, não grava nada.
   */
  const salvarCampos = async (campos, rotulo = null) => {
    const { data: atual, error: erroLer } = await supabase.from('characters').select('attributes').eq('id', character.id).single();
    if (erroLer || !atual?.attributes) return { error: erroLer || { message: 'não consegui ler a ficha; nada foi alterado.' } };
    const attributes = { ...atual.attributes, ...campos };
    const { error } = rotulo
      ? await trackedUpdate(character.id, { attributes }, rotulo)
      : await supabase.from('characters').update({ attributes }).eq('id', character.id);
    if (error) return { error };
    setCharacter((current) => ({ ...current, attributes }));
    setDraft((current) => ({ ...current, attributes: { ...(current.attributes || {}), ...campos } }));
    return { error: null };
  };

  const saveFigure = async () => {
    if (!character || savingFigure) return;
    setSavingFigure(true);
    setError('');

    const figure = figureDraft?.url ? { ...figureDraft, mode: 'figure' } : {};
    const { error: sheetError } = await salvarCampos({ figure });
    if (sheetError) {
      setError(`Erro ao salvar a aparência: ${sheetError.message}`);
      setSavingFigure(false);
      return;
    }

    const { error: tokenError } = await supabase.from('map_tokens').update({ sprite: figure }).eq('character_id', character.id);
    if (tokenError) setError(`A ficha foi salva, mas o token não atualizou: ${tokenError.message}`);
    else setNotice(figure.url ? 'Aparência aplicada no mapa!' : 'Voltou ao token redondo.');

    setSavingFigure(false);
  };

  // Versões da skin (canvas/VersoesSkin.js): o token escolhe sozinho; aqui só salva a lista.
  const saveVersoes = async (versoes, fixa) => {
    if (!character) return;
    const { error: updateError } = await salvarCampos({ figure_versoes: versoes, figure_versao_fixa: fixa });
    if (updateError) { setError(`Erro ao salvar as versões: ${updateError.message}`); return; }
    setNotice('Versões da skin salvas!');
  };

  // Contador de Kikaichuu (Aburame): só aparece com a aptidão.
  const temKikaichuu = [...(data.aptidoes_gratuitas_list || []), ...(data.aptidoes_extra_list || [])]
    .some((item) => findAptitude(item?.id, aptitudesCatalog)?.nome === 'Kikaichuu (Inseto Parasita Destruidor)');
  const kikaichuu = temKikaichuu ? kikaichuuStatus({ ...data, skill_totals: { ...(data.skill_totals || {}), lidar_animais: derivedSkills.lidar_animais ?? data.skill_totals?.lidar_animais } }) : null;
  const changeKikaichuu = async (delta) => {
    if (!character || !kikaichuu) return;
    // −1: marca a perda agora · +1: tira a perda mais antiga
    const perdas = delta < 0 ? [...kikaichuu.perdas, Date.now()] : [...kikaichuu.perdas].sort((a, b) => a - b).slice(1);
    const { error: updateError } = await salvarCampos({ kikaichuu_perdas: perdas }, `${character.name}: kikaichuu ${delta < 0 ? '−1' : '+1'}`);
    if (updateError) setError(`Erro ao salvar os kikaichuu: ${updateError.message}`);
  };

  // Kujaku Myoho (Hijutsus Vol. 2 pág. 15): 10 Pontos de Saúde; o 10º gasto tira 1 de Vigor para sempre.
  const temKujaku = (Array.isArray(data.powers_list) ? data.powers_list : []).some((p) => p.id === 'kujaku_myoho');
  const saudeKujaku = Number(data.saude_kujaku ?? 10);
  const vigorPerdidoKujaku = Number(data.kujaku_vigor_perdido || 0);
  const kujakuAnimOff = Boolean(data.kujaku_animacao_off);
  /** Liga/desliga a animação do Kujaku que acende no combate (todos passam a ver igual). */
  const alternarAnimKujaku = async () => {
    if (!character) return;
    const off = !kujakuAnimOff;
    const { error: updateError } = await salvarCampos({ kujaku_animacao_off: off }, `${character.name}: animação do Kujaku ${off ? 'desligada' : 'ligada'}`);
    if (updateError) setError(`Erro ao salvar: ${updateError.message}`);
  };
  const changeSaude = async (delta) => {
    if (!character) return;
    let saude = saudeKujaku + delta;
    let perdido = vigorPerdidoKujaku;
    if (delta === 'sono') saude = 10;
    if (saude <= 0) { saude = 10; perdido += 1; alert('10º ponto de Saúde: perde 1 de Vigor para sempre (e 3 de Vitalidade) e fica fatigado depois do combate. Ajuste o Vigor na aba Atributos (Mestre).'); }
    saude = Math.min(10, saude);
    const { error: updateError } = await salvarCampos({ saude_kujaku: saude, kujaku_vigor_perdido: perdido }, `${character.name}: Saúde do Kujaku ${saude}/10`);
    if (updateError) setError(`Erro ao salvar a Saúde: ${updateError.message}`);
  };

  const saveModes = async (nextModes) => {
    if (!character) return;
    setCharacter((current) => ({ ...current, active_modes: nextModes }));
    setDraft((current) => ({ ...current, active_modes: nextModes }));
    const { error: updateError } = await trackedUpdate(character.id, { active_modes: nextModes }, `${character.name}: modos/efeitos (ficha)`);
    if (updateError) setError(`Erro ao salvar modos: ${updateError.message}`);
  };

  const addMode = (mode) => saveModes([...normalizeModes(character?.active_modes), { id: uid(), ...mode }]);
  const removeMode = (modeId) => saveModes(normalizeModes(character?.active_modes).filter((mode) => mode.id !== modeId));
  const updateMode = (modeId, changes) => saveModes(normalizeModes(character?.active_modes).map((mode) => (mode.id === modeId ? { ...mode, ...changes } : mode)));

  // As rolagens vão para o histórico de dados (não mais para o chat).
  const rollTest = (label, precision) =>
    onRoll?.({ label: `Teste de ${label}`, count: 2, sides: 8, modifier: Number(precision || 0) });

  // Ataque com arma: 2d8 + precisão; o resultado SÓ DOS DADOS define o grau de dano (pág. 258).
  const [lastAttack, setLastAttack] = useState(null);
  const rollAttack = async (arma, modo) => {
    const row = await onRoll?.({ label: `Ataque: ${arma.nome} · ${modo.rotulo}`, count: 2, sides: 8, modifier: modo.precisao });
    if (!row) return;
    const dice = Array.isArray(row.rolls) ? row.rolls.map(Number) : [];
    const diceSum = dice.reduce((sum, value) => sum + value, 0);
    const grade = damageGrade(diceSum, { critico: modo.critico || 15 });
    setLastAttack({
      arma: arma.nome,
      modo: modo.rotulo,
      dice,
      total: Number(row.total),
      ...grade,
      danoBase: modo.danoBase,
      dano: finalDamage(modo.danoBase, grade.grau, { danoFixo: modo.danoFixo }),
    });
  };

  const rollDefense = (label, precision) =>
    onRoll?.({ label: `Defesa: ${label}`, count: 2, sides: 8, modifier: Number(precision || 0) });

  const updateEquipment = (changes) => updateData('equipment', { ...equipment, weapons: weaponItems, ...changes });

  const rollInitiative = () => {
    const diligente = aptitudeDetails.some((apt) => apt.nome === 'Diligente') ? 3 : 0; // pág. 63
    const precision = (derivedSkills.prontidao || 0) + Number(attributes.agilidade || 0) + diligente;
    return onRoll?.({ label: 'Iniciativa', count: 1, sides: 8, modifier: precision });
  };

  if (loading) return <div className="p-4 text-sm text-zinc-400">Carregando ficha do Shinobi no Sho...</div>;
  if (!draft) return <div className="p-4 text-sm text-red-300">{error || 'Não foi possível preparar a ficha.'}<button onClick={loadCharacter} className="mt-3 block rounded bg-zinc-800 px-3 py-2">Tentar novamente</button></div>;

  // ---------- Ficha oficial em PDF (services/FichaPdf.js) ----------
  // (hpMax, ckMax etc. são lidos só no clique, então podem ser declarados mais abaixo.)
  const montarDadosPdf = () => {
    const id = data.identidade || {};
    const meio = (v) => halfRoundedUp(v);
    const num = (v) => Number(v || 0);
    const iniciativa = (derivedSkills.prontidao || 0) + num(attributes.agilidade) + (aptitudeDetails.some((a) => a.nome === 'Diligente') ? 3 : 0);
    const desloc = deslocamentoMetros({ ...(character || {}), attributes: data, overrides: draft?.overrides });
    const nomeApt = (item) => {
      const nome = findAptitude(item.id, aptitudesCatalog)?.nome || item.id;
      return item.complemento ? `${nome}: ${item.complemento}` : nome;
    };
    const ficha = { attributes: data };
    const lista = jutsuList(ficha);
    const comp = compartimentos(Array.isArray(data.inventario) ? data.inventario : []);
    const ACAO = { padrao: 'Padrão', movimento: 'Movimento', parcial: 'Parcial', completa: 'Completa', livre: 'Livre', reacao: 'Reação' };
    const alvoDe = (ef) => (ef.ataque === 'area' ? `Área${ef.area ? ` (${ef.area})` : ''}` : ef.ataque === 'cadeia' ? 'Vários (cadeia)' : ef.ataque === 'alvo' ? '1 alvo' : ef.alcance === 'pessoal' ? 'Você' : '-');
    const alcanceDe = (ef, p) => (ef.alcance === 'pessoal' ? 'Pessoal' : ef.alcance === 'toque' ? 'Toque' : p.alcanceM ? `${p.alcanceM} m (${Math.max(1, Math.floor(p.alcanceM / METROS_POR_BLOCO))} bl.)` : '-');
    return {
      nome: draft.name,
      cla: [draft.clan, data.segundo_cla].filter(Boolean).join(' / '),
      nivelShinobi: draft.rank || 'Genin',
      nc: draft.level || NC_DEFAULT,
      idade: id.idade, genero: id.genero, tendencia: id.tendencia, alturaPeso: id.altura_peso,
      vilaOrigem: id.vila_origem || draft.village, vilaAtuante: draft.village,
      atributos: Object.fromEntries(ATTRIBUTES.map(({ key }) => [key, num(attributes[key])])),
      vidaTotal: hpMax, vidaAtual: hpNow, chakraTotal: ckMax, chakraAtual: ckNow,
      iniciativa: `+${iniciativa}`,
      reacao: defenseValues?.esquiva?.dificuldade ?? 9 + num(combatTotals.esq),
      deslocamento: `${String(desloc).replace('.', ',')} m`,
      armadura: { nome: armor.id === 'nenhuma' ? '' : armor.nome, dureza: armor.durezaCorpo || '-', absorcao: armor.absorcao || 0 },
      carisma: num(social.carisma), manipulacao: num(social.manipulacao),
      // Perícias sociais (Livro Básico, págs. 54–55).
      sociais: valoresSociais({ social, attributes, pericias: derivedSkills }),
      combate: Object.fromEntries(COMBAT.map((c) => [c.key, { total: combatTotals[c.key], base: num(combatBase[c.key] ?? 3), atrib: num(attributes[c.attr]) }])),
      pericias: Object.fromEntries(SKILLS.map((sk) => [sk.key, { total: derivedSkills[sk.key], pontos: num(skillSpending[sk.key]), meio: meio(attributes[sk.attr]) }])),
      anotacoes: [data.concept && `Conceito: ${data.concept}`, data.history && `História: ${data.history}`].filter(Boolean).join('   '),
      inventario: [
        ...(Array.isArray(data.inventario) ? data.inventario : []).map((e) => {
          const info = findItem(e.id) || e;
          return { nome: info.nome || e.id, qtd: e.qtd, comp: info.porComp ? Math.ceil(num(e.qtd) / info.porComp) : '', anot: info.descricao || '' };
        }),
        ...weaponItems.map((w) => ({ nome: resolveWeapon(w)?.nome || w.nome, qtd: w.quantidade || 1, comp: '', anot: 'arma' })),
      ],
      compUsados: `${comp.ocupados} (livres ${3 + comp.fornecidos})`,
      ryos: draft.ryo ?? '',
      pontosPoder: POWER_TOTAL, pontosGastos: powerSpent,
      poderes: powerList.map((p) => ({
        nome: p.name || powersCatalog.find((c) => c.id === p.id)?.nome || p.id,
        nivel: p.level || 1,
        efeitos: (Array.isArray(p.efeitos) ? p.efeitos : []).map((e) => findEfeito(e)?.nome || e).join(', ') || (Array.isArray(p.jutsus) ? p.jutsus.join(', ') : ''),
      })),
      aptidoes: {
        gratuitas: freeAptList.filter((a) => a.id).map(nomeApt),
        extras: extraAptList.filter((a) => a.id).map((a) => ({ nome: nomeApt(a), pts: 2 })),
      },
      calcJutsus: lista.filter((j) => j.efeito?.dano != null).map((j) => {
        const p = jutsuParams(j, j.nivelPoder);
        return { nome: j.nome, custo: p.custo, nivel: j.nivelPoder, dureza: p.dureza, danoElemental: ELEMENTOS[j.poderId]?.danoBonus ? `+${ELEMENTOS[j.poderId].danoBonus}` : '-', bonus: '-', danoBase: p.dano ?? '-' };
      }),
      // Armas da ficha primeiro; o ataque desarmado vai por último (a tabela tem 4 linhas).
      armados: [...weaponsResolved.filter((w) => w.uid !== 'desarmado'), ...weaponsResolved.filter((w) => w.uid === 'desarmado')].flatMap(({ item, arma }) => attackModes(arma, { ...attackContext, quantidade: item.quantidade, duasMaos: item.duasMaos })
        .map((m) => ({ nome: `${arma.nome} (${m.tipo === 'cc' ? 'CC' : 'CD'})`, dano: arma.danoFixo ?? arma.dano, bonus: m.formula || '', alcance: `${m.alcanceM} m`, critico: `${m.critico || 15}-16`, dureza: arma.dureza || '-', danoBase: m.danoBase }))),
      jutsus: lista.map((j) => {
        const ef = j.efeito || {};
        const p = jutsuParams(j, j.nivelPoder);
        const evo = (j.evolucoes || []).map((e) => `Nv ${e.nivel}: ${e.texto}`).join(' ');
        return {
          nome: j.nome, acao: ACAO[ef.acao || 'padrao'] || ef.acao, nivel: j.nivelPoder,
          alvo: alvoDe(ef), dano: p.dano ?? '-', alcance: alcanceDe(ef, p),
          duracao: ef.duracao || (ef.fica ? 'Contínua' : 'Instantânea'),
          efeitos: `${ef.nome || ''}${j.poderNome ? ` (${j.poderNome})` : ''}`,
          custo: `${p.custo} CK`,
          descricao: [limparTexto(ef.resumo || '') || ef.resumo, evo, ef.pagina ? `(pág. ${ef.pagina})` : ''].filter(Boolean).join(' '),
        };
      }),
    };
  };
  const baixarPdf = async () => {
    if (gerandoPdf) return;
    setGerandoPdf(true);
    setError('');
    try {
      const { baixarFichaPdf } = await import('../services/FichaPdf.js');
      await baixarFichaPdf(montarDadosPdf());
    } catch (e) {
      console.error(e);
      setError(`Não consegui gerar o PDF: ${e.message || e}`);
    } finally {
      setGerandoPdf(false);
    }
  };


  const tabs = [
    ['identidade', 'Identidade'], ['atributos', 'Atributos'], ['pericias', 'Perícias'], ['combate', 'Combate'], ['poderes', 'Poderes'], ['equipamento', 'Equipamento'], ['recursos', 'Recursos'],
  ];

  // ---------------------------------------------------------------
  // FICHA COMPLETA (abre sobreposta ao tabuleiro)
  // ---------------------------------------------------------------
  // Sugestão da IA → rascunho da ficha (só as partes que a IA mudou). A ficha confere tudo antes de salvar.
  const aplicarIA = (m, pedido = '') => setDraft((atual) => {
    const attrs = { ...(atual.attributes || {}), versoes: comVersao(atual.attributes?.versoes, versaoDe(atual, `Antes da IA: ${pedido}`.slice(0, 120))) };
    const complementos = {
      ...Object.fromEntries([...(attrs.aptidoes_gratuitas_list || []), ...(attrs.aptidoes_extra_list || [])].map((a) => [a.id, a.complemento || ''])),
      // complemento escolhido pela IA (ex.: Perito → furtividade), no formato que a ficha guarda ("Furtividade")
      ...Object.fromEntries(Object.entries(m.complementos || {}).map(([id, v]) => [id, rotuloDoComplemento(findAptitude(id), v)])),
    };
    const comComplemento = (lista) => lista.map((a) => (complementos[a.id] !== undefined ? { ...a, complemento: complementos[a.id] } : a));
    // Poder que já estava na ficha mantém o que foi escolhido nele (efeitos de cada nível, nome).
    const poderAntes = Object.fromEntries((attrs.powers_list || []).map((p) => [p.id, p]));
    // Compras sugeridas: entram as armas e os itens e sai o preço dos Ryos.
    const eqAntes = attrs.equipment || { weapons: [], armor: 'nenhuma' };
    const compras = m.equipamento && {
      equipment: { ...eqAntes, ...(m.equipamento.armadura ? { armor: m.equipamento.armadura } : {}),
        weapons: [...(eqAntes.weapons || []), ...(m.equipamento.armas || []).map((id) => ({ uid: uid(), id, quantidade: ARMAS.find((a) => a.id === id)?.unidades || null, duasMaos: false }))] },
      inventario: Object.entries(m.equipamento.itens || {}).reduce((lista, [id, qtd]) => (lista.some((i) => i.id === id)
        ? lista.map((i) => (i.id === id ? { ...i, qtd: Number(i.qtd || 0) + qtd } : i))
        : [...lista, { id, qtd }]), Array.isArray(attrs.inventario) ? attrs.inventario : []),
    };
    return {
      ...atual,
      ...(m.equipamento ? { ryo: Math.max(0, Number(atual.ryo ?? 100) - Number(m.equipamento.custo || 0)) } : {}),
      ...(m.nome !== undefined ? { name: m.nome } : {}),
      ...(m.cla !== undefined ? { clan: m.cla } : {}),
      ...(m.vila !== undefined ? { village: m.vila } : {}),
      attributes: {
        ...attrs,
        ...(m.conceito !== undefined ? { concept: m.conceito } : {}),
        ...(m.historia !== undefined ? { history: m.historia } : {}),
        ...(m.atributos ? { attributes: { ...(attrs.attributes || {}), ...m.atributos } } : {}),
        ...(m.pericias ? { skill_spending: { ...emptySkillSpending(), ...m.pericias } } : {}),
        ...(m.sociais ? { social: { ...(attrs.social || {}), ...m.sociais } } : {}),
        ...(m.combate_base ? { combat_base: { ...(attrs.combat_base || { cc: 3, cd: 3, esq: 3, lm: 3 }), ...m.combate_base } } : {}),
        ...(m.segundo_cla !== undefined ? { segundo_cla: m.segundo_cla } : {}),
        ...(compras || {}),
        ...(m.aptidoes_gratuitas ? { aptidoes_gratuitas_list: m.aptidoes_gratuitas.map((id) => ({ id, complemento: complementos[id] || '' })) } : {}),
        ...(m.aptidoes_extra ? { aptidoes_extra_list: m.aptidoes_extra.map((id) => ({ id, complemento: complementos[id] || '' })) } : {}),
        ...(m.poderes ? { powers_list: m.poderes.map((p) => ({ ...(poderAntes[p.id] || {}), id: p.id, level: p.nivel || 1, name: p.nome_proprio || poderAntes[p.id]?.name || '', ...(p.efeitos ? { efeitos: p.efeitos } : {}) })) } : {}),
        ...(m.complementos && !m.aptidoes_gratuitas ? { aptidoes_gratuitas_list: comComplemento(attrs.aptidoes_gratuitas_list || []) } : {}),
        ...(m.complementos && !m.aptidoes_extra ? { aptidoes_extra_list: comComplemento(attrs.aptidoes_extra_list || []) } : {}),
      },
    };
  });

  // Versão salva → rascunho. Mantém o que é do Mestre (regras liberadas) e o próprio histórico.
  const restaurarVersao = (v) => {
    setDraft((atual) => ({
      ...atual,
      name: v.name ?? atual.name,
      clan: v.clan ?? null,
      village: v.village ?? null,
      rank: v.rank ?? atual.rank,
      level: v.level ?? atual.level,
      attributes: {
        ...(v.attributes || {}),
        versoes: comVersao(atual.attributes?.versoes, versaoDe(atual, 'Antes de restaurar')),
        regras_livres_mestre: atual.attributes?.regras_livres_mestre,
      },
    }));
    setVerVersoes(false);
    setError('');
    setNotice('Versão colocada na ficha. Confira e aperte “Salvar ficha” para confirmar.');
  };

  const fullSheet = (
    <div className="flex h-full flex-col overflow-hidden bg-zinc-950 text-zinc-100">
      <div className="border-b border-zinc-800 p-3">
        {/* No celular: título e Fechar na primeira linha; as ferramentas descem para a segunda. */}
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="titulo-shinobi min-w-0 flex-1 truncate text-xl">Ficha do Shinobi</h2>
          <div className="order-last flex w-full flex-wrap items-center gap-1.5 lg:order-none lg:w-auto lg:gap-2">
            <span className="rounded border border-red-900 bg-red-950/60 px-2 py-1 text-xs font-bold text-red-300">NC {draft.level || NC_DEFAULT}</span>
            {IA_LIGADA && <button onClick={() => setComIA(true)} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs font-bold text-zinc-200 hover:border-red-600 hover:text-white" title="Peça ajuda à IA em qualquer parte da ficha; você vê o antes e o depois">✨ IA</button>}
            <button onClick={baixarPdf} disabled={gerandoPdf} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs font-bold text-zinc-200 hover:border-red-600 hover:text-white disabled:opacity-50" title="Baixar a ficha oficial do Shinobi no Sho preenchida (PDF para imprimir ou mandar para o Mestre)">{gerandoPdf ? '…' : '📄 PDF'}</button>
            {<button onClick={() => setVerVersoes(true)} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs font-bold text-zinc-200 hover:border-red-600 hover:text-white" title="Voltar para uma versão salva antes">🕘 Versões</button>}
            <button onClick={mudarSimples} className={`rounded border px-2 py-1 text-xs font-bold ${simples ? 'border-emerald-700 bg-emerald-950/50 text-emerald-200' : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:text-white'}`} title={simples ? 'Modo simples: só o essencial. Clique para ver a ficha completa.' : 'Ficha completa. Clique para o modo simples (só o essencial).'}>{simples ? '🙂 Simples' : '🧠 Completa'}</button>
            <button onClick={alternarAjuda} className={`rounded border px-2 py-1 text-xs font-bold ${ajuda ? 'border-sky-600 bg-sky-950/60 text-sky-200' : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-white'}`} title="Mostrar ou esconder a explicação de cada aba">❓ Ajuda</button>
          </div>
          <button onClick={() => (foraDaMesa ? onFechar?.() : setExpanded(false))} className="rounded border border-zinc-700 bg-zinc-900 px-3 py-1 text-xs font-bold text-zinc-300 hover:border-red-600 hover:text-white" title={foraDaMesa ? 'Voltar para Minhas fichas' : 'Voltar para o modo compacto (Esc)'}>✕ Fechar</button>
        </div>
        <div className="grid grid-cols-4 gap-1 sm:grid-cols-7">
          {tabs.map(([key, label], index) => {
            const pending = issuesByTab[key]?.length || 0;
            const checked = ['identidade', 'atributos', 'pericias', 'combate', 'poderes'].includes(key);
            return <button key={key} onClick={() => setActiveTab(key)} className={`relative rounded px-1 py-2 text-[10px] font-bold transition-colors ${activeTab === key ? 'bg-red-700 text-white' : 'bg-zinc-900 text-zinc-400 hover:bg-zinc-800 hover:text-white'}`}>
              <span className="mr-0.5 opacity-60">{index + 1}.</span>{label}
              {checked && <span className={`absolute -right-1 -top-1.5 min-w-[1rem] rounded-full px-1 text-[9px] leading-4 ${pending ? 'bg-amber-500 text-black' : 'bg-emerald-600 text-white'}`}>{pending || '✓'}</span>}
            </button>;
          })}
        </div>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-3">
        {error && <div className="rounded border border-red-800 bg-red-950/50 p-2 text-xs text-red-200">{error}</div>}
        {issuesByTab[activeTab]?.length > 0 && (
          <div className="rounded border border-amber-700/70 bg-amber-950/30 p-2 text-xs text-amber-100">
            <p className="mb-1 font-bold">Falta nesta aba:</p>
            <ul className="list-disc space-y-0.5 pl-4">{issuesByTab[activeTab].map((issue) => <li key={issue}>{issue}</li>)}</ul>
          </div>
        )}
        {notice && <div className="rounded border border-emerald-800 bg-emerald-950/40 p-2 text-xs text-emerald-200">{notice}</div>}

        {ajuda && AJUDA[activeTab] && (
          <div className="rounded border border-sky-800/70 bg-sky-950/30 p-2 text-xs text-sky-100">
            <p className="mb-1 font-bold">❓ Como funciona esta aba</p>
            <ul className="list-disc space-y-0.5 pl-4">{AJUDA[activeTab].map((linha) => <li key={linha}>{linha}</li>)}</ul>
          </div>
        )}

        {evolucao && (() => {
          // Evolução (pág. 31): pontos novos podem ser gastos agora ou guardados.
          const sobra = [
            [ATTR_TOTAL - attributeSpent, 'Atributo', 'atributos'],
            [SOCIAL_TOTAL - socialSpent, 'Social', 'atributos'],
            [SKILL_TOTAL - skillSpent, 'Perícia', 'pericias'],
            [POWER_TOTAL - powerSpent, 'Poder', 'poderes'],
          ].filter(([n]) => n > 0);
          if (!sobra.length) return null;
          return (
            <div className="rounded border border-orange-600/70 bg-orange-950/40 p-2 text-xs text-orange-100">
              <p className="font-bold">⬆ Você tem pontos novos para gastar</p>
              <div className="mt-1 flex flex-wrap gap-1">
                {sobra.map(([n, nome, aba]) => (
                  <button key={nome} type="button" onClick={() => setActiveTab(aba)} className="rounded border border-orange-700 px-2 py-0.5 font-bold hover:bg-orange-900/50">
                    {n} de {nome} →
                  </button>
                ))}
              </div>
              <p className="mt-1 text-[10px] text-orange-200/70">Pode gastar agora ou guardar para depois. Lembre de salvar a ficha.</p>
            </div>
          );
        })()}

        {activeTab === 'identidade' && <section className="space-y-3">
          {!character && <div className="rounded border border-amber-800/70 bg-amber-950/30 p-3 text-xs text-amber-100">{criandoNova ? 'Ficha nova para esta mesa. Preencha e clique em "Criar personagem": ela vira a sua ficha em uso (dá para trocar em "Ficha em uso").' : 'Você ainda não tem um personagem nesta mesa. Preencha a ficha e salve para criar seu Genin.'}</div>}
          {verClas && <CatalogoFicha titulo="Clãs e Hijutsus" itens={itensDeClas().map((c) => ({ ...c, jaTem: c.nome === draft.clan }))}
                ajuda="Seu personagem tem 1 clã ou hijutsu (ou nenhum). É ele que libera os poderes e aptidões restritos. Toque num para ver o que ele dá."
                onEscolher={(nome) => updateDraft('clan', nome)} onFechar={() => setVerClas(false)} />}
          <Field label="Nome do personagem"><input value={draft.name || ''} onChange={(e) => updateDraft('name', e.target.value)} className={inputClass} placeholder="Nome do shinobi" /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label={<span className="flex items-center justify-between gap-2">Clã ou Hijutsu <button type="button" onClick={(e) => { e.preventDefault(); setVerClas(true); }} className="rounded border border-amber-800 px-1.5 text-[10px] font-bold normal-case text-amber-300 hover:bg-amber-950/40">📖 Ver todos</button></span>}>
              <ListOrOther value={draft.clan || ''} onChange={(v) => updateDraft('clan', v)} emptyLabel="Nenhum"
                groups={CLAS_E_HIJUTSUS.map((g) => ({ label: g.grupo, options: g.itens.map((c) => ({ value: c, label: c })) }))}
                known={TODOS_CLAS} placeholder="Nome do clã ou Hijutsu" />
            </Field>
            {(!simples || isGM || data.segundo_cla) && <Field label="Segundo Clã / Hijutsu (se o Mestre liberou)">
              <input value={data.segundo_cla || ''} onChange={(e) => updateData('segundo_cla', e.target.value)} className={inputClass} placeholder="Ex.: Jiton (Satetsu), Hyuuga..." />
            </Field>}
          </div>
          {(!simples || isGM || data.regras_livres_mestre) && <div className="rounded border border-amber-800/80 bg-amber-950/20 p-2.5 text-xs">
            <label className="flex items-start gap-2 cursor-pointer font-bold text-amber-200">
              <input
                type="checkbox"
                checked={Boolean(data.regras_livres_mestre)}
                disabled={!isGM}
                onChange={(e) => isGM && liberarRegras(e.target.checked)}
                className="mt-0.5 accent-amber-500"
              />
              <div>
                <span>🔓 Liberar regras / Exceções autorizadas pelo Mestre{!isGM && <span className="ml-1 font-normal text-zinc-500">(só o Mestre marca)</span>}</span>
                <p className="font-normal text-[11px] text-zinc-400 mt-0.5">
                  Permite combinar poderes e aptidões de clãs diferentes (por exemplo, ter Areia de Ferro e ser do clã Aburame). Os pontos de poder são divididos normalmente entre as escolhas.
                </p>
              </div>
            </label>
          </div>}
          <div className="grid grid-cols-2 gap-2">
            <Field label="Vila">
              <ListOrOther value={draft.village || ''} onChange={(v) => updateDraft('village', v)} emptyLabel="Escolha a vila"
                groups={[{ options: VILAS.map((v) => ({ value: v.valor, label: v.rotulo })) }]}
                known={VILAS.map((v) => v.valor)} placeholder="Nome da vila" />
            </Field>
            <Field label="Graduação">
              <ListOrOther value={draft.rank || 'Genin'} onChange={(v) => updateDraft('rank', v)}
                groups={[{ options: GRADUACOES.map((g) => ({ value: g.valor, label: `${g.valor} (NC ${g.nc})` })) }]}
                known={GRADUACOES.map((g) => g.valor)} placeholder="Graduação" />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Nível de Campanha">
              {isGM ? (
                <div className="flex items-center gap-1">
                  <button type="button" disabled={ncAtual <= NC_DEFAULT} onClick={() => mudarNc(-1)} className={stepButton} title="Desfazer uma subida de nível">−</button>
                  <div className={`${inputClass} text-center font-bold`}>NC {ncAtual}</div>
                  <button type="button" onClick={() => mudarNc(1)} className={stepButton} title="Subir de nível: +6 atributos, +4 perícias, +2 poderes">+</button>
                </div>
              ) : <div className={`${inputClass} text-zinc-400`}>NC {ncAtual} (o Mestre sobe o nível)</div>}
            </Field>
          </div>
          {/* Campos da ficha oficial (vão para o PDF). */}
          <MaisDetalhes simples={simples} rotulo="Idade, gênero, altura e outros (opcional)">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {[['idade', 'Idade', 'Ex.: 12 anos'], ['genero', 'Gênero', 'Ex.: Masculino'], ['vila_origem', 'Vila de origem', 'Se for outra'],
              ['tendencia', 'Tendência', 'Ex.: Neutro'], ['altura_peso', 'Altura & peso', 'Ex.: 1,50 m · 42 kg']].map(([k, rotulo, dica]) => (
              <Field key={k} label={rotulo}>
                <input value={data.identidade?.[k] || ''} onChange={(e) => updateNested('identidade', k, e.target.value)} className={inputClass} placeholder={dica} />
              </Field>
            ))}
          </div>
          </MaisDetalhes>
          <Field label="Conceito"><textarea value={data.concept || ''} onChange={(e) => updateData('concept', e.target.value)} className={`${inputClass} min-h-16 resize-y`} placeholder="Quem é seu personagem? Qual seu estilo?" /></Field>
          <Field label="História"><textarea value={data.history || ''} onChange={(e) => updateData('history', e.target.value)} className={`${inputClass} min-h-24 resize-y`} placeholder="Família, objetivos, passado..." /></Field>
          <div className="rounded border border-zinc-800 bg-zinc-900/70 p-3 text-xs text-zinc-400">Todo personagem começa no <b className="text-zinc-200">NC 4 · Genin</b>. Cada nível a mais dá <b className="text-zinc-200">+6 em Atributos, +4 em Perícias e +2 em Poderes</b> (pág. 31). {isGM ? 'Use o + do Nível de Campanha para subir o personagem e depois salve a ficha.' : 'Quando o Mestre subir seu nível, os pontos novos aparecem aqui na ficha.'}</div>
        </section>}

        {activeTab === 'atributos' && <section className="space-y-3">
          <PointsBar label="Pontos de Atributos" spent={attributeSpent} total={ATTR_TOTAL} />
          <p className="text-xs text-zinc-500">{`Você tem ${ATTR_TOTAL} pontos para distribuir (pode deixar sobrando e gastar depois).`} Nenhum atributo passa do NC {ncAtual}{minAtributo > 0 ? ` e todos precisam ser pelo menos ${minAtributo}` : ''}.</p>
          {ATTRIBUTES.map((attr) => <div key={attr.key} className="flex items-center justify-between rounded border border-zinc-800 bg-zinc-900 p-2">
            <div className="min-w-0 pr-2"><p className="text-sm font-semibold">{attr.label} <span className="text-[10px] font-normal text-zinc-500">{attr.short}</span></p><p className="text-[11px] text-zinc-400">{ATRIBUTO_SERVE[attr.key]}</p>{SKILLS.some((sk) => sk.attr === attr.key) && <p className="text-[10px] text-zinc-600">Perícias: {SKILLS.filter((sk) => sk.attr === attr.key).map((sk) => sk.label).join(', ')}</p>}</div>
            <div className="flex items-center gap-2"><button onClick={() => updateNested('attributes', attr.key, Math.max(0, Number(attributes[attr.key] || 0) - 1))} className={stepButton}>−</button><span className="w-6 text-center font-black tabular-nums">{attributes[attr.key] || 0}</span><button disabled={attributeSpent >= ATTR_TOTAL || Number(attributes[attr.key] || 0) >= ncAtual} onClick={() => updateNested('attributes', attr.key, Math.min(ncAtual, Number(attributes[attr.key] || 0) + 1))} className={stepButton}>+</button></div>
          </div>)}
          <div className="rounded border border-zinc-800 bg-zinc-900 p-3"><PointsBar label="Pontos Sociais" spent={socialSpent} total={SOCIAL_TOTAL} /><p className="mt-1 text-[11px] text-zinc-500">Os testes sociais (Blefar, Intimidação, Barganha…) ficam na aba Perícias.</p>{['carisma', 'manipulacao'].map((key) => <div key={key} className="mt-2 flex items-center justify-between text-sm"><span>{key === 'carisma' ? 'Carisma' : 'Manipulação'}</span><div className="flex items-center gap-2"><button onClick={() => updateNested('social', key, Math.max(0, Number(social[key] || 0) - 1))} className={stepButton}>−</button><b>{social[key] || 0}</b><button disabled={socialSpent >= SOCIAL_TOTAL || Number(social[key] || 0) >= limiteMetade} onClick={() => updateNested('social', key, Math.min(limiteMetade, Number(social[key] || 0) + 1))} className={stepButton}>+</button></div></div>)}</div>
        </section>}

        {activeTab === 'pericias' && <section className="space-y-3">
          <PointsBar label="Pontos de Perícias" spent={skillSpent} total={SKILL_TOTAL} />
          <p className="text-xs text-zinc-400">Perícias são o que o personagem sabe fazer fora da luta (e às vezes dentro dela). Cada uma já começa com um valor (metade do atributo dela); cada ponto que você gasta soma +1. No máximo metade do NC de pontos em cada perícia. Pontos que sobrarem ficam guardados.</p>
          {SKILLS.map((skill) => {
            const locked = skill.unavailableAtNc4 && Number(draft.level || NC_DEFAULT) === 4;
            const spent = Number(skillSpending[skill.key] || 0);
            return <div key={skill.key} className={`rounded border p-2 ${locked ? 'border-zinc-900 bg-zinc-950 opacity-50' : 'border-zinc-800 bg-zinc-900'}`}>
              <div className="flex items-center justify-between gap-2"><div><p className="text-sm font-semibold">{skill.label} {skill.trained && <span className="text-[9px] text-amber-400">TREINADA</span>}</p><p className="text-[11px] text-zinc-300">{PERICIA_FAZ[skill.key]}</p><p className="text-[10px] text-zinc-500">Começa em ½ {ATTRIBUTES.find((a) => a.key === skill.attr)?.short} ({halfRoundedUp(attributes[skill.attr])}){skill.trained ? ' · treinada: só dá para usar com pelo menos 1 ponto' : ''}{locked ? ' · indisponível no NC 4' : ''}</p></div><div className="flex items-center gap-2"><span className="w-6 text-center text-sm font-black text-red-300">{locked || (skill.trained && spent < 1) ? '—' : derivedSkills[skill.key]}</span><button disabled={locked || spent <= 0} onClick={() => updateNested('skill_spending', skill.key, Math.max(0, spent - 1))} className={stepButton}>−</button><span className="w-4 text-center text-xs">{spent}</span><button disabled={locked || spent >= limiteMetade || skillSpent >= SKILL_TOTAL} onClick={() => updateNested('skill_spending', skill.key, Math.min(limiteMetade, spent + 1))} className={stepButton}>+</button></div></div>
            </div>;
          })}
          <TestesSociais social={social} attributes={attributes} pericias={derivedSkills} onRoll={rollTest} />
        </section>}

        {activeTab === 'combate' && <section className="space-y-3">
          <div className="rounded border border-zinc-800 bg-zinc-900 p-3"><h3 className="mb-1 text-sm font-bold text-red-300">Habilidades de Combate</h3><p className="mb-3 text-[11px] text-zinc-400">Quanto maior, melhor você luta. Cada uma = atributo + base. A base começa em 3, e você pode passar até 2 pontos de uma base para outra.</p><div className="grid grid-cols-2 gap-2">{COMBAT.map((item) => <div key={item.key} className="rounded bg-zinc-950 p-2"><p className="text-[10px] text-zinc-400">{item.label}</p><p className="text-[10px] text-zinc-500">{COMBATE_SERVE[item.key]}</p><p className="text-xl font-black">{Number(attributes[item.attr] || 0) + Number(combatBase[item.key] ?? 3)}</p><p className="text-[10px] text-zinc-500">Base {combatBase[item.key] ?? 3} + {item.short} {attributes[item.attr] || 0}</p><div className="mt-2 flex gap-2"><button onClick={() => updateNested('combat_base', item.key, Math.max(1, Number(combatBase[item.key] ?? 3) - 1))} className={stepButton}>−</button><button onClick={() => updateNested('combat_base', item.key, Number(combatBase[item.key] ?? 3) + 1)} className={stepButton}>+</button></div></div>)}</div><p className="mt-2 text-[10px] text-zinc-500">Pontos redistribuídos: {combatMoved}/2</p></div>
          <button onClick={rollInitiative} className="w-full rounded border border-red-900 bg-red-950/50 px-3 py-3 text-sm font-bold text-red-200 hover:bg-red-900/60">🎲 Rolar Iniciativa (1d8 + Agilidade + Prontidão)</button>
        </section>}
        {activeTab === 'poderes' && <section className="space-y-3">
          {regrasLivresMestre && (
            <div className="rounded border border-amber-700 bg-amber-950/40 p-2.5 text-xs text-amber-200 flex items-center justify-between">
              <span>✨ <b>Exceções do Mestre liberadas:</b> Você pode combinar poderes e aptidões de outros clãs (ex.: Satetsu + Kikaichuu). Divida seus pontos de Poder entre eles livremente!</span>
              <span className="text-[10px] bg-amber-900/80 px-2 py-0.5 rounded font-black text-amber-100">REGRAS LIVRES</span>
            </div>
          )}
          {character?.id && (character.room_id || !foraDaMesa) && (
            <MaisDetalhes simples={simples && !isGM} rotulo="Pedir algo ao Mestre (liberações e exceções)">
            <LiberacoesFicha roomId={character.room_id || roomId} gmId={gmDaMesa || roomInfo?.gm_id} isGM={isGM} character={character}
              regras={regrasLiberar} pedidos={pedidosLiberacao} liberaveis={liberaveisSistema} />
            </MaisDetalhes>
          )}
          {prereqWarnings.length > 0 && (
            <div className="rounded border border-sky-800/70 bg-sky-950/30 p-2 text-xs text-sky-100">
              <p className="mb-1 font-bold">Pré-requisitos não cumpridos (o Mestre pode liberar):</p>
              <ul className="list-disc space-y-0.5 pl-4">{prereqWarnings.map((w) => <li key={w.nome}><b>{w.nome}</b> pede {w.falta.join(' e ')}</li>)}</ul>
            </div>
          )}
          <div className="rounded border border-zinc-800 bg-zinc-900 p-3"><h3 className="mb-2 text-sm font-bold text-red-300">Aptidões e Poderes</h3><p className="mb-2 text-[11px] text-zinc-500">Escolha 3 aptidões gratuitas. Aptidões adicionais custam 2 pontos de Poder; cada nível de Poder custa 1 ponto.</p><AptitudePicker title="Aptidões gratuitas" fixedSlots list={freeAptList} onlyFree catalog={aptitudesCatalog} isGM={isGM} ctxRequisitos={ctxRequisitos} onCreate={createCatalogEntry} onChange={(next) => updateData('aptidoes_gratuitas_list', next)} /><PowerPicker list={powerList} context={powerContext} legacyText={legacyPowers} isGM={isGM} onCreate={createCatalogEntry} onChange={(next) => updateData('powers_list', next)} onClearLegacy={() => updateData('powers', '')} />{aptIdsDe(data).includes('talento_natural') && <TalentoNaturalPicker valor={data.talento_natural} powerList={powerList} onChange={(v) => updateData('talento_natural', v)} />}<AptitudePicker title="Aptidões adicionais (2 pontos cada)" list={extraAptList} catalog={aptitudesCatalog} isGM={isGM} ctxRequisitos={ctxRequisitos} onCreate={createCatalogEntry} onChange={(next) => updateData('aptidoes_extra_list', next)} /><p className={`mt-2 text-xs font-bold ${powerSpent === POWER_TOTAL ? 'text-emerald-400' : 'text-amber-300'}`}>Pontos de Poder utilizados: {powerSpent}/{POWER_TOTAL}</p></div>
          {character?.id && !foraDaMesa && (
            <InvocacoesPanel
              invocador={character}
              isGM={isGM}
              playerId={playerId}
              onPermissao={async (livre) => {
                updateData('kuchiyose_livre', livre);
                const { data: fresh } = await supabase.from('characters').select('attributes').eq('id', character.id).single();
                const attributes = { ...(fresh?.attributes || character.attributes || {}), kuchiyose_livre: livre };
                const { error: permError } = await supabase.from('characters').update({ attributes }).eq('id', character.id);
                if (permError) alert('Erro ao salvar a permissão: ' + permError.message);
                else setCharacter((c) => ({ ...c, attributes }));
              }}
              onContrato={async (especie) => {
                updateData('contrato', especie);
                const { data: fresh } = await supabase.from('characters').select('attributes').eq('id', character.id).single();
                const attributes = { ...(fresh?.attributes || character.attributes || {}), contrato: especie };
                const { error: cErr } = await supabase.from('characters').update({ attributes }).eq('id', character.id);
                if (cErr) alert('Erro ao salvar o contrato: ' + cErr.message);
                else setCharacter((c) => ({ ...c, attributes }));
              }}
            />
          )}
        </section>}

        {activeTab === 'equipamento' && <section className="space-y-3">
          <EquipmentEditor
            nasMaos={Array.isArray(equipment.nasMaos) ? equipment.nasMaos : []}
            weaponItems={weaponItems}
            weaponsResolved={weaponsResolved}
            armorId={armor.id}
            hasHeavyArmorAptitude={hasHeavyArmorAptitude}
            attackContext={attackContext}
            isGM={isGM}
            onChange={updateEquipment}
            ryo={Number(draft?.ryo ?? 0)}
            inventario={Array.isArray(data.inventario) ? data.inventario : []}
            onComprar={(item) => {
              const ryo = Number(draft?.ryo ?? 0);
              if (ryo < item.preco) { alert(`Faltam ${item.preco - ryo} Ryos.`); return; }
              updateDraft('ryo', ryo - item.preco);
              if (ITENS_GERAIS.includes(item)) {
                const inv = Array.isArray(data.inventario) ? data.inventario : [];
                const atual = inv.find((i) => i.id === item.id);
                updateData('inventario', atual ? inv.map((i) => (i.id === item.id ? { ...i, qtd: Number(i.qtd || 0) + 1 } : i)) : [...inv, { id: item.id, qtd: 1 }]);
              }
            }}
          />
          <DefensePanel defenses={defenseValues} armor={armor} onRoll={rollDefense} />
          <AttackPanel weaponsResolved={weaponsResolved} attackContext={attackContext} onAttack={rollAttack} lastAttack={lastAttack} onClear={() => setLastAttack(null)} />
          <p className="text-[10px] text-zinc-500">Lembre de salvar a ficha depois de mudar o equipamento.</p>
        </section>}

        {activeTab === 'recursos' && <section className="space-y-3">
          <div className="rounded border border-zinc-800 bg-zinc-900 p-3 text-xs">
            <h3 className="mb-2 text-sm font-bold text-red-300">Experiência e recompensas</h3>
            <div className="mb-1 flex justify-between text-[11px] text-zinc-400"><span>EXP (sobe o NC ao chegar em 100)</span><span>{Number(draft?.xp || 0)}/100</span></div>
            <div className="h-2 overflow-hidden rounded-full bg-zinc-800"><div className="h-full bg-red-600" style={{ width: `${Math.min(100, Number(draft?.xp || 0))}%` }} /></div>
            <p className="mt-2 text-zinc-300">💰 {Number(draft?.ryo ?? 0)} Ryos</p>
            {evolucao && <p className="mt-1 text-zinc-400">Pontos de EXP recebidos: +{Math.floor(Number(ganho.atributos || 0))} atributo, +{Math.floor(Number(ganho.pericias || 0))} perícia, +{Math.floor(Number(ganho.poderes || 0))} poder.</p>}
            {kikaichuu && (
              <div className="mt-2 rounded border border-zinc-800 bg-zinc-950 p-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold text-zinc-200">🪲 Kikaichuu: {kikaichuu.disponiveis} de {kikaichuu.total}</p>
                  <div className="flex gap-1">
                    <button type="button" disabled={!kikaichuu.disponiveis} onClick={() => changeKikaichuu(-1)} title="Um kikaichuu foi destruído ou perdido" className="rounded border border-zinc-700 px-2 py-0.5 font-bold text-zinc-200 disabled:opacity-40">−1</button>
                    <button type="button" disabled={!kikaichuu.perdidos} onClick={() => changeKikaichuu(1)} title="Um kikaichuu voltou antes dos 2 dias" className="rounded border border-zinc-700 px-2 py-0.5 font-bold text-zinc-200 disabled:opacity-40">+1</button>
                  </div>
                </div>
                <p className="mt-1 text-[10px] text-zinc-500">1 por nível de Lidar com Animais (100 insetos cada). Ataque de alvo único destrói 1; em área, todos da área. Cada perdido volta sozinho em 2 dias{kikaichuu.proxima ? ` — o próximo em ${new Date(kikaichuu.proxima).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}` : ''}.</p>
              </div>
            )}
            {temKujaku && character && (
              <div className="mt-2 rounded border border-purple-900 bg-zinc-950 p-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold text-purple-200">🦚 Saúde (Kujaku): {saudeKujaku} de 10</p>
                  <div className="flex gap-1">
                    <button type="button" onClick={() => changeSaude(-1)} title="Gastou 1 ponto (Saimin, ou técnica usada fora do painel de jutsus)" className="rounded border border-zinc-700 px-2 py-0.5 font-bold text-zinc-200">−1</button>
                    <button type="button" disabled={saudeKujaku >= 10} onClick={() => changeSaude('sono')} title="Uma noite de sono completa recupera os pontos gastos" className="rounded border border-zinc-700 px-2 py-0.5 font-bold text-zinc-200 disabled:opacity-40">😴 Dormiu</button>
                  </div>
                </div>
                <button type="button" onClick={alternarAnimKujaku}
                  title="A animação do Kujaku que aparece em volta do boneco quando começa o combate. Vale para todos da mesa."
                  className={`mt-1 w-full rounded border px-2 py-1 text-[11px] font-bold ${kujakuAnimOff ? 'border-zinc-700 text-zinc-400' : 'border-purple-700 bg-purple-950/50 text-purple-200'}`}>
                  ✨ Animação no combate: {kujakuAnimOff ? 'desligada' : 'ligada'}
                </button>
                <p className="mt-1 text-[10px] text-zinc-500">Cada técnica do Kujaku Myoho gasta 1 sozinha (Saimin 1, Cura 2: use o −1). Ao gastar o 10º: −1 de Vigor para sempre, fatigado após o combate e volta a 10.{vigorPerdidoKujaku ? ` Vigor já perdido: ${vigorPerdidoKujaku}.` : ''}</p>
              </div>
            )}
            {(data.itens_recebidos || []).length > 0 && (
              <div className="mt-2"><p className="font-bold text-zinc-300">Itens recebidos</p>
                <ul className="list-disc pl-4 text-zinc-400">{data.itens_recebidos.map((item) => <li key={item.uid}>{item.nome}{item.quantidade > 1 ? ` ×${item.quantidade}` : ''}</li>)}</ul>
              </div>
            )}
          </div>
          <InventarioPanel
            inventario={Array.isArray(data.inventario) ? data.inventario : []}
            ryo={Number(draft?.ryo ?? 0)}
            onChange={(next) => updateData('inventario', next)}
            onRyo={(valor) => updateDraft('ryo', valor)}
          />
          <div className="grid grid-cols-2 gap-2"><ResourceCard label="Vitalidade máxima" value={vitalityMax} /><ResourceCard label="Chakra máximo" value={chakraMax} /></div>
          <div className="rounded border border-zinc-800 bg-zinc-900 p-3"><h3 className="mb-3 text-sm font-bold text-red-300">Recursos atuais</h3><Field label={`Vitalidade atual (máx. ${vitalityMax})`}><input type="number" min="0" max={vitalityMax} value={draft.hp_current ?? vitalityMax} onChange={(e) => updateDraft('hp_current', Math.max(0, Math.min(podeSubirRecursos ? vitalityMax : Number(character?.hp_current ?? vitalityMax), Number(e.target.value))))} className={inputClass} /></Field><Field label={`Chakra atual (máx. ${chakraMax})`}><input type="number" min="0" max={chakraMax} value={draft.chakra_current ?? chakraMax} onChange={(e) => updateDraft('chakra_current', Math.max(0, Math.min(podeSubirRecursos ? chakraMax : Number(character?.chakra_current ?? chakraMax), Number(e.target.value))))} className={inputClass} /></Field><Field label="Ryos"><input type="number" min="0" value={draft.ryo ?? 100} onChange={(e) => updateDraft('ryo', Math.max(0, Number(e.target.value)))} className={inputClass} /></Field><p className="mt-2 text-[10px] text-zinc-500">Vitalidade = 10 + 3 × Vigor + 5 × NC. Chakra = 10 + 3 × Espírito. Genin começa com 100 Ryos para equipamentos.</p></div>
          <div className="rounded border border-zinc-800 bg-zinc-900 p-3"><h3 className="text-sm font-bold text-red-300">Testes rápidos</h3><p className="mb-2 text-[10px] text-zinc-500">Sistema de testes do SNS: 2d8 + precisão.</p><div className="grid grid-cols-2 gap-2">{ATTRIBUTES.map((attr) => <button key={attr.key} onClick={() => rollTest(attr.label, attributes[attr.key])} className="rounded border border-zinc-700 bg-zinc-950 px-2 py-2 text-xs font-semibold hover:border-red-600">🎲 {attr.label} ({attributes[attr.key]})</button>)}{SKILLS.filter((skill) => (!skill.unavailableAtNc4 || Number(draft.level || NC_DEFAULT) !== 4) && derivedSkills[skill.key] !== null).map((skill) => <button key={skill.key} onClick={() => rollTest(skill.label, derivedSkills[skill.key])} className="rounded border border-zinc-700 bg-zinc-950 px-2 py-2 text-xs font-semibold hover:border-red-600">🎲 {skill.label} ({derivedSkills[skill.key]})</button>)}</div></div>
        </section>}
      </div>

      <div className="border-t border-zinc-800 bg-zinc-950 p-3"><div className="mb-2 flex items-center justify-between text-[10px] text-zinc-500"><span>{character ? 'Personagem salvo' : 'Novo personagem'}</span><span>{validation.length ? `${validation.length} pendência(s)` : 'Pronto para salvar'}</span></div>{guardados.length > 0 && <div className="mb-2 flex flex-wrap items-center gap-1 text-[10px]"><span className="font-bold text-emerald-300" title="Pontos que sobraram ficam guardados: dá pra salvar assim e gastar quando quiser.">💰 Guardados:</span>{guardados.map((g) => <button key={g.nome} type="button" onClick={() => setActiveTab(g.aba)} className="rounded-full border border-emerald-800 bg-emerald-950/40 px-2 py-0.5 text-emerald-200 hover:bg-emerald-900/50">{g.n} {g.nome}</button>)}</div>}{avisosFicha.map((a) => <p key={a} className="mb-1 text-[10px] text-amber-300">⚠️ {a}</p>)}<div className="flex flex-wrap gap-2">{(() => {
        const order = tabs.map(([key]) => key);
        const next = order.find((key) => issuesByTab[key]?.length && key !== activeTab) || (!issuesByTab[activeTab]?.length ? order.find((key) => issuesByTab[key]?.length) : null);
        return next ? <button type="button" onClick={() => setActiveTab(next)} className="flex-1 whitespace-nowrap rounded border border-amber-600 bg-amber-950/40 px-3 py-2.5 text-sm font-bold text-amber-200 hover:bg-amber-900/50">Próximo passo: {tabs.find(([key]) => key === next)[1]} →</button> : null;
      })()}<button onClick={saveCharacter} disabled={saving} className="flex-1 whitespace-nowrap rounded bg-red-700 px-3 py-2.5 text-sm font-black text-white transition hover:bg-red-600 disabled:cursor-wait disabled:opacity-60">{saving ? 'Salvando...' : character ? 'Salvar ficha' : 'Criar personagem'}</button>{character && !foraDaMesa && <button onClick={placeOnMap} disabled={placing} className="flex-1 whitespace-nowrap rounded border border-zinc-700 bg-zinc-900 px-3 py-2.5 text-sm font-bold text-zinc-200 transition hover:border-red-600 disabled:cursor-wait disabled:opacity-60">{placing ? 'Colocando...' : '📍 Colocar no mapa'}</button>}</div></div>
    </div>
  );

  // ---------------------------------------------------------------
  // MODO COMPACTO (painel lateral): só o necessário durante o jogo
  // ---------------------------------------------------------------
  const hpMax = Number(character?.hp_max ?? vitalityMax);
  const hpNow = Number(character?.hp_current ?? hpMax);
  const ckMax = Number(character?.chakra_max ?? chakraMax);
  const ckNow = Number(character?.chakra_current ?? ckMax);

  const compactSheet = (
    <div className="flex h-full flex-col overflow-hidden bg-zinc-950 text-zinc-100">
      <div className="border-b border-zinc-800 p-3">
        {/* Cartão do personagem (design do Canva): retrato, nome, Vida e Chakra. */}
        <div className="flex gap-3">
          <RetratoFicha character={character} />
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <h2 className="titulo-shinobi truncate text-xl leading-tight text-zinc-50">{character?.name || 'Sem personagem'}</h2>
              <span className="shrink-0 rounded border border-red-900 bg-red-950/60 px-1.5 py-0.5 text-[11px] font-bold text-red-300">NC {draft.level || NC_DEFAULT}</span>
            </div>
            {character && <p className="truncate text-[11px] font-bold uppercase tracking-wide text-zinc-500">{[character.clan, character.rank, character.village].filter(Boolean).join(' · ')}</p>}
            {character && (
              <div className="mt-1.5 space-y-1">
                <BarraCartao rotulo="VIDA" atual={hpNow} max={hpMax} cor="bg-red-600" />
                <BarraCartao rotulo="CHAKRA" atual={ckNow} max={ckMax} cor="bg-sky-500" />
              </div>
            )}
          </div>
        </div>
        {(minhasNaMesa.length > 1 || (isGM && dosOutros.length > 0)) && (
          <label className="mt-2 block text-[11px] font-bold text-zinc-400">
            {minhasNaMesa.length > 1 ? 'Ficha em uso' : 'Ver ficha de'}
            <select value={verFichaId} onChange={(e) => setVerFichaId(e.target.value)} onFocus={carregarFichasMesa}
              title="Escolha qual ficha aparece aqui. Seus personagens: você usa e edita. Dos jogadores (Mestre): para conferir e ajustar."
              className="mt-0.5 w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs text-zinc-100">
              {minhasNaMesa.length <= 1 && <option value="">Minha ficha</option>}
              {minhasNaMesa.length > 1 && (
                <optgroup label="Meus personagens">
                  {minhasNaMesa.map((f, i) => <option key={f.id} value={i === 0 ? '' : f.id}>{f.name || 'Sem nome'}</option>)}
                </optgroup>
              )}
              {isGM && dosOutros.length > 0 && (
                <optgroup label="Fichas dos jogadores">
                  {dosOutros.map((f) => <option key={f.id} value={f.id}>{f.name || 'Sem nome'}</option>)}
                </optgroup>
              )}
            </select>
          </label>
        )}
        {!foraDaMesa && (
          <button type="button" onClick={() => { setCriandoNova(true); setExpanded(true); }}
            title="Abre uma ficha em branco aqui mesmo. Ao criar, ela entra nesta mesa e vira a sua ficha em uso."
            className="mt-1.5 inline-block text-[11px] font-bold text-zinc-500 underline-offset-2 hover:text-red-300 hover:underline">
            ➕ Criar outra ficha para esta mesa
          </button>
        )}
        {isGM && !foraDaMesa && character?.id && (!character.owner_id || character.owner_id === playerId) && (
          <EnviarFicha ficha={character} roomId={roomId} />
        )}
        <div className="mt-3 flex gap-1.5">
          <button onClick={() => setExpanded(true)} className="flex-1 rounded border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm font-bold text-zinc-200 transition hover:border-red-600 hover:text-white">⤢ {character ? 'Abrir ficha completa' : 'Criar personagem'}</button>
          {character && <button onClick={baixarPdf} disabled={gerandoPdf} title="Baixar a ficha oficial preenchida em PDF" className="shrink-0 rounded border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm font-bold text-zinc-200 transition hover:border-red-600 hover:text-white disabled:opacity-50">{gerandoPdf ? '…' : '📄 PDF'}</button>}
        </div>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-3">
        {error && <div className="rounded border border-red-800 bg-red-950/50 p-2 text-xs text-red-200">{error}</div>}
        {notice && <div className="rounded border border-emerald-800 bg-emerald-950/40 p-2 text-xs text-emerald-200">{notice}</div>}

        {!character && <div className="rounded border border-amber-800/70 bg-amber-950/30 p-3 text-xs text-amber-100">Você ainda não tem um personagem nesta mesa. Abra a ficha completa para criar seu Genin.</div>}

        {character && <>
          <AjusteRapido rotulo="Vida" soTirar={!podeSubirRecursos} onAdjust={(delta) => adjustResource('hp_current', 'hp_max', delta)} />
          <AjusteRapido rotulo="Chakra" soTirar={!podeSubirRecursos} onAdjust={(delta) => adjustResource('chakra_current', 'chakra_max', delta)} />

          <div>
            <p className="mb-1 flex items-baseline justify-between text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              <span>Atributos</span><span className="font-normal normal-case">toque para rolar · 2d8 + valor</span>
            </p>
            <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 rounded border border-zinc-800 bg-zinc-900 px-2 py-1.5">
              {ATTRIBUTES.map((attr) => (
                <button key={attr.key} onClick={() => rollTest(attr.label, attributes[attr.key])} title={`Rolar ${attr.label}: 2d8 + ${attributes[attr.key] || 0}`}
                  className="flex items-center justify-between border-b border-zinc-800/70 py-1 text-left text-xs hover:text-red-300">
                  <span className="text-zinc-300">{attr.label}</span><b className="tabular-nums text-zinc-50">{attributes[attr.key] || 0}</b>
                </button>
              ))}
            </div>
          </div>

          <TestesSociais compacto social={social} attributes={attributes} pericias={derivedSkills} onRoll={rollTest} />

          <JutsusConhecidos character={character} onFora={() => {
            setNotice('Jutsus se usam no seu turno de combate. A regra completa está na ficha, aba Poderes.');
            setActiveTab('poderes');
            setExpanded(true);
          }} />

          <button onClick={rollInitiative} className="w-full rounded border border-red-900 bg-red-950/50 px-3 py-2 text-sm font-bold text-red-200 hover:bg-red-900/60">🎲 Iniciativa</button>

          <AttackPanel compact weaponsResolved={weaponsResolved} attackContext={attackContext} onAttack={rollAttack} lastAttack={lastAttack} onClear={() => setLastAttack(null)} />
          <DefensePanel compact defenses={defenseValues} armor={armor} onRoll={rollDefense} />

          <ModesPanel modes={normalizeModes(character.active_modes)} onAdd={addMode} onRemove={removeMode} onUpdate={isGM ? updateMode : undefined} />

          <div className="space-y-1">
            <AppearanceEditor value={figureDraft} onChange={setFigureDraft} />
            {figureChanged && (
              <button onClick={saveFigure} disabled={savingFigure} className="w-full rounded bg-red-700 py-2 text-xs font-bold text-white hover:bg-red-600 disabled:opacity-50">
                {savingFigure ? 'Aplicando…' : '✓ Aplicar aparência no mapa'}
              </button>
            )}
            <VersoesSkinEditor key={character.id} character={character} temKujaku={temKujaku} temAparencia={Boolean(savedFigure.url)} onSalvar={saveVersoes} />
          </div>

          <button onClick={placeOnMap} disabled={placing} className="w-full rounded border border-zinc-700 bg-zinc-900 px-4 py-2 text-sm font-bold text-zinc-200 transition hover:border-red-600 disabled:cursor-wait disabled:opacity-60">{placing ? 'Colocando...' : '📍 Colocar no mapa'}</button>
        </>}
      </div>
    </div>
  );

  // Fora da mesa: a ficha completa é a página inteira.
  // O que a IA recebe: a ficha como está agora e os limites de pontos desta ficha (criação + evolução).
  const fichaParaIA = draft && {
    nome: draft.name || '',
    cla: draft.clan || '',
    segundo_cla: data.segundo_cla || '',
    vila: draft.village || '',
    conceito: data.concept || '',
    historia: data.history || '',
    atributos: attributes,
    pericias: Object.fromEntries(Object.entries(skillSpending).filter(([, v]) => Number(v) > 0)),
    sociais: { carisma: Number(social.carisma || 0), manipulacao: Number(social.manipulacao || 0) },
    aptidoes_gratuitas: freeAptList.map((a) => a.id).filter(Boolean),
    aptidoes_extra: extraAptList.map((a) => a.id).filter(Boolean),
    poderes: powerList.filter((p) => p.id).map((p) => ({ id: p.id, nivel: Number(p.level || 1), nome: p.name || '', efeitos: (p.efeitos || []).filter(Boolean) })),
    complementos: Object.fromEntries([...freeAptList, ...extraAptList].filter((a) => a.id && a.complemento)
      .map((a) => [a.id, chaveDoComplemento(findAptitude(a.id, aptitudesCatalog), a.complemento)])),
    combate_base: combatBase,
    equipamento: {
      armas: weaponItems.filter((w) => w.id && !w.custom).map((w) => w.id),
      itens: Object.fromEntries((Array.isArray(data.inventario) ? data.inventario : []).map((i) => [i.id, Number(i.qtd || 0)])),
      ryo: Number(draft.ryo ?? 100),
      armadura: armor.id && armor.id !== 'nenhuma' ? armor.id : null, // a IA sabe a armadura atual (pág. 139)
    },
    // Nomes do que já está na ficha (inclui o que o Mestre criou no catálogo da mesa).
    nomes: Object.fromEntries([
      ...[...freeAptList, ...extraAptList].filter((a) => a.id).map((a) => [a.id, findAptitude(a.id, aptitudesCatalog)?.nome || a.id]),
      ...powerList.filter((p) => p.id).map((p) => [p.id, findPower(p.id, powersCatalog)?.nome || p.name || p.id]),
    ]),
  };
  const limitesParaIA = {
    atributos: ATTR_TOTAL,
    pericias: SKILL_TOTAL,
    poder: POWER_TOTAL,
    min_atributo: minAtributo,
    max_atributo: ncAtual,
    max_pericia: limiteMetade,
    pericias_disponiveis: SKILLS.filter((s) => !(s.unavailableAtNc4 && ncAtual === 4)).map((s) => s.key),
    pericias_atributo: Object.fromEntries(SKILLS.map((s) => [s.key, s.attr])),
    sociais: SOCIAL_TOTAL,
    max_social: limiteMetade,
    complementos_escolhas: Object.fromEntries(aptitudesCatalog.filter((a) => a.complemento === 'texto' && escolhasDoComplemento(a))
      .map((a) => [a.id, escolhasDoComplemento(a)])),
  };
  const modalIA = (comIA || verVersoes) && (
    <>
      {comIA && (
        <FichaComIA nc={ncAtual} papel={foraDaMesa ? 'geral' : 'mesa'} livre={regrasLivresMestre} liberados={[...liberados]}
          ficha={fichaParaIA} limites={limitesParaIA} rotulosPericias={Object.fromEntries(SKILLS.map((s) => [s.key, s.label]))}
          onAplicar={aplicarIA} onFechar={() => setComIA(false)} />
      )}
      {verVersoes && <VersoesFicha versoes={draft?.attributes?.versoes || []} onRestaurar={restaurarVersao} onFechar={() => setVerVersoes(false)} />}
    </>
  );
  if (foraDaMesa) return <div className="h-full">{fullSheet}{modalIA}</div>;
  // 🎯 Aba Perícias (barra da direita): só os testes, com os mesmos números da ficha.
  if (modo === 'pericias') {
    return <PainelPericias nome={draft?.name} attributes={attributes} pericias={derivedSkills} nc={Number(draft.level || NC_DEFAULT)} onRoll={onRoll} />;
  }

  return (
    <>
      {compactSheet}
      {modalIA && createPortal(modalIA, document.body)}
      {expanded && createPortal(
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 p-2 sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) setExpanded(false); }}>
          <div className="h-full w-full max-w-4xl overflow-hidden rounded-lg border border-zinc-700 shadow-2xl">
            {fullSheet}
          </div>
        </div>,
        document.body
      )}
    </>
  );
}

// ---------------------------------------------------------------------
// 🎯 Painel de Perícias: rolar qualquer teste com um clique (2d8 + valor).
// ---------------------------------------------------------------------

function PainelPericias({ nome, attributes, pericias, nc, onRoll }) {
  const [busca, setBusca] = useState('');
  const [bonus, setBonus] = useState(0);
  const [ultimo, setUltimo] = useState(null);
  const sem = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const filtro = sem(busca.trim());
  const combina = (label) => !filtro || sem(label).includes(filtro);

  const rolar = async (label, valor) => {
    const mod = Number(valor || 0) + bonus;
    const row = await onRoll?.({ label: `Teste de ${label}${bonus ? ` (${bonus > 0 ? '+' : ''}${bonus} do Mestre)` : ''}`, count: 2, sides: 8, modifier: mod });
    if (row) setUltimo({ label, dados: row.rolls || [], total: row.total });
  };
  const sinal = (v) => (Number(v) >= 0 ? `+${v}` : `${v}`);

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="space-y-2 border-b border-zinc-800 p-3">
        <p className="text-xs text-zinc-400">Testes de <span className="font-bold text-zinc-100">{nome || 'seu personagem'}</span>: 2d8 + valor. O resultado vai para o histórico de dados.</p>
        <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="🔎 Procurar perícia (ex.: furtividade)"
          className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-sm text-zinc-100 placeholder:text-zinc-600" />
        <div className="flex items-center gap-2 text-xs">
          <span className="text-zinc-400" title="Bônus ou penalidade que o Mestre pediu para este teste">Bônus/penalidade do Mestre:</span>
          <button type="button" onClick={() => setBonus((b) => b - 1)} className="rounded border border-zinc-700 px-2 font-bold">−</button>
          <span className={`w-7 text-center font-black ${bonus > 0 ? 'text-emerald-300' : bonus < 0 ? 'text-red-300' : 'text-zinc-300'}`}>{sinal(bonus)}</span>
          <button type="button" onClick={() => setBonus((b) => b + 1)} className="rounded border border-zinc-700 px-2 font-bold">+</button>
          {bonus !== 0 && <button type="button" onClick={() => setBonus(0)} className="text-zinc-500 hover:text-white">zerar</button>}
        </div>
        {ultimo && (
          <p className="rounded border border-red-900 bg-red-950/30 px-2 py-1 text-xs">
            🎲 {ultimo.label}: <span className="text-zinc-400">[{ultimo.dados.join(' + ')}]</span> = <span className="text-lg font-black text-red-200">{ultimo.total}</span>
          </p>
        )}
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto p-3">
        {ATTRIBUTES.filter((a) => combina(a.label) || SKILLS.some((sk) => sk.attr === a.key && combina(sk.label))).map((attr) => {
          const lista = SKILLS.filter((sk) => sk.attr === attr.key && combina(sk.label) && !(sk.unavailableAtNc4 && nc === 4));
          return (
            <div key={attr.key}>
              <button type="button" onClick={() => rolar(attr.label, attributes[attr.key])} title={`Teste de ${attr.label} (o atributo puro): 2d8 ${sinal(attributes[attr.key] || 0)}`}
                className="mb-1 flex w-full items-center justify-between rounded border border-red-900/70 bg-red-950/30 px-2 py-1.5 text-left text-xs font-black uppercase tracking-wide text-red-200 hover:border-red-500">
                <span>🎲 {attr.label}</span><span>{sinal(attributes[attr.key] || 0)}</span>
              </button>
              <div className="grid grid-cols-1 gap-1">
                {lista.map((sk) => {
                  const valor = pericias[sk.key];
                  const travada = valor === null || valor === undefined;
                  return (
                    <button key={sk.key} type="button" disabled={travada} onClick={() => rolar(sk.label, valor)}
                      title={travada ? 'Perícia treinada: só dá para usar com pelo menos 1 ponto gasto nela.' : `${PERICIA_FAZ[sk.key] || ''} (2d8 ${sinal(valor)})`}
                      className="flex items-center justify-between gap-2 rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-left hover:border-red-600 disabled:cursor-not-allowed disabled:opacity-40">
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-zinc-100">{sk.label}{sk.trained && <span className="ml-1 text-[9px] text-amber-400">TREINADA</span>}</span>
                        <span className="block truncate text-[10px] text-zinc-500">{travada ? 'Precisa de 1 ponto para usar' : PERICIA_FAZ[sk.key]}</span>
                      </span>
                      <span className="shrink-0 text-sm font-black text-red-300">{travada ? '—' : sinal(valor)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
// Seletores por combo box. O botão "+" (só para o Mestre) cria um item
// novo no catálogo desta mesa (tabela room_catalog).
// ---------------------------------------------------------------------

const CUSTOM_GROUP_LABEL = '★ Criados pelo Mestre';

const O_QUE_E_PODER = {
  geral: 'Ninpou: ninjutsu sem elemento, com o seu estilo. Cada nível libera um Efeito novo.',
  elemento: 'Elemento básico (afinidade elemental). Cada nível libera um Efeito do elemento.',
  tecnica: 'Poder de técnicas prontas: cada nível libera técnicas do livro.',
  restrito: 'Poder de clã ou hijutsu: só para quem é do clã ou tem o hijutsu.',
};

function PowerPicker({ list, context, legacyText, isGM, onCreate, onChange, onClearLegacy }) {
  const [creatingFor, setCreatingFor] = useState(null); // índice da linha que pediu o "+", ou 'new'
  const [verTodos, setVerTodos] = useState(false);
  const catalog = context.catalog;
  const limit = maxPowerLevel(context.nc) + Math.max(0, Number(context.nivelExtra || 0));
  // Aprendizagem Rápida (Tensai, pág. 243): cada compra libera mais uma Versatilidade.
  const versatilExtra = Number(context.aprendizagemRapida || 0);
  const usedIds = list.map((item) => item.id)
    .filter((id, i, arr) => id !== 'versatilidade' || arr.filter((x) => x === 'versatilidade').length > versatilExtra);

  const updateItem = (index, patch) => onChange(list.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  const removeItem = (index) => onChange(list.filter((_, i) => i !== index));
  const addItem = () => {
    const firstFree = catalog.find((poder) => !usedIds.includes(poder.id));
    if (firstFree) onChange([...list, { id: firstFree.id, level: 1, name: '' }]);
  };

  // 📖 Ver todos: cartões com o que é, o que faz e o que precisa.
  const itensCatalogo = () => catalog.map((p) => {
    const precisa = [];
    Object.entries(p.requisitos?.atributos || {}).forEach(([key, minimo]) => precisa.push({ texto: `${NOMES_DE_ATRIBUTOS[key] || key} ${minimo}`, ok: Number(context.attributes?.[key] || 0) >= minimo }));
    (p.requisitos?.aptidoes || []).forEach((nome) => precisa.push({ texto: `Aptidão ${nome}`, ok: (context.aptitudes || []).some((a) => String(a).toLowerCase() === String(nome).toLowerCase()) }));
    const clas = [].concat(p.requisitos?.cla || []);
    if (clas.length) {
      const ok = context.regrasLivres || context.liberados?.has?.(p.id) || clas.some((c) => String(context.clan || '').toLowerCase().includes(String(c).toLowerCase()));
      precisa.unshift({ texto: `Ser do clã/hijutsu ${clas.join(' ou ')} (aba Identidade)`, ok: Boolean(ok) });
    }
    return {
      id: p.id, nome: p.nome, grupo: p.custom ? CUSTOM_GROUP_LABEL : TIPOS_DE_PODER[p.tipo] || 'Outros',
      oQueE: p.custom ? 'Poder criado pelo Mestre para esta mesa.' : O_QUE_E_PODER[p.tipo] || '',
      oQueFaz: p.resumo || '',
      extra: 'Custa 1 ponto de Poder por nível. Você começa no Nv 1 e sobe depois.',
      precisa, pagina: p.pagina, jaTem: usedIds.includes(p.id),
    };
  });

  const handleCreated = (newId) => {
    if (!newId) return;
    if (creatingFor === 'new') onChange([...list, { id: newId, level: 1, name: '' }]);
    else updateItem(creatingFor, { id: newId });
  };

  const renderOptions = (currentId) => <>
    {Object.entries(TIPOS_DE_PODER).map(([tipo, label]) => <optgroup key={tipo} label={label}>
      {catalog.filter((p) => !p.custom && p.tipo === tipo).map((p) => <option key={p.id} value={p.id} disabled={p.id !== currentId && usedIds.includes(p.id)}>{p.nome}</option>)}
    </optgroup>)}
    {catalog.some((p) => p.custom) && <optgroup label={CUSTOM_GROUP_LABEL}>
      {catalog.filter((p) => p.custom).map((p) => <option key={p.id} value={p.id} disabled={p.id !== currentId && usedIds.includes(p.id)}>{p.nome}</option>)}
    </optgroup>}
  </>;

  return <div className="mb-3">
    <div className="mb-1 flex items-center justify-between gap-2 text-xs font-semibold text-zinc-400">
      <span>Poderes</span>
      <span className="flex items-center gap-2">
        <span className="text-[10px] text-zinc-500">Nível máximo no NC {context.nc}: {limit}</span>
        <button type="button" onClick={() => setVerTodos(true)} className="rounded border border-amber-800 px-2 py-0.5 text-[11px] font-bold text-amber-300 hover:bg-amber-950/40">📖 Ver todos</button>
      </span>
    </div>
    {verTodos && <CatalogoFicha titulo="Poderes" itens={itensCatalogo()} onEscolher={(id) => onChange([...list, { id, level: 1, name: '' }])} onFechar={() => setVerTodos(false)}
      ajuda="Poder é de onde vêm os jutsus. Toque num poder para ver os detalhes. Não precisa pegar nenhum agora: os pontos ficam guardados." />}

    {legacyText && <div className="mb-2 rounded border border-amber-800/70 bg-amber-950/30 p-2 text-[11px] text-amber-100">
      Poderes digitados na versão antiga: <b>{legacyText.replace(/\n/g, ', ')}</b>. Escolha-os de novo abaixo e depois <button type="button" onClick={onClearLegacy} className="underline hover:text-white">apague este aviso</button>.
    </div>}

    <div className="space-y-2">
      {list.map((item, index) => {
        const poder = findPower(item.id, catalog);
        const problems = validatePower(item, context);
        const levelOptions = Array.from({ length: Math.max(limit, Number(item.level || 1)) }, (_, i) => i + 1);
        const requirements = describeRequirements(poder);

        return <div key={index} className={`rounded border p-2 ${problems.length ? 'border-amber-800/70 bg-amber-950/20' : 'border-zinc-800 bg-zinc-950'}`}>
          <div className="flex gap-1">
            <select value={item.id} onChange={(e) => updateItem(index, { id: e.target.value })} className={`${inputClass} min-w-0 flex-1 px-2`}>
              {!poder && <option value={item.id}>— escolha —</option>}
              {renderOptions(item.id)}
            </select>
            {isGM && <PlusButton title="Criar um poder novo para esta mesa" onClick={() => setCreatingFor(index)} />}
            <select value={item.level} onChange={(e) => updateItem(index, { level: Number(e.target.value) })} className={`${inputClass.replace('w-full', '')} w-20 shrink-0 px-2`} title="Nível (custa 1 ponto por nível)">
              {levelOptions.map((level) => <option key={level} value={level}>Nv {level}</option>)}
            </select>
            <RemoveButton onClick={() => removeItem(index)} />
          </div>

          {poder?.precisaNome && <input value={item.name || ''} onChange={(e) => updateItem(index, { name: e.target.value })} className={`${inputClass} mt-1`} placeholder="Nome do Ninpou (ex.: Ninpou: Hari Jizou)" />}

          {item.id === 'hibon_ninpou' && (
            <div className="mt-1 grid grid-cols-2 gap-1">
              {[0, 1].map((slot) => {
                const atual = Array.isArray(item.hibon) ? item.hibon : ['dano', 'dano'];
                return (
                  <select key={slot} value={atual[slot]} title="Bonificação do Hibon Ninpou (pág. 212)"
                    onChange={(e) => { const next = [...atual]; next[slot] = e.target.value; updateItem(index, { hibon: next }); }}
                    className={inputClass}>
                    <option value="dano">+1 de dano (pode 2×)</option>
                    <option value="dureza" disabled={atual[1 - slot] === 'dureza'}>+2 de dureza</option>
                    <option value="dificuldade" disabled={atual[1 - slot] === 'dificuldade'}>+1 na Dif de resistência</option>
                  </select>
                );
              })}
            </div>
          )}
          {item.id === 'versatilidade' && <VersatilidadePicker item={item} onChange={(patch) => updateItem(index, patch)} />}
          {usaEfeitos(item.id) && <EffectPicker item={item} onChange={(patch) => updateItem(index, patch)} />}

          {poder && <p className="mt-1 text-[10px] text-zinc-500">{poder.resumo} <span className="text-zinc-600">· {poder.custom ? 'criado pelo Mestre' : `pág. ${poder.pagina}`}{requirements ? ` · requer ${requirements}` : ''}</span></p>}
          {problems.map((problem) => <p key={problem} className="mt-1 text-[10px] font-bold text-amber-300">⚠ {problem}</p>)}
        </div>;
      })}
    </div>

    <div className="mt-2 flex gap-1">
      <button type="button" onClick={addItem} disabled={usedIds.length >= catalog.length} className="flex-1 rounded border border-dashed border-zinc-700 py-2 text-xs font-bold text-zinc-400 hover:border-red-600 hover:text-white disabled:opacity-40">+ Adicionar poder</button>
      {isGM && <button type="button" onClick={() => setCreatingFor('new')} className="rounded border border-dashed border-amber-800 px-3 text-xs font-bold text-amber-300 hover:border-amber-500" title="Criar um poder novo para esta mesa">★ Novo poder</button>}
    </div>

    {creatingFor !== null && <CatalogCreator kind="poder" onCreate={onCreate} onCreated={handleCreated} onClose={() => setCreatingFor(null)} />}
  </div>;
}

/**
 * Efeitos do Ninpou/elementos (págs. 91–113): 1 efeito por nível do poder, em ordem.
 * Escolher de novo um efeito já escolhido = evoluir esse efeito.
 */

/** 📖 Clãs e Hijutsus: o que cada um é e o que libera (poderes e aptidões restritas). */
function itensDeClas() {
  const temCla = (alvo, nome) => [].concat(alvo || []).some((c) => String(c).toLowerCase() === String(nome).toLowerCase());
  return CLAS_E_HIJUTSUS.flatMap((g) => g.itens.map((nome) => {
    const poderes = [...PODERES_CLAS, ...PODERES_HIJUTSU].filter((p) => temCla(p.requisitos?.cla, nome));
    const aptidoes = APTIDOES_CLAS.filter((a) => temCla(a.cla, nome));
    const hijutsu = /hijutsu/i.test(g.grupo);
    const pagina = poderes[0]?.pagina || aptidoes[0]?.pagina;
    return {
      id: nome, nome, grupo: g.grupo,
      oQueE: hijutsu
        ? 'Hijutsu: uma técnica secreta que não depende de família. Ocupa o mesmo lugar de um clã na ficha.'
        : 'Clã: a família ninja do personagem. Libera poderes e aptidões que só o clã tem.',
      oQueFaz: poderes.length ? poderes.map((p) => p.resumo).filter(Boolean)[0] || '' : 'Libera as aptidões do clã.',
      extra: [
        poderes.length ? `Poderes que libera: ${poderes.map((p) => p.nome).join(', ')}.` : '',
        aptidoes.length ? `Aptidões que libera: ${aptidoes.map((a) => a.nome).join(', ')}.` : '',
        'Escolher o clã não gasta pontos: os poderes e aptidões dele você compra depois, com os pontos normais.',
      ].filter(Boolean).join(' '),
      precisa: [], pagina, jaTem: false,
    };
  }));
}

// ---------------------------------------------------------------------
// 📖 Catálogo de Equipamentos (armas, armaduras, itens), em linguagem simples.
// Regras: Livro Básico págs. 137–140 e 264–266.
// ---------------------------------------------------------------------
const ITEM_FAZ = {
  algemas: 'Prende as mãos de alguém.',
  coldre_bolsa_com_cinto: 'Bolsa presa no corpo: dá +1 compartimento para carregar itens.',
  mochila: 'Dá +4 compartimentos para carregar itens.',
  corda_15_m: 'Corda de 15 metros.',
  kit_de_artesao_5_usos: 'Ferramentas de artesão. Acaba depois de 5 usos.',
  kit_de_ferramentas_5_usos: 'Ferramentas em geral. Acaba depois de 5 usos.',
  kit_de_medicamentos_5_usos: 'Material de primeiros socorros. Acaba depois de 5 usos.',
  kit_de_laboratorio_5_usos: 'Material de laboratório. Acaba depois de 5 usos.',
  instrumento_musical: 'Um instrumento para tocar.',
  lanterna: 'Ilumina no escuro.',
  caneta: 'Para escrever.',
  pergaminho_jutsus: 'Pergaminho próprio para jutsus.',
  pergaminho_escrita: 'Pergaminho comum, para escrever.',
  tarja_especial_selos: 'Tarja de papel para selos.',
  saco_de_dormir: 'Para dormir fora. Grande: ocupa 2 compartimentos.',
  racao_de_viagem_por_dia: 'Comida para 1 dia de viagem.',
  pilulas_do_soldado_frasco_com_10: 'Toma no seu turno, em Mais (aparece com pouco chakra): recupera metade do Espírito em chakra. Depois de 1 hora cobra o preço: 1ª pílula (até descansar) deixa Fatigado, 2ª Exausto, 3ª Inconsciente; a 4ª não dá chakra e intoxica.',
  kunai: 'Munição: kunais para arremessar (a arma Kunai mostra o dano).',
  shuriken: 'Munição: shurikens para arremessar (a arma Shuriken mostra o dano).',
  senbon: 'Munição: agulhas para arremessar (a arma Senbon mostra o dano).',
  tarja_explosiva: 'Explode: dano 4 numa área de 5 m. Também é arma de arremesso.',
  bomba_de_fumaca: 'Cobre uma área de 10 m de fumaça (não causa dano).',
  bomba_luminosa: 'Clarão numa área de 10 m (não causa dano).',
  flechas_para_arcos: 'Munição para arcos.',
  virotes_para_bestas: 'Munição para bestas.',
};

function espacoDoItem(i) {
  if (i.da) return 'Não ocupa espaço (ela mesma é espaço).';
  if (!i.porComp) return 'Não ocupa espaço.';
  if (i.porComp < 1) return `Ocupa ${Math.round(1 / i.porComp)} compartimentos.`;
  return i.porComp === 1 ? 'Ocupa 1 compartimento.' : `Cabem ${i.porComp} em 1 compartimento.`;
}

function itensDeEquipamento({ aptitudes = [], heavy = false, armorId, atributos = {}, ryo = 0, inventario = [], armasNaFicha = [] }) {
  const metade = (v) => Math.ceil(Number(v || 0) / 2);
  const armas = ARMAS.filter((a) => a.grupo !== 'desarmado').map((a) => {
    const usaCc = a.ataque !== 'cd';
    const usaCd = a.ataque !== 'cc';
    const dano = (attr) => (a.danoFixo != null ? a.danoFixo : metade(atributos[attr]) + Number(a.dano || 0));
    const partes = [];
    if (a.semDano) partes.push('Não causa dano direto.');
    else {
      if (usaCc) partes.push(`Corpo a corpo: dano ${dano('forca')} (metade da Força + ${a.dano}).`);
      if (usaCd) partes.push(a.danoFixo != null ? `À distância: dano base ${a.danoFixo} × grau.` : `À distância: dano ${dano('destreza')} (metade da Destreza + ${a.dano}).`);
    }
    if (a.alcance) partes.push(`Alcance ${a.alcance} m.`);
    if (a.area) partes.push(`Área de ${a.area} m.`);
    const marcial = a.categoria === 'marcial';
    return {
      id: `arma:${a.id}`, nome: a.nome,
      grupo: `Armas ${marcial ? 'marciais' : 'simples'} · ${GRUPOS_DE_ARMA[a.grupo]}`,
      oQueE: `${a.especial ? 'Arma especial e única (Livro de Hijutsus).' : `Arma ${marcial ? 'marcial (de treino)' : 'simples (qualquer um usa)'}.`}${a.tipo ? ` Dano de ${a.tipo.toLowerCase()}.` : ''}${a.par ? ' Vem em par: ocupa as duas mãos.' : a.dupla ? ' Arma dupla: ataca com as duas pontas.' : ''}`,
      oQueFaz: partes.join(' '),
      extra: [armasNaFicha.includes(a.id) ? '✅ Você já tem esta arma (pode pegar outra).' : '', a.critico && a.critico < 15 ? `Crítico mais fácil: a partir de ${a.critico} no 2d8 (o normal é 15).` : '', a.unidades ? `Para dar dano, arremesse pelo menos ${a.unidades} de uma vez.` : '', a.nota || '', `Preço: ${a.preco}.`].filter(Boolean).join(' '),
      precisa: marcial ? [{ texto: `Aptidão Usar Arma (${a.nome}) — sem ela: −3 de precisão`, ok: isProficient(a, aptitudes) }] : [],
      pagina: a.especial ? 82 : 138, jaTem: false,
    };
  });
  const armaduras = ARMADURAS.filter((a) => a.id !== 'nenhuma').map((a) => {
    const semApt = a.tipo === 'pesada' && !heavy;
    const pen = semApt ? a.penalidadeSem : a.penalidade;
    return {
      id: `armadura:${a.id}`, nome: a.nome, grupo: 'Armaduras (só uma por vez)',
      oQueE: `Armadura ${a.tipo === 'pesada' ? 'pesada' : 'leve'}.`,
      oQueFaz: [a.absorcao ? `Absorção ${a.absorcao}: funciona como Vitalidade extra, que acaba primeiro.` : 'Não absorve dano.',
        pen ? `Penalidade ${pen} na Esquiva e em Agilidade, Acrobacia, Atletismo, Escapar e Furtividade.` : 'Sem penalidade.',
        a.permiteBloqueio ? 'Permite Bloquear desarmado.' : '', a.durezaCorpo ? `Dureza de corpo ${a.durezaCorpo}.` : ''].filter(Boolean).join(' '),
      extra: [a.comp ? `${a.comp > 0 ? '+' : ''}${a.comp} compartimento${Math.abs(a.comp) > 1 ? 's' : ''} para itens.` : '', `Preço: ${a.preco} Ryos.`].filter(Boolean).join(' '),
      precisa: a.exigeApt ? [{ texto: `Aptidão ${a.exigeApt} — sem ela: penalidade ${a.penalidadeSem}`, ok: aptitudes.some((x) => x.nome === a.exigeApt) }]
        : a.tipo === 'pesada' ? [{ texto: `Aptidão Usar Armaduras Pesadas — sem ela: penalidade ${a.penalidadeSem}`, ok: heavy }] : [],
      pagina: a.exigeApt ? 78 : 139, jaTem: a.id === armorId,
    };
  });
  const itens = [...ITENS_GERAIS.map((i) => ({ i, servico: false })), ...SERVICOS.map((i) => ({ i, servico: true }))].map(({ i, servico }) => ({
    id: `item:${i.id}`, nome: i.nome, grupo: servico ? 'Serviços e animais (só paga, não vai para a mochila)' : 'Itens (vão para a mochila)',
    oQueE: servico ? 'Serviço ou compra do dia a dia.' : 'Item de aventura.',
    oQueFaz: ITEM_FAZ[i.id] || (servico ? 'Paga e usa na hora.' : ''),
    extra: servico ? '' : `${espacoDoItem(i)}${inventario.find((x) => x.id === i.id)?.qtd ? ` Você tem ${inventario.find((x) => x.id === i.id).qtd}.` : ''}`,
    precisa: [{ texto: `${i.preco} Ryos (você tem ${ryo})`, ok: ryo >= i.preco }],
    pagina: 140, jaTem: false,
  }));
  return [...armas, ...armaduras, ...itens];
}

// ---------------------------------------------------------------------
// 📖 Catálogo de Efeitos (jutsus de Ninpou, elementos e Versatilidade), em linguagem simples.
// ---------------------------------------------------------------------
const ACAO_SIMPLES = {
  padrao: 'Gasta a ação Padrão (a ação principal do seu turno: a mesma de atacar).',
  parcial: 'Gasta a ação Parcial (uma ação rápida: sobra a Padrão para atacar).',
  movimento: 'Gasta a ação de Movimento (no lugar de andar).',
  completa: 'Gasta o turno inteiro (ação Completa).',
  livre: 'Ação Livre: não gasta ação.',
};
const ALCANCE_SIMPLES = {
  pessoal: 'Só em você mesmo.',
  toque: 'Precisa encostar no alvo.',
  comum: 'À distância: o alcance do poder (cresce com o Espírito).',
  tamanho: 'Depende do tamanho que você criar.',
};
function comoFuncionaEfeito(e) {
  const partes = [ACAO_SIMPLES[e.acao] || '', ALCANCE_SIMPLES[e.alcance] || ''];
  if (e.ataque === 'alvo') partes.push('É um ataque contra 1 alvo.');
  else if (e.ataque === 'area') partes.push('Ataca uma área: pega todo mundo dentro dela.');
  else if (e.ataque === 'cadeia') partes.push('Ataque que pula de um alvo para outro.');
  else partes.push('Não é ataque: é um efeito (defesa, apoio, criação…).');
  if (e.dano) partes.push('Causa dano.');
  return partes.filter(Boolean).join(' ');
}
/** Cartões das opções de um nível: efeitos novos e evoluções do que você já pegou. */
function itensDeEfeito(poderId, nomePoder, nivelSlot, antes, prefixo = '') {
  const lista = [];
  efeitosDoPoder(poderId).forEach((e) => {
    const vezes = antes.filter((id) => id === e.id).length;
    if (vezes) {
      const evo = (e.evolucoes || [])[vezes - 1];
      if (!evo) return;
      lista.push({
        id: `${prefixo}${e.id}`, nome: `↑ Evoluir ${e.nome}`, grupo: `${nomePoder}: evoluir o que você já tem`,
        oQueE: `Escolher ${e.nome} de novo não cria outro jutsu: deixa o seu ${e.nome} mais forte.`,
        oQueFaz: evo.texto, precisa: [{ texto: `Poder no nível ${evo.nivel} ou mais`, ok: nivelSlot >= evo.nivel }],
        pagina: e.pagina, jaTem: false,
      });
      return;
    }
    lista.push({
      id: `${prefixo}${e.id}`, nome: e.nome, grupo: `${nomePoder}: jutsus de nível ${e.nivel}`,
      oQueE: comoFuncionaEfeito(e), rotuloE: 'Como funciona', oQueFaz: e.resumo || '',
      extra: (e.evolucoes || []).length ? `Dá para evoluir depois ${e.evolucoes.length}× (escolhendo de novo).` : '',
      precisa: [{ texto: `Poder no nível ${e.nivel} ou mais`, ok: nivelSlot >= e.nivel }],
      pagina: e.pagina, jaTem: false,
    });
  });
  return lista.sort((a, b) => a.grupo.localeCompare(b.grupo, 'pt', { numeric: true }));
}

function EffectPicker({ item, onChange }) {
  const [catalogoSlot, setCatalogoSlot] = useState(null);
  const level = Number(item.level || 1);
  const escolhas = Array.isArray(item.efeitos) ? item.efeitos : [];
  const nomes = Array.isArray(item.jutsus) ? item.jutsus : [];
  const opcoes = efeitosDoPoder(item.id);
  const problemas = validarEfeitos(item.id, escolhas, level);

  const setSlot = (slot, id) => {
    const next = Array.from({ length: level }, (_, i) => escolhas[i] || '');
    next[slot] = id;
    onChange({ efeitos: next });
  };
  const setNome = (slot, nome) => {
    const next = Array.from({ length: level }, (_, i) => nomes[i] || '');
    next[slot] = nome;
    onChange({ jutsus: next });
  };

  const nomePoder = ELEMENTOS[item.id]?.nome || 'Ninpou';
  return <div className="mt-2 space-y-1 rounded border border-zinc-800 bg-zinc-900/60 p-2">
    <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">Jutsus deste poder</p>
    <p className="text-[10px] text-zinc-400">Cada nível do poder te dá <b>1 jutsu</b> (o livro chama de "efeito"). Escolher um que você já tem <b>evolui</b> ele em vez de criar outro. Toque em 📖 para ver as opções explicadas.</p>
    {catalogoSlot !== null && <CatalogoFicha titulo={`${nomePoder} — jutsu do nível ${catalogoSlot + 1}`}
      ajuda="🟢 dá para pegar neste nível · 🔒 só num nível maior do poder. Toque num jutsu para ver como funciona."
      itens={itensDeEfeito(item.id, nomePoder, catalogoSlot + 1, escolhas.slice(0, catalogoSlot))}
      onEscolher={(id) => setSlot(catalogoSlot, id)} onFechar={() => setCatalogoSlot(null)} />}
    {Array.from({ length: level }, (_, slot) => {
      const nivel = slot + 1;
      const atual = escolhas[slot] || '';
      const antes = escolhas.slice(0, slot);
      const efeito = findEfeito(atual);
      return <div key={slot} className="grid grid-cols-[2.2rem_1.6rem_1fr_1fr] items-center gap-1">
        <span className="text-[11px] font-bold text-zinc-400">Nv {nivel}</span>
        <button type="button" onClick={() => setCatalogoSlot(slot)} title="Ver todos os jutsus deste nível, explicados" className="rounded border border-amber-800 py-0.5 text-xs hover:bg-amber-950/40">📖</button>
        <select value={atual} onChange={(e) => setSlot(slot, e.target.value)} className={`${inputClass} px-1 py-1 text-xs`} title={efeito?.resumo || ''}>
          <option value="">— escolha —</option>
          {opcoes.filter((e) => e.nivel <= nivel).map((e) => {
            const vezes = antes.filter((id) => id === e.id).length;
            const evo = vezes ? (e.evolucoes || [])[vezes - 1] : null;
            const label = vezes ? (evo ? `↑ ${e.nome} Nv ${evo.nivel}` : null) : `${e.nome} (Nv ${e.nivel})`;
            if (!label && e.id !== atual) return null;
            const disabled = vezes > 0 && (!evo || evo.nivel > nivel) && e.id !== atual;
            return <option key={e.id} value={e.id} disabled={disabled}>{label || e.nome}</option>;
          })}
        </select>
        <input value={nomes[slot] || ''} onChange={(e) => setNome(slot, e.target.value)} placeholder="Nome do jutsu (opcional)" className={`${inputClass} px-2 py-1 text-xs`} />
        {efeito && <p className="col-span-4 -mt-0.5 pl-[4.3rem] text-[10px] text-zinc-500">{efeito.resumo}</p>}
      </div>;
    })}
    {problemas.map((p) => <p key={p} className="text-[10px] font-bold text-amber-300">⚠ {p}</p>)}
  </div>;
}

/** Mochila: compra itens da tabela (pág. 140) e conta os compartimentos (pág. 126). */
function InventarioPanel({ inventario, ryo, onChange, onRyo }) {
  const [escolha, setEscolha] = useState(ITENS_GERAIS[0].id);
  const comp = compartimentos(inventario);
  const info = findItem(escolha);
  const mudar = (id, delta) => {
    const atual = inventario.find((i) => i.id === id);
    const qtd = Math.max(0, Number(atual?.qtd || 0) + delta);
    if (!atual) { onChange([...inventario, { id, qtd }]); return; }
    // Mantém a posição e os dados do item (nome/descrição dos itens criados pelo Mestre).
    onChange(qtd ? inventario.map((i) => (i.id === id ? { ...i, qtd } : i)) : inventario.filter((i) => i.id !== id));
  };
  const comprar = () => {
    if (!info) return;
    if (ryo < info.preco) { alert(`Faltam ${info.preco - ryo} Ryos.`); return; }
    onRyo(ryo - info.preco);
    if (ITENS_GERAIS.includes(info)) mudar(info.id, 1);
  };

  return <div className="rounded border border-zinc-800 bg-zinc-900 p-3 text-xs">
    <h3 className="mb-1 text-sm font-bold text-red-300">🎒 Itens e compras</h3>
    <p className="mb-2 text-[10px] text-zinc-500">Compartimentos ocupados: <b className={comp.excedentes ? 'text-amber-300' : 'text-zinc-300'}>{comp.ocupados}</b> · bolsas e mochila dão {comp.fornecidos}. Até 3 sem penalidade; cada um a mais: −3 m de deslocamento (mín. 10 m) e −1 nos testes de mobilidade, Força ou Agilidade (pág. 126). Armas que não são de arremesso ocupam 1 cada (conte à parte).</p>
    {comp.excedentes > 0 && <p className="mb-2 font-bold text-amber-300">⚠ {comp.excedentes} compartimento(s) a mais: −{3 * comp.excedentes} m e −{comp.excedentes} de precisão.</p>}
    <div className="flex gap-1">
      <select value={escolha} onChange={(e) => setEscolha(e.target.value)} className={`${inputClass} px-1 py-1 text-xs`}>
        <optgroup label="Itens">{ITENS_GERAIS.map((i) => <option key={i.id} value={i.id}>{i.nome} — {i.preco} Ryos</option>)}</optgroup>
        <optgroup label="Serviços e animais (só paga)">{SERVICOS.map((i) => <option key={i.id} value={i.id}>{i.nome} — {i.preco} Ryos</option>)}</optgroup>
      </select>
      <button type="button" onClick={comprar} className="shrink-0 rounded bg-emerald-700 px-3 font-bold text-white hover:bg-emerald-600">Comprar</button>
    </div>
    {inventario.length > 0 && <ul className="mt-2 space-y-1">
      {inventario.map((entrada) => {
        const i = findItem(entrada.id);
        return <li key={entrada.id} className="flex items-center justify-between gap-2 rounded bg-zinc-950 px-2 py-1">
          <span className="text-zinc-200">
            {i?.nome || entrada.nome || entrada.id} <span className="text-zinc-500">×{entrada.qtd}</span>
            {!i && entrada.nome && <span className="ml-1 rounded bg-amber-900/60 px-1 text-[9px] text-amber-200" title="Item criado pelo Mestre">Mestre</span>}
            {entrada.descricao && <span className="block text-[10px] text-zinc-500">{entrada.descricao}</span>}
          </span>
          <span className="flex gap-1">
            <button type="button" onClick={() => mudar(entrada.id, -1)} title="Usar ou perder 1" className="rounded border border-zinc-700 px-2">−</button>
            <button type="button" onClick={() => mudar(entrada.id, 1)} title="Ganhou mais 1 (sem pagar)" className="rounded border border-zinc-700 px-2">+</button>
          </span>
        </li>;
      })}
    </ul>}
  </div>;
}

function VersatilidadePicker({ item, onChange }) {
  const [catalogoSlot, setCatalogoSlot] = useState(null);
  const level = Number(item.level || 1);
  const versateis = Array.isArray(item.versateis) ? item.versateis : ['', ''];
  const slots = Array.isArray(item.efeitos) ? item.efeitos : [];
  const problemas = validarVersatilidade(item);
  const setVersatil = (i, poder) => { const next = [versateis[0] || '', versateis[1] || '']; next[i] = poder; onChange({ versateis: next }); };
  const setNivel1 = (poder, id) => onChange({ nivel1: { ...(item.nivel1 || {}), [poder]: id } });
  const setSlot = (slot, valor) => { const next = Array.from({ length: level }, (_, i) => slots[i] || ''); next[slot] = valor; onChange({ efeitos: next }); };
  const escolhidos = versateis.filter((p) => ELEMENTOS[p] || p === 'fuuinjutsu');
  // Opções de um poder versátil até um nível: efeitos (elementos/Ninpou) ou técnicas (Fuuinjutsu).
  const opcoes = (p, ate) => (p === 'fuuinjutsu'
    ? (TECNICAS_PODERES.fuuinjutsu || []).filter((t) => t.nivel <= ate).map((t) => ({ id: t.nome, nome: t.nome, nivel: t.nivel }))
    : efeitosDoPoder(p).filter((e) => e.nivel <= ate));

  // Cartões de um nível da Versatilidade: jutsus dos dois poderes (Fuuinjutsu: técnicas).
  const itensSlot = (slot) => escolhidos.flatMap((p) => {
    const antesDoPoder = slots.slice(1, slot).filter((v) => String(v).startsWith(`${p}:`)).map((v) => String(v).split(':').slice(1).join(':'));
    if (p === 'fuuinjutsu') {
      return (TECNICAS_PODERES.fuuinjutsu || []).map((t) => ({
        id: `${p}:${t.nome}`, nome: t.nome, grupo: `Fuuinjutsu: técnicas de nível ${t.nivel}`,
        oQueE: 'Técnica de selamento (Fuuinjutsu).', oQueFaz: limparTexto(t.texto || t.resumo || ''),
        precisa: [{ texto: `Versatilidade no nível ${t.nivel} ou mais`, ok: slot + 1 >= t.nivel }], pagina: t.pagina, jaTem: antesDoPoder.includes(t.nome),
      }));
    }
    return itensDeEfeito(p, `${nomeVersatil(p)} versátil`, slot + 1, antesDoPoder, `${p}:`);
  });
  return <div className="mt-2 space-y-1 rounded border border-zinc-800 bg-zinc-900/60 p-2">
    <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">Poderes versáteis</p>
    <p className="text-[10px] text-zinc-400">A Versatilidade junta <b>2 poderes</b>. No nível 1 você ganha 1 jutsu de cada; depois, cada nível te dá 1 jutsu de um dos dois (no máximo 2 níveis seguidos para o mesmo). Toque em 📖 para ver as opções explicadas.</p>
    {catalogoSlot !== null && <CatalogoFicha titulo={`Versatilidade — jutsu do nível ${catalogoSlot + 1}`}
      ajuda="🟢 dá para pegar neste nível · 🔒 só num nível maior. Toque num jutsu para ver como funciona."
      itens={itensSlot(catalogoSlot)} onEscolher={(id) => setSlot(catalogoSlot, id)} onFechar={() => setCatalogoSlot(null)} />}
    <div className="grid grid-cols-2 gap-1">
      {[0, 1].map((i) => (
        <select key={i} value={versateis[i] || ''} onChange={(e) => setVersatil(i, e.target.value)} className={`${inputClass} px-1 py-1 text-xs`}>
          <option value="">— escolha —</option>
          {PODERES_VERSATEIS.map((p) => <option key={p} value={p} disabled={versateis[1 - i] === p}>{nomeVersatil(p)}</option>)}
        </select>
      ))}
    </div>
    {escolhidos.map((p) => (
      <div key={p} className="grid grid-cols-[2.2rem_1fr] items-center gap-1">
        <span className="text-[11px] font-bold text-zinc-400">Nv 1</span>
        <select value={item.nivel1?.[p] || (p === 'fuuinjutsu' ? 'Selo de Armazenamento' : 'canhao')} onChange={(e) => setNivel1(p, e.target.value)} className={`${inputClass} px-1 py-1 text-xs`}>
          {opcoes(p, 1).map((e) => <option key={e.id} value={e.id}>{nomeVersatil(p)}: {e.nome}</option>)}
        </select>
      </div>
    ))}
    {Array.from({ length: Math.max(0, level - 1) }, (_, k) => {
      const slot = k + 1;
      return <div key={slot} className="grid grid-cols-[2.2rem_1.6rem_1fr] items-center gap-1">
        <span className="text-[11px] font-bold text-zinc-400">Nv {slot + 1}</span>
        <button type="button" onClick={() => setCatalogoSlot(slot)} disabled={!escolhidos.length} title="Ver os jutsus deste nível, explicados" className="rounded border border-amber-800 py-0.5 text-xs hover:bg-amber-950/40 disabled:opacity-40">📖</button>
        <select value={slots[slot] || ''} onChange={(e) => setSlot(slot, e.target.value)} className={`${inputClass} px-1 py-1 text-xs`}>
          <option value="">— escolha —</option>
          {escolhidos.map((p) => (
            <optgroup key={p} label={`${nomeVersatil(p)} versátil`}>
              {opcoes(p, slot + 1).map((e) => <option key={e.id} value={`${p}:${e.id}`}>{e.nome} (Nv {e.nivel})</option>)}
            </optgroup>
          ))}
        </select>
      </div>;
    })}
    {problemas.map((p) => <p key={p} className="text-[10px] font-bold text-amber-300">⚠ {p}</p>)}
  </div>;
}

const O_QUE_E_APTIDAO = {
  combate: 'Aptidão de Combate: melhora seus ataques, defesas e o uso de armas.',
  manobra: 'Aptidão de Manobra: libera ou melhora ações especiais durante o combate.',
  tecnicas: 'Aptidão de Técnica: muda o jeito de usar jutsus, selos e chakra.',
  gerais: 'Aptidão Geral: talentos para perícias e situações fora da luta.',
  shinobi: 'Aptidão Shinobi: habilidades típicas de ninja.',
  cla: 'Aptidão de Clã/Hijutsu: só para quem é do clã ou tem o hijutsu.',
};

function AptitudePicker({ title, list, fixedSlots = false, onlyFree = false, catalog, isGM, onCreate, onChange, ctxRequisitos }) {
  const [creatingFor, setCreatingFor] = useState(null);
  const [verTodas, setVerTodas] = useState(false);
  // 📖 Ver todas: cartões com o que é, o que faz e o que precisa.
  const itensCatalogo = () => catalog.filter((apt) => !onlyFree || apt.gratuita).map((apt) => {
    const cat = CATEGORIAS_APTIDAO[apt.categoria];
    const ctx = ctxRequisitos || {};
    const precisa = requisitosDe(apt.nome, ctx);
    const clas = [].concat(apt.cla || []);
    if (clas.length) {
      const ok = ctx.regrasLivres || ctx.liberados?.has?.(apt.id) || clas.some((c) => String(ctx.clan || '').toLowerCase().includes(String(c).toLowerCase()));
      precisa.unshift({ texto: `Ser do clã/hijutsu ${clas.join(' ou ')} (aba Identidade)`, ok: Boolean(ok) });
    }
    if (apt.requer) precisa.push({ texto: `Aptidão ${apt.requer}`, ok: (ctx.aptitudes || []).includes(apt.requer) });
    const generica = apt.complemento ? 'Genérica: você escolhe uma categoria (ex.: uma arma) e pode pegar de novo com outra. ' : '';
    return {
      id: apt.id, nome: apt.nome, grupo: apt.custom ? CUSTOM_GROUP_LABEL : cat?.nome || 'Outras',
      oQueE: apt.custom ? 'Aptidão criada pelo Mestre para esta mesa.' : O_QUE_E_APTIDAO[apt.categoria] || '',
      oQueFaz: apt.resumo || '',
      extra: `${generica}${apt.gratuita ? 'Pode ser uma das 3 aptidões gratuitas.' : 'Não pode ser gratuita: custa 2 pontos de Poder.'}`,
      precisa, pagina: apt.pagina || cat?.pagina,
      jaTem: !apt.complemento && list.some((item) => item.id === apt.id),
    };
  });
  const escolherDoCatalogo = (id) => {
    const vazio = list.findIndex((item) => !item.id);
    if (vazio >= 0) updateItem(vazio, { id, complemento: '' });
    else if (!fixedSlots) onChange([...list, { id, complemento: '' }]);
  };

  const updateItem = (index, patch) => onChange(list.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  const removeItem = (index) => onChange(fixedSlots ? list.map((item, i) => (i === index ? { id: '', complemento: '' } : item)) : list.filter((_, i) => i !== index));
  const addItem = () => onChange([...list, { id: '', complemento: '' }]);

  const handleCreated = (newId) => {
    if (!newId) return;
    if (creatingFor === 'new') onChange([...list, { id: newId, complemento: '' }]);
    else updateItem(creatingFor, { id: newId, complemento: '' });
  };

  const options = catalog.filter((aptidao) => !onlyFree || aptidao.gratuita);

  return <div className="mb-3">
    <div className="mb-1 flex items-center justify-between gap-2">
      <p className="text-xs font-semibold text-zinc-400">{title}</p>
      <button type="button" onClick={() => setVerTodas(true)} className="rounded border border-amber-800 px-2 py-0.5 text-[11px] font-bold text-amber-300 hover:bg-amber-950/40">📖 Ver todas</button>
    </div>
    {verTodas && <CatalogoFicha titulo={title} itens={itensCatalogo()} onEscolher={escolherDoCatalogo} onFechar={() => setVerTodas(false)}
      ajuda={fixedSlots && !list.some((item) => !item.id) ? 'As 3 vagas estão ocupadas: tire uma para escolher outra.' : 'Toque numa aptidão para ver os detalhes. 🟢 você já pode pegar · 🔒 ainda falta algo · ✅ já tem.'} />}
    <div className="space-y-2">
      {list.map((item, index) => {
        const aptidao = findAptitude(item.id, catalog);
        const categoria = aptidao ? CATEGORIAS_APTIDAO[aptidao.categoria] : null;

        return <div key={index} className="rounded border border-zinc-800 bg-zinc-950 p-2">
          <div className="flex gap-1">
            <select value={item.id} onChange={(e) => updateItem(index, { id: e.target.value, complemento: '' })} className={`${inputClass} min-w-0 flex-1 px-2`}>
              <option value="">— escolha uma aptidão —</option>
              {Object.entries(CATEGORIAS_APTIDAO).map(([key, cat]) => {
                const items = options.filter((apt) => !apt.custom && apt.categoria === key);
                return items.length ? <optgroup key={key} label={cat.nome}>{items.map((apt) => <option key={apt.id} value={apt.id}>{apt.nome}</option>)}</optgroup> : null;
              })}
              {options.some((apt) => apt.custom) && <optgroup label={CUSTOM_GROUP_LABEL}>
                {options.filter((apt) => apt.custom).map((apt) => <option key={apt.id} value={apt.id}>{apt.nome}</option>)}
              </optgroup>}
            </select>
            {isGM && <PlusButton title="Criar uma aptidão nova para esta mesa" onClick={() => setCreatingFor(index)} />}
            <RemoveButton onClick={() => removeItem(index)} />
          </div>

          {aptidao?.complemento && <ComplementInput aptidao={aptidao} value={item.complemento || ''} onChange={(value) => updateItem(index, { complemento: value })} />}

          {item.legacy && !aptidao && <p className="mt-1 text-[10px] font-bold text-amber-300">⚠ “{item.legacy}” (versão antiga) não foi encontrada no livro. Escolha na lista.</p>}
          {aptidao && <p className="mt-1 text-[10px] text-zinc-500">{aptidao.resumo} <span className="text-zinc-600">· {aptidao.custom ? 'criada pelo Mestre' : `${categoria?.nome} · pág. ${categoria?.pagina}+`}</span></p>}
        </div>;
      })}
    </div>

    {!fixedSlots && <div className="mt-2 flex gap-1">
      <button type="button" onClick={addItem} className="flex-1 rounded border border-dashed border-zinc-700 py-2 text-xs font-bold text-zinc-400 hover:border-red-600 hover:text-white">+ Adicionar aptidão</button>
      {isGM && <button type="button" onClick={() => setCreatingFor('new')} className="rounded border border-dashed border-amber-800 px-3 text-xs font-bold text-amber-300 hover:border-amber-500">★ Nova aptidão</button>}
    </div>}

    {creatingFor !== null && <CatalogCreator kind="aptidao" onCreate={onCreate} onCreated={handleCreated} onClose={() => setCreatingFor(null)} />}
  </div>;
}

/** Aptidões genéricas: escolha da categoria (perícia, atributo ou texto). */
/** Opções prontas do complemento (Especialista: grupos de arma; Usar Arma: armas marciais; "A ou B" da dica). */
function escolhasDoComplemento(aptidao) {
  if (aptidao.nome === 'Usar Arma') return ARMAS.filter((arma) => arma.categoria === 'marcial').map((arma) => arma.nome);
  if (aptidao.nome === 'Especialista') return Object.values(GRUPOS_DE_ARMA);
  return /\sou\s/.test(aptidao.dica || '') ? aptidao.dica.split(/\s+ou\s+|,\s*/) : null;
}

// A ficha guarda o NOME da perícia/atributo no complemento ("Furtividade"); a IA trabalha com a chave ("furtividade").
const chaveDoComplemento = (aptidao, valor) => {
  if (aptidao?.complemento === 'pericia') return SKILLS.find((s) => s.label === valor)?.key || valor;
  if (aptidao?.complemento === 'atributo') return ATTRIBUTES.find((a) => a.label === valor)?.key || valor;
  return valor;
};
const rotuloDoComplemento = (aptidao, valor) => {
  if (aptidao?.complemento === 'pericia') return SKILLS.find((s) => s.key === valor)?.label || valor;
  if (aptidao?.complemento === 'atributo') return ATTRIBUTES.find((a) => a.key === valor)?.label || valor;
  return valor;
};

function ComplementInput({ aptidao, value, onChange }) {
  // Instinto de Batalha (pág. 244): qual Habilidade de Combate ganha +1.
  if (aptidao.complemento === 'habilidade') {
    return <select value={value} onChange={(e) => onChange(e.target.value)} className={`${inputClass} mt-1 px-2`}>
      <option value="">— escolha a Habilidade de Combate —</option>
      {COMBAT.map((c) => <option key={c.key} value={c.key}>{c.label} ({c.short})</option>)}
    </select>;
  }
  if (aptidao.complemento === 'pericia') {
    return <select value={value} onChange={(e) => onChange(e.target.value)} className={`${inputClass} mt-1 px-2`}>
      <option value="">— escolha a perícia —</option>
      {SKILLS.map((skill) => <option key={skill.key} value={skill.label}>{skill.label}</option>)}
    </select>;
  }
  if (aptidao.complemento === 'atributo') {
    return <select value={value} onChange={(e) => onChange(e.target.value)} className={`${inputClass} mt-1 px-2`}>
      <option value="">— escolha o atributo —</option>
      {ATTRIBUTES.map((attr) => <option key={attr.key} value={attr.label}>{attr.label}</option>)}
    </select>;
  }
  // Listas prontas no lugar de digitar (o nome precisa bater com a arma para tirar o −3).
  const choices = escolhasDoComplemento(aptidao);
  if (choices) {
    return <div className="mt-1">
      <ListOrOther value={value} onChange={onChange} emptyLabel={`— escolha: ${aptidao.dica || 'opção'} —`}
        groups={[{ options: choices.map((choice) => ({ value: choice, label: choice })) }]} known={choices} placeholder={aptidao.dica || 'Categoria'} />
    </div>;
  }
  return <input value={value} onChange={(e) => onChange(e.target.value)} className={`${inputClass} mt-1`} placeholder={aptidao.dica || 'Categoria'} />;
}

/** Formulário do Mestre para criar um poder ou aptidão novo na mesa. */
function CatalogCreator({ kind, onCreate, onCreated, onClose }) {
  const isPower = kind === 'poder';
  const [form, setForm] = useState({
    nome: '',
    tipo: isPower ? 'geral' : 'gerais',
    resumo: '',
    gratuita: false,
    reqAttr: '',
    reqValue: 1,
  });
  const [saving, setSaving] = useState(false);
  const set = (field, value) => setForm((current) => ({ ...current, [field]: value }));

  const submit = async (event) => {
    event.preventDefault();
    if (!form.nome.trim() || saving) return;

    setSaving(true);
    const requisitos = isPower && form.reqAttr ? { atributos: { [form.reqAttr]: Number(form.reqValue) } } : {};
    const newId = await onCreate({
      kind,
      nome: form.nome.trim(),
      tipo: form.tipo,
      resumo: form.resumo.trim(),
      gratuita: !isPower && form.gratuita,
      requisitos,
    });
    setSaving(false);

    if (newId) {
      onCreated(newId);
      onClose();
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <form onSubmit={submit} className="w-full max-w-sm space-y-3 rounded-lg border border-amber-800 bg-zinc-900 p-4 text-zinc-100 shadow-2xl">
        <div>
          <h3 className="text-base font-black text-amber-300">★ {isPower ? 'Novo poder' : 'Nova aptidão'} da mesa</h3>
          <p className="text-[11px] text-zinc-500">Fica disponível para todos os jogadores desta mesa.</p>
        </div>

        <Field label="Nome"><input autoFocus value={form.nome} onChange={(e) => set('nome', e.target.value)} className={inputClass} placeholder={isPower ? 'Ex.: Hyouton (Elemento Gelo)' : 'Ex.: Mestre das Marionetes'} /></Field>

        <Field label={isPower ? 'Tipo' : 'Categoria'}>
          <select value={form.tipo} onChange={(e) => set('tipo', e.target.value)} className={inputClass}>
            {isPower
              ? Object.entries(TIPOS_DE_PODER).map(([key, label]) => <option key={key} value={key}>{label}</option>)
              : Object.entries(CATEGORIAS_APTIDAO).map(([key, cat]) => <option key={key} value={key}>{cat.nome}</option>)}
          </select>
        </Field>

        <Field label="Descrição curta"><textarea value={form.resumo} onChange={(e) => set('resumo', e.target.value)} className={`${inputClass} min-h-16`} placeholder="O que faz, em uma frase" /></Field>

        {isPower && <Field label="Pré-requisito de atributo (opcional)">
          <div className="flex gap-1">
            <select value={form.reqAttr} onChange={(e) => set('reqAttr', e.target.value)} className={`${inputClass} flex-1`}>
              <option value="">Nenhum</option>
              {Object.entries(NOMES_DE_ATRIBUTOS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
            {form.reqAttr && <input type="number" min="1" value={form.reqValue} onChange={(e) => set('reqValue', e.target.value)} className={`${inputClass} w-20`} />}
          </div>
        </Field>}

        {!isPower && <label className="flex items-center gap-2 text-xs text-zinc-300"><input type="checkbox" checked={form.gratuita} onChange={(e) => set('gratuita', e.target.checked)} /> Pode ser escolhida como aptidão gratuita</label>}

        <div className="flex gap-2 pt-1">
          <button type="submit" disabled={!form.nome.trim() || saving} className="flex-1 rounded bg-amber-600 py-2 text-sm font-bold text-black hover:bg-amber-500 disabled:opacity-50">{saving ? 'Criando...' : 'Criar'}</button>
          <button type="button" onClick={onClose} className="rounded border border-zinc-700 px-4 text-sm text-zinc-300 hover:text-white">Cancelar</button>
        </div>
      </form>
    </div>,
    document.body
  );
}

function PlusButton({ title, onClick }) {
  return <button type="button" onClick={onClick} title={title} className="rounded border border-amber-800 px-2 text-sm font-black text-amber-300 hover:border-amber-500">+</button>;
}

function RemoveButton({ onClick }) {
  return <button type="button" onClick={onClick} title="Remover" className="rounded border border-zinc-700 px-2 text-zinc-400 hover:border-red-600 hover:text-red-300">✕</button>;
}

/**
 * Modos e efeitos com duração (Portões Internos, Marca da Maldição, Modo Sábio…).
 * A cada turno do personagem no combate, o sistema desconta o dreno e a duração.
 */
function ModesPanel({ modes, onAdd, onRemove, onUpdate }) {
  const empty = { name: '', turns: '', chakra: '', hp: '' };
  const [form, setForm] = useState(null); // null = formulário fechado
  const set = (field, value) => setForm((current) => ({ ...current, [field]: value }));

  const submit = (event) => {
    event.preventDefault();
    if (!form.name.trim()) return;
    const dados = {
      name: form.name.trim(),
      turns: form.turns === '' ? null : Math.max(1, Number(form.turns)),
      drain: { chakra: Math.max(0, Number(form.chakra || 0)), hp: Math.max(0, Number(form.hp || 0)) },
    };
    if (form.id) onUpdate?.(form.id, dados); // ajuste da mesa: duração e dreno de um modo já ativo
    else onAdd(dados);
    setForm(null);
  };
  const editar = (mode) => setForm({
    id: mode.id, name: mode.name || '', turns: mode.turns ?? '', chakra: mode.drain?.chakra || '', hp: mode.drain?.hp || '',
  });

  return <div className="rounded border border-zinc-800 bg-zinc-900 p-2">
    <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-zinc-500">Modos e efeitos</p>

    {modes.length === 0 && !form && <p className="text-[11px] text-zinc-600">Nenhum modo ativo.</p>}

    <div className="space-y-1">
      {modes.map((mode) => {
        const drain = [mode.drain?.chakra ? `−${mode.drain.chakra} CK` : null, mode.drain?.hp ? `−${mode.drain.hp} VIT` : null].filter(Boolean).join(' · ');
        return <div key={mode.id} className="flex items-center gap-2 rounded border border-sky-900/60 bg-sky-950/30 px-2 py-1">
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-bold text-sky-200">{mode.name}</p>
            <p className="text-[10px] text-zinc-400">{mode.turns == null ? 'sem limite' : `${mode.turns} turno${mode.turns > 1 ? 's' : ''}`}{drain ? ` · ${drain}/turno` : ''}</p>
          </div>
          {onUpdate && <button type="button" onClick={() => editar(mode)} title="Ajustar duração e dreno (regra da mesa)" className="text-xs text-zinc-500 hover:text-sky-300">✎</button>}
          <button type="button" onClick={() => onRemove(mode.id)} title="Desativar" className="text-xs text-zinc-500 hover:text-red-400">✕</button>
        </div>;
      })}
    </div>

    {form ? <form onSubmit={submit} className="mt-2 space-y-1">
      <input autoFocus value={form.name} onChange={(e) => set('name', e.target.value)} placeholder="Nome (ex.: 1º Portão)" className={inputClass} />
      <div className="grid grid-cols-3 gap-1">
        <input type="number" min="1" value={form.turns} onChange={(e) => set('turns', e.target.value)} placeholder="Turnos" title="Duração em turnos (vazio = sem limite)" className={`${inputClass} px-2`} />
        <input type="number" min="0" value={form.chakra} onChange={(e) => set('chakra', e.target.value)} placeholder="−CK" title="Dreno de Chakra por turno" className={`${inputClass} px-2`} />
        <input type="number" min="0" value={form.hp} onChange={(e) => set('hp', e.target.value)} placeholder="−VIT" title="Dreno de Vitalidade por turno" className={`${inputClass} px-2`} />
      </div>
      <p className="text-[10px] text-zinc-600">O turno de ativação conta como o 1º. Vazio em Turnos = até desativar.</p>
      <div className="flex gap-1">
        <button type="submit" disabled={!form.name.trim()} className="flex-1 rounded bg-sky-700 py-1.5 text-xs font-bold hover:bg-sky-600 disabled:opacity-40">{form.id ? 'Salvar' : 'Ativar'}</button>
        <button type="button" onClick={() => setForm(null)} className="rounded border border-zinc-700 px-3 text-xs text-zinc-400 hover:text-white">Cancelar</button>
      </div>
    </form> : <button type="button" onClick={() => setForm(empty)} className="mt-2 w-full rounded border border-dashed border-zinc-700 py-1.5 text-xs font-bold text-zinc-400 hover:border-sky-600 hover:text-white">+ Ativar modo</button>}
  </div>;
}

/** Retrato do cartão: a figura do token (aparência) ou a imagem do personagem; sem imagem, as iniciais. */
function RetratoFicha({ character }) {
  const url = figuraAtualUrl(character) || character?.avatar_url || ''; // versão da skin que vale agora
  const nome = character?.name || '?';
  return (
    <div className="h-20 w-16 shrink-0 overflow-hidden rounded-lg border-2 border-red-800 bg-zinc-800 bg-cover"
      style={url ? { backgroundImage: `url("${url}")`, backgroundSize: '200%', backgroundPosition: '50% 6%' } : undefined}>
      {!url && <span className="flex h-full items-center justify-center text-lg font-black text-zinc-400">{nome.slice(0, 2).toUpperCase()}</span>}
    </div>
  );
}

/** Barra do cartão (Vida/Chakra), como no Canva. */
function BarraCartao({ rotulo, atual, max, cor }) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (atual / max) * 100)) : 0;
  return (
    <div className="flex items-center gap-1.5">
      <span className="w-12 shrink-0 text-[9px] font-black tracking-wider text-zinc-400">{rotulo}</span>
      <span className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-800"><span className={`block h-full rounded-full ${cor} transition-all`} style={{ width: `${pct}%` }} /></span>
      <span className="w-12 shrink-0 text-right text-[11px] font-black tabular-nums text-zinc-100">{atual}/{max}</span>
    </div>
  );
}

/** Ajuste rápido de Vida ou Chakra (−5 −1 +1 +5), numa linha só. */
function AjusteRapido({ rotulo, onAdjust, soTirar = false }) {
  return (
    <div className="flex items-center gap-1">
      <span className="w-12 shrink-0 text-[10px] font-bold uppercase tracking-wider text-zinc-500">{rotulo}</span>
      {(soTirar ? [-5, -1] : [-5, -1, 1, 5]).map((delta) => (
        <button key={delta} onClick={() => onAdjust(delta)} title={`${delta > 0 ? 'Somar' : 'Tirar'} ${Math.abs(delta)} de ${rotulo}`}
          className="flex-1 rounded border border-zinc-700 bg-zinc-950 py-0.5 text-xs font-bold text-zinc-300 hover:border-red-600">{delta > 0 ? `+${delta}` : delta}</button>
      ))}
    </div>
  );
}

/**
 * Jutsus conhecidos (design do Canva) com "Usar".
 * Na vez do personagem, "Usar" abre o jutsu no menu do turno; fora da vez, mostra a regra (onFora).
 */
function JutsusConhecidos({ character, onFora }) {
  const lista = useMemo(() => jutsuList(character), [character]);
  const temBasicos = !character?.attributes?.criatura;
  if (!lista.length && !temBasicos) return null;
  const usar = (item) => {
    const detail = { characterId: character.id, key: item.key, basico: item.basico, aceito: false };
    window.dispatchEvent(new CustomEvent('vtt:usar-jutsu', { detail }));
    if (!detail.aceito) onFora();
  };
  return (
    <div className="space-y-2">
      {temBasicos && (
        <div>
          <p className="mb-1 text-xs font-bold text-zinc-400">Jutsus básicos (1 de chakra cada)</p>
          <div className="grid grid-cols-2 gap-1">
            {[['kinobori', '🌳 Andar na parede', 'Kinobori: paredes, árvores e teto, a cena toda'], ['tadayou', '🌊 Andar na água', 'Tadayou'],
              ['henge', '🎭 Transformar', 'Henge: vira outra pessoa, animal ou objeto do seu tamanho'], ['shunshin', '💨 Aparecer rápido', 'Shunshin: some e aparece numa nuvem de folhas']].map(([basico, nome, dica]) => (
              <button key={basico} type="button" title={dica} onClick={() => usar({ basico })}
                className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-left text-xs font-bold text-zinc-200 hover:border-red-600">{nome}</button>
            ))}
          </div>
        </div>
      )}
      {lista.length > 0 && <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-zinc-500">Jutsus conhecidos ({lista.length})</p>}
      <div className="max-h-56 space-y-1 overflow-y-auto pr-0.5">
        {lista.map((item) => (
          <div key={item.key} className="flex items-center gap-2 rounded border border-zinc-800 bg-zinc-900 px-2 py-1">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-bold text-zinc-100">{item.nome}</span>
              {item.poderNome && <span className="block truncate text-[10px] text-zinc-500">{item.poderNome}{item.nivelPoder ? ` · nível ${item.nivelPoder}` : ''}</span>}
            </span>
            <button type="button" onClick={() => usar(item)} title="Usar no seu turno (abre no menu do turno)"
              className="shrink-0 rounded bg-red-700 px-2.5 py-1 text-[11px] font-black text-white shadow-[0_2px_0_#7d1a14] hover:bg-red-600">Usar</button>
          </div>
        ))}
      </div>
    </div>
  );
}


const inputClass = 'w-full rounded border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 outline-none transition focus:border-red-500';
const stepButton = 'h-7 w-7 rounded border border-zinc-700 bg-zinc-950 text-sm font-bold text-zinc-200 hover:border-red-600 disabled:cursor-not-allowed disabled:opacity-30';

/**
 * Lista (combo box) com a opção "Outro…": só digita se não estiver na lista.
 * groups: [{ label?, options: [{ value, label }] }] · known: valores da lista
 */
function ListOrOther({ value, onChange, groups, known, emptyLabel = null, placeholder = '' }) {
  const isKnown = !value || known.includes(value);
  const [other, setOther] = useState(!isKnown);
  const selectValue = other ? '__outro__' : value || '';
  return <div className="space-y-1">
    <select value={selectValue} className={inputClass}
      onChange={(e) => {
        if (e.target.value === '__outro__') { setOther(true); onChange(''); return; }
        setOther(false);
        onChange(e.target.value);
      }}>
      {emptyLabel !== null && <option value="">{emptyLabel}</option>}
      {groups.map((group, index) => group.label
        ? <optgroup key={group.label} label={group.label}>{group.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</optgroup>
        : group.options.map((o) => <option key={`${index}-${o.value}`} value={o.value}>{o.label}</option>))}
      <option value="__outro__">Outro… (digitar)</option>
    </select>
    {other && <input autoFocus value={value} onChange={(e) => onChange(e.target.value)} className={inputClass} placeholder={placeholder} />}
  </div>;
}

/** No modo simples, esconde o conteúdo atrás de "▸ mais detalhes"; no completo, mostra direto. */
function MaisDetalhes({ simples, rotulo = 'mais detalhes', children }) {
  if (!simples) return children;
  return <details className="rounded border border-zinc-800 bg-zinc-900/40 px-2 py-1">
    <summary className="cursor-pointer select-none text-[11px] font-bold text-zinc-400 hover:text-zinc-200">{rotulo}</summary>
    <div className="mt-2">{children}</div>
  </details>;
}

function Field({ label, children }) {
  return <label className="mb-2 block text-xs font-semibold text-zinc-400">{label}<span className="mt-1 block">{children}</span></label>;
}
function PointsBar({ label, spent, total }) {
  const percent = Math.min(100, Math.max(0, (spent / total) * 100));
  return <div><div className="mb-1 flex items-center justify-between"><span className="text-xs font-bold text-zinc-200">{label}</span><span className={`text-xs font-black tabular-nums ${spent === total ? 'text-emerald-400' : spent > total ? 'text-red-400' : 'text-amber-300'}`}>{spent}/{total}</span></div><div className="h-1.5 overflow-hidden rounded-full bg-zinc-800"><div className={`h-full rounded-full ${spent === total ? 'bg-emerald-500' : spent > total ? 'bg-red-500' : 'bg-amber-500'}`} style={{ width: `${percent}%` }} /></div></div>;
}
function ResourceCard({ label, value }) {
  return <div className="rounded border border-zinc-800 bg-zinc-900 p-3"><p className="text-[10px] text-zinc-500">{label}</p><p className="text-2xl font-black text-red-300">{value}</p></div>;
}

// ---------------------------------------------------------------------
// Equipamento: armas e armadura (tabelas das págs. 137–139)
// ---------------------------------------------------------------------

const EMPTY_CUSTOM = { nome: '', dano: 2, ataque: 'cc', alcance: 0, critico: 15 };

function EquipmentEditor({ nasMaos = [], weaponItems, weaponsResolved, armorId, hasHeavyArmorAptitude, attackContext, isGM, onChange, ryo = 0, inventario = [], onComprar }) {
  const [galeria, setGaleria] = useState(false); // escolher arma pelos desenhos
  const [verTodos, setVerTodos] = useState(false); // 📖 catálogo com tudo explicado
  const [custom, setCustom] = useState(null);

  const groups = ['simples', 'marcial'].flatMap((categoria) => Object.keys(GRUPOS_DE_ARMA)
    .filter((grupo) => grupo !== 'desarmado')
    .map((grupo) => ({ categoria, grupo, armas: ARMAS.filter((a) => a.categoria === categoria && a.grupo === grupo) }))
    .filter((g) => g.armas.length));

  const addWeapon = (id) => {
    const base = ARMAS.find((a) => a.id === id);
    if (!base) return;
    onChange({ weapons: [...weaponItems, { uid: uid(), id, quantidade: base.unidades || null, duasMaos: false }] });
  };

  // Nas mãos (pág. 266). Na ficha troca de graça; no combate com regras do livro o certo é a manobra Sacar (Parcial).
  const ocupa = (item, arma) => (arma?.par || item?.duasMaos ? 2 : 1);
  const maosUsadas = weaponsResolved.filter((e) => nasMaos.includes(e.uid)).reduce((t, e) => t + ocupa(e.item, e.arma), 0);
  const alternarMao = (uidArma) => {
    if (nasMaos.includes(uidArma)) { onChange({ nasMaos: nasMaos.filter((x) => x !== uidArma) }); return; }
    const entrada = weaponsResolved.find((e) => e.uid === uidArma);
    if (maosUsadas + ocupa(entrada?.item, entrada?.arma) > 2) { alert('Mãos cheias: guarde uma arma antes.'); return; }
    onChange({ nasMaos: [...nasMaos, uidArma] });
  };

  const addCustom = () => {
    if (!custom?.nome.trim()) return;
    onChange({
      weapons: [...weaponItems, {
        uid: uid(),
        custom: true,
        nome: custom.nome.trim(),
        dano: Number(custom.dano) || 0,
        ataque: custom.ataque,
        alcance: custom.ataque === 'cc' ? null : Number(custom.alcance) || 0,
        critico: Number(custom.critico) || 15,
        grupo: custom.ataque === 'cc' ? 'mediana' : 'arremesso',
      }],
    });
    setCustom(null);
  };

  const updateItem = (uid, changes) => onChange({ weapons: weaponItems.map((item) => (item.uid === uid ? { ...item, ...changes } : item)) });
  const removeItem = (uid) => onChange({ weapons: weaponItems.filter((item) => item.uid !== uid), nasMaos: nasMaos.filter((x) => x !== uid) });

  const escolherDoCatalogo = (id) => {
    const [tipo, chave] = id.split(':');
    if (tipo === 'arma') addWeapon(chave);
    else if (tipo === 'armadura') onChange({ armor: chave });
    else if (tipo === 'item') { const it = [...ITENS_GERAIS, ...SERVICOS].find((i) => i.id === chave); if (it) onComprar?.(it); }
  };

  return (
    <div className="space-y-3 rounded border border-zinc-800 bg-zinc-900 p-3">
      <button type="button" onClick={() => setVerTodos(true)}
        className="w-full rounded-lg border border-amber-700 bg-amber-950/40 px-3 py-2 text-sm font-bold text-amber-200 hover:bg-amber-900/50">
        📖 Ver todos os equipamentos (armas, armaduras e itens, explicados)
      </button>
      {verTodos && (
        <CatalogoFicha
          titulo="Equipamentos"
          ajuda="Toque num cartão para ver o que faz. Escolher: arma entra na ficha, armadura é vestida (só uma), item é comprado com seus Ryos. ✗ = falta algo (dá para escolher mesmo assim, mas com a penalidade)."
          itens={itensDeEquipamento({
            aptitudes: attackContext?.aptitudes || [], heavy: hasHeavyArmorAptitude, armorId, atributos: attackContext?.attributes || {},
            ryo, inventario, armasNaFicha: weaponItems.map((w) => w.id),
          })}
          onEscolher={escolherDoCatalogo}
          onFechar={() => setVerTodos(false)}
        />
      )}
      <div>
        <h3 className="mb-1 text-sm font-bold text-red-300">Armas</h3>
        <p className="mb-2 text-[10px] text-zinc-500">
          Dano base = metade da FOR (corpo a corpo) ou da DES (à distância), arredondada para cima, + dano da arma.
          Armas marciais sem a aptidão Usar Arma têm −3 de precisão. 1 bloco = {METROS_POR_BLOCO} m.
          {' '}✋ Mãos: {maosUsadas}/2 em uso (armas em par ou com as duas mãos ocupam as duas).
        </p>

        <button type="button" onClick={() => setGaleria((v) => !v)}
          className={`w-full rounded-lg border px-3 py-2 text-sm font-bold transition ${galeria ? 'border-red-600 bg-red-950/40 text-red-200' : 'border-zinc-700 bg-zinc-950 text-zinc-200 hover:border-red-600'}`}>
          {galeria ? '✕ Fechar a lista de armas' : '🗡️ Escolher arma do livro'}
        </button>
        {galeria && (
          <div className="mt-2 max-h-[26rem] space-y-3 overflow-y-auto rounded-lg border border-zinc-800 bg-zinc-950 p-2">
            {groups.map((g) => (
              <div key={`${g.categoria}-${g.grupo}`}>
                <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                  {g.categoria === 'simples' ? 'Simples' : 'Marciais'} · {GRUPOS_DE_ARMA[g.grupo]}
                  {g.categoria === 'marcial' && <span className="font-normal normal-case"> (sem Usar Arma: −3 de precisão)</span>}
                </p>
                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
                  {g.armas.map((a) => (
                    <button key={a.id} type="button" onClick={() => addWeapon(a.id)} title={`Adicionar ${a.nome}${a.nota ? ` — ${a.nota}` : ''}`}
                      className="flex flex-col items-center rounded-lg border border-zinc-700 bg-zinc-900 p-1.5 text-center transition hover:-translate-y-0.5 hover:border-red-600">
                      <ArteArma arma={a} tamanho={48} />
                      <span className="w-full truncate text-[11px] font-bold text-zinc-100">{a.nome}</span>
                      <span className="text-[10px] text-red-300">{a.semDano ? 'sem dano' : a.danoFixo != null ? `dano ${a.danoFixo}` : `+${a.dano}${a.par || a.dupla ? '/+' + a.dano : ''}`}{a.tipo ? <span className="text-zinc-500"> · {a.tipo}</span> : null}</span>
                      <span className="text-[9px] text-zinc-500">{a.preco}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {isGM && !custom && (
          <button type="button" onClick={() => setCustom({ ...EMPTY_CUSTOM })} className="mt-1 w-full rounded border border-dashed border-zinc-700 py-1 text-[11px] font-bold text-zinc-400 hover:border-red-600 hover:text-white">
            + Arma personalizada (Mestre)
          </button>
        )}
        {isGM && custom && (
          <div className="mt-2 grid grid-cols-2 gap-1 rounded border border-zinc-700 bg-zinc-950 p-2 text-[11px]">
            <input value={custom.nome} onChange={(e) => setCustom({ ...custom, nome: e.target.value })} placeholder="Nome da arma" className={`${inputClass} col-span-2`} />
            <label className="text-zinc-500">Dano de arma
              <input type="number" value={custom.dano} onChange={(e) => setCustom({ ...custom, dano: e.target.value })} className={inputClass} />
            </label>
            <label className="text-zinc-500">Ataque
              <select value={custom.ataque} onChange={(e) => setCustom({ ...custom, ataque: e.target.value })} className={inputClass}>
                <option value="cc">Corpo a corpo (CC)</option>
                <option value="cd">À distância (CD)</option>
                <option value="cc_cd">Os dois</option>
              </select>
            </label>
            {custom.ataque !== 'cc' && (
              <label className="text-zinc-500">Alcance (m)
                <input type="number" value={custom.alcance} onChange={(e) => setCustom({ ...custom, alcance: e.target.value })} className={inputClass} />
              </label>
            )}
            <label className="text-zinc-500">Crítico a partir de
              <select value={custom.critico} onChange={(e) => setCustom({ ...custom, critico: e.target.value })} className={inputClass}>
                <option value={15}>15 (padrão)</option>
                <option value={14}>14</option>
                <option value={13}>13</option>
              </select>
            </label>
            <div className="col-span-2 flex gap-1">
              <button type="button" onClick={addCustom} className="flex-1 rounded bg-red-700 py-1 font-bold text-white hover:bg-red-600">Adicionar</button>
              <button type="button" onClick={() => setCustom(null)} className="rounded border border-zinc-700 px-2 text-zinc-400">Cancelar</button>
            </div>
          </div>
        )}

        <ul className="mt-2 space-y-1">
          {weaponsResolved.filter((entry) => entry.uid !== 'desarmado').map(({ uid, item, arma }) => {
            const modes = attackModes(arma, { ...attackContext, quantidade: item.quantidade, duasMaos: item.duasMaos });
            return (
              <li key={uid} className={`rounded border p-2 text-xs ${nasMaos.includes(uid) ? 'border-red-800 bg-zinc-950' : 'border-zinc-800 bg-zinc-950'}`}>
                <div className="flex items-start justify-between gap-2">
                  <ArteArma arma={arma} tamanho={44} />
                  <div className="min-w-0 flex-1">
                    <p className="font-bold">{arma.nome} {arma.custom && <span className="text-[9px] text-amber-400">PERSONALIZADA</span>}</p>
                    <p className="text-[10px] text-zinc-500">
                      {[arma.categoria === 'marcial' ? 'Marcial' : 'Simples', GRUPOS_DE_ARMA[arma.grupo], arma.tipo,
                        arma.critico ? `crítico ${arma.critico}-16` : null].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <button type="button" onClick={() => alternarMao(uid)}
                    title="Na mão = pronta para atacar e bloquear. Em combate com regras do livro, sacar ou guardar é ação Parcial (Manobras → Sacar)."
                    className={`shrink-0 rounded border px-2 py-1 text-[10px] font-bold ${nasMaos.includes(uid) ? 'border-red-700 bg-red-950/50 text-red-200' : 'border-zinc-700 text-zinc-400 hover:text-white'}`}>
                    {nasMaos.includes(uid) ? '✋ Na mão' : '🎒 Guardada'}
                  </button>
                  <button type="button" onClick={() => removeItem(uid)} className="px-1 font-bold text-zinc-500 hover:text-red-400" title="Remover">✕</button>
                </div>

                {arma.unidades && (
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-zinc-400">
                    <label className="flex items-center gap-1">Lançar
                      <input type="number" min="1" max="18" value={item.quantidade ?? arma.unidades}
                        onChange={(e) => updateItem(uid, { quantidade: Number(e.target.value) || 1 })}
                        className="w-12 rounded border border-zinc-700 bg-zinc-900 px-1 text-white" />
                      por mão (mínimo {arma.unidades} para dar dano)
                    </label>
                    <label className="flex items-center gap-1">
                      <input type="checkbox" checked={Boolean(item.duasMaos)} onChange={(e) => updateItem(uid, { duasMaos: e.target.checked })} />
                      Com as duas mãos
                    </label>
                  </div>
                )}

                {arma.semDano && <p className="mt-1 text-[10px] text-zinc-500">Sem dano direto{arma.area ? ` · área de ${arma.area} m de diâmetro` : ''}{arma.nota ? ` · ${arma.nota}` : ''}.</p>}
                {modes.map((modo) => (
                  <p key={modo.tipo} className="mt-1 text-[10px] text-zinc-400">
                    <b className="text-zinc-200">{modo.rotulo}</b>: precisão {modo.precisao} · dano base <b className="text-red-300">{modo.danoBase}</b> ({modo.formula})
                    {' · '}alcance {modo.alcanceM} m ({modo.alcanceBlocos} bl.)
                    {modo.area ? ` · área ${modo.area} m` : ''}
                    {modo.avisos.length > 0 && <span className="block text-amber-400/90">⚠ {modo.avisos.join(' · ')}</span>}
                  </p>
                ))}
              </li>
            );
          })}
        </ul>
      </div>

      <div>
        <h3 className="mb-1 text-sm font-bold text-red-300">Armadura</h3>
        <select value={armorId} onChange={(e) => onChange({ armor: e.target.value })} className={inputClass}>
          {ARMADURAS.map((a) => <option key={a.id} value={a.id}>{a.nome}{a.absorcao ? ` (absorção ${a.absorcao})` : ''}</option>)}
        </select>
        {(() => {
          const a = ARMADURAS.find((item) => item.id === armorId) || ARMADURAS[0];
          const pen = a.tipo === 'pesada' && !hasHeavyArmorAptitude ? a.penalidadeSem : a.penalidade;
          return (
            <p className="mt-1 text-[10px] text-zinc-500">
              Absorção {a.absorcao} (funciona como Vitalidade extra; acaba primeiro) · penalidade {pen}
              {a.tipo === 'pesada' && !hasHeavyArmorAptitude ? ' (sem a aptidão Usar Armaduras Pesadas)' : ''}
              {pen ? ' na Esquiva e em Agilidade, Acrobacia, Atletismo, Escapar e Furtividade.' : '.'}
            </p>
          );
        })()}
      </div>
    </div>
  );
}

/** Defesas do livro (pág. 256): Esquiva é passiva; Bloquear e Antecipar são testes resistidos. */
// Testes sociais (Livro Básico, págs. 54–56): toque para rolar 2d8 + precisão.
function TestesSociais({ social, attributes, pericias, onRoll, compacto = false }) {
  const valores = valoresSociais({ social, attributes, pericias });
  const dica = (t) => `${t.nome}: ${t.base === 'carisma' ? 'Carisma' : 'Manipulação'} + ½ ${t.meio.rotulo} = ${valores[t.key]}. ${t.resumo} (pág. ${t.pagina})`;
  if (compacto) {
    return (
      <div>
        <p className="mb-1 flex items-baseline justify-between text-[10px] font-bold uppercase tracking-wider text-zinc-500">
          <span>Testes sociais</span><span className="font-normal normal-case">toque para rolar</span>
        </p>
        <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 rounded border border-zinc-800 bg-zinc-900 px-2 py-1.5">
          {TESTES_SOCIAIS.map((t) => (
            <button key={t.key} type="button" onClick={() => onRoll(t.nome, valores[t.key])} title={dica(t)}
              className="flex items-center justify-between border-b border-zinc-800/70 py-1 text-left text-xs hover:text-red-300">
              <span className="text-zinc-300">{t.nome}</span><b className="tabular-nums text-zinc-50">{valores[t.key]}</b>
            </button>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="rounded border border-zinc-800 bg-zinc-900 p-3">
      <h3 className="text-sm font-bold text-red-300">Testes sociais</h3>
      <p className="mb-2 text-[11px] text-zinc-500">Calculados sozinhos: Carisma ou Manipulação (aba Atributos) + metade, arredondada para cima, do atributo ou perícia. Livro Básico, págs. 54–56.</p>
      <div className="space-y-1.5">
        {TESTES_SOCIAIS.map((t) => (
          <div key={t.key} className="rounded border border-zinc-800 bg-zinc-950 p-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold">{t.nome}</p>
                <p className="text-[10px] text-zinc-500">{t.base === 'carisma' ? 'Carisma' : 'Manipulação'} {Number(social[t.base] || 0)} + ½ {t.meio.rotulo}</p>
              </div>
              <button type="button" onClick={() => onRoll(t.nome, valores[t.key])} title={`Rolar ${t.nome}: 2d8 + ${valores[t.key]}`}
                className="rounded border border-zinc-700 px-2.5 py-1 text-sm font-bold tabular-nums hover:border-red-600">🎲 {valores[t.key]}</button>
            </div>
            <p className="mt-1 text-[11px] leading-snug text-zinc-400">{t.resumo} <span className="text-zinc-600">pág. {t.pagina}</span></p>
          </div>
        ))}
      </div>
    </div>
  );
}

function DefensePanel({ defenses, armor, onRoll, compact = false }) {
  const { esquiva, bloqueio, antecipar } = defenses;
  return (
    <div className={`rounded border border-zinc-800 ${compact ? 'bg-zinc-900/60 p-2' : 'bg-zinc-900 p-3'}`}>
      <p className={`${compact ? 'mb-1 text-[10px] uppercase tracking-wider text-zinc-500' : 'mb-2 text-sm text-red-300'} font-bold`}>Defesas</p>
      <div className="grid grid-cols-3 gap-1 text-center text-xs">
        <div className="rounded border border-zinc-800 bg-zinc-950 px-1 py-1.5" title="Reação sem teste: o atacante precisa tirar 9 + sua Esquiva">
          <p className="text-[10px] text-zinc-500">Esquiva</p>
          <p className="font-black text-sky-300">Dif {esquiva.dificuldade}</p>
          {esquiva.penalidade ? <p className="text-[9px] text-amber-400">{armor.nome}: {esquiva.penalidade}</p> : null}
        </div>
        <button type="button" disabled={!bloqueio.possivel} onClick={() => onRoll('Bloquear (CC)', bloqueio.precisao)}
          title={bloqueio.possivel ? 'Teste resistido: 2d8 + Combate Corporal' : 'Precisa de uma arma ou manopla nas mãos'}
          className="rounded border border-zinc-800 bg-zinc-950 px-1 py-1.5 hover:border-red-700 disabled:cursor-not-allowed disabled:opacity-40">
          <p className="text-[10px] text-zinc-500">🎲 Bloquear</p>
          <p className="font-black">2d8+{bloqueio.precisao}</p>
        </button>
        <button type="button" onClick={() => onRoll('Antecipar (LM)', antecipar.precisao)} title="Teste resistido: 2d8 + Ler Movimento"
          className="rounded border border-zinc-800 bg-zinc-950 px-1 py-1.5 hover:border-red-700">
          <p className="text-[10px] text-zinc-500">🎲 Antecipar</p>
          <p className="font-black">2d8+{antecipar.precisao}</p>
        </button>
      </div>
      {!compact && <p className="mt-1 text-[10px] text-zinc-500">Esquiva: sem teste, o atacante precisa de 9 + ESQ. Bloquear e Antecipar: quem tirar mais vence; empate vai para a maior precisão.</p>}
    </div>
  );
}

/** Botões de ataque: rola 2d8 + precisão e mostra o grau e o dano (dano base × grau). */
function AttackPanel({ weaponsResolved, attackContext, onAttack, lastAttack, onClear, compact = false }) {
  const entries = weaponsResolved.flatMap(({ uid, item, arma }) =>
    attackModes(arma, { ...attackContext, quantidade: item.quantidade, duasMaos: item.duasMaos })
      .map((modo) => ({ key: `${uid}-${modo.tipo}`, arma, modo })));

  return (
    <div className={`rounded border border-zinc-800 ${compact ? 'bg-zinc-900/60 p-2' : 'bg-zinc-900 p-3'}`}>
      <p className={`${compact ? 'mb-1 text-[10px] uppercase tracking-wider text-zinc-500' : 'mb-2 text-sm text-red-300'} font-bold`}>Ataques</p>
      <div className="space-y-1">
        {entries.map(({ key, arma, modo }) => (
          <button key={key} type="button" onClick={() => onAttack(arma, modo)}
            className="flex w-full items-center justify-between gap-2 rounded border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-left text-xs hover:border-red-700">
            <span className="min-w-0">
              <span className="font-bold">⚔️ {arma.nome}</span>
              <span className="block truncate text-[10px] text-zinc-500">{modo.rotulo} · {modo.alcanceBlocos} bl.{modo.avisos.some((a) => a.startsWith('Sem Usar')) ? ' · −3' : ''}</span>
            </span>
            <span className="shrink-0 text-right tabular-nums">
              <span className="block font-black text-red-300">2d8+{modo.precisao}</span>
              <span className="block text-[10px] text-zinc-400">base {modo.danoBase}</span>
            </span>
          </button>
        ))}
      </div>

      {lastAttack && (
        <div className={`mt-2 rounded border p-2 text-xs ${lastAttack.falhaCritica ? 'border-zinc-700 bg-zinc-950' : lastAttack.critico ? 'border-amber-600 bg-amber-950/40' : 'border-red-900 bg-red-950/30'}`}>
          <div className="flex items-start justify-between gap-2">
            <p className="font-bold">{lastAttack.arma} · {lastAttack.modo}</p>
            <button type="button" onClick={onClear} className="text-zinc-500 hover:text-white">✕</button>
          </div>
          <p className="text-zinc-400">Dados [{lastAttack.dice.join(', ')}] → total <b className="text-white">{lastAttack.total}</b></p>
          {lastAttack.falhaCritica ? (
            <p className="font-bold text-zinc-300">Falha crítica! O ataque dá errado.</p>
          ) : (
            <>
              <p>
                {lastAttack.critico ? <b className="text-amber-300">ACERTO CRÍTICO! O alvo não pode se defender e fica sangrando. </b> : null}
                Grau {lastAttack.grau}: {lastAttack.danoBase} × {lastAttack.grau} = <b className="text-lg text-red-300">{lastAttack.dano}</b> de dano
              </p>
              {!lastAttack.critico && <p className="text-[10px] text-zinc-500">Acerta se o total ({lastAttack.total}) for ≥ à Dif da Esquiva do alvo, ou vencer o teste de Bloquear/Antecipar dele.</p>}
            </>
          )}
        </div>
      )}
    </div>
  );
}

// Histórico de versões (attributes.versoes, as últimas 10): a ficha como estava antes de salvar,
// antes de aceitar uma sugestão da IA e antes de restaurar outra versão.
function versaoDe(ficha, motivo) {
  const { versoes: _ignorar, ...attrs } = ficha?.attributes || {};
  return {
    salva_em: motivo === 'Versão salva' ? attrs.salva_em || null : new Date().toISOString(),
    motivo,
    name: ficha?.name, clan: ficha?.clan, village: ficha?.village, rank: ficha?.rank, level: ficha?.level,
    attributes: attrs,
  };
}

function comVersao(anteriores, versao) {
  return [versao, ...(Array.isArray(anteriores) ? anteriores : [])].slice(0, 10);
}
