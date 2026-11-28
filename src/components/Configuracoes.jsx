import { lazy, Suspense, useState } from 'react';

// A janela (som, voz, gravação…) só é baixada quando alguém abre: a tela de entrada continua leve.
const ConfiguracoesJanela = lazy(() => import('./ConfiguracoesJanela.jsx'));

/** Botão ⚙️ Configurações (o mesmo em todas as telas). Ver ConfiguracoesJanela.jsx. */
// rotulo: nome curto ao lado do ⚙️ (só no PC; no celular fica só o ícone). Ex.: "Opções" na mesa.
export default function Configuracoes({ className = '', curto = false, rotulo = null }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setAberto(true)} title="Configurações (tema, som, voz e câmera, desempenho, gravação)"
        className={`rounded border border-zinc-700 bg-zinc-900/80 px-2.5 py-1 text-xs font-bold text-zinc-200 hover:border-red-600 hover:text-zinc-50 ${className}`}>
        ⚙️{rotulo ? <span className="hidden md:inline"> {rotulo}</span> : curto ? '' : ' Configurações'}
      </button>
      {aberto && (
        <Suspense fallback={null}>
          <ConfiguracoesJanela onClose={() => setAberto(false)} />
        </Suspense>
      )}
    </>
  );
}
