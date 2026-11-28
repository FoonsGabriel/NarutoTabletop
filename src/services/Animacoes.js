// Animações do site com GSAP.
// - A biblioteca só é baixada quando alguma tela pede uma animação (não pesa no carregamento).
// - Se o aparelho estiver com "reduzir movimento" ligado, nada anima: tudo aparece pronto.
// - Se o GSAP falhar por qualquer motivo, a tela continua funcionando normal, só sem animação.

let carregando = null;

export function reduzMovimento() {
  if (typeof window === 'undefined') return false;
  // ⚙️ Configurações → Aparência → Animações desligadas (guardado no navegador).
  try { if (localStorage.getItem('animacoes') === '0') return true; } catch { /* sem armazenamento */ }
  return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

export function pegarGsap() {
  if (!carregando) carregando = import('gsap').then((m) => m.gsap || m.default);
  return carregando;
}

/** Roda fn(gsap) se puder animar. Devolve o que fn devolver (ou null). */
export async function animar(fn) {
  if (reduzMovimento()) return null;
  try {
    const gsap = await pegarGsap();
    return fn(gsap);
  } catch {
    return null;
  }
}
