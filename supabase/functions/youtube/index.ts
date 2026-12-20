// 📺 YouTube da mesa (pedido do Gabriel, 20/12).
// O dono do canal vincula UMA vez; depois qualquer um da mesa que gravar envia para esse canal,
// sem login no PC dele e sem a janelinha do Google a cada hora.
//
// Ações (POST JSON):
//   { acao: 'vincular', roomId, playerId, code }  → troca o código do Google pela chave de longa duração
//   { acao: 'token', roomId, playerId }           → login de ~1 h (só permissão de ENVIAR vídeos)
//   { acao: 'desvincular', roomId, playerId }     → apaga a chave (quem vinculou ou o Mestre)
//
// Segredos (Supabase → Edge Functions → Secrets): GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET.
// A chave fica na tabela youtube_vinculos (RLS sem políticas: o site não consegue ler).
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const resposta = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const CLIENT_ID = Deno.env.get('GOOGLE_CLIENT_ID') || '';
const CLIENT_SECRET = Deno.env.get('GOOGLE_CLIENT_SECRET') || '';

/** Só quem é da mesa (Mestre ou membro) pode usar o canal vinculado. */
async function daMesa(roomId: string, playerId: string) {
  if (!roomId || !playerId) return { ok: false, mestre: false };
  const { data: sala } = await db.from('rooms').select('gm_id').eq('id', roomId).maybeSingle();
  if (!sala) return { ok: false, mestre: false };
  if (sala.gm_id === playerId) return { ok: true, mestre: true };
  const { data: membro } = await db.from('room_members').select('player_id').eq('room_id', roomId).eq('player_id', playerId).maybeSingle();
  return { ok: Boolean(membro), mestre: false };
}

/** Avisa a mesa (os botões mostram "vinculado ao canal de …"). Não guarda a chave aqui. */
async function marcarNaMesa(roomId: string, info: { conta: string | null; por: string } | null) {
  const { data: sala } = await db.from('rooms').select('hud_settings').eq('id', roomId).maybeSingle();
  const hud = { ...(sala?.hud_settings || {}) };
  if (info) hud.youtube_vinculado = info; else delete hud.youtube_vinculado;
  await db.from('rooms').update({ hud_settings: hud }).eq('id', roomId);
}

async function google(params: Record<string, string>) {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET, ...params }),
  });
  return { status: r.status, corpo: await r.json().catch(() => ({})) };
}

/** E-mail da conta (vem no id_token do login; só para mostrar "vinculado a …"). */
function emailDoIdToken(idToken?: string) {
  try {
    const parte = idToken?.split('.')[1];
    if (!parte) return null;
    const json = JSON.parse(atob(parte.replace(/-/g, '+').replace(/_/g, '/')));
    return json.email || null;
  } catch { return null; }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (!CLIENT_ID || !CLIENT_SECRET) return resposta({ erro: 'Falta configurar GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET nos Secrets do Supabase.' }, 500);

  let pedido: { acao?: string; roomId?: string; playerId?: string; code?: string };
  try { pedido = await req.json(); } catch { return resposta({ erro: 'Pedido inválido.' }, 400); }
  const { acao, roomId = '', playerId = '', code = '' } = pedido;

  const quem = await daMesa(roomId, playerId);
  if (!quem.ok) return resposta({ erro: 'Só quem está na mesa pode usar o YouTube dela.' }, 403);

  if (acao === 'vincular') {
    if (!code) return resposta({ erro: 'Faltou o código do Google.' }, 400);
    const { status, corpo } = await google({ code, grant_type: 'authorization_code', redirect_uri: 'postmessage' });
    if (status !== 200 || !corpo.refresh_token) {
      const motivo = corpo.refresh_token ? '' : ' O Google não mandou a chave de longa duração: tente de novo (vai pedir para confirmar a permissão).';
      return resposta({ erro: `O Google recusou (${corpo.error_description || corpo.error || status}).${motivo}` }, 400);
    }
    const conta = emailDoIdToken(corpo.id_token);
    const { error } = await db.from('youtube_vinculos').upsert({
      room_id: roomId, refresh_token: corpo.refresh_token, conta, vinculado_por: playerId, atualizado_em: new Date().toISOString(),
    });
    if (error) return resposta({ erro: `Não deu para guardar: ${error.message}` }, 500);
    await marcarNaMesa(roomId, { conta, por: playerId });
    return resposta({ ok: true, conta });
  }

  if (acao === 'token') {
    const { data: v } = await db.from('youtube_vinculos').select('refresh_token').eq('room_id', roomId).maybeSingle();
    if (!v) return resposta({ erro: 'Esta mesa não tem YouTube vinculado.' }, 404);
    const { status, corpo } = await google({ refresh_token: v.refresh_token, grant_type: 'refresh_token' });
    if (status !== 200 || !corpo.access_token) {
      // invalid_grant = o dono tirou a permissão, trocou a senha, ou o app ainda está em "Teste" (vence em 7 dias).
      const vencido = corpo.error === 'invalid_grant';
      return resposta({ erro: vencido ? 'O vínculo do YouTube venceu: o dono do canal precisa vincular de novo.' : `O Google recusou (${corpo.error || status}).`, vencido }, vencido ? 410 : 502);
    }
    return resposta({ access_token: corpo.access_token, expires_in: corpo.expires_in || 3600 });
  }

  if (acao === 'desvincular') {
    const { data: v } = await db.from('youtube_vinculos').select('refresh_token, vinculado_por').eq('room_id', roomId).maybeSingle();
    if (v && !quem.mestre && v.vinculado_por !== playerId) return resposta({ erro: 'Só quem vinculou ou o Mestre pode desvincular.' }, 403);
    if (v) {
      await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(v.refresh_token)}`, { method: 'POST' }).catch(() => {});
      await db.from('youtube_vinculos').delete().eq('room_id', roomId);
    }
    await marcarNaMesa(roomId, null);
    return resposta({ ok: true });
  }

  return resposta({ erro: 'Ação desconhecida.' }, 400);
});
