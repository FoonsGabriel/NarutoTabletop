import { useState } from 'react';
import {
  CREATURE_SIZES,
  CREATURE_SPECIES,
  NPC_STYLES,
  allowedSizes,
  buildNpc,
  poderDaVila,
  semAcento,
} from '../services/Npc';
import AppearanceEditor from './AppearanceEditor.jsx';
import { APARENCIAS_PADRAO } from '../data/Aparencias';
import { GALERIA_NPCS } from '../data/NpcsGaleria';
import { GRADUACOES, VILAS } from '../data/Ficha';
import { uid } from '../../../services/Uid';
import { StatBlock, inputClass } from './NpcPecas.jsx';

/**
 * Gerador rápido: o papel só escolhe o estilo de luta (pág. 281), o foco em Percepção
 * e as armas. Atributos, Vitalidade e Chakra seguem a regra do Bestiário pelo NC.
 */
const PAPEIS = {
  lutador: { label: 'Lutador (Taijutsu)', style: 'taijutsu', armas: ['kunai'] },
  espadachim: { label: 'Espadachim', style: 'taijutsu', armas: ['katana', 'kunai'] },
  ninjutsu: { label: 'Ninjutsu', style: 'ninjutsu', armas: ['kunai', 'shuriken'] },
  genjutsu: { label: 'Genjutsu', style: 'genjutsu', armas: ['kunai'] },
  sensor: { label: 'Sensor', style: 'genjutsu', usePerception: true, armas: ['kunai', 'senbon'] },
  atirador: { label: 'Atirador (armas de arremesso)', style: 'ninjutsu', usePerception: true, armas: ['shuriken', 'kunai'] },
  medico: { label: 'Ninja médico', style: 'ninjutsu', armas: ['kunai', 'senbon'] },
  capanga: { label: 'Capanga (1 de Vitalidade)', capanga: true },
};

const EMPTY_FORM = { type: 'capanga', name: '', nc: 4, style: 'taijutsu', usePerception: false, avatarUrl: '', figure: {}, species: 'caes', size: 'medio', vila: '' };

// Ajustes do Mestre: deixam um bicho padrão mais forte ou mais fraco (só na cópia desta mesa).
const EMPTY_TUNE = { hpMult: 1, hpBonus: 0, attrBonus: 0, precisaoBonus: 0, danoBonus: 0 };

/** Todos os PdMs padrão do sistema (Livro Básico págs. 280–281 e Kuchiyose dos livros). */
const SINGULAR = {
  aguias: 'Águia', caes: 'Cão Ninja', cobras: 'Cobra', lesmas: 'Lesma', macacos: 'Macaco', sapos: 'Sapo',
  tubaroes: 'Tubarão', baku: 'Baku', doninhas: 'Doninha', mariscos: 'Marisco', salamandras: 'Salamandra', tartarugas: 'Tartaruga',
};

const BESTIARY = [
  { key: 'capanga', label: 'Capanga', sub: 'Básico · pág. 281', form: { type: 'capanga' }, img: APARENCIAS_PADRAO.capanga },
  { key: 'taijutsu', name: 'Ninja de Taijutsu', label: 'Inimigo Taijutsu', sub: 'Básico · pág. 281', form: { type: 'inimigo', style: 'taijutsu' }, img: APARENCIAS_PADRAO.inimigo.taijutsu },
  { key: 'ninjutsu', name: 'Ninja de Ninjutsu', label: 'Inimigo Ninjutsu', sub: 'Básico · pág. 281', form: { type: 'inimigo', style: 'ninjutsu' }, img: APARENCIAS_PADRAO.inimigo.ninjutsu },
  { key: 'genjutsu', name: 'Ninja de Genjutsu', label: 'Inimigo Genjutsu', sub: 'Básico · pág. 281', form: { type: 'inimigo', style: 'genjutsu' }, img: APARENCIAS_PADRAO.inimigo.genjutsu },
  ...Object.entries(APARENCIAS_PADRAO.vila).map(([key, vila]) => ({
    key: `vila_${key}`,
    name: `Ninja de ${vila.label}`,
    label: vila.label,
    sub: 'Inimigo · escolha o estilo',
    form: { type: 'inimigo', style: 'taijutsu', vila: key },
    img: { url: vila.url, fallback: '/sprites/Inimigo-Padrao.png' },
  })),
  ...Object.entries(CREATURE_SPECIES).map(([key, species]) => ({
    key,
    name: SINGULAR[key] || species.label,
    label: species.label,
    sub: species.livro || 'Básico · Kuchiyose',
    form: { type: 'criatura', species: key },
    img: { url: APARENCIAS_PADRAO.criatura[key], fallback: '/sprites/Inimigo-Padrao.png' },
  })),
];

/** Aplica os ajustes do Mestre na ficha montada pelas regras. */
function tuneNpc(npc, tune) {
  const t = { ...EMPTY_TUNE, ...(tune || {}) };
  const changed = Object.keys(EMPTY_TUNE).some((k) => Number(t[k]) !== EMPTY_TUNE[k]);
  if (!changed) return npc;

  const data = npc.attributes || {};
  const meta = { ...(data.npc || {}) };
  let attributes = data.attributes;
  if (attributes && Number(t.attrBonus)) {
    attributes = Object.fromEntries(Object.entries(attributes).map(([k, v]) => [k, Math.max(0, Number(v) + Number(t.attrBonus))]));
  }

  const precision = Number(t.precisaoBonus) || 0;
  const damage = Number(t.danoBonus) || 0;
  let combatBase = data.combat_base;
  if (meta.type === 'capanga') {
    meta.precisao_ataque = Number(meta.precisao_ataque || 0) + precision;
    meta.precisao_defesa = Number(meta.precisao_defesa || 0) + precision;
    meta.dano = Math.max(0, Number(meta.dano || 0) + damage);
  } else {
    if (precision) combatBase = { cc: 3 + precision, cd: 3 + precision, esq: 3 + precision, lm: 3 + precision };
    if (damage) meta.dano_bonus = damage;
  }

  const hp = Math.max(1, Math.round(Number(npc.hp_max || 1) * Number(t.hpMult || 1) + Number(t.hpBonus || 0)));
  meta.ajustes = t;
  return {
    ...npc,
    rank: `${npc.rank} · ajustado`,
    hp_max: hp,
    hp_current: hp,
    attributes: { ...data, attributes, ...(combatBase ? { combat_base: combatBase } : {}), npc: meta },
  };
}

const JEITOS = [['rapido', 'Rápido'], ['livro', 'Do livro'], ['imagens', 'Imagens'], ['ficha', 'Ficha completa']];

/** Criar NPC. `onCriar(npc, quantos)` guarda o modelo e já coloca no mapa. */
export default function NpcNovo({ busy, onCriar, onFichaCompleta, onVoltar }) {
  const [jeito, setJeito] = useState('rapido');
  const [busca, setBusca] = useState('');
  const [form, setForm] = useState(null); // null = ainda escolhendo
  const [quick, setQuick] = useState({ vila: 'Konoha', grad: 'Chuunin', papel: 'lutador', qtd: 2 });

  const createTemplate = (event) => {
    event.preventDefault();
    if (busy) return;
    const npc = tuneNpc(buildNpc(form), form.tune);
    if (form.figure?.url) npc.attributes.npc.figure = form.figure;
    if (form.vila && form.type !== 'criatura') npc.attributes.npc.vila = form.vila;
    // Inimigo de Ninjutsu: já vem com o elemento da vila (sem vila: Ninpou).
    if (form.type === 'inimigo' && form.style === 'ninjutsu') npc.attributes.powers_list = [poderDaVila(form.vila, form.nc)];
    onCriar(npc, Number(form.placeNow || 0));
  };

  const quickCreate = () => {
    if (busy) return;
    const papel = PAPEIS[quick.papel];
    const grad = GRADUACOES.find((g) => g.valor === quick.grad) || GRADUACOES[1];
    const vila = VILAS.find((v) => v.valor === quick.vila);
    const vilaNome = quick.vila === 'Nukenin' ? 'Nukenin' : `de ${quick.vila}`;
    const name = papel.capanga ? `Capanga ${vilaNome}` : `${grad.valor} ${vilaNome}${quick.papel === 'lutador' ? '' : ` (${papel.label.replace(/ \(.*\)$/, '')})`}`;
    const npc = buildNpc({ type: papel.capanga ? 'capanga' : 'inimigo', name, nc: grad.nc, style: papel.style, usePerception: Boolean(papel.usePerception) });
    if (vila && quick.vila !== 'Nukenin') npc.attributes.npc.vila = quick.vila.toLowerCase();
    if (papel.armas) npc.attributes.equipment = { weapons: papel.armas.map((id) => ({ uid: uid(), id })), armor: 'nenhuma' };
    // Ninjutsu: já vem com o elemento da vila (Konoha Katon, Suna Fuuton…; outras vilas: Ninpou).
    if (quick.papel === 'ninjutsu') npc.attributes.powers_list = [poderDaVila(quick.vila, grad.nc)];
    npc.attributes.npc.notas = `${papel.label} · ${grad.valor} (NC ${grad.nc}) · gerado pelo gerador rápido`;

    onCriar(npc, Math.max(1, Math.min(8, Number(quick.qtd) || 1)));
  };

  const preview = form ? tuneNpc(buildNpc(form), form.tune) : null;
  const openFromBestiary = (entry) => {
    const base = { ...EMPTY_FORM, ...entry.form, name: entry.name || entry.label, tune: { ...EMPTY_TUNE }, placeNow: 1 };
    const sizes = allowedSizes(base.species, base.nc);
    setForm({ ...base, size: sizes.includes('medio') ? 'medio' : sizes[sizes.length - 1] });
  };

  const imagens = GALERIA_NPCS.filter((g) => semAcento(g.nome).includes(semAcento(busca)));

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => (form ? setForm(null) : onVoltar())} className="rounded border border-zinc-700 px-2 py-1 text-xs font-bold text-zinc-300 hover:text-white">◀ Voltar</button>
        <p className="text-sm font-black">{form ? form.name || 'Novo NPC' : 'Novo NPC'}</p>
      </div>

      {!form && (
        <div role="group" aria-label="Como criar" className="grid grid-cols-2 gap-1">
          {JEITOS.map(([id, nome]) => (
            <button key={id} type="button" aria-pressed={jeito === id} onClick={() => setJeito(id)}
              className={`rounded border py-1.5 text-xs font-bold ${jeito === id ? 'border-red-600 bg-red-950/50 text-red-100' : 'border-zinc-700 text-zinc-400 hover:text-white'}`}>{nome}</button>
          ))}
        </div>
      )}

      {!form && jeito === 'rapido' && (
          <section className="space-y-2 rounded-lg border border-red-900/60 bg-red-950/20 p-3">
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[10px] text-zinc-400">Vila
                <select value={quick.vila} onChange={(e) => setQuick({ ...quick, vila: e.target.value })} className={`${inputClass} mt-0.5`}>
                  {VILAS.map((v) => <option key={v.valor} value={v.valor}>{v.rotulo}</option>)}
                </select>
              </label>
              <label className="text-[10px] text-zinc-400">Graduação
                <select value={quick.grad} onChange={(e) => setQuick({ ...quick, grad: e.target.value })} className={`${inputClass} mt-0.5`}>
                  {GRADUACOES.map((g) => <option key={g.valor} value={g.valor}>{g.valor} (NC {g.nc})</option>)}
                </select>
              </label>
              <label className="text-[10px] text-zinc-400">Papel
                <select value={quick.papel} onChange={(e) => setQuick({ ...quick, papel: e.target.value })} className={`${inputClass} mt-0.5`}>
                  {Object.entries(PAPEIS).map(([key, p]) => <option key={key} value={key}>{p.label}</option>)}
                </select>
              </label>
              <label className="text-[10px] text-zinc-400">Quantos
                <select value={quick.qtd} onChange={(e) => setQuick({ ...quick, qtd: Number(e.target.value) })} className={`${inputClass} mt-0.5`}>
                  {[1, 2, 3, 4, 5, 6, 8].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
            </div>
            <button type="button" disabled={busy} onClick={quickCreate} className="w-full rounded bg-red-600 py-2 text-sm font-black text-white hover:bg-red-500 disabled:opacity-50">
              Gerar e colocar no mapa
            </button>
          </section>
      )}

      {!form && jeito === 'livro' && (
        <div className="grid grid-cols-3 gap-1.5">
          {BESTIARY.map((entry) => (
            <Cartao key={entry.key} img={entry.img} nome={entry.label} sub={entry.sub} onClick={() => openFromBestiary(entry)} />
          ))}
          <button type="button" onClick={() => setForm({ ...EMPTY_FORM, tune: { ...EMPTY_TUNE }, placeNow: 1 })}
            className="flex flex-col items-center justify-center rounded-lg border border-dashed border-zinc-700 p-1.5 text-[11px] font-bold text-zinc-400 hover:border-red-600 hover:text-white">
            <span className="text-2xl">✏️</span>Do zero
          </button>
        </div>
      )}

      {!form && jeito === 'imagens' && (
        <>
          <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar imagem…" aria-label="Buscar imagem" className={inputClass} />
          <div className="grid grid-cols-3 gap-1.5">
            {imagens.map((g) => (
              <Cartao key={g.arquivo} img={{ url: `/sprites/${g.arquivo}`, fallback: '/sprites/Inimigo-Padrao.png' }} nome={g.nome}
                sub={g.form.type === 'criatura' ? 'Criatura' : g.form.type === 'capanga' ? 'Capanga' : NPC_STYLES[g.form.style]?.label}
                onClick={() => openFromBestiary({ name: g.nome, form: { ...g.form, figure: { url: `/sprites/${g.arquivo}`, heightCells: g.altura, fallback: '/sprites/Inimigo-Padrao.png' } } })} />
            ))}
          </div>
          {!imagens.length && <p className="text-xs text-zinc-500">Nenhuma imagem com esse nome.</p>}
        </>
      )}

      {!form && jeito === 'ficha' && (
        <div className="space-y-2">
          <p className="text-xs text-zinc-400">Para personagens importantes: ficha igual à de jogador. Só existe um no mapa.</p>
          <button type="button" disabled={busy} onClick={onFichaCompleta} className="w-full rounded bg-red-600 py-2 text-sm font-black hover:bg-red-500 disabled:opacity-50">Criar ficha em branco</button>
        </div>
      )}

      {form && (
          <form onSubmit={createTemplate} className="space-y-2 rounded-lg border border-red-900 bg-zinc-950 p-3">
            <div className="grid grid-cols-3 gap-1">
              {[['capanga', 'Capanga'], ['inimigo', 'Inimigo'], ['criatura', 'Criatura']].map(([value, label]) => (
                <button key={value} type="button" onClick={() => setForm({ ...form, type: value })}
                  className={`rounded border py-1.5 text-xs font-bold ${form.type === value ? 'border-red-500 bg-red-900/60' : 'border-zinc-700 text-zinc-400'}`}>
                  {label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-1">
              <input autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={form.type === 'capanga' ? 'Ex.: Bandido' : 'Ex.: Nukenin da Névoa'} className={`${inputClass} col-span-2`} />
              <input type="number" min="4" max="20" value={form.nc} onChange={(e) => {
                const nc = Number(e.target.value);
                const sizes = allowedSizes(form.species, nc);
                setForm({ ...form, nc, size: sizes.includes(form.size) ? form.size : (sizes.includes('medio') ? 'medio' : sizes[sizes.length - 1]) });
              }} title="Nível da Campanha (NC)" className={inputClass} />
            </div>

            {form.type === 'criatura' && (
              <div className="grid grid-cols-2 gap-1">
                <select
                  value={form.species}
                  onChange={(e) => {
                    const species = e.target.value;
                    const sizes = allowedSizes(species, form.nc);
                    setForm({ ...form, species, size: sizes.includes(form.size) ? form.size : 'medio' });
                  }}
                  className={inputClass}
                >
                  {Object.entries(CREATURE_SPECIES).map(([key, species]) => <option key={key} value={key}>{species.label}</option>)}
                </select>
                <select
                  value={form.size}
                  onChange={(e) => {
                    const size = e.target.value;
                    // Altura no mapa acompanha o tamanho (se já tiver imagem).
                    const figure = form.figure?.url ? { ...form.figure, heightCells: CREATURE_SIZES[size].heightCells } : form.figure;
                    setForm({ ...form, size, figure });
                  }}
                  className={inputClass}
                >
                  {allowedSizes(form.species, form.nc).map((key) => <option key={key} value={key}>{CREATURE_SIZES[key].label}</option>)}
                </select>
              </div>
            )}

            {form.type === 'inimigo' && (
              <>
                <select value={form.style} onChange={(e) => setForm({ ...form, style: e.target.value })} className={inputClass}>
                  {Object.entries(NPC_STYLES).map(([key, style]) => <option key={key} value={key}>{style.label}</option>)}
                </select>
                {form.style !== 'taijutsu' && (
                  <label className="flex items-center gap-2 text-xs text-zinc-400">
                    <input type="checkbox" checked={form.usePerception} onChange={(e) => setForm({ ...form, usePerception: e.target.checked })} />
                    Focar Percepção no lugar de Agilidade
                  </label>
                )}
              </>
            )}

            {form.type !== 'criatura' && (
              <select value={form.vila || ''} onChange={(e) => setForm({ ...form, vila: e.target.value })} title="Vila (muda a aparência)" className={inputClass}>
                <option value="">Sem vila (aparência do estilo)</option>
                {Object.entries(APARENCIAS_PADRAO.vila).map(([key, vila]) => <option key={key} value={key}>{vila.label}</option>)}
              </select>
            )}

            <AppearanceEditor value={form.figure} onChange={(figure) => setForm({ ...form, figure })} />

            <TuneEditor tune={form.tune || EMPTY_TUNE} isCapanga={form.type === 'capanga'} onChange={(tune) => setForm({ ...form, tune })} />

            {preview && <StatBlock npc={preview} />}

            <p className="text-[10px] text-zinc-600">
              {form.type === 'capanga'
                ? 'Regra do livro (pág. 281): precisão 3 + NC, dano NC − 3, 1 de Vitalidade.'
                : form.type === 'criatura'
                  ? 'Regra do Kuchiyose (págs. 225–229): atributos principais da espécie, ajuste de tamanho, Vitalidade pela metade, dano = Força − 3.'
                  : 'Regra do livro (pág. 281): máximo de pontos nos atributos do estilo; perícias usam o nível do atributo.'}
            </p>

            <div className="flex gap-1">
              <label className="flex items-center gap-1 text-[11px] text-zinc-400" title="Quantos colocar no mapa agora (0 = só guardar na biblioteca)">
                No mapa
                <input type="number" min="0" max="20" value={form.placeNow ?? 1} onChange={(e) => setForm({ ...form, placeNow: Math.max(0, Math.min(20, Number(e.target.value) || 0)) })}
                  className="w-12 rounded border border-zinc-700 bg-zinc-900 px-1 py-1.5 text-center text-sm text-white" />
              </label>
              <button type="submit" disabled={busy || !form.name.trim()} className="flex-1 rounded bg-red-600 py-2 text-sm font-bold hover:bg-red-700 disabled:opacity-40">
                {Number(form.placeNow ?? 1) > 0 ? `Criar e colocar ${form.placeNow ?? 1}` : 'Guardar na biblioteca'}
              </button>
              <button type="button" onClick={() => setForm(null)} className="rounded border border-zinc-700 px-3 text-sm text-zinc-400 hover:text-white">Cancelar</button>
            </div>
          </form>
      )}
    </div>
  );
}

function Cartao({ img, nome, sub, onClick }) {
  return (
    <button type="button" onClick={onClick} className="flex flex-col items-center rounded-lg border border-zinc-800 bg-zinc-950 p-1.5 text-center hover:border-red-600">
      <BestiaryImage img={img} />
      <span className="mt-1 text-[11px] font-bold leading-tight">{nome}</span>
      <span className="text-[10px] leading-tight text-zinc-500">{sub}</span>
    </button>
  );
}

/** Imagem do card do Bestiário: tenta a imagem do tipo, depois a genérica, depois um ícone. */
function BestiaryImage({ img }) {
  const [src, setSrc] = useState(img?.url);
  const [failed, setFailed] = useState(false);
  if (failed || !src) return <div className="flex h-14 w-12 items-center justify-center text-2xl">🐾</div>;
  return (
    <img
      src={src}
      alt=""
      className="h-14 w-12 object-contain"
      onError={() => {
        if (img?.fallback && src !== img.fallback) setSrc(img.fallback);
        else setFailed(true);
      }}
    />
  );
}

/** Ajustes do Mestre: fortalecer ou enfraquecer o bicho padrão. */
function TuneEditor({ tune, isCapanga, onChange }) {
  const set = (key, value) => onChange({ ...tune, [key]: value });
  const num = (key, props = {}) => (
    <input type="number" value={tune[key]} onChange={(e) => set(key, Number(e.target.value) || 0)}
      className="w-full rounded border border-zinc-700 bg-zinc-900 px-1 py-1 text-center text-sm text-white" {...props} />
  );
  return (
    <details className="rounded border border-amber-900/60 bg-amber-950/10">
      <summary className="cursor-pointer px-2 py-1.5 text-[11px] font-bold text-amber-300">⚙️ Ajustes do Mestre (mais forte / mais fraco)</summary>
      <div className="grid grid-cols-2 gap-1.5 p-2 text-[10px] text-zinc-400">
        <label>Vitalidade ×
          <select value={tune.hpMult} onChange={(e) => set('hpMult', Number(e.target.value))}
            className="w-full rounded border border-zinc-700 bg-zinc-900 px-1 py-1 text-sm text-white">
            {[0.5, 1, 1.5, 2, 3, 5].map((m) => <option key={m} value={m}>×{m}</option>)}
          </select>
        </label>
        <label>Vitalidade +/−{num('hpBonus')}</label>
        {!isCapanga && <label>Todos os atributos +/−{num('attrBonus', { min: -5, max: 10 })}</label>}
        <label>Precisão +/−{num('precisaoBonus', { min: -5, max: 10 })}</label>
        <label>Dano base +/−{num('danoBonus', { min: -5, max: 20 })}</label>
        <p className="col-span-2 text-[10px] text-zinc-500">Vale só para este modelo da mesa; o bicho padrão do livro não muda.</p>
      </div>
    </details>
  );
}
