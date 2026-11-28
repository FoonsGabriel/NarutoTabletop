import { useEffect, useRef, useState } from 'react';

/**
 * Aviso pequeno no canto esquerdo quando alguém liga um poder que fica ativo
 * (Sharingan, Areia Especial, Manto Bijuu, Hachimon…): "Sharingan ativado ▾".
 * A setinha abre a explicação (regra, em palavras simples, custo, duração, como desligar).
 * Ouve o evento `vtt:cartao-poder` (canal de efeitos do combate, TurnMenu → showFx).
 */
const SOME_MS = 12000; // o aviso fechado some sozinho; aberto, fica até fechar

export default function CartaoPoder() {
  const [cartoes, setCartoes] = useState([]);
  const [abertos, setAbertos] = useState({});
  const abertosRef = useRef({});
  abertosRef.current = abertos;

  const fechar = (id) => setCartoes((l) => l.filter((x) => x.id !== id));

  useEffect(() => {
    const ouvir = (e) => {
      const c = e.detail;
      if (!c?.titulo) return;
      const id = `${Date.now()}-${Math.random()}`;
      setCartoes((lista) => [...lista.slice(-3), { ...c, id }]);
      setTimeout(() => {
        if (!abertosRef.current[id]) setCartoes((lista) => lista.filter((x) => x.id !== id));
      }, SOME_MS);
    };
    window.addEventListener('vtt:cartao-poder', ouvir);
    return () => window.removeEventListener('vtt:cartao-poder', ouvir);
  }, []);

  if (!cartoes.length) return null;
  return (
    // Canto esquerdo, ao lado da barra de ferramentas e abaixo dos botões de voz.
    <div className="pointer-events-none fixed left-2 top-36 z-[60] flex max-h-[calc(100vh-15rem)] w-[min(20rem,calc(100vw-1rem))] flex-col items-start gap-1.5 overflow-y-auto md:left-[calc(var(--vtt-left,0px)+5.5rem)] md:top-[8.5rem]">
      {cartoes.map((c) => {
        const aberto = Boolean(abertos[c.id]);
        return (
          <div key={c.id} className={`pointer-events-auto animate-[cartaoPoder_.3s_ease-out] border border-[#c9ae7c] bg-[#f6ead0]/95 text-[#2a211b] shadow-lg ${aberto ? 'w-full rounded-md' : 'rounded-full'}`}>
            <div className="flex items-center gap-1 py-0.5 pl-3 pr-1">
              <button type="button" onClick={() => setAbertos((a) => ({ ...a, [c.id]: !a[c.id] }))}
                title={aberto ? 'Esconder a explicação' : `O que ${c.titulo} faz?`}
                className="flex min-w-0 items-center gap-1.5 text-left text-xs font-bold">
                <span className="max-w-[15rem] truncate">{c.titulo} ativado</span>
                <span className="shrink-0 text-[#b3261e]">{aberto ? '▴' : '▾'}</span>
              </button>
              <button type="button" onClick={() => fechar(c.id)} title="Fechar"
                className="ml-1 rounded-full px-1.5 text-sm leading-none text-[#6b4a2e] hover:bg-[#e9d9b4]">×</button>
            </div>
            {aberto && (
              <div className="border-t border-[#c9ae7c] px-3 pb-2 pt-1.5">
                <p className="text-[10px] font-bold uppercase tracking-widest text-[#b3261e]">{c.quem} · {c.poder}</p>
                <p className="mt-1 text-[10px] font-bold uppercase tracking-widest text-[#6b4a2e]">📖 Regra</p>
                {c.texto && <p className="mt-0.5 text-[12px] leading-snug text-[#3d3128]">{c.texto}</p>}
                {c.tecnico?.length > 0 && (
                  <ul className="mt-1 space-y-0.5">
                    {c.tecnico.map((t) => <li key={t} className="rounded bg-[#ecdcb8] px-2 py-0.5 text-[12px] font-bold tabular-nums">{t}</li>)}
                  </ul>
                )}
                {c.facil?.length > 0 && (
                  <div className="mt-2 rounded border border-[#b3261e]/30 bg-white/50 px-2.5 py-1.5">
                    <p className="text-[10px] font-bold uppercase tracking-widest text-[#b3261e]">💬 Em palavras simples</p>
                    <ul className="mt-0.5 list-disc space-y-1 pl-4 text-[12px] leading-snug">
                      {c.facil.map((t) => <li key={t}>{t}</li>)}
                    </ul>
                  </div>
                )}
                <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[11px]">
                  <dt className="font-bold text-[#6b4a2e]">Custou</dt><dd>{c.custo ? `${c.custo} de chakra` : 'sem chakra'}</dd>
                  <dt className="font-bold text-[#6b4a2e]">Dura</dt><dd>{c.dura}</dd>
                  {c.dreno && <><dt className="font-bold text-[#6b4a2e]">A cada turno</dt><dd>{c.dreno}</dd></>}
                  <dt className="font-bold text-[#6b4a2e]">Desligar</dt><dd>Ficha → Modos e efeitos → ✕</dd>
                </dl>
                {c.pagina && <p className="mt-0.5 text-right text-[10px] text-[#8a6d4b]">livro, pág. {c.pagina}</p>}
              </div>
            )}
          </div>
        );
      })}
      <style>{'@keyframes cartaoPoder{from{opacity:0;transform:translateX(-8px)}to{opacity:1;transform:none}}'}</style>
    </div>
  );
}
