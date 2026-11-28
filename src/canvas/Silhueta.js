import * as PIXI from 'pixi.js';

/**
 * Silhueta de ninja para token sem imagem (ou com imagem que não carregou),
 * no lugar da antiga bolinha vermelha. Desenhada no próprio navegador:
 * corpo escuro em tinta, bandana com placa e cachecol na cor do personagem
 * (a cor sai do id, então cada um fica com a sua e ela não muda).
 */

const CORES = [0xb3261e, 0x2563eb, 0x15803d, 0x7c3aed, 0xc2410c, 0x0f766e, 0xbe185d, 0xa16207];
const cache = new Map();

export function corDoId(id = '') {
  let h = 0;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return CORES[h % CORES.length];
}

const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;

function desenhar(cor) {
  const W = 240;
  const H = 440;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d');
  const tinta = '#22262e';
  const borda = '#3b4250';
  x.lineJoin = 'round';
  x.lineCap = 'round';

  // Cachecol esvoaçando (atrás do corpo).
  x.fillStyle = hex(cor);
  x.beginPath();
  x.moveTo(132, 112); x.quadraticCurveTo(175, 112, 205, 92); x.quadraticCurveTo(196, 118, 214, 132);
  x.quadraticCurveTo(178, 136, 140, 132); x.closePath(); x.fill();

  x.fillStyle = tinta;
  x.strokeStyle = borda;
  x.lineWidth = 4;

  // Pernas (levemente abertas) e sandálias.
  x.beginPath();
  x.moveTo(92, 268); x.lineTo(80, 396); x.lineTo(70, 420); x.lineTo(104, 422); x.lineTo(108, 398); x.lineTo(118, 300);
  x.lineTo(126, 300); x.lineTo(134, 398); x.lineTo(138, 422); x.lineTo(172, 420); x.lineTo(162, 396); x.lineTo(150, 268);
  x.closePath(); x.fill(); x.stroke();

  // Tronco com colete (ombros largos, cintura fina).
  x.beginPath();
  x.moveTo(78, 130); x.quadraticCurveTo(120, 116, 164, 130);
  x.lineTo(160, 210); x.lineTo(154, 278); x.lineTo(88, 278); x.lineTo(82, 210); x.closePath();
  x.fill(); x.stroke();

  // Braços: um relaxado, o outro com a mão perto da bolsa de kunai.
  x.beginPath();
  x.moveTo(80, 134); x.quadraticCurveTo(58, 170, 60, 236); x.quadraticCurveTo(62, 256, 72, 258);
  x.quadraticCurveTo(82, 250, 78, 234); x.quadraticCurveTo(80, 190, 94, 160); x.closePath(); x.fill(); x.stroke();
  x.beginPath();
  x.moveTo(162, 134); x.quadraticCurveTo(186, 168, 180, 222); x.quadraticCurveTo(178, 244, 166, 246);
  x.quadraticCurveTo(156, 238, 162, 222); x.quadraticCurveTo(166, 186, 148, 160); x.closePath(); x.fill(); x.stroke();

  // Bolsa de kunai na coxa.
  x.fillStyle = '#353b47';
  x.fillRect(138, 286, 22, 26);

  // Cabeça + cabelo espetado.
  x.fillStyle = tinta;
  x.beginPath();
  x.arc(120, 82, 36, 0, Math.PI * 2);
  x.fill(); x.stroke();
  x.beginPath();
  x.moveTo(84, 78); x.lineTo(78, 46); x.lineTo(96, 58); x.lineTo(100, 30); x.lineTo(114, 50); x.lineTo(124, 24);
  x.lineTo(134, 50); x.lineTo(150, 32); x.lineTo(148, 58); x.lineTo(166, 50); x.lineTo(156, 80); x.closePath();
  x.fill();

  // Bandana (faixa na cor do personagem) com a placa de metal.
  x.fillStyle = hex(cor);
  x.beginPath();
  x.moveTo(84, 70); x.quadraticCurveTo(120, 60, 156, 70); x.lineTo(156, 84); x.quadraticCurveTo(120, 74, 84, 84); x.closePath();
  x.fill();
  x.fillStyle = '#b8c0cc';
  x.strokeStyle = '#6b7280';
  x.lineWidth = 2;
  x.beginPath();
  x.roundRect(104, 64, 32, 15, 3);
  x.fill(); x.stroke();
  x.strokeStyle = '#4b5563';
  x.lineWidth = 1.6;
  x.beginPath(); x.arc(120, 71.5, 4, 0.3, Math.PI * 1.7); x.stroke();

  // Olhos claros (dá vida à silhueta).
  x.fillStyle = '#e5e7eb';
  x.beginPath(); x.ellipse(108, 96, 5, 3, 0, 0, Math.PI * 2); x.fill();
  x.beginPath(); x.ellipse(132, 96, 5, 3, 0, 0, Math.PI * 2); x.fill();

  // Gola do colete na cor do personagem.
  x.fillStyle = hex(cor);
  x.beginPath();
  x.moveTo(98, 120); x.quadraticCurveTo(120, 132, 142, 120); x.lineTo(146, 132); x.quadraticCurveTo(120, 146, 94, 132); x.closePath();
  x.fill();

  return c;
}

/** Textura da silhueta na cor dada (fica guardada). */
export function texturaSilhueta(cor) {
  if (!cache.has(cor)) cache.set(cor, PIXI.Texture.from(desenhar(cor)));
  return cache.get(cor);
}
