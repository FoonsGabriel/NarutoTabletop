import { definirTema, useTemaClaro } from '../services/Tema';

/** Botão claro/escuro (igual em todas as telas; a escolha fica guardada no navegador). */
export default function BotaoTema({ className = '' }) {
  const claro = useTemaClaro();
  return (
    <button type="button" onClick={() => definirTema(!claro)}
      title="Troca o visual do site (só na sua tela): pergaminho claro ou tinta escura"
      className={`rounded border border-zinc-700 bg-zinc-900/70 px-2 py-1 text-[11px] font-bold text-zinc-300 hover:text-zinc-50 ${className}`}>
      {claro ? '🌙 Escuro' : '📜 Claro'}
    </button>
  );
}
