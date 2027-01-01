import { useEffect, useRef, useState } from 'react';
import { lerAparelhos, salvarAparelhos, voiceCall } from '../services/VoiceCall';
import { Linha, Lista, Volume } from './ConfigPecas';

/**
 * Abas 🎙️ Voz e 📷 Vídeo das ⚙️ Configurações: escolher os aparelhos e testar.
 * tipo = 'voz' (microfone e fone) ou 'video' (câmera): cada aba só liga o aparelho dela.
 * A escolha vale na hora e fica só neste aparelho. Nenhum teste continua depois de fechar.
 */
export default function AparelhosPanel({ tipo }) {
  const voz = tipo === 'voz';
  const [lista, setLista] = useState({ mic: [], fone: [], camera: [] });
  const [escolha, setEscolha] = useState(() => ({ mic: '', fone: '', camera: '', ...lerAparelhos() }));
  const [ganhoMic, setGanhoMic] = useState(() => Number(lerAparelhos().ganhoMic) || 1);
  const [nivel, setNivel] = useState(0);
  const [erro, setErro] = useState('');
  const videoRef = useRef(null);
  const testes = useRef({ mic: null, cam: null, ctx: null, raf: 0 });
  const podeEscolherFone = typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype;

  // Pede permissão uma vez (sem ela o navegador não mostra o nome dos aparelhos) e lista.
  useEffect(() => {
    let ativo = true;
    (async () => {
      try {
        const md = navigator.mediaDevices;
        if (!md?.enumerateDevices) throw new Error('Este navegador não deixa escolher aparelhos (precisa de HTTPS).');
        let s = null;
        try { s = await md.getUserMedia(voz ? { audio: true } : { video: true }); } catch {
          if (ativo) setErro(voz ? 'Sem acesso ao microfone. Libere no cadeado ao lado do endereço do site.' : 'Sem acesso à câmera. Libere no cadeado ao lado do endereço do site.');
        }
        s?.getTracks().forEach((t) => t.stop());
        const todos = await md.enumerateDevices();
        if (!ativo) return;
        const deTipo = (kind, nome) => todos.filter((d) => d.kind === kind && d.deviceId).map((d, i) => [d.deviceId, d.label || `${nome} ${i + 1}`]);
        setLista({ mic: deTipo('audioinput', 'Microfone'), fone: deTipo('audiooutput', 'Saída'), camera: deTipo('videoinput', 'Câmera') });
      } catch (e) {
        if (ativo) setErro(e.message || String(e));
      }
    })();
    return () => { ativo = false; };
  }, [voz]);

  // Teste do microfone: barrinha que mexe com a voz (só enquanto o painel está aberto).
  useEffect(() => {
    if (!voz) return undefined;
    let parar = false;
    const t = testes.current;
    (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: escolha.mic ? { deviceId: { exact: escolha.mic } } : true });
        if (parar) { s.getTracks().forEach((x) => x.stop()); return; }
        t.mic = s;
        const AC = window.AudioContext || window.webkitAudioContext;
        t.ctx = new AC();
        const an = t.ctx.createAnalyser();
        an.fftSize = 512;
        t.ctx.createMediaStreamSource(s).connect(an);
        const dados = new Uint8Array(an.fftSize);
        const loop = () => {
          an.getByteTimeDomainData(dados);
          let pico = 0;
          for (let i = 0; i < dados.length; i += 1) pico = Math.max(pico, Math.abs(dados[i] - 128));
          setNivel(Math.min(1, pico / 64));
          t.raf = requestAnimationFrame(loop);
        };
        loop();
      } catch {
        setNivel(0);
      }
    })();
    return () => {
      parar = true;
      cancelAnimationFrame(t.raf);
      t.mic?.getTracks().forEach((x) => x.stop());
      t.mic = null;
      try { t.ctx?.close(); } catch { /* já fechado */ }
      t.ctx = null;
    };
  }, [voz, escolha.mic]);

  // Teste da câmera: mostra a imagem.
  useEffect(() => {
    if (voz) return undefined;
    let parar = false;
    const t = testes.current;
    (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: escolha.camera ? { deviceId: { exact: escolha.camera } } : true });
        if (parar) { s.getTracks().forEach((x) => x.stop()); return; }
        t.cam = s;
        if (videoRef.current) videoRef.current.srcObject = s;
      } catch {
        if (videoRef.current) videoRef.current.srcObject = null;
      }
    })();
    return () => {
      parar = true;
      t.cam?.getTracks().forEach((x) => x.stop());
      t.cam = null;
    };
  }, [voz, escolha.camera]);

  /** Bip curto no fone escolhido. */
  const tocarTeste = async () => {
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = new AC();
    const destino = ctx.createMediaStreamDestination();
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.frequency.value = 660;
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.3, ctx.currentTime + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.8);
    osc.connect(g).connect(destino);
    const audio = new Audio();
    audio.srcObject = destino.stream;
    if (escolha.fone && audio.setSinkId) await audio.setSinkId(escolha.fone).catch(() => {});
    await audio.play().catch(() => {});
    osc.start();
    osc.stop(ctx.currentTime + 0.85);
    setTimeout(() => { audio.pause(); ctx.close(); }, 1000);
  };

  const escolher = async (campo, valor) => {
    setErro('');
    setEscolha((x) => ({ ...x, [campo]: valor }));
    salvarAparelhos({ [campo]: valor });
    try {
      if (campo === 'mic') await voiceCall.trocarMicrofone(valor);
      if (campo === 'fone') voiceCall.trocarFone(valor);
      if (campo === 'camera' && voiceCall.cameraOn) { voiceCall.desligarCamera(); await voiceCall.ligarCamera(); }
    } catch (e) {
      setErro('Não deu para trocar: ' + (e.message || e));
    }
  };
  const padrao = ['', 'Padrão do aparelho'];

  return (
    <>
      {erro && <p role="alert" className="mt-2 rounded border border-red-800 bg-red-950/50 px-3 py-2 text-xs text-red-100">{erro}</p>}
      {voz ? (
        <>
          <Linha titulo="Microfone" explica="Fale alguma coisa: a barra tem que mexer.">
            <Lista rotulo="Microfone" opcoes={[padrao, ...lista.mic]} valor={escolha.mic || ''} onChange={(v) => escolher('mic', v)} />
            <div className="mt-2 h-2 overflow-hidden rounded bg-zinc-800">
              <div className={`h-full transition-[width] duration-75 ${nivel > 0.05 ? 'bg-emerald-500' : 'bg-zinc-600'}`} style={{ width: `${Math.round(nivel * 100)}%` }} />
            </div>
          </Linha>
          <Linha titulo="Volume do meu microfone" explica="Os outros te ouvem baixo? Aumente.">
            <Volume rotulo="Volume do meu microfone" min={0.5} max={3} valor={ganhoMic} onChange={(v) => { setGanhoMic(v); voiceCall.setGanhoMic(v); }} />
          </Linha>
          <Linha titulo="Fone ou alto-falante" explica={podeEscolherFone ? null : 'Este navegador usa a saída de som do sistema.'}>
            {podeEscolherFone && <Lista rotulo="Fone ou alto-falante" opcoes={[padrao, ...lista.fone]} valor={escolha.fone || ''} onChange={(v) => escolher('fone', v)} />}
            <button type="button" onClick={tocarTeste} className="mt-2 block w-full rounded border border-zinc-700 px-3 py-1.5 text-xs font-bold text-zinc-200 hover:border-red-600">🔊 Tocar som de teste</button>
          </Linha>
        </>
      ) : (
        <>
          <Linha titulo="Câmera" explica="Este teste só aparece para você.">
            <Lista rotulo="Câmera" opcoes={[padrao, ...lista.camera]} valor={escolha.camera || ''} onChange={(v) => escolher('camera', v)} />
          </Linha>
          <video ref={videoRef} autoPlay playsInline muted className="mx-auto my-3 aspect-[4/3] w-full max-w-sm -scale-x-100 rounded border border-zinc-800 bg-black object-cover" />
        </>
      )}
    </>
  );
}
