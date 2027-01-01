/**
 * Gravação (Modo live parte 4, PLANEJAMENTO 21/11). Só o Mestre, no PC (Chrome/Edge).
 *
 * Dois jeitos (pedido do Gabriel, 21/11):
 *  🎬 "Só a tela de gravação" — o vídeo é MONTADO à parte (câmeras, mesa, personagens), igual à
 *     tela de gravação. O Mestre pode voltar à tela normal e usar a mesa: as trocas de tela dele
 *     não aparecem no vídeo.
 *  🖥️ "Qualquer tela" — grava o que o Mestre escolher no navegador (esta aba, outra aba, uma
 *     janela ou a tela inteira), do jeito que estiver aparecendo.
 *
 * Enquanto grava, o vídeo fica no cofre (CofreGravacao.js), no disco, a cada segundo: se a aba cair,
 * dá para salvar ou continuar o envio depois. No fim vira um arquivo só e/ou termina de subir.
 */

import { voiceCall } from './VoiceCall';
import { elementoMusica } from './Musica';
import { streamSfxGravacao } from './Sfx';
import { abrirEnvioYoutube, enviarParaYoutube, estadoYoutube, mesaDoYoutube } from './YouTube';
import { anotar, apagarDoCofre, cofreDisponivel, criarCofre, fonteMemoria, reabrirCofre } from './CofreGravacao';
import {
  LAYOUT_LIVE_PADRAO, VISUAL_ETAPA, etapaMachucado, svgMachucados, svgRachaduras,
  personagensDaLive, colunasLive,
} from './Live';

// Formato: MP4 (H.264) primeiro — a placa de vídeo do PC faz o trabalho (leve até em PC fraco) e o
// arquivo fica menor; sem suporte, WebM (VP9, depois VP8). O tamanho vem da qualidade escolhida.
const TIPOS = [
  'video/mp4;codecs=avc1,opus', 'video/mp4;codecs=avc1,mp4a.40.2',
  'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm',
];
const tipoVideo = () => (podeGravar() ? TIPOS.find((t) => window.MediaRecorder.isTypeSupported(t)) || '' : '');
const extensao = () => (tipoVideo().startsWith('video/mp4') ? 'mp4' : 'webm');
// Qualidade (⚙️ Ajustes): bitrate do vídeo. Mapa de RPG mexe pouco, então comprime bem.
export const QUALIDADES = {
  leve: { rotulo: 'Leve', bps: 1_500_000, explica: '~0,7 GB por hora' },
  normal: { rotulo: 'Normal', bps: 3_000_000, explica: '~1,4 GB por hora' },
  alta: { rotulo: 'Alta', bps: 5_000_000, explica: '~2,3 GB por hora' },
  maxima: { rotulo: 'Máxima', bps: 8_000_000, explica: '~3,6 GB por hora; bom para o YouTube, pede internet boa' },
};
// Onde o vídeo vai: só no PC, só no YouTube (vai subindo enquanto grava) ou nos dois.
export const DESTINOS = { pc: 'Só no PC', youtube: 'Só no YouTube', ambos: 'No PC e no YouTube' };
const AUDIO_BPS = 128_000;
const W = 1920;
const H = 1080;
const FPS = 30;

export const podeGravar = () => typeof window !== 'undefined' && typeof window.MediaRecorder !== 'undefined';
export const podeGravarQualquerTela = () => podeGravar() && Boolean(navigator.mediaDevices?.getDisplayMedia);
export const salvaDireto = () => typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function';

// ---------------------------------------------------------------------------------------------
// Estado (os botões da tela normal e da tela de gravação mostram o mesmo)
// estado: 'parado' · 'escolhendo' (Qualquer tela: arquivo escolhido, falta escolher a tela)
//         · 'gravando' · 'salvando'
// ---------------------------------------------------------------------------------------------
let estado = { estado: 'parado', modo: null, inicio: 0, aviso: '' };
const ouvintes = new Set();
let atual = null; // { parar }
let arquivoEscolhido = null;

const mudar = (novo) => { estado = { ...estado, ...novo }; ouvintes.forEach((fn) => fn(estado)); };

// ---------------------------------------------------------------------------------------------
// ⚙️ Ajustes da gravação (pedido do Gabriel, 26/11). Guardados no navegador; dá para mudar
// no meio da gravação (o vídeo muda na hora).
//  - nevoaJogador: no vídeo a névoa fica fechada como os JOGADORES veem (o Mestre vê através).
//  - abertura: cartaz de abertura (~5 s) com Sessão Zero, nome da mesa e data.
//  - vinheta: cartaz de encerramento (~4 s) ao parar.
// ---------------------------------------------------------------------------------------------
//  - cinema: enquanto grava, some o que é de jogo no mapa (nomes, barras, quadrados de caminho e
//    de alcance, avisos) — pedido do Gabriel, 05/12.
//  - qualidade: leve · normal · alta (tamanho do arquivo).
//  - destino: pc · youtube · ambos; privacidade do vídeo no YouTube: unlisted · private · public.
const AJUSTES_PADRAO = { seguirMestre: true, nevoaJogador: true, abertura: true, vinheta: true, cinema: true, qualidade: 'normal', destino: 'pc', privacidade: 'unlisted' };
let ajustes = (() => {
  try { return { ...AJUSTES_PADRAO, ...JSON.parse(localStorage.getItem('ajustesGravacao') || '{}') }; } catch { return { ...AJUSTES_PADRAO }; }
})();
let nomeMesa = '';
const ouvintesAjustes = new Set();
export const ajustesGravacao = () => ajustes;
export function mudarAjustesGravacao(novo) {
  ajustes = { ...ajustes, ...novo };
  try { localStorage.setItem('ajustesGravacao', JSON.stringify(ajustes)); } catch { /* só não lembra */ }
  ouvintesAjustes.forEach((fn) => fn(ajustes));
}
export function onAjustesGravacao(fn) { ouvintesAjustes.add(fn); fn(ajustes); return () => ouvintesAjustes.delete(fn); }
/** A mesa avisa o nome dela (aparece na abertura e na vinheta). */
export function definirNomeMesa(nome) { nomeMesa = nome || ''; }
const ABERTURA_MS = 5000;
const VINHETA_MS = 4000;
export const estadoGravacao = () => estado;
export function onGravacao(fn) { ouvintes.add(fn); fn(estado); return () => ouvintes.delete(fn); }

const nomeArquivo = () => {
  const d = new Date();
  const dois = (n) => String(n).padStart(2, '0');
  return `Sessao-${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}_${dois(d.getHours())}h${dois(d.getMinutes())}.${extensao()}`;
};

const vaiProYoutube = () => ajustes.destino === 'youtube' || ajustes.destino === 'ambos';
const soYoutube = () => ajustes.destino === 'youtube';

async function escolherArquivo() {
  if (soYoutube()) return null; // não salva no PC
  if (!salvaDireto()) return null;
  return window.showSaveFilePicker({
    suggestedName: nomeArquivo(),
    types: extensao() === 'mp4'
      ? [{ description: 'Vídeo MP4', accept: { 'video/mp4': ['.mp4'] } }]
      : [{ description: 'Vídeo WebM', accept: { 'video/webm': ['.webm'] } }],
  });
}

const avisarSaida = (ev) => { ev.preventDefault(); ev.returnValue = ''; };

/** 🎬 Só a tela de gravação. `fonte` = { engineRef, gmId, gmNome, obterLayout }. */
export async function gravarTelaLive(fonte) {
  if (estado.estado !== 'parado') return;
  if (soYoutube() && !estadoYoutube().conectado) { mudar({ aviso: 'Conecte o YouTube em ⚙️ Configurações › Gravação antes de gravar.' }); return; }
  let desmontar = () => {};
  try {
    const arquivo = await escolherArquivo();
    const montagem = criarMontagem(fonte);
    desmontar = () => montagem.parar();
    const audio = criarMisturaLive();
    desmontar = () => { montagem.parar(); audio.parar(); };
    voiceCall.setGravando(true);
    await comecar({
      arquivo, modo: 'live',
      video: montagem.track, audio: audio.track,
      aoParar: () => { montagem.parar(); audio.parar(); voiceCall.setGravando(false); },
    });
    // Vinheta: ao parar, o cartaz de encerramento entra no vídeo antes de fechar o arquivo.
    if (atual) atual.antesDeParar = async () => {
      if (!ajustes.vinheta) return;
      montagem.comecarVinheta();
      await new Promise((r) => setTimeout(r, VINHETA_MS));
    };
  } catch (e) {
    desmontar(); // não começou: não deixa a montagem rodando à toa
    voiceCall.setGravando(false);
    if (e?.name !== 'AbortError') mudar({ estado: 'parado', aviso: `Não deu para gravar: ${e.message}` });
  }
}

/** 🖥️ Qualquer tela — passo 1: onde salvar. */
export async function qualquerTelaPasso1() {
  if (estado.estado !== 'parado') return;
  if (soYoutube() && !estadoYoutube().conectado) { mudar({ aviso: 'Conecte o YouTube em ⚙️ Configurações › Gravação antes de gravar.' }); return; }
  try {
    arquivoEscolhido = await escolherArquivo();
    mudar({ estado: 'escolhendo', modo: 'qualquer', aviso: salvaDireto() ? '' : 'Este navegador não deixa escolher a pasta: o vídeo será baixado no final.' });
  } catch (e) {
    if (e?.name !== 'AbortError') mudar({ aviso: `Não deu para escolher o arquivo: ${e.message}` });
  }
}

/** 🖥️ Qualquer tela — passo 2 (precisa ser outro clique: o navegador exige). */
export async function qualquerTelaPasso2() {
  try {
    const tela = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: { ideal: FPS, max: FPS } },
      audio: { suppressLocalAudioPlayback: false, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      selfBrowserSurface: 'include',
      systemAudio: 'include',
    });
    const video = tela.getVideoTracks()[0];
    video.contentHint = 'detail';
    // Som da tela escolhida + microfone do Mestre.
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = new AC();
    const mistura = ctx.createMediaStreamDestination();
    const somDaTela = tela.getAudioTracks().length > 0;
    if (somDaTela) ctx.createMediaStreamSource(new MediaStream(tela.getAudioTracks())).connect(mistura);
    const mic = voiceCall.localStream;
    if (mic?.getAudioTracks().length) ctx.createMediaStreamSource(new MediaStream(mic.getAudioTracks())).connect(mistura);
    const arquivo = arquivoEscolhido;
    arquivoEscolhido = null;
    await comecar({
      arquivo, modo: 'qualquer', video, audio: mistura.stream.getAudioTracks()[0],
      aviso: somDaTela ? '' : '⚠️ Sem o som da tela: só o seu microfone entra. Marque "Compartilhar áudio" ao escolher.',
      aoParar: () => { tela.getTracks().forEach((t) => t.stop()); ctx.close().catch(() => {}); },
    });
    // "Parar de compartilhar" do navegador também para e salva.
    video.addEventListener('ended', () => { pararGravacao(); });
  } catch (e) {
    mudar({ aviso: e?.name === 'NotAllowedError' ? 'Cancelado: nenhuma tela escolhida.' : `Não deu para gravar: ${e.message}` });
  }
}

export function cancelarEscolha() {
  arquivoEscolhido = null;
  mudar({ estado: 'parado', modo: null, aviso: '' });
}

export async function pararGravacao({ semVinheta = false } = {}) {
  if (!atual) return;
  mudar({ estado: 'salvando', aviso: 'Fechando o vídeo…' });
  try { if (!semVinheta) await atual.antesDeParar?.(); } catch { /* sem vinheta */ }
  await atual?.parar();
}

// ---------------------------------------------------------------------------------------------
// Gravador (MediaRecorder → arquivo aos pedaços, ou memória + download)
// ---------------------------------------------------------------------------------------------
async function comecar({ arquivo, modo, video, audio, aviso = '', aoParar }) {
  const final = new MediaStream([video, ...(audio ? [audio] : [])]);
  const mimeType = tipoVideo();
  const tipo = mimeType.split(';')[0] || 'video/webm';
  const bps = (QUALIDADES[ajustes.qualidade] || QUALIDADES.normal).bps;
  const rec = new window.MediaRecorder(final, {
    mimeType, videoBitsPerSecond: bps, audioBitsPerSecond: AUDIO_BPS,
    videoKeyFrameIntervalDuration: 2000, // o MP4 só sai do navegador nos quadros-chave: a cada 2 s, uma queda perde só isso
  });
  const querPc = !soYoutube();
  const d = new Date();
  const titulo = `${nomeMesa || 'Sessão'} — ${d.toLocaleDateString('pt-BR')} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;

  // 📺 YouTube: abre o envio antes de começar (se falhar e for "só YouTube", nem começa).
  let sessao = '';
  let mesaYt = null; // de quem é o canal
  if (vaiProYoutube()) {
    if (!estadoYoutube().conectado) {
      if (soYoutube()) throw new Error('Conecte o YouTube em ⚙️ Configurações › Gravação antes de gravar.');
      aviso = 'YouTube não conectado: gravando só no PC.';
    } else {
      try {
        mesaYt = mesaDoYoutube();
        sessao = await abrirEnvioYoutube({ titulo, descricao: 'Gravado no Sessão Zero.', privacidade: ajustes.privacidade || 'unlisted', tipo });
      } catch (e) {
        if (soYoutube()) throw e;
        aviso = `YouTube não abriu (${e.message}). Gravando só no PC.`;
      }
    }
  }

  // Onde o vídeo fica enquanto grava: cofre (disco). Navegador sem cofre: direto no arquivo, ou na memória.
  const nome = nomeArquivo();
  let avisoDisco = '';
  let cofre = null;
  if (cofreDisponivel()) {
    try {
      cofre = await criarCofre({
        tipo, ficha: { nome, titulo, querPc, youtube: sessao ? { sessao, enviado: 0, mesa: mesaYt } : null },
        aoAviso: (t) => { avisoDisco = t; if (estado.estado === 'gravando') mudar({ aviso: t }); },
      });
    } catch (e) { console.warn('Gravação sem cofre:', e); }
  }
  const memoria = !cofre && sessao ? fonteMemoria(tipo) : null;
  const escrita = !cofre && arquivo ? await arquivo.createWritable() : null;
  const pedacos = [];
  let fila = Promise.resolve();
  let erro = '';
  rec.ondataavailable = (ev) => {
    if (!ev.data?.size) return;
    if (cofre) { cofre.adicionar(ev.data); return; }
    memoria?.adicionar(ev.data);
    if (escrita) fila = fila.then(() => escrita.write(ev.data)).catch((e) => { erro = `Falha ao salvar no arquivo: ${e.message}`; avisoDisco = `⚠️ ${erro}`; mudar({ aviso: avisoDisco }); });
    else if (querPc) pedacos.push(ev.data);
  };
  const youtube = sessao ? enviarParaYoutube({
    sessao, mesa: mesaYt, fonte: cofre ? cofre.fonte : memoria,
    aoAvancar: (enviado) => { if (cofre) anotar(cofre.id, { youtube: { sessao, enviado, mesa: mesaYt } }); },
  }) : null;

  const relogioYt = youtube ? setInterval(() => {
    if (estado.estado === 'gravando') mudar({ aviso: avisoDisco || avisoYoutube(youtube) });
  }, 5000) : null;

  let terminou = false;
  const fim = new Promise((resolve) => {
    rec.onstop = async () => {
      try { aoParar?.(); } catch { /* já parado */ }
      clearInterval(relogioYt);
      let r;
      if (cofre) {
        await cofre.fechar();
        r = await concluir({ cofre, arquivo, nome, querPc, youtube });
      } else {
        memoria?.encerrar();
        if (escrita) {
          await fila;
          try { await escrita.close(); } catch (e) { erro = erro || `Falha ao fechar o arquivo: ${e.message}`; }
        } else if (pedacos.length) baixar(new Blob(pedacos, { type: tipo }), nome);
        let link = '';
        if (youtube) try { link = (await esperarEnvio(youtube))?.url || ''; } catch (e) { erro = `YouTube: ${e.message}`; }
        r = { ok: !erro, aviso: erro || (link ? `✅ No YouTube: ${link}` : '✅ Vídeo salvo.') };
      }
      terminou = true;
      atual = null;
      window.removeEventListener('beforeunload', avisarSaida);
      mudar({ estado: 'parado', modo: null, inicio: 0, aviso: r.aviso, podeAdiar: false });
      if (r.ok && !/youtu/.test(r.aviso)) setTimeout(() => { if (estado.estado === 'parado') mudar({ aviso: '' }); }, 8000);
      resolve();
    };
  });

  atual = {
    parar: async () => {
      if (terminou) return;
      if (rec.state !== 'inactive') rec.stop();
      await fim;
    },
  };
  window.addEventListener('beforeunload', avisarSaida);
  rec.start(1000); // um pedaço por segundo
  mudar({ estado: 'gravando', modo, inicio: Date.now(), aviso });
}

function avisoYoutube(yt) {
  const e = yt.erro();
  if (e) return `⚠️ YouTube: ${e.message} O vídeo continua sendo gravado no PC.`;
  if (estadoYoutube().precisaRenovar) return `🔑 O login do YouTube venceu: clique em "Renovar" (o vídeo continua gravando, ${yt.faltaMB()} MB esperando).`;
  if (yt.problema()) return `📺 YouTube esperando (${yt.problema()}): ${yt.faltaMB()} MB guardados no PC. Continua sozinho.`;
  return `📺 YouTube: ${yt.enviadoMB()} MB enviados${yt.faltaMB() > 60 ? ` (${yt.faltaMB()} MB esperando: internet lenta)` : ''}`;
}

function baixar(blob, nome) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10 * 60_000);
}

/** Espera o envio terminar mostrando quanto falta. A pessoa pode deixar para depois. */
let adiar = null;
export function deixarParaDepois() { adiar?.(); }
async function esperarEnvio(yt) {
  const mostrar = () => mudar({ podeAdiar: true, aviso: yt.problema() ? avisoYoutube(yt) : `📺 Enviando para o YouTube: faltam ${yt.faltaMB()} MB. Não feche a aba.` });
  adiar = () => yt.cancelar();
  mostrar();
  const relogio = setInterval(mostrar, 2000);
  try { return await yt.finalizar(); } finally { clearInterval(relogio); adiar = null; }
}

/** Vídeo fechado no cofre: salva no PC, termina o YouTube e só então apaga o cofre. */
async function concluir({ cofre, arquivo, nome, querPc, youtube, falta = '' }) {
  const partes = [];
  const falhas = [];
  let baixou = false;
  if (querPc) {
    try {
      if (arquivo) {
        await cofre.copiarPara(arquivo, (f) => mudar({ aviso: `💾 Salvando no PC… ${Math.round(f * 100)}%` }));
        partes.push('✅ Vídeo salvo no arquivo escolhido.');
      } else { baixar(await cofre.blob(), nome); baixou = true; partes.push('✅ Vídeo baixado.'); }
      anotar(cofre.id, { querPc: false });
    } catch (e) { falhas.push(`não deu para salvar no PC (${e.message})`); }
  }
  if (youtube) {
    try {
      const r = await esperarEnvio(youtube);
      if (r) {
        partes.push(r.url ? `✅ No YouTube: ${r.url} (ainda processa por alguns minutos)` : '✅ Enviado ao YouTube.');
        anotar(cofre.id, { youtube: null });
      } else falhas.push('falta terminar o YouTube');
    } catch (e) {
      falhas.push(`YouTube: ${e.message}`);
      anotar(cofre.id, { youtube: null, querPc: true }); // esse envio morreu: ainda dá para salvar no PC
    }
  }
  if (falta) falhas.push(falta);
  // Baixado pelo navegador: o download ainda lê do cofre por um tempo.
  if (!falhas.length) { if (baixou) setTimeout(() => { apagarDoCofre(cofre.id); cofre.soltar(); }, 10 * 60_000); else { await apagarDoCofre(cofre.id); await cofre.soltar(); } } else await cofre.soltar();
  avisarPendentes();
  return { ok: !falhas.length, aviso: [...partes, ...(falhas.length ? [`⚠️ ${falhas.join(' e ')}. O vídeo está guardado neste navegador: use o aviso "Gravação não terminada".`] : [])].join(' ') };
}

const ouvintesPendentes = new Set();
const avisarPendentes = () => ouvintesPendentes.forEach((fn) => fn());
export function onPendentes(fn) { ouvintesPendentes.add(fn); fn(); return () => ouvintesPendentes.delete(fn); }

/** Gravação que não terminou: `acao` = 'pc' (salvar no PC) ou 'youtube' (continuar o envio). */
export async function retomarGravacao(ficha, acao) {
  if (estado.estado !== 'parado') return;
  let arquivo = null;
  if (acao === 'pc' && salvaDireto()) {
    const mp4 = ficha.tipo === 'video/mp4';
    try {
      arquivo = await window.showSaveFilePicker({ suggestedName: ficha.nome, types: [{ description: 'Vídeo', accept: { [mp4 ? 'video/mp4' : 'video/webm']: [mp4 ? '.mp4' : '.webm'] } }] });
    } catch { return; }
  }
  mudar({ estado: 'salvando', aviso: 'Abrindo a gravação guardada…' });
  window.addEventListener('beforeunload', avisarSaida);
  let r = { ok: false, aviso: '' };
  try {
    const cofre = await reabrirCofre(ficha);
    const yt = ficha.youtube;
    if (acao === 'pc') {
      r = await concluir({ cofre, arquivo, nome: ficha.nome, querPc: true, youtube: null, falta: yt ? 'falta terminar o YouTube' : '' });
    } else {
      const youtube = enviarParaYoutube({ sessao: yt.sessao, mesa: yt.mesa, fonte: cofre.fonte, desde: yt.enviado || 0, aoAvancar: (enviado) => anotar(ficha.id, { youtube: { ...yt, enviado } }) });
      r = await concluir({ cofre, arquivo: null, nome: ficha.nome, querPc: false, youtube, falta: ficha.querPc ? 'falta salvar no PC' : '' });
    }
  } catch (e) { r = { ok: false, aviso: `Não deu para abrir a gravação: ${e.message}` }; }
  window.removeEventListener('beforeunload', avisarSaida);
  mudar({ estado: 'parado', aviso: r.aviso, podeAdiar: false });
}

export async function descartarGravacao(ficha) { await apagarDoCofre(ficha.id); avisarPendentes(); }

// ---------------------------------------------------------------------------------------------
// 🎬 Montagem do vídeo da tela de gravação (canvas 1920×1080)
// ---------------------------------------------------------------------------------------------

/** Relógio que não fica lento quando o Mestre troca de aba (os relógios normais ficam). */
function criarRelogio(ms, fn) {
  try {
    const url = URL.createObjectURL(new Blob(['let t;onmessage=(e)=>{clearInterval(t);if(e.data)t=setInterval(()=>postMessage(0),e.data)}'], { type: 'text/javascript' }));
    const w = new Worker(url);
    w.onmessage = fn;
    w.postMessage(ms);
    return () => { w.postMessage(0); w.terminate(); URL.revokeObjectURL(url); };
  } catch {
    const t = setInterval(fn, ms);
    return () => clearInterval(t);
  }
}

function criarMontagem({ engineRef, gmId, gmNome = 'Mestre', obterLayout }) {
  const tela = document.createElement('canvas');
  tela.width = W;
  tela.height = H;
  const c = tela.getContext('2d');

  // Vídeos (câmeras e mapa) tocando escondidos para poder desenhar.
  const caixaVideos = document.createElement('div');
  caixaVideos.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none;overflow:hidden';
  document.body.appendChild(caixaVideos);
  const videos = new Map(); // stream.id -> <video>
  const videoDe = (stream) => {
    if (!stream) return null;
    let v = videos.get(stream.id);
    if (!v) {
      v = document.createElement('video');
      v.muted = true; v.playsInline = true; v.autoplay = true;
      v.srcObject = stream;
      caixaVideos.appendChild(v);
      v.play().catch(() => {});
      videos.set(stream.id, v);
    }
    return v.readyState >= 2 && v.videoWidth ? v : null;
  };

  // Mapa: o mesmo canvas da mesa, como vídeo (funciona com o Mestre em qualquer tela).
  let mapaStream = null;
  const mapa = () => {
    const canvasMapa = engineRef.current?.app?.canvas;
    if (!canvasMapa) return null;
    if (!mapaStream || mapaStream.canvas !== canvasMapa) {
      mapaStream = { canvas: canvasMapa, stream: canvasMapa.captureStream(FPS) };
    }
    return videoDe(mapaStream.stream);
  };

  // Retratos e machucados (imagens guardadas).
  const imagens = new Map();
  const imagem = (url) => {
    let r = imagens.get(url);
    if (!r) {
      const img = new Image();
      img.crossOrigin = 'anonymous'; // imagem sem permissão não é desenhada (não estraga o vídeo)
      r = { img, ok: false };
      img.onload = () => { r.ok = true; };
      img.src = url;
      imagens.set(url, r);
    }
    return r.ok ? r.img : null;
  };
  const svg = (texto) => imagem(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(texto)}`);

  const caixa = (r) => ({ x: (r.x / 100) * W, y: (r.y / 100) * H, w: (r.w / 100) * W, h: (r.h / 100) * H });
  const arredondado = (x, y, w, h, raio) => { c.beginPath(); c.roundRect(x, y, w, h, raio); };
  const cobrir = (fonte, x, y, w, h) => { // igual ao object-cover
    const fw = fonte.videoWidth || fonte.naturalWidth || fonte.width;
    const fh = fonte.videoHeight || fonte.naturalHeight || fonte.height;
    if (!fw || !fh) return;
    const esc = Math.max(w / fw, h / fh);
    const sw = w / esc; const sh = h / esc;
    c.drawImage(fonte, (fw - sw) / 2, (fh - sh) / 2, sw, sh, x, y, w, h);
  };
  const texto = (t, x, y, tamanho, cor = '#fafafa', fonte = '"Shippori Mincho B1", serif', peso = 800) => {
    c.font = `${peso} ${tamanho}px ${fonte}`;
    c.fillStyle = cor;
    c.shadowColor = 'rgba(0,0,0,0.9)'; c.shadowBlur = 6; c.shadowOffsetY = 2;
    c.fillText(t, x, y);
    c.shadowColor = 'transparent'; c.shadowBlur = 0; c.shadowOffsetY = 0;
  };
  // Névoa como os jogadores veem: desenha a névoa da mesa, fechada, por cima do mapa do vídeo.
  // (A tela do Mestre continua vendo através; só o vídeo muda.)
  const nevoaComoJogador = (vmapa, b) => {
    const eng = engineRef.current;
    const fog = eng?.fog;
    if (!fog?.active || !fog.canvas || !eng.viewport || !eng.app?.screen?.width) return;
    const fw = vmapa.videoWidth; const fh = vmapa.videoHeight;
    const esc = Math.max(b.w / fw, b.h / fh);
    const sx = (fw - b.w / esc) / 2; const sy = (fh - b.h / esc) / 2;
    const res = fw / eng.app.screen.width; // pixels do canvas por pixel da tela
    const s = eng.viewport.scale.x;
    const mundoW = fog.cols * fog.g; const mundoH = fog.rows * fog.g;
    const x0 = b.x + ((eng.viewport.x) * res - sx) * esc;
    const y0 = b.y + ((eng.viewport.y) * res - sy) * esc;
    c.save();
    c.beginPath(); c.rect(b.x, b.y, b.w, b.h); c.clip();
    c.imageSmoothingEnabled = true;
    c.drawImage(fog.canvas, x0, y0, mundoW * s * res * esc, mundoH * s * res * esc);
    c.restore();
  };

  // Cartaz de abertura / vinheta de encerramento (pergaminho escuro com a marca Sessão Zero).
  const cartaz = (tipo, alpha, t) => {
    if (alpha <= 0) return;
    c.save();
    c.globalAlpha = Math.max(0, Math.min(1, alpha));
    const g = c.createRadialGradient(W / 2, H / 2, 100, W / 2, H / 2, W * 0.7);
    g.addColorStop(0, '#221d18'); g.addColorStop(1, '#0d0b09');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    // Traço de pincel vermelho que corre (0,6 s).
    const traco = Math.min(1, t / 600);
    c.fillStyle = '#b3261e';
    c.fillRect(W / 2 - 360, H / 2 + 70, 720 * traco, 10);
    c.textAlign = 'center';
    c.font = '400 120px "Permanent Marker", cursive';
    c.fillStyle = '#efe3c8';
    c.fillText('Sessão Zero', W / 2, H / 2 + 30);
    // Selo 忍者
    c.save();
    c.translate(W / 2 + 430, H / 2 - 40); c.rotate(-0.07);
    c.strokeStyle = '#b3261e'; c.lineWidth = 6; c.strokeRect(-38, -70, 76, 140);
    c.fillStyle = '#b3261e'; c.font = '800 54px "Shippori Mincho B1", serif';
    c.fillText('忍', 0, -12); c.fillText('者', 0, 52);
    c.restore();
    const d = new Date();
    const data = d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
    c.font = '800 46px "Shippori Mincho B1", serif'; c.fillStyle = '#c9a77f';
    c.fillText(tipo === 'abertura' ? (nomeMesa || 'Sessão de RPG') : 'Fim da sessão', W / 2, H / 2 + 160);
    c.font = '500 30px "Atkinson Hyperlegible", system-ui, sans-serif'; c.fillStyle = '#a89a80';
    c.fillText(tipo === 'abertura' ? data : (nomeMesa ? `${nomeMesa} · ${data}` : data), W / 2, H / 2 + 215);
    c.textAlign = 'left';
    c.restore();
  };

  const quadro = (b, borda) => {
    arredondado(b.x, b.y, b.w, b.h, 10);
    c.fillStyle = '#18181b'; c.fill();
    c.save(); c.clip();
    return () => { c.restore(); arredondado(b.x, b.y, b.w, b.h, 10); c.lineWidth = 4; c.strokeStyle = borda; c.stroke(); };
  };

  const retrato = (p, x, y, d) => {
    const etapa = etapaMachucado(p.vida, p.vidaMax);
    const v = VISUAL_ETAPA[etapa];
    const cinza = etapa === 4 ? 'grayscale(1) contrast(1.1) ' : '';
    c.save();
    c.beginPath(); c.arc(x + d / 2, y + d / 2, d / 2, 0, Math.PI * 2); c.clip();
    c.fillStyle = '#27272a'; c.fillRect(x, y, d, d);
    const img = imagem(p.retrato);
    c.filter = `${cinza}${v.filtro === 'none' ? '' : v.filtro}`.trim() || 'none';
    if (img) cobrir(img, x, y, d, d);
    c.filter = 'none';
    if (v.vermelho) {
      const g = c.createRadialGradient(x + d / 2, y + d / 2, d * 0.2, x + d / 2, y + d / 2, d / 2);
      g.addColorStop(0, 'rgba(127,29,29,0)'); g.addColorStop(1, `rgba(127,29,29,${v.vermelho})`);
      c.fillStyle = g; c.fillRect(x, y, d, d);
    }
    if (etapa > 0) {
      const m = svg(svgMachucados(etapa, p.id));
      c.filter = cinza.trim() || 'none';
      if (m) c.drawImage(m, x, y, d, d);
      c.filter = 'none';
    }
    c.restore();
    c.beginPath(); c.arc(x + d / 2, y + d / 2, d / 2 - 1.5, 0, Math.PI * 2);
    c.lineWidth = 3; c.strokeStyle = v.aro; c.stroke();
    if (etapa >= 2) { const r = svg(svgRachaduras(etapa)); if (r) c.drawImage(r, x, y, d, d); }
  };

  const barra = (x, y, w, valor, max, cor, rotulo) => {
    const pct = Math.max(0, Math.min(1, valor / max));
    c.font = '700 15px system-ui, sans-serif'; c.fillStyle = '#e4e4e7';
    c.fillText(rotulo, x, y + 11);
    const bx = x + 24; const bw = w - 24 - 80;
    arredondado(bx, y, bw, 12, 6); c.fillStyle = '#27272a'; c.fill();
    if (pct > 0) { arredondado(bx, y, Math.max(12, bw * pct), 12, 6); c.fillStyle = cor; c.fill(); }
    c.fillStyle = '#e4e4e7'; c.textAlign = 'right'; c.fillText(`${valor}/${max}`, x + w, y + 11); c.textAlign = 'left';
  };

  const desenhar = () => {
    const estadoVoz = voiceCall.getState();
    const falando = Object.fromEntries((estadoVoz.participants || []).map((p) => [p.id, p]));
    const camDe = (pessoa) => {
      if (!pessoa) return null;
      if (pessoa === voiceCall.playerId) return estadoVoz.cameraOn ? estadoVoz.camStream : null;
      return falando[pessoa]?.camera ? (estadoVoz.videos || []).find((v) => v.id === pessoa)?.stream || null : null;
    };

    c.fillStyle = '#09090b'; c.fillRect(0, 0, W, H);
    // Arrumação do Mestre (muda no meio da gravação se ele mexer).
    const L = obterLayout?.() || LAYOUT_LIVE_PADRAO;

    // Câmera do Mestre
    const bm = caixa(L.mestre);
    let fecha = quadro(bm, falando[gmId]?.speaking ? '#34d399' : '#27272a');
    const vm = videoDe(camDe(gmId));
    if (vm) cobrir(vm, bm.x, bm.y, bm.w, bm.h);
    else { c.textAlign = 'center'; texto('Câmera do Mestre desligada', bm.x + bm.w / 2, bm.y + bm.h / 2, 22, '#71717a', 'system-ui, sans-serif', 500); c.textAlign = 'left'; }
    texto(gmNome, bm.x + 16, bm.y + bm.h - 16, 40);
    fecha();

    // Mesa
    const bmapa = caixa(L.mapa);
    fecha = quadro(bmapa, '#27272a');
    const vmapa = mapa();
    if (vmapa) {
      cobrir(vmapa, bmapa.x, bmapa.y, bmapa.w, bmapa.h);
      if (ajustes.nevoaJogador) nevoaComoJogador(vmapa, bmapa);
    }
    fecha();

    // Personagens
    const bp = caixa(L.personagens);
    const lista = personagensDaLive(engineRef.current, gmId);
    const cols = colunasLive(lista.length, L.personagens);
    const linhas = Math.max(1, Math.ceil(lista.length / cols));
    const gap = 8;
    const ch = (bp.h - gap * (linhas - 1)) / linhas;
    const sobra = lista.length % cols; // última fileira incompleta: cartões esticam (sem buraco)
    lista.forEach((p, i) => {
      const naSobra = sobra && i >= lista.length - sobra;
      const porLinha = naSobra ? sobra : cols;
      const cw = (bp.w - gap * (porLinha - 1)) / porLinha;
      const col = naSobra ? i - (lista.length - sobra) : i % cols;
      const x = bp.x + col * (cw + gap);
      const y = bp.y + Math.floor(i / cols) * (ch + gap);
      const b = { x, y, w: cw, h: ch };
      const f = quadro(b, !p.doMestre && falando[p.dono]?.speaking ? '#34d399' : '#27272a');
      const v = p.doMestre ? null : videoDe(camDe(p.dono));
      const fig = !v && p.figura ? imagem(p.figura) : null;
      if (v) cobrir(v, x, y, cw, ch);
      else if (fig && fig.naturalHeight) {
        // Sem câmera: a figura inteira do personagem, cabendo no cartão (acima da faixa do nome).
        const ah = ch - 100; const esc = Math.min(ah / fig.naturalHeight, (cw - 20) / fig.naturalWidth);
        const fw = fig.naturalWidth * esc; const fhh = fig.naturalHeight * esc;
        c.drawImage(fig, x + (cw - fw) / 2, y + 8 + (ah - fhh) / 2, fw, fhh);
      } else {
        const img = imagem(p.retrato);
        if (img) { c.globalAlpha = 0.25; c.filter = 'blur(6px)'; cobrir(img, x, y, cw, ch); c.filter = 'none'; c.globalAlpha = 1; }
      }
      // Faixa escura embaixo + retrato + nome + barras
      const fh = 150;
      const g = c.createLinearGradient(0, y + ch - fh, 0, y + ch);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, 'rgba(0,0,0,0.5)'); g.addColorStop(1, 'rgba(0,0,0,0.9)');
      c.fillStyle = g; c.fillRect(x, y + ch - fh, cw, fh);
      const d = 80;
      retrato(p, x + 10, y + ch - d - 10, d);
      const tx = x + 10 + d + 10; const tw = cw - (tx - x) - 12;
      c.save(); c.beginPath(); c.rect(tx, y, tw, ch); c.clip();
      texto(p.nome, tx, y + ch - 52, 30);
      c.restore();
      barra(tx, y + ch - 42, tw, p.vida, p.vidaMax, '#dc2626', '❤');
      barra(tx, y + ch - 22, tw, p.chakra, p.chakraMax, '#0ea5e9', '🔷');
      f();
    });
    if (!lista.length) { c.textAlign = 'center'; texto('Nenhum personagem de jogador nesta mesa.', bp.x + bp.w / 2, bp.y + bp.h / 2, 22, '#71717a', 'system-ui, sans-serif', 500); c.textAlign = 'left'; }

    // Abertura (começo do vídeo) e vinheta (ao parar): cartaz por cima de tudo.
    const agora = performance.now();
    if (ajustes.abertura && agora - inicio < ABERTURA_MS) {
      const t = agora - inicio;
      cartaz('abertura', t < ABERTURA_MS - 800 ? 1 : (ABERTURA_MS - t) / 800, t);
    }
    if (vinhetaDesde) cartaz('vinheta', Math.min(1, (agora - vinhetaDesde) / 600), agora - vinhetaDesde);

    // Vídeos de quem saiu da chamada: para de tocar.
    const vivos = new Set([mapaStream?.stream?.id, estadoVoz.camStream?.id, ...(estadoVoz.videos || []).map((v) => v.stream?.id)]);
    videos.forEach((v, id) => { if (!vivos.has(id)) { v.srcObject = null; v.remove(); videos.delete(id); } });
  };

  document.fonts?.load?.('800 40px "Shippori Mincho B1"').catch(() => {});
  document.fonts?.load?.('400 40px "Permanent Marker"').catch(() => {});
  const inicio = performance.now();
  let vinhetaDesde = 0;
  desenhar();
  const track = tela.captureStream(FPS).getVideoTracks()[0];
  const pararRelogio = criarRelogio(1000 / FPS, () => { try { desenhar(); } catch (e) { console.warn('Gravação: erro ao desenhar', e); } });

  return {
    track,
    comecarVinheta: () => { vinhetaDesde = performance.now(); },
    parar: () => {
      pararRelogio();
      track.stop();
      mapaStream?.stream.getTracks().forEach((t) => t.stop());
      videos.forEach((v) => { v.srcObject = null; });
      caixaVideos.remove();
    },
  };
}

// ---------------------------------------------------------------------------------------------
// 🎬 Som da tela de gravação: vozes de todos + microfone do Mestre + música + efeitos
// ---------------------------------------------------------------------------------------------
function criarMisturaLive() {
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = new AC();
  const mistura = ctx.createMediaStreamDestination();
  const ligados = new Map(); // id -> nó (para não ligar duas vezes)

  const ligar = (id, stream, ganho = 1) => {
    if (!stream || ligados.has(id) || !stream.getAudioTracks().length) return;
    try {
      const fonte = ctx.createMediaStreamSource(stream);
      const g = ctx.createGain();
      g.gain.value = ganho;
      fonte.connect(g).connect(mistura);
      ligados.set(id, { fonte, g, stream });
    } catch (e) { console.warn('Gravação: som não ligado', e); }
  };
  const desligar = (id) => {
    const n = ligados.get(id);
    if (!n) return;
    try { n.fonte.disconnect(); n.g.disconnect(); } catch { /* já desligado */ }
    ligados.delete(id);
  };

  let musicaEl = null;
  const conferir = () => {
    // Microfone do Mestre (já com o efeito de voz).
    const mic = voiceCall.localStream;
    if (mic && !ligados.has(`mic:${mic.id}`)) {
      [...ligados.keys()].filter((k) => k.startsWith('mic:')).forEach(desligar);
      ligar(`mic:${mic.id}`, mic);
    }
    // Vozes dos outros (quem entra no meio também entra no vídeo).
    const vozes = new Set();
    voiceCall.peers.forEach((peer, id) => {
      const s = peer.audioEl?.srcObject;
      if (!s) return;
      const chave = `voz:${id}:${s.id}`;
      vozes.add(chave);
      ligar(chave, s);
    });
    [...ligados.keys()].filter((k) => k.startsWith('voz:') && !vozes.has(k)).forEach(desligar);
    // Música da mesa (troca de faixa = elemento novo).
    const el = elementoMusica();
    if (el !== musicaEl) {
      [...ligados.keys()].filter((k) => k.startsWith('musica')).forEach(desligar);
      musicaEl = el;
    }
    if (el && !ligados.has('musica') && typeof el.captureStream === 'function') {
      try { ligar('musica', el.captureStream(), 0.5); } catch { /* música de outro site sem permissão */ }
    }
    // Efeitos de combate.
    if (!ligados.has('sfx')) ligar('sfx', streamSfxGravacao());
  };
  conferir();
  const pararRelogio = criarRelogio(1000, conferir);

  return {
    track: mistura.stream.getAudioTracks()[0],
    parar: () => { pararRelogio(); ligados.forEach((_, id) => desligar(id)); ctx.close().catch(() => {}); },
  };
}
