import { supabase } from './supabase/client';

/** Ids das fichas guardadas em algum mapa montado: apagar uma delas tiraria o NPC de lá. */
export async function fichasEmMapasMontados(roomId) {
  const { data, error } = await supabase.from('rooms').select('scene_env').eq('id', roomId).single();
  if (error) throw error;
  const cenas = Array.isArray(data?.scene_env?.scenes) ? data.scene_env.scenes : [];
  return new Set(cenas.flatMap((c) => c.tokens || []).map((t) => t.character_id).filter(Boolean));
}
