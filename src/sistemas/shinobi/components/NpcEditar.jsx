import { useState } from 'react';
import AppearanceEditor from './AppearanceEditor.jsx';
import { inputClass } from './NpcPecas.jsx';

/** Mudar nome, números, aparência e notas de um NPC da biblioteca. */
export default function NpcEditar({ template, onSave }) {
  const info = template.attributes?.npc || {};
  const [draft, setDraft] = useState(() => ({
    name: template.name,
    avatar_url: template.avatar_url || '',
    hp_max: template.hp_max,
    chakra_max: template.chakra_max,
    iniciativa: info.iniciativa ?? 0,
    precisao_ataque: info.precisao_ataque ?? 0,
    precisao_defesa: info.precisao_defesa ?? 0,
    dano: info.dano ?? 0,
    notas: info.notas || '',
    figure: info.figure || {},
  }));

  const save = () => {
    const npc = {
      ...info,
      iniciativa: Number(draft.iniciativa),
      notas: draft.notas,
      figure: draft.figure?.url ? draft.figure : undefined,
      ...(info.type === 'capanga'
        ? { precisao_ataque: Number(draft.precisao_ataque), precisao_defesa: Number(draft.precisao_defesa), dano: Number(draft.dano) }
        : {}),
    };
    onSave({
      name: draft.name.trim() || template.name,
      avatar_url: draft.avatar_url || null,
      hp_max: Number(draft.hp_max),
      hp_current: Number(draft.hp_max),
      chakra_max: Number(draft.chakra_max),
      chakra_current: Number(draft.chakra_max),
      attributes: { ...template.attributes, npc },
    });
  };

  const field = (key, label) => (
    <label className="text-[10px] text-zinc-500">
      {label}
      <input type="number" value={draft[key]} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} className={inputClass} />
    </label>
  );

  return (
    <div className="space-y-2">
      <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} className={inputClass} />
      <input value={draft.avatar_url} onChange={(e) => setDraft({ ...draft, avatar_url: e.target.value })} placeholder="Endereço de uma imagem (opcional)" className={inputClass} />
      <div className="grid grid-cols-3 gap-1">
        {field('hp_max', 'Vitalidade')}
        {field('chakra_max', 'Chakra')}
        {field('iniciativa', 'Iniciativa')}
        {info.type === 'capanga' && field('precisao_ataque', 'Ataque')}
        {info.type === 'capanga' && field('precisao_defesa', 'Defesa')}
        {info.type === 'capanga' && field('dano', 'Dano')}
      </div>
      <AppearanceEditor value={draft.figure} onChange={(figure) => setDraft({ ...draft, figure })} />
      <textarea value={draft.notas} onChange={(e) => setDraft({ ...draft, notas: e.target.value })} placeholder="Notas (técnicas, táticas…)" className={`${inputClass} min-h-14`} />
      <p className="text-[10px] text-zinc-600">Mudanças valem para as próximas cópias; as que já estão no mapa não mudam.</p>
      <button onClick={save} className="w-full rounded bg-emerald-700 py-1.5 text-xs font-bold hover:bg-emerald-600">Salvar</button>
    </div>
  );
}
