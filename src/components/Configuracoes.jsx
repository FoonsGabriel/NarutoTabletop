import { lazy, Suspense, useCallback, useEffect, useState } from 'react';

// A janela (som, voz, gravação…) só é baixada quando alguém abre: a tela de entrada continua leve.
const ConfiguracoesJanela = lazy(() => import('./ConfiguracoesJanela.jsx'));

/**
 * Botão ⚙️ Configurações (o mesmo em todas as telas; um por tela). Ver ConfiguracoesJanela.jsx.
 * mesa: dentro da mesa, { id, isGM, hud, strict } — mostra também as abas "Desta mesa".
 * Outros botões abrem a mesma janela numa aba com services/AbrirConfig.js.
 */
export default function Configuracoes({ className = '', mesa = null }) {
  const [aba, setAba] = useState(null); // null = fechada
  const fechar = useCallback(() => setAba(null), []);
  useEffect(() => {
    const abrir = (e) => setAba(e.detail || 'som');
    window.addEventListener('vtt:abrir-config', abrir);
    return () => window.removeEventListener('vtt:abrir-config', abrir);
  }, []);
  return (
    <>
      <button type="button" onClick={() => setAba('som')} title="Configurações" aria-label="Configurações"
        className={`rounded border border-zinc-700 bg-zinc-900/80 px-2.5 py-1 text-xs font-bold text-zinc-200 hover:border-red-600 hover:text-zinc-50 ${className}`}>
        ⚙️<span className={mesa ? 'hidden md:inline' : ''}> Configurações</span>
      </button>
      {aba && (
        <Suspense fallback={null}>
          <ConfiguracoesJanela key={aba} abaInicial={aba} mesa={mesa} onClose={fechar} />
        </Suspense>
      )}
    </>
  );
}
