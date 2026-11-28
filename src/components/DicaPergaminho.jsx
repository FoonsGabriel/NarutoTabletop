import { useEffect, useRef, useState } from 'react';

/**
 * Tooltip do Canva (cartãozinho de pergaminho), para o site todo.
 * Usa as dicas que os botões já têm (atributo title): ao passar o mouse, tira o title
 * (some o balão cinza do navegador), guarda em data-dica e mostra o cartão.
 * Texto "Nome: explicação" vira título + descrição. Só em aparelho com mouse.
 * Leve: um só cartão na página, ouvintes passivos, nada roda sem o mouse em cima.
 */
const ATRASO_MS = 350;

const maiuscula = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

function separar(texto, el) {
  const t = String(texto || '').trim();
  const doisPontos = t.indexOf(': ');
  if (doisPontos > 0 && doisPontos <= 32) return { titulo: t.slice(0, doisPontos), corpo: maiuscula(t.slice(doisPontos + 2)) };
  if (t.length <= 42) return { titulo: t, corpo: '' };
  // Texto longo sem "Nome:": usa o nome visível do botão como título, se for curto.
  const rotulo = (el?.innerText || '').replace(/\s+/g, ' ').trim();
  return { titulo: rotulo && rotulo.length <= 24 ? rotulo : '', corpo: t };
}

export default function DicaPergaminho() {
  const [dica, setDica] = useState(null); // { titulo, corpo, x, y, lado }
  const alvo = useRef(null);
  const relogio = useRef(0);

  useEffect(() => {
    if (!window.matchMedia?.('(hover: hover) and (pointer: fine)').matches) return undefined;

    const esconder = () => {
      clearTimeout(relogio.current);
      alvo.current = null;
      setDica(null);
    };

    const sobre = (e) => {
      const el = e.target instanceof Element ? e.target.closest('[title], [data-dica]') : null;
      if (!el || el === alvo.current) return;
      // Elementos do SVG (o <title> dos desenhos) e campos de texto ficam de fora.
      if (el instanceof SVGElement || el.matches('input, textarea, select, iframe')) return;
      if (el.hasAttribute('title')) {
        const t = el.getAttribute('title');
        if (!t) return;
        el.setAttribute('data-dica', t);
        el.removeAttribute('title');
      }
      clearTimeout(relogio.current);
      alvo.current = el;
      setDica(null);
      relogio.current = setTimeout(() => {
        if (alvo.current !== el || !el.isConnected) return;
        const r = el.getBoundingClientRect();
        const { titulo, corpo } = separar(el.getAttribute('data-dica'), el);
        if (!titulo && !corpo) return;
        // Lado: botão colado na esquerda → cartão à direita; colado na direita → à esquerda; senão, embaixo.
        let lado = 'baixo';
        if (r.left < 140) lado = 'direita';
        else if (r.right > window.innerWidth - 140) lado = 'esquerda';
        else if (r.bottom > window.innerHeight - 120) lado = 'cima';
        const x = lado === 'direita' ? r.right + 10 : lado === 'esquerda' ? r.left - 10 : r.left + r.width / 2;
        const y = lado === 'baixo' ? r.bottom + 10 : lado === 'cima' ? r.top - 10 : r.top + r.height / 2;
        setDica({ titulo, corpo, x, y, lado });
      }, ATRASO_MS);
    };

    const fora = (e) => {
      if (!alvo.current) return;
      const para = e.relatedTarget;
      if (para instanceof Node && alvo.current.contains(para)) return;
      esconder();
    };

    document.addEventListener('pointerover', sobre, { passive: true });
    document.addEventListener('pointerout', fora, { passive: true });
    document.addEventListener('pointerdown', esconder, { passive: true });
    document.addEventListener('keydown', esconder);
    window.addEventListener('scroll', esconder, { passive: true, capture: true });
    window.addEventListener('blur', esconder);
    return () => {
      clearTimeout(relogio.current);
      document.removeEventListener('pointerover', sobre);
      document.removeEventListener('pointerout', fora);
      document.removeEventListener('pointerdown', esconder);
      document.removeEventListener('keydown', esconder);
      window.removeEventListener('scroll', esconder, { capture: true });
      window.removeEventListener('blur', esconder);
    };
  }, []);

  if (!dica) return null;

  const transform = {
    direita: 'translate(0, -50%)',
    esquerda: 'translate(-100%, -50%)',
    baixo: 'translate(-50%, 0)',
    cima: 'translate(-50%, -100%)',
  }[dica.lado];
  // Setinha apontando para o botão.
  const seta = {
    direita: { left: -6, top: '50%', marginTop: -6, borderRight: 0, borderTop: 0 },
    esquerda: { right: -6, top: '50%', marginTop: -6, borderLeft: 0, borderBottom: 0 },
    baixo: { top: -6, left: '50%', marginLeft: -6, borderRight: 0, borderBottom: 0 },
    cima: { bottom: -6, left: '50%', marginLeft: -6, borderLeft: 0, borderTop: 0 },
  }[dica.lado];

  return (
    <div
      role="tooltip"
      className="dica-pergaminho pointer-events-none fixed z-[2147483000]"
      style={{
        left: Math.max(8, Math.min(window.innerWidth - 8, dica.x)),
        top: Math.max(8, Math.min(window.innerHeight - 8, dica.y)),
        transform,
        maxWidth: 260,
        background: '#f6ead0',
        color: '#2a2118',
        border: '1px solid #c9ae7c',
        borderRadius: 8,
        padding: '7px 10px 8px',
        boxShadow: '0 6px 18px rgba(0,0,0,0.35)',
      }}
    >
      <span
        aria-hidden="true"
        style={{ position: 'absolute', width: 12, height: 12, background: '#f6ead0', border: '1px solid #c9ae7c', transform: 'rotate(45deg)', ...seta }}
      />
      {dica.titulo && (
        <p className="titulo-shinobi" style={{ margin: 0, fontSize: 14, fontWeight: 800, fontStyle: 'italic', letterSpacing: '0.02em', textTransform: 'uppercase', color: '#2a2118', lineHeight: 1.15 }}>
          {dica.titulo}
        </p>
      )}
      {dica.corpo && <p style={{ margin: dica.titulo ? '3px 0 0' : 0, fontSize: 12, lineHeight: 1.35, color: '#3d3226' }}>{dica.corpo}</p>}
    </div>
  );
}
