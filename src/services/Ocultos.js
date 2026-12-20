// NPCs ocultos pelo Mestre (map_tokens.is_hidden).
// O motor do mapa avisa (evento 'vtt:ocultos') sempre que a lista muda.
import { useEffect, useState } from 'react';
import { getEngine } from '../canvas/Spawn';

/** Ids dos tokens ocultos agora. */
export function idsOcultos() {
  const rows = getEngine()?.tokenRows || {};
  return new Set(Object.values(rows).filter((r) => r?.is_hidden).map((r) => r.id));
}

/** Hook: Set com os ids dos tokens ocultos, sempre atualizado. */
export function useTokensOcultos() {
  const [ids, setIds] = useState(idsOcultos);
  useEffect(() => {
    const atualizar = () => setIds(idsOcultos());
    atualizar();
    window.addEventListener('vtt:ocultos', atualizar);
    return () => window.removeEventListener('vtt:ocultos', atualizar);
  }, []);
  return ids;
}
