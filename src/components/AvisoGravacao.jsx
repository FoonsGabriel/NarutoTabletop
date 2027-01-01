import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { deixarParaDepois, descartarGravacao, onGravacao, onPendentes, retomarGravacao } from '../services/Gravacao';
import { listarPendentes } from '../services/CofreGravacao';

const tamanho = (b) => (b > 1e9 ? `${(b / 1e9).toFixed(1).replace('.', ',')} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`);

/**
 * Em qualquer tela: mostra o vídeo sendo salvo/enviado depois de parar, e as gravações que não terminaram
 * (a aba caiu, o PC desligou, faltou internet) com o que dá para fazer com elas.
 */
export default function AvisoGravacao() {
  const [g, setG] = useState({ estado: 'parado' });
  const [pendentes, setPendentes] = useState([]);
  const [fechado, setFechado] = useState(false);
  const naMesa = useLocation().pathname.startsWith('/room/');
  useEffect(() => onGravacao(setG), []);
  useEffect(() => onPendentes(() => { listarPendentes().then(setPendentes).catch(() => {}); }), []);

  const caixa = 'fixed bottom-3 left-3 z-[9998] w-80 max-w-[calc(100vw-1.5rem)] space-y-2 rounded-lg border border-amber-600 bg-zinc-950 p-3 text-xs text-zinc-100 shadow-2xl';
  const botao = 'rounded border border-zinc-700 px-2 py-1.5 font-bold hover:border-amber-500';
  if (g.estado === 'salvando') {
    return (
      <div className={caixa} role="status">
        <p>{g.aviso || 'Salvando o vídeo…'}</p>
        {g.podeAdiar && <button type="button" onClick={deixarParaDepois} className={botao}>Terminar o envio depois</button>}
      </div>
    );
  }
  if (g.estado !== 'parado') return null;
  if (!pendentes.length || fechado) return !naMesa && g.aviso ? <div className={caixa} role="status"><p className="break-words">{g.aviso}</p></div> : null;
  return (
    <div className={caixa}>
      <div className="flex items-start justify-between gap-2">
        <p className="font-bold">🎬 Gravação não terminada</p>
        <button type="button" onClick={() => setFechado(true)} aria-label="Lembrar depois" title="Lembrar depois">✕</button>
      </div>
      {pendentes.map((f) => (
        <div key={f.id} className="space-y-1.5">
          <p>{f.titulo || f.nome} · {tamanho(f.bytes)}. O vídeo está guardado neste navegador.</p>
          <div className="flex flex-wrap gap-1.5">
            {f.youtube && <button type="button" onClick={() => retomarGravacao(f, 'youtube')} className={botao}>📺 Continuar no YouTube</button>}
            <button type="button" onClick={() => retomarGravacao(f, 'pc')} className={botao}>💾 Salvar no PC</button>
            <button type="button" onClick={() => { if (window.confirm('Apagar este vídeo para sempre?')) descartarGravacao(f); }} className={botao}>🗑 Apagar</button>
          </div>
        </div>
      ))}
    </div>
  );
}
