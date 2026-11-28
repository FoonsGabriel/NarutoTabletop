import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { animar } from '../services/Animacoes';

/**
 * Aviso "Seu turno!" (design da mesa no Canva): um pergaminho que cai no topo da tela,
 * fica um instante e some. Não bloqueia o mapa. Muda a "chave" para mostrar de novo.
 */
export default function AvisoTurno({ chave, onFim }) {
  const caixa = useRef(null);
  const fimRef = useRef(onFim);
  useEffect(() => { fimRef.current = onFim; }, [onFim]);

  useEffect(() => {
    if (!chave) return undefined;
    let tl = null;
    // Sem animação (ou sem GSAP): só aparece e some depois de 2 s.
    const semAnim = setTimeout(() => fimRef.current?.(), 2200);
    animar((gsap) => {
      if (!caixa.current) return;
      clearTimeout(semAnim);
      tl = gsap.timeline({ onComplete: () => fimRef.current?.() })
        .fromTo(caixa.current, { opacity: 0, y: -40, scale: 0.8, rotate: -4 }, { opacity: 1, y: 0, scale: 1, rotate: -1, duration: 0.45, ease: 'back.out(2.2)' })
        .fromTo(caixa.current.querySelector('[data-selo]'), { opacity: 0, scale: 2.4, rotate: 14 }, { opacity: 1, scale: 1, rotate: -8, duration: 0.3, ease: 'power4.in' }, '-=0.1')
        .to(caixa.current, { opacity: 0, y: -24, duration: 0.35, ease: 'power2.in' }, '+=1.3');
    });
    return () => { clearTimeout(semAnim); tl?.kill(); };
  }, [chave]);

  if (!chave) return null;
  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 top-16 z-[90] flex justify-center px-4" role="status" aria-live="polite">
      <div ref={caixa} className="relative rounded-[3px] border-y-[6px] border-[#6b4a2e] bg-[#fbf4e4] px-8 py-2 shadow-[0_10px_24px_rgba(0,0,0,0.45)]">
        <span className="sz-marcador text-3xl text-[#b3261e]">Seu turno!</span>
        <span data-selo aria-hidden="true" className="sz-selo absolute -right-4 -top-4 bg-[#fbf4e4] text-sm">忍</span>
      </div>
    </div>,
    document.body,
  );
}
