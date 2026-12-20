/**
 * 📺 Enviar a gravação para o YouTube enquanto grava (pedido do Gabriel, 05/12).
 *
 * Como funciona:
 *  1. O Mestre clica em "Conectar YouTube" (login do Google, permissão só de ENVIAR vídeos).
 *  2. Ao começar a gravar, o site abre um "envio em partes" (upload resumível) no canal.
 *  3. A cada ~8 MB gravados, manda o pedaço. O vídeo NÃO fica guardado no PC (a não ser que o
 *     Mestre escolha "PC e YouTube"). A qualidade é a mesma do arquivo: mandar em partes não
 *     muda nada no vídeo.
 *  4. Ao parar, manda o último pedaço e o YouTube processa o vídeo (aparece no canal).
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
export function definirMesaYoutube({ roomId, playerId, vinculo }) {
  const mudou = mesa.roomId !== roomId || JSON.stringify(mesa.vinculo) !== JSON.stringify(vinculo || null);
  mesa = { roomId: roomId || null, playerId: playerId || null, vinculo: vinculo || null };
  if (mudou) { tokenMesa = ''; expiraMesa = 0; avisar(); }
}
const usaMesa = () => Boolean(mesa.vinculo && mesa.roomId);
export const estadoYoutube = () => ({
  configurado: youtubeConfigurado(),
  conectado: usaMesa() || (Boolean(token) && Date.now() < expiraEm),
  mesa: mesa.vinculo,
  precisaRenovar: !usaMesa() && precisaRenovar,
});

async function chamarFuncao(corpo) {
  const { data, error } = await supabase.functions.invoke('youtube', { body: { roomId: mesa.roomId, playerId: mesa.playerId, ...corpo } });
  if (error) {
    let msg = error.message;
    try { msg = (await error.context?.json())?.erro || msg; } catch { /* sem corpo */ }
    throw new Error(msg);
  }
  if (data?.erro) throw new Error(data.erro);
  return data;
}

/** Login de ~1 h do canal vinculado (pede ao servidor; renova sozinho, sem janelinha). */
async function tokenDaMesa() {
  if (tokenMesa && Date.now() < expiraMesa - 5 * 60 * 1000) return tokenMesa;
  const r = await chamarFuncao({ acao: 'token' });
  tokenMesa = r.access_token;
  expiraMesa = Date.now() + (Number(r.expires_in || 3600) - 60) * 1000;
  return tokenMesa;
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

async function tokenValido() {
  if (usaMesa()) return tokenDaMesa();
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

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Abre o envio no canal. Devolve { adicionar(blob), finalizar() → { id, url } , enviadoMB() }.
 * `privacidade`: 'unlisted' (não listado) · 'private' · 'public'.
 */
export async function criarEnvioYoutube({ titulo, descricao = '', privacidade = 'unlisted', tipo = 'video/webm' }) {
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

  const fila = [];       // pedaços gravados ainda não enviados
  let naFila = 0;        // bytes na fila
  let enviado = 0;       // bytes já aceitos pelo YouTube
  let fechando = false;
  let erroFinal = null;
  let resultado = null;
  let concluido = false; // o último pedaço já foi aceito: não manda mais nada
  let trabalhando = null;

  const mandar = async (blob, ultimo) => {
    const fim = enviado + blob.size - 1;
    const total = ultimo ? String(enviado + blob.size) : '*';
    for (let tentativa = 0; ; tentativa += 1) {
      try {
        const tk = await tokenValido();
        const r = await fetch(sessao, {
          method: 'PUT',
          headers: { Authorization: `Bearer ${tk}`, 'Content-Range': blob.size ? `bytes ${enviado}-${fim}/${total}` : `bytes */${total}` },
          body: blob,
        });
        if (r.status === 308 || r.ok) {
          enviado += blob.size;
          if (r.ok) { resultado = await r.json().catch(() => ({})); concluido = true; }
          return;
        }
        if (r.status >= 400 && r.status < 500 && r.status !== 408 && r.status !== 429) {
          throw Object.assign(new Error(`O YouTube recusou o pedaço (${r.status}).`), { fatal: true });
        }
      } catch (e) {
        if (e.fatal || tentativa >= 8) throw e;
      }
      await esperar(Math.min(30_000, 1000 * 2 ** tentativa)); // internet caiu: tenta de novo
    }
  };

  const tirar = (n) => {
    const partes = [];
    let falta = n;
    while (falta > 0 && fila.length) {
      const b = fila[0];
      if (b.size <= falta) { partes.push(fila.shift()); falta -= b.size; } else { partes.push(b.slice(0, falta)); fila[0] = b.slice(falta); falta = 0; }
    }
    const blob = new Blob(partes, { type: tipo });
    naFila -= blob.size;
    return blob;
  };

  const trabalhar = async () => {
    try {
      while (naFila >= PEDACO && !concluido) await mandar(tirar(PEDACO), false);
      if (fechando && !concluido) await mandar(tirar(naFila), true);
    } catch (e) { erroFinal = e; }
    trabalhando = null;
  };
  const acordar = () => { if (!trabalhando) trabalhando = trabalhar(); return trabalhando; };

  return {
    adicionar(blob) {
      if (!blob?.size || erroFinal) return;
      fila.push(blob); naFila += blob.size;
      if (naFila >= PEDACO) acordar();
    },
    enviadoMB: () => Math.round(enviado / 1024 / 1024),
    naFilaMB: () => Math.round(naFila / 1024 / 1024),
    erro: () => erroFinal,
    async finalizar() {
      fechando = true;
      while (trabalhando) await trabalhando; // espera o pedaço em andamento
      if (!erroFinal && !concluido) await acordar();
      if (erroFinal) throw erroFinal;
      const id = resultado?.id;
      return { id, url: id ? `https://youtu.be/${id}` : '' };
    },
  };
}
