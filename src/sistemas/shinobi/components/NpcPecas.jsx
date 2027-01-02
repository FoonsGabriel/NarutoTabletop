import { ATTRIBUTE_KEYS, ATTRIBUTE_LABELS } from '../services/Npc';
import { figureFor } from '../data/Aparencias';

// Peças usadas nas telas de NPC (lista, criar e arrumar).

export const inputClass = 'w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-sm text-white focus:border-red-500 focus:outline-none';

export const defaultAvatar = (seed) => `https://api.dicebear.com/7.x/adventurer/png?seed=${encodeURIComponent(seed)}`;

/** Retrato pequeno do NPC. */
export function Retrato({ npc, className = 'h-9 w-9' }) {
  return (
    <img src={figureFor(npc).url} alt="" className={`${className} shrink-0 rounded bg-zinc-800 object-contain`}
      onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = npc.avatar_url || defaultAvatar(npc.name); }} />
  );
}

/** Resumo dos números de um NPC. */
export function StatBlock({ npc }) {
  const info = npc.attributes?.npc || {};
  const attrs = npc.attributes?.attributes;

  return (
    <div className="rounded border border-zinc-800 bg-zinc-900 p-2 text-[11px]">
      <div className="mb-1 flex justify-between">
        <span className="text-zinc-400">{npc.rank} · NC {npc.level}</span>
        <span className="font-bold">VIT {npc.hp_max} · CK {npc.chakra_max}</span>
      </div>

      {info.type === 'capanga' ? (
        <p className="text-zinc-300">Ataque +{info.precisao_ataque} · Defesa +{info.precisao_defesa} · Dano {info.dano} · Iniciativa +{info.iniciativa}</p>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-x-2 gap-y-0.5">
            {ATTRIBUTE_KEYS.map((key) => (
              <span key={key} className="flex justify-between text-zinc-400">
                {ATTRIBUTE_LABELS[key].slice(0, 3)} <b className="text-white">{attrs?.[key] ?? 0}</b>
              </span>
            ))}
          </div>
          <p className="mt-1 text-zinc-400">
            Iniciativa +{info.iniciativa}
            {info.type === 'criatura' && <> · Dano {info.dano} · {info.pontos_poder} pts de poder</>}
          </p>
          {info.type === 'criatura' && info.notas && (
            <details className="mt-1">
              <summary className="cursor-pointer text-zinc-500 hover:text-zinc-300">Regras da espécie</summary>
              <p className="mt-1 whitespace-pre-line text-[10px] leading-snug text-zinc-400">{info.notas}</p>
            </details>
          )}
        </>
      )}
    </div>
  );
}
