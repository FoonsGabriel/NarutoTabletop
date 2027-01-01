/**
 * 📺 Enviar a gravação para o YouTube enquanto grava (pedido do Gabriel, 05/12).
 *
 * Como funciona:
 *  1. O Mestre clica em "Conectar YouTube" (login do Google, permissão só de ENVIAR vídeos).
 *  2. Ao começar a gravar, o site abre um "envio em partes" (upload resumível) no canal.
 *  3. Vai mandando pedaços de ~8 MB, lidos do cofre da gravação (CofreGravacao.js). A qualidade é a
 *     mesma do arquivo: mandar em partes não muda nada no vídeo.
 *  4. Internet caiu? Não desiste: espera, pergunta ao YouTube até onde recebeu e continua dali.
 *  5. Ao parar, manda o último pedaço e o YouTube processa o vídeo (aparece no canal).
 *
 * Precisa de VITE_GOOGLE_CLIENT_ID no .env.local (ID público do "cliente OAuth" do Google Cloud,
 * com a YouTube Data API ligada). Não é senha: pode ficar no site.
 */

import { supabase } from './supabase/client';

const CLIENT_ID = import.meta.env?.VITE_GOOGLE_CLIENT_ID || '';
const ESCOPO = 'https://www.googleapis.com/auth/youtube.upload';
const PEDACO = 8 * 1024 * 1024; // múltiplo de 256 KB (exigência do Google)

export const youtubeConfigurado = () => Boolean(CLIENT_ID);

let token = '';
let expiraEm = 0;
let clienteToken = null;
let pendente = null; // { resolve, reject }
const ouvintes = new Set();
const avisar = () => ouvintes.forEach((fn) => fn(estadoYoutube()));

// precisaRenovar: o login está vencendo e o Chrome bloqueou a renovação automática (janelinha sem clique).
// O envio PAUSA (nada se perde: os pedaços ficam guardados) até alguém clicar em "Renovar".
let precisaRenovar = false;
// 🔗 YouTube da mesa: o dono do canal vincula uma vez (Edge Function "youtube"); daí quem grava nesta mesa
// envia para o canal dele, sem login no próprio PC e sem a janelinha a cada hora.
let mesa = { roomId: null, playerId: null, vinculo: null }; // vinculo = { conta, por } (rooms.hud_settings.youtube_vinculado)
let tokenMesa = '';
let expiraMesa = 0;
const tokensOutras = new Map(); // roomId -> { token, expira }
export function definirMesaYoutube({ roomId, playerId, vinculo }) {
  const mudou = mesa.roomId !== roomId || JSON.stringify(mesa.vinculo) !== JSON.stringify(vinculo || null);
  mesa = { roomId: roomId || null, playerId: playerId || null, vinculo: vinculo || null };
  if (mudou) { tokenMesa = ''; expiraMesa = 0; avisar(); }
}
const usaMesa = (m = mesa) => Boolean(m.vinculo && m.roomId);
/** Mesa de agora: cada envio guarda a sua, para continuar no canal certo fora dela ou em outra mesa. */
export const mesaDoYoutube = () => ({ ...mesa });
export const estadoYoutube = () => ({
  configurado: youtubeConfigurado(),
  conectado: usaMesa() || (Boolean(token) && Date.now() < expiraEm),
  mesa: mesa.vinculo,
  precisaRenovar: !usaMesa() && precisaRenovar,
});

async function chamarFuncao(corpo, m = mesa) {
  const { data, error } = await supabase.functions.invoke('youtube', { body: { roomId: m.roomId, playerId: m.playerId, ...corpo } });
  if (error) {
    let msg = error.message;
    try { msg = (await error.context?.json())?.erro || msg; } catch { /* sem corpo */ }
    throw new Error(msg);
  }
  if (data?.erro) throw new Error(data.erro);
  return data;
}

/** Login de ~1 h do canal vinculado (pede ao servidor; renova sozinho, sem janelinha). */
async function tokenDaMesa(m) {
  const outra = m.roomId !== mesa.roomId; // envio de outra mesa: pede sempre pela mesa dele
  const guardado = outra ? tokensOutras.get(m.roomId) : { token: tokenMesa, expira: expiraMesa };
  if (guardado?.token && Date.now() < guardado.expira - 5 * 60 * 1000) return guardado.token;
  const r = await chamarFuncao({ acao: 'token' }, m);
  const expira = Date.now() + (Number(r.expires_in || 3600) - 60) * 1000;
  if (m.roomId !== mesa.roomId) tokensOutras.set(m.roomId, { token: r.access_token, expira });
  else { tokenMesa = r.access_token; expiraMesa = expira; }
  return r.access_token;
}

/** 🔗 Dono do canal: vincula o YouTube dele a esta mesa (abre o Google uma vez). */
export async function vincularYoutubeNaMesa() {
  if (!CLIENT_ID) throw new Error('Falta configurar o YouTube (VITE_GOOGLE_CLIENT_ID).');
  if (!mesa.roomId || !mesa.playerId) throw new Error('Entre na mesa para vincular.');
  await carregarGoogle();
  const code = await new Promise((resolve, reject) => {
    const cliente = window.google.accounts.oauth2.initCodeClient({
      client_id: CLIENT_ID,
      scope: `openid email ${ESCOPO}`,
      ux_mode: 'popup',
      callback: (resp) => (resp?.code ? resolve(resp.code) : reject(new Error(resp?.error_description || resp?.error || 'Login do Google cancelado.'))),
      error_callback: (err) => reject(new Error(err?.message || 'Login do Google cancelado.')),
    });
    cliente.requestCode();
  });
  const r = await chamarFuncao({ acao: 'vincular', code });
  mesa = { ...mesa, vinculo: { conta: r.conta || null, por: mesa.playerId } };
  avisar();
  return r;
}

export async function desvincularYoutubeDaMesa() {
  await chamarFuncao({ acao: 'desvincular' });
  mesa = { ...mesa, vinculo: null }; tokenMesa = ''; expiraMesa = 0;
  avisar();
}
export function onYoutube(fn) { ouvintes.add(fn); fn(estadoYoutube()); return () => ouvintes.delete(fn); }

function carregarGoogle() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Não deu para carregar o login do Google.'));
    document.head.appendChild(s);
  });
}

/** Login do Google (abre a janelinha). `silencioso`: renova sem perguntar de novo, se der. */
export async function conectarYoutube({ silencioso = false } = {}) {
  if (!CLIENT_ID) throw new Error('Falta configurar o YouTube (VITE_GOOGLE_CLIENT_ID).');
  await carregarGoogle();
  if (!clienteToken) {
    clienteToken = window.google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: ESCOPO,
      callback: (resp) => {
        const p = pendente; pendente = null;
        if (resp?.access_token && !window.google.accounts.oauth2.hasGrantedAllScopes(resp, ESCOPO)) {
          p?.reject(new Error('Na janela do Google, marque a caixinha de permissão do YouTube (enviar vídeos) e conecte de novo.'));
        } else if (resp?.access_token) {
          token = resp.access_token;
          expiraEm = Date.now() + (Number(resp.expires_in || 3600) - 60) * 1000;
          precisaRenovar = false;
          avisar();
          p?.resolve(token);
        } else p?.reject(new Error(resp?.error_description || resp?.error || 'Login do Google cancelado.'));
      },
      error_callback: (err) => { const p = pendente; pendente = null; p?.reject(new Error(err?.message || 'Login do Google cancelado.')); },
    });
  }
  return new Promise((resolve, reject) => {
    pendente = { resolve, reject };
    clienteToken.requestAccessToken({ prompt: silencioso ? '' : 'consent' });
  });
}

export function desconectarYoutube() {
  if (token && window.google?.accounts?.oauth2) window.google.accounts.oauth2.revoke(token, () => {});
  token = ''; expiraEm = 0; avisar();
}

async function tokenValido(m = mesa) {
  if (usaMesa(m)) return tokenDaMesa(m);
  if (token && Date.now() < expiraEm - 5 * 60 * 1000) return token;
  // A gravação pode durar horas e o login vale ~1 h: tenta renovar sem perguntar.
  try { return await conectarYoutube({ silencioso: true }); } catch { /* bloqueado: precisa de um clique */ }
  if (!precisaRenovar) { precisaRenovar = true; avisar(); }
  if (token && Date.now() < expiraEm) return token; // o login antigo ainda vale uns minutos
  // Venceu: espera o clique em "Renovar" (o vídeo continua gravando; os pedaços ficam na fila).
  while (!(token && Date.now() < expiraEm)) await new Promise((r) => setTimeout(r, 2000));
  return token;
}

/** Clique do botão "🔑 Renovar login do YouTube" (precisa ser clique: o Chrome exige). */
export function renovarYoutube() { return conectarYoutube({ silencioso: true }); }

/**
 * Abre o envio no canal. Devolve o endereço dele (vale ~1 semana: dá para continuar depois).
 * `privacidade`: 'unlisted' (não listado) · 'private' · 'public'.
 */
export async function abrirEnvioYoutube({ titulo, descricao = '', privacidade = 'unlisted', tipo = 'video/webm' }) {
  const t = await tokenValido();
  const resp = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${t}`,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': tipo,
    },
    body: JSON.stringify({
      snippet: { title: titulo.slice(0, 100), description: descricao, categoryId: '20' }, // 20 = Jogos
      status: { privacyStatus: privacidade, selfDeclaredMadeForKids: false },
    }),
  });
  const sessao = resp.headers.get('Location');
  if (!resp.ok || !sessao) {
    const txt = await resp.text().catch(() => '');
    console.warn('[YouTube] envio recusado', resp.status, txt);
    let motivo = '';
    if (/youtubeSignupRequired/i.test(txt)) motivo = 'Essa conta do Google não tem canal no YouTube. Crie o canal (ou escolha a conta do canal ao conectar).';
    else if (/quota/i.test(txt)) motivo = 'Limite diário do YouTube atingido.';
    else if (/insufficient|scope/i.test(txt)) motivo = 'Faltou dar a permissão do YouTube: desconecte e conecte de novo marcando a caixinha.';
    else if (resp.status === 401) motivo = 'O login do Google não valeu: desconecte e conecte de novo.';
    if (resp.status === 401 || resp.status === 403) { token = ''; expiraEm = 0; tokenMesa = ''; expiraMesa = 0; avisar(); }
    throw new Error(`O YouTube não abriu o envio (${resp.status}). ${motivo}`.trim());
  }

  return sessao;
}

/**
 * Manda o vídeo da `fonte` para um envio já aberto, no ritmo em que ele é gravado.
 *   mesa: de quem é o canal (mesaDoYoutube) · desde: byte de onde continuar · aoAvancar(byte): para lembrar se a aba cair
 * Só para de vez se o YouTube disser que o envio não existe mais; o resto (internet, login) ele espera.
 */
export function enviarParaYoutube({ sessao, fonte, mesa: m = mesaDoYoutube(), desde = 0, aoAvancar = () => {} }) {
  let enviado = desde;
  let problema = '';      // o que está atrapalhando agora (volta a '' quando passa)
  let erroFinal = null;
  let resultado = null;
  let concluido = false;
  let cancelado = false;
  let avisarCancelou = () => {};
  const cancelou = new Promise((r) => { avisarCancelou = r; });
  let acordar = () => {};
  const cochilar = (ms) => new Promise((r) => { const t = setTimeout(r, ms); acordar = () => { clearTimeout(t); r(); }; });
  const parar = fonte.aoChegar(() => acordar());
  const voltouRede = () => acordar();
  window.addEventListener('online', voltouRede);

  const put = async (faixa, corpo) => {
    const tk = await tokenValido(m);
    return fetch(sessao, { method: 'PUT', headers: { Authorization: `Bearer ${tk}`, 'Content-Range': faixa }, body: corpo });
  };
  /** Lê a resposta. Devolve true se avançou; lança { fatal } se o envio não existe mais. */
  const entender = async (r, esperado) => {
    if (r.ok) { resultado = await r.json().catch(() => ({})); concluido = true; return true; }
    if (r.status === 308) {
      const ate = /bytes=0-(\d+)/.exec(r.headers.get('Range') || '');
      const novo = ate ? Number(ate[1]) + 1 : esperado; // sem o cabeçalho, vale o que mandamos
      if (novo != null) { enviado = novo; aoAvancar(enviado); }
      return true;
    }
    if (r.status === 404 || r.status === 410) throw Object.assign(new Error('O YouTube descartou este envio.'), { fatal: true });
    if (r.status === 401) { tokenMesa = ''; expiraMesa = 0; tokensOutras.delete(m.roomId); if (!usaMesa(m)) expiraEm = 0; avisar(); }
    throw new Error(r.status === 401 ? 'login vencido' : `YouTube ocupado (${r.status})`);
  };

  const trabalho = (async () => {
    let falhas = 0;
    let conferir = desde > 0; // continuando de outra vez: confere antes de mandar
    while (!concluido && !cancelado) {
      try {
        if (conferir) { await entender(await put('bytes */*', null), null); conferir = false; if (concluido) break; }
        const fim = fonte.encerrada();
        const resta = fonte.pronto() - enviado;
        if (!fim && resta < PEDACO) { await cochilar(5000); continue; }
        const blob = resta > 0 ? await fonte.ler(enviado, PEDACO) : new Blob([]);
        const ate = enviado + blob.size;
        const total = fim && ate >= fonte.total() ? String(ate) : '*';
        // Pedaço do meio precisa ser múltiplo de 256 KB.
        const corpo = total === '*' ? blob.slice(0, Math.floor(blob.size / 262144) * 262144) : blob;
        const r = await put(corpo.size ? `bytes ${enviado}-${enviado + corpo.size - 1}/${total}` : `bytes */${total}`, corpo.size ? corpo : null);
        await entender(r, enviado + corpo.size);
        falhas = 0; problema = '';
      } catch (e) {
        if (e.fatal) { erroFinal = e; break; }
        falhas += 1;
        conferir = true;
        problema = navigator.onLine === false || /fetch|network/i.test(e.message) ? 'sem internet' : e.message;
        await cochilar(Math.min(30_000, 1000 * 2 ** Math.min(falhas, 5)));
      }
    }
    parar();
    window.removeEventListener('online', voltouRede);
  })();

  return {
    enviadoMB: () => Math.round(enviado / 1048576),
    faltaMB: () => Math.max(0, Math.round((fonte.total() - enviado) / 1048576)),
    problema: () => problema,
    erro: () => erroFinal,
    /** Deixa para depois: para de mandar; o que já subiu continua valendo. */
    cancelar() { cancelado = true; acordar(); avisarCancelou(); },
    /** Espera terminar. null = foi deixado para depois. */
    async finalizar() {
      acordar();
      await Promise.race([trabalho, cancelou]); // pode estar parado esperando o login
      if (erroFinal) throw erroFinal;
      if (!concluido) return null;
      const id = resultado?.id;
      return { id, url: id ? `https://youtu.be/${id}` : '' };
    },
  };
}
