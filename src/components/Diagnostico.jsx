import { useEffect, useState } from 'react';
import { getEngine } from '../canvas/Spawn';
import { voiceCall } from '../services/VoiceCall';

/**
 * 🩺 Diagnóstico de desempenho (escondido). Liga com ?diag=1 no endereço da mesa (fica ligado
 * até abrir com ?diag=0). Mostra, ao vivo, o que pesa: quadros por segundo do mapa, travadas do
 * navegador, quantas vezes a voz manda redesenhar, conexões e câmeras. Serve para tirar print
 * durante a chamada e descobrir a causa de verdade, sem chute.
 */
export function diagnosticoLigado() {
  try {
    const q = new URLSearchParams(window.location.search).get('diag');
    if (q === '1') localStorage.setItem('vtt_diag', '1');
    if (q === '0') localStorage.removeItem('vtt_diag');
    return localStorage.getItem('vtt_diag') === '1';
  } catch { return false; }
}

export default function Diagnostico() {
  const [d, setD] = useState(null);

  useEffect(() => {
    // Travadas: tarefas do navegador que seguraram a tela por mais de 50 ms.
    let travadas = 0; let travadoMs = 0;
    let obs = null;
    // Chrome tem o medidor "longtask"; Firefox e Safari não: lá medimos o tempo entre quadros.
    const temLongtask = (() => { try { return PerformanceObserver.supportedEntryTypes?.includes('longtask'); } catch { return false; } })();
    if (temLongtask) {
      obs = new PerformanceObserver((lista) => lista.getEntries().forEach((e) => { travadas += 1; travadoMs += e.duration; }));
      obs.observe({ type: 'longtask', buffered: false });
    }
    let ultimoQuadro = performance.now(); let piorQuadro = 0;
    // Quantas vezes a voz pede para redesenhar os painéis.
    let avisosVoz = 0;
    const sairVoz = voiceCall.onStateChange(() => { avisosVoz += 1; });
    // Quadros reais da página (independente do mapa).
    let quadros = 0; let raf = 0;
    const contar = (agora) => {
      quadros += 1;
      const gap = agora - ultimoQuadro; ultimoQuadro = agora;
      if (gap > piorQuadro) piorQuadro = gap;
      if (!temLongtask && gap > 50) { travadas += 1; travadoMs += gap; }
      raf = requestAnimationFrame(contar);
    };
    raf = requestAnimationFrame(contar);

    const timer = setInterval(async () => {
      const engine = getEngine();
      const conexoes = [];
      let decodificando = 0; let codificando = 0;
      for (const [id, peer] of voiceCall.peers) {
        const nome = voiceCall.participants.get(id)?.name || id.slice(0, 4);
        let envio = ''; let recebe = '';
        try {
          const stats = await peer.pc.getStats();
          stats.forEach((s) => {
            if (s.type === 'outbound-rtp' && s.kind === 'video' && s.frameWidth) { envio = `${s.frameWidth}x${s.frameHeight}@${Math.round(s.framesPerSecond || 0)}`; codificando += 1; }
            if (s.type === 'inbound-rtp' && s.kind === 'video' && s.frameWidth) { recebe = `${s.frameWidth}x${s.frameHeight}@${Math.round(s.framesPerSecond || 0)}`; decodificando += 1; }
          });
        } catch { /* conexão fechando */ }
        conexoes.push({ nome, estado: peer.pc.connectionState, envio, recebe, detector: Boolean(peer.vad) });
      }
      setD({
        navegador: /firefox/i.test(navigator.userAgent) ? 'Firefox' : /edg\//i.test(navigator.userAgent) ? 'Edge' : /chrome/i.test(navigator.userAgent) ? 'Chrome' : /safari/i.test(navigator.userAgent) ? 'Safari' : '?',
        piorQuadro: Math.round(piorQuadro),
        fpsPagina: quadros, fpsMapa: Math.round(engine?.fps?.value || 0), mapaPausado: Boolean(engine?.pausas?.size),
        travadas, travadoMs: Math.round(travadoMs), avisosVoz,
        naChamada: voiceCall.isConnected, pessoas: voiceCall.participants.size, conexoes, codificando, decodificando,
        cameraOn: voiceCall.cameraOn, nivelCaptura: voiceCall.nivelAtual ?? '-',
        memoriaMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null,
        tokens: engine ? Object.keys(engine.tokens || {}).length : 0,
      });
      quadros = 0; travadas = 0; travadoMs = 0; avisosVoz = 0; piorQuadro = 0;
    }, 1000);
    return () => { clearInterval(timer); cancelAnimationFrame(raf); obs?.disconnect(); sairVoz?.(); };
  }, []);

  if (!d) return null;
  const ruim = (v, limite) => (v > limite ? 'text-red-300 font-black' : 'text-emerald-300');
  return (
    <div className="pointer-events-none fixed bottom-2 left-2 z-[10000] w-72 rounded-lg border border-zinc-600 bg-black/90 p-2 font-mono text-[10px] leading-snug text-zinc-200 shadow-xl">
      <p className="mb-1 font-black text-amber-300">🩺 Diagnóstico (por segundo) — tire print · {d.navegador}</p>
      <p>Página: <b className={ruim(60 - d.fpsPagina, 25)}>{d.fpsPagina} quadros</b> · Mapa: <b className={ruim(60 - d.fpsMapa, 25)}>{d.fpsMapa} fps</b>{d.mapaPausado ? ' (pausado)' : ''}</p>
      <p>Travadas: <b className={ruim(d.travadas, 2)}>{d.travadas}</b> ({d.travadoMs} ms) · Pior quadro: <b className={ruim(d.piorQuadro, 50)}>{d.piorQuadro} ms</b></p>
      <p>Voz redesenhou: <b className={ruim(d.avisosVoz, 10)}>{d.avisosVoz}×</b></p>
      <p>Chamada: {d.naChamada ? `sim, ${d.pessoas} pessoas` : 'não'} · Minha câmera: {d.cameraOn ? `ligada (nível ${d.nivelCaptura})` : 'desligada'}</p>
      <p>Vídeos: enviando {d.codificando} · recebendo {d.decodificando} · Tokens: {d.tokens}{d.memoriaMB != null ? ` · Memória: ${d.memoriaMB} MB` : ''}</p>
      {d.conexoes.map((c) => (
        <p key={c.nome} className="truncate text-zinc-400">↔ {c.nome}: <span className={c.estado === 'connected' ? 'text-emerald-300' : 'text-red-300'}>{c.estado}</span>{c.envio ? ` · mando ${c.envio}` : ''}{c.recebe ? ` · recebo ${c.recebe}` : ''}</p>
      ))}
    </div>
  );
}
