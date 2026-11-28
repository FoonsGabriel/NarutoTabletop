import { useEffect, useState } from 'react';
import { animar } from './Animacoes';

// Tema do site: claro (pergaminho) ou escuro (tinta). Vale para TODAS as telas e fica guardado
// no navegador, então nenhuma tela fica de uma cor diferente da outra.
// (Usa a mesma chave antiga da mesa, assim quem já tinha escolhido continua com a escolha.)
const CHAVE = 'mesaClara';

/** Claro por padrão; depois vale o que a pessoa escolheu. */
export function temaClaro() {
  try {
    const valor = localStorage.getItem(CHAVE);
    return valor === null ? true : valor === '1';
  } catch {
    return true;
  }
}

export function aplicarTema(claro = temaClaro()) {
  document.documentElement.classList.toggle('mesa-clara', claro);
}

export function definirTema(claro) {
  try { localStorage.setItem(CHAVE, claro ? '1' : '0'); } catch { /* sem armazenamento: só não lembra */ }
  const trocar = () => {
    aplicarTema(claro);
    window.dispatchEvent(new CustomEvent('vtt:tema', { detail: { claro } }));
  };
  // Animação: uma "lavada" da cor nova cobre a tela, troca o tema por baixo e se desfaz (~0,6 s).
  animar((gsap) => {
    const veu = document.createElement('div');
    Object.assign(veu.style, { position: 'fixed', inset: '0', zIndex: '9998', pointerEvents: 'none', background: claro ? '#f2e6cc' : '#16130f' });
    document.body.appendChild(veu);
    gsap.timeline({ onComplete: () => veu.remove() })
      .fromTo(veu, { clipPath: 'circle(0% at 100% 0%)' }, { clipPath: 'circle(150% at 100% 0%)', duration: 0.35, ease: 'power2.in', onComplete: trocar })
      .to(veu, { opacity: 0, duration: 0.3, ease: 'power1.out' });
  }).then((feito) => { if (feito === null) trocar(); });
}

/** Para telas que precisam saber o tema (ex.: o texto do botão). */
export function useTemaClaro() {
  const [claro, setClaro] = useState(temaClaro);
  useEffect(() => {
    const mudou = (e) => setClaro(Boolean(e.detail?.claro));
    window.addEventListener('vtt:tema', mudou);
    return () => window.removeEventListener('vtt:tema', mudou);
  }, []);
  return claro;
}
