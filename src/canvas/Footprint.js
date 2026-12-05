// =====================================================================
// Espaço que cada personagem ocupa no mapa (decidido pelo Gabriel em 05/12).
// O Livro Básico (págs. 271–272) não diz quantos quadrados cada tamanho ocupa, mas dá a ALTURA:
// Grande 2,4–4,8 m · Enorme 4,8–9,6 m · Imenso 9,6–19,2 m. Com blocos de 2 m:
//   Médio ou menor 1×1 · Grande 2×2 · Enorme 3×3 · Imenso 5×5 · Colossal 10×10 · Incrível 20×20.
// A área fica "em cima" do bloco dos pés (o desenho do corpo sobe a partir dos pés) e centrada.
// Para bater corpo a corpo, basta encostar em QUALQUER bloco da área.
// =====================================================================
import { sizeOf } from '../sistemas/shinobi/data/Tamanhos';

export const LADO_POR_TAMANHO = { grande: 2, enorme: 3, imenso: 5, colossal: 10, incrivel: 20 };

export function ladoDoToken(token, characters) {
  if (!token || token.mode === 'prop') return 1;
  const c = characters?.[token.data?.character_id];
  return LADO_POR_TAMANHO[sizeOf(c)] || 1;
}

/** Blocos ocupados: { c0, c1, r0, r1 } (inclusivo). */
export function areaDoToken(token, g, characters) {
  const col = Math.floor(token.container.x / g);
  const row = Math.floor(token.container.y / g);
  const n = ladoDoToken(token, characters);
  const c0 = col - Math.floor((n - 1) / 2);
  return { c0, c1: c0 + n - 1, r0: row - (n - 1), r1: row };
}

/** Distância em blocos entre duas áreas (0 = se tocam por dentro, 1 = encostadas). */
export function distanciaAreas(a, b) {
  const dx = Math.max(0, a.c0 - b.c1, b.c0 - a.c1);
  const dy = Math.max(0, a.r0 - b.r1, b.r0 - a.r1);
  return Math.max(dx, dy);
}

export function celulasDaArea(a) {
  const lista = [];
  for (let col = a.c0; col <= a.c1; col += 1) for (let row = a.r0; row <= a.r1; row += 1) lista.push({ col, row });
  return lista;
}
