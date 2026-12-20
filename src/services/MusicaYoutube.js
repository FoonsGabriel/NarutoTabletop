// Música da mesa vinda de um vídeo do YouTube.
//
// Toca num player do YouTube escondido (só o som importa). Cada aparelho calcula
// sozinho em que ponto o vídeo está, igual à música em arquivo (startedAt).
//
// Limite: o som de dentro do player do YouTube não pode ser capturado pelo site,
// então ele NÃO entra na gravação da sessão.

const API_URL = 'https://www.youtube.com/iframe_api';

let apiPromise = null;
let player = null;          // YT.Player
let pronto = false;         // player criado e pronto para receber comandos
let atual = null;           // { videoId, startedAt, loop }
let volume = 0.4;           // 0..1
let bloqueado = false;      // navegador segurou o som (falta um toque na tela)
let erro = '';
let avisarFora = () => {};
let conferirTimer = null;

/** Lê o código do vídeo de qualquer link do YouTube (ou do próprio código). */
export function idDoYoutube(texto) {
  const t = String(texto || '').trim();
  if (/^[\w-]{11}$/.test(t)) return t;
  try {
    const u = new URL(t.startsWith('http') ? t : `https://${t}`);
    const host = u.hostname.replace(/^www\.|^m\.|^music\./, '');
    if (host === 'youtu.be') return u.pathname.slice(1, 12) || null;
    if (host !== 'youtube.com' && host !== 'youtube-nocookie.com') return null;
    if (u.searchParams.get('v')) return u.searchParams.get('v').slice(0, 11);
    const m = u.pathname.match(/^\/(?:embed|shorts|live|v)\/([\w-]{11})/);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

/** Busca o nome do vídeo (se não der, devolve null e o Mestre digita). */
export async function nomeDoVideo(videoId) {
  try {
    const r = await fetch(`https://noembed.com/embed?url=https://www.youtube.com/watch?v=${videoId}`);
    const j = await r.json();
    return j?.title || null;
  } catch {
    return null;
  }
}

function carregarApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (apiPromise) return apiPromise;
  apiPromise = new Promise((resolve, reject) => {
    const antes = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      antes?.();
      resolve(window.YT);
    };
    const s = document.createElement('script');
    s.src = API_URL;
    s.async = true;
    s.onerror = () => { apiPromise = null; reject(new Error('Não deu para carregar o YouTube.')); };
    document.head.appendChild(s);
  });
  return apiPromise;
}

/** Caixinha escondida onde o player mora (fora da tela, sem bloquear cliques). */
function caixa() {
  let el = document.getElementById('vtt-musica-youtube');
  if (!el) {
    el = document.createElement('div');
    el.id = 'vtt-musica-youtube';
    el.style.cssText = 'position:fixed;left:-400px;bottom:0;width:200px;height:200px;opacity:0;pointer-events:none;z-index:-1;';
    const alvo = document.createElement('div');
    el.appendChild(alvo);
    document.body.appendChild(el);
  }
  return el.firstChild;
}

/** Em que segundo o vídeo deveria estar agora. */
function pontoCerto() {
  if (!atual) return 0;
  const passou = Math.max(0, (Date.now() - Number(atual.startedAt || Date.now())) / 1000);
  const dur = duracaoYoutube();
  if (dur > 0 && atual.loop !== false) return passou % dur;
  return passou;
}

function aplicarVolume() {
  if (!pronto) return;
  try {
    player.setVolume(Math.round(volume * 100));
    if (volume <= 0) player.mute(); else player.unMute();
  } catch { /* player sumiu */ }
}

/** Confere se está tocando no ponto certo (corrige quem atrasou ou ficou bloqueado). */
function conferir() {
  if (!pronto || !atual) return;
  let estado;
  try { estado = player.getPlayerState(); } catch { return; }
  const YT = window.YT;
  if (estado === YT.PlayerState.PLAYING) {
    if (bloqueado) { bloqueado = false; avisarFora(); }
    const dur = duracaoYoutube();
    if (dur > 0 && atual.loop === false && pontoCerto() >= dur) return;
    if (Math.abs(tempoYoutube() - pontoCerto()) > 2.5) player.seekTo(pontoCerto(), true);
  } else if (estado !== YT.PlayerState.BUFFERING) {
    const dur = duracaoYoutube();
    if (dur > 0 && atual.loop === false && pontoCerto() >= dur) return; // já acabou
    // Não começou: o navegador quer um toque na tela antes de tocar som.
    if (!bloqueado) { bloqueado = true; avisarFora(); }
  }
}

/** Toca (ou troca) o vídeo. avisar() é chamado quando algo muda (bloqueio, erro). */
export async function tocarYoutube(musica, avisar) {
  avisarFora = avisar || (() => {});
  const trocou = !atual || atual.videoId !== musica.youtube;
  atual = { videoId: musica.youtube, startedAt: musica.startedAt, loop: musica.loop };
  erro = '';
  try {
    const YT = await carregarApi();
    if (!atual) return; // parou enquanto carregava
    if (!player) {
      await new Promise((resolve) => {
        player = new YT.Player(caixa(), {
          width: 200,
          height: 200,
          videoId: atual.videoId,
          playerVars: { autoplay: 1, controls: 0, disablekb: 1, playsinline: 1, rel: 0, start: Math.floor(pontoCerto()) },
          events: {
            onReady: () => { pronto = true; aplicarVolume(); resolve(); },
            onStateChange: (e) => {
              if (e.data === YT.PlayerState.ENDED && atual?.loop !== false) {
                player.seekTo(0, true);
                player.playVideo();
              }
              avisarFora();
            },
            onError: (e) => {
              erro = [101, 150].includes(e.data)
                ? 'O dono desse vídeo não deixa ele tocar fora do YouTube. Escolha outro.'
                : 'Esse vídeo não abriu (link errado ou vídeo removido).';
              avisarFora();
            },
          },
        });
      });
    } else if (trocou) {
      player.loadVideoById({ videoId: atual.videoId, startSeconds: pontoCerto() });
    }
    aplicarVolume();
    if (!trocou && Math.abs(tempoYoutube() - pontoCerto()) > 2.5) player.seekTo(pontoCerto(), true);
    player.playVideo();
    clearInterval(conferirTimer);
    conferirTimer = setInterval(conferir, 1500);
  } catch (e) {
    erro = e.message || 'Não deu para tocar o YouTube.';
  }
  avisarFora();
}

export function pararYoutube() {
  atual = null;
  bloqueado = false;
  erro = '';
  clearInterval(conferirTimer);
  if (pronto) { try { player.stopVideo(); } catch { /* já parado */ } }
}

export function pularYoutube(segundos) {
  if (pronto) { try { player.seekTo(segundos, true); } catch { /* sem player */ } }
}

export function mudarStartedAtYoutube(startedAt) {
  if (atual) atual.startedAt = startedAt;
}

/** Toque do jogador na tela: tenta tocar de novo. */
export function liberarYoutube() {
  if (pronto && atual) { try { player.playVideo(); } catch { /* sem player */ } }
}

export function volumeYoutube(valor) {
  volume = Math.min(1, Math.max(0, Number(valor) || 0));
  aplicarVolume();
}

export const tempoYoutube = () => { try { return pronto ? player.getCurrentTime() || 0 : 0; } catch { return 0; } };
export const duracaoYoutube = () => { try { return pronto ? player.getDuration() || 0 : 0; } catch { return 0; } };
export const youtubeBloqueado = () => bloqueado;
export const erroYoutube = () => erro;
