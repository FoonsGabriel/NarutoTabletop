/**
 * Desenho de cada arma (traço de tinta, estilo pergaminho), para escolher armas com visual.
 * Feito em SVG no próprio código: leve, sem baixar imagem, e as cores seguem o tema claro/escuro.
 * Armas parecidas usam o mesmo desenho (ex.: Tantō e Espada Curta). Armas especiais e
 * personalizadas usam o desenho genérico do tipo delas (lâmina grande, lâmina reta…).
 */

// Cores ligadas ao tema (no claro viram tinta escura no papel).
const T = 'var(--color-zinc-100)';  // contorno (tinta)
const M = 'var(--color-zinc-400)';  // metal
const B = 'var(--color-zinc-200)';  // brilho do metal
const R = 'var(--color-red-400)';   // fita do cabo / cordão
const W = '#8a5a2b';                // madeira
const P = '#e9dbb4';                // papel

const linha = { stroke: T, strokeWidth: 1.6, strokeLinejoin: 'round', strokeLinecap: 'round' };

/** Cabo enrolado (fita vermelha com losangos). */
const Cabo = ({ x, w, y = 32, h = 6 }) => (
  <g>
    <rect x={x} y={y - h / 2} width={w} height={h} rx="1.5" fill={R} {...linha} />
    {Array.from({ length: Math.max(1, Math.floor(w / 4)) }, (_, i) => (
      <path key={i} d={`M${x + 1 + i * 4} ${y - h / 2 + 0.6} l2 ${h / 2 - 0.6} l-2 ${h / 2 - 0.6}`} fill="none" stroke={T} strokeWidth="0.8" />
    ))}
  </g>
);
const Haste = ({ x1, x2, y = 32, h = 4 }) => <rect x={x1} y={y - h / 2} width={x2 - x1} height={h} rx="1.5" fill={W} {...linha} />;

// Formas desenhadas na horizontal (cabo à esquerda); a maioria é girada na diagonal.
const FORMAS = {
  katana: (
    <g>
      <Cabo x={5} w={15} />
      <ellipse cx="21.5" cy="32" rx="2" ry="5.5" fill={T} />
      <path d="M23.5 29.5 Q43 28.5 61 22.5 L59.5 26.5 Q43 33.8 23.5 34.5 Z" fill={M} {...linha} />
      <path d="M25 31 Q43 30.5 58 25" fill="none" stroke={B} strokeWidth="0.9" />
    </g>
  ),
  reta: (
    <g>
      <Cabo x={5} w={15} />
      <rect x="20" y="26" width="3.5" height="12" rx="0.8" fill={T} />
      <path d="M23.5 29.5 L56 29.5 L61 32 L56 34.5 L23.5 34.5 Z" fill={M} {...linha} />
      <path d="M25 31 L56 31" stroke={B} strokeWidth="0.9" />
    </g>
  ),
  curta: (
    <g>
      <Cabo x={12} w={12} />
      <ellipse cx="25.5" cy="32" rx="1.8" ry="4.8" fill={T} />
      <path d="M27.5 29.5 Q42 29 52 26.5 L50.5 30.5 Q41 33.6 27.5 34.5 Z" fill={M} {...linha} />
      <path d="M29 31 Q41 30.6 49 28.4" fill="none" stroke={B} strokeWidth="0.9" />
    </g>
  ),
  longa: (
    <g>
      <circle cx="6" cy="32" r="2.8" fill={M} {...linha} />
      <rect x="8.5" y="29.5" width="10" height="5" rx="1" fill={W} {...linha} />
      <rect x="18.5" y="23" width="3.5" height="18" rx="1" fill={M} {...linha} />
      <path d="M22 29 L55 29 L61 32 L55 35 L22 35 Z" fill={M} {...linha} />
      <path d="M23 32 L56 32" stroke={T} strokeWidth="0.8" />
    </g>
  ),
  grande: (
    <g>
      <Cabo x={3} w={14} h={5} />
      <rect x="17" y="22" width="4" height="20" rx="1" fill={T} />
      <path d="M21 26 L54 26 L61 32 L54 38 L21 38 Z" fill={M} {...linha} />
      <path d="M22 29 L54 29" stroke={B} strokeWidth="1" />
    </g>
  ),
  florete: (
    <g>
      <circle cx="6.5" cy="32" r="2.5" fill={M} {...linha} />
      <rect x="9" y="30" width="9" height="4" rx="1" fill={W} {...linha} />
      <path d="M18 25 Q24 32 18 39" fill="none" stroke={T} strokeWidth="2.2" />
      <path d="M21 31 L61 31.6 L21 33 Z" fill={M} {...linha} />
    </g>
  ),
  cimitarra: (
    <g>
      <Cabo x={6} w={13} />
      <rect x="19" y="27" width="3" height="10" rx="0.8" fill={T} />
      <path d="M22 29 Q46 26 60 17 Q58 30 46 35 Q34 37.5 22 35 Z" fill={M} {...linha} />
      <path d="M24 31.5 Q45 29 56 22" fill="none" stroke={B} strokeWidth="0.9" />
    </g>
  ),
  duasLaminas: (
    <g>
      <path d="M4 32 L9 29.5 L25 29.5 L25 34.5 L9 34.5 Z" fill={M} {...linha} />
      <Cabo x={25} w={14} />
      <path d="M39 29.5 L55 29.5 L60 32 L55 34.5 L39 34.5 Z" fill={M} {...linha} />
    </g>
  ),
  kunai: (
    <g>
      <circle cx="9" cy="32" r="3.6" fill="none" {...linha} strokeWidth="2" />
      <Cabo x={12.5} w={13} h={5} />
      <path d="M25.5 32 Q32 25 39 28 L54 32 L39 36 Q32 39 25.5 32 Z" fill={M} {...linha} />
      <path d="M27 32 L52 32" stroke={T} strokeWidth="0.8" />
    </g>
  ),
  senbon: (
    <g>
      {[27, 32, 37].map((y) => <path key={y} d={`M8 ${y} L58 ${y - 3}`} stroke={M} strokeWidth="1.8" strokeLinecap="round" />)}
      {[27, 32, 37].map((y) => <path key={`p${y}`} d={`M8 ${y} L58 ${y - 3}`} stroke={T} strokeWidth="0.5" fill="none" />)}
    </g>
  ),
  lanca: (
    <g>
      <Haste x1={3} x2={47} />
      <rect x="44" y="28.5" width="4" height="7" rx="1" fill={R} {...linha} />
      <path d="M48 28 L58 32 L48 36 Z" fill={M} {...linha} />
      <path d="M48 32 L61 32" stroke={M} strokeWidth="3" strokeLinecap="round" />
      <path d="M48 32 L61 32" stroke={T} strokeWidth="0.8" />
    </g>
  ),
  bastao: (
    <g>
      <Haste x1={4} x2={60} h={4.5} />
      <rect x="4" y="29.5" width="6" height="5" rx="1" fill={M} {...linha} />
      <rect x="54" y="29.5" width="6" height="5" rx="1" fill={M} {...linha} />
      <rect x="28" y="29.5" width="8" height="5" rx="1" fill={R} {...linha} />
    </g>
  ),
  clava: (
    <g>
      <path d="M5 30 L30 28.5 Q52 25 60 27 Q62 32 60 37 Q52 39 30 35.5 L5 34 Z" fill={W} {...linha} />
      <path d="M36 30 q3 2 0 4 M47 29 q3 3 0 6" fill="none" stroke={T} strokeWidth="0.8" />
    </g>
  ),
  tacape: (
    <g>
      <path d="M4 30.5 L26 29 Q48 22 61 25 Q64 32 61 39 Q48 42 26 35 L4 33.5 Z" fill={W} {...linha} />
      {[[40, 27], [50, 26.5], [45, 37], [55, 37.5]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.4" fill={T} />)}
      <rect x="8" y="29.3" width="10" height="5" rx="1" fill={R} {...linha} />
    </g>
  ),
  maca: (
    <g>
      <Haste x1={4} x2={44} h={3.5} />
      <rect x="6" y="29.5" width="10" height="5" rx="1" fill={R} {...linha} />
      <circle cx="51" cy="32" r="8" fill={M} {...linha} />
      {[0, 60, 120, 180, 240, 300].map((a) => (
        <path key={a} d="M51 22.5 L53 25 L49 25 Z" fill={T} transform={`rotate(${a} 51 32)`} />
      ))}
    </g>
  ),
  martelo: (
    <g>
      <Haste x1={4} x2={50} h={3.5} />
      <rect x="6" y="29.5" width="10" height="5" rx="1" fill={R} {...linha} />
      <rect x="45" y="20" width="12" height="24" rx="1.5" fill={M} {...linha} />
      <path d="M47 23 L55 23 M47 41 L55 41" stroke={B} strokeWidth="0.9" />
    </g>
  ),
  machado: (
    <g>
      <Haste x1={4} x2={56} h={3.5} />
      <rect x="6" y="29.5" width="10" height="5" rx="1" fill={R} {...linha} />
      <path d="M44 30 Q50 18 60 16 Q57 26 60 36 Q50 35 44 34 Z" fill={M} {...linha} />
    </g>
  ),
  machadoGrande: (
    <g>
      <Haste x1={4} x2={54} h={4} />
      <rect x="6" y="29.5" width="10" height="5" rx="1" fill={R} {...linha} />
      <path d="M43 30 Q48 18 58 14 Q55 24 50 30 Z" fill={M} {...linha} />
      <path d="M43 34 Q48 46 58 50 Q55 40 50 34 Z" fill={M} {...linha} />
    </g>
  ),
  foice: (
    <g>
      <Haste x1={6} x2={40} h={4} />
      <rect x="8" y="29.5" width="10" height="5" rx="1" fill={R} {...linha} />
      <path d="M38 30 L41 30 Q58 32 60 50 Q52 38 38 35 Z" fill={M} {...linha} />
    </g>
  ),
  sai: (
    <g>
      <Cabo x={6} w={14} h={5} />
      <circle cx="5" cy="32" r="2" fill={M} {...linha} />
      <path d="M20 32 L58 32" stroke={M} strokeWidth="3.4" strokeLinecap="round" />
      <path d="M20 32 L58 32" stroke={T} strokeWidth="0.7" />
      <path d="M21 32 Q24 24 30 22 M21 32 Q24 40 30 42" fill="none" stroke={M} strokeWidth="3" strokeLinecap="round" />
      <path d="M21 32 Q24 24 30 22 M21 32 Q24 40 30 42" fill="none" stroke={T} strokeWidth="0.7" />
    </g>
  ),
  chicote: (
    <g>
      <Cabo x={4} w={13} h={5} />
      <path d="M17 32 Q30 20 40 30 Q50 42 58 26 Q61 20 60 16" fill="none" stroke={W} strokeWidth="3" strokeLinecap="round" />
      <path d="M17 32 Q30 20 40 30 Q50 42 58 26 Q61 20 60 16" fill="none" stroke={T} strokeWidth="0.7" />
    </g>
  ),
  corrente: (
    <g>
      {[12, 20, 28, 36, 44].map((x, i) => <ellipse key={x} cx={x} cy={32 + (i % 2 ? 1 : -1)} rx="4.2" ry="2.4" fill="none" stroke={M} strokeWidth="2" />)}
      <circle cx="54" cy="32" r="5.5" fill={M} {...linha} />
      {[0, 72, 144, 216, 288].map((a) => <path key={a} d="M54 24.5 L55.6 27 L52.4 27 Z" fill={T} transform={`rotate(${a} 54 32)`} />)}
      <circle cx="5" cy="32" r="3" fill={M} {...linha} />
    </g>
  ),
  shuriken: (
    <g>
      <path d="M32 6 L37 27 L58 32 L37 37 L32 58 L27 37 L6 32 L27 27 Z" fill={M} {...linha} />
      <path d="M32 9 L32 55 M9 32 L55 32" stroke={B} strokeWidth="0.8" />
      <circle cx="32" cy="32" r="3.6" fill="var(--color-zinc-900)" {...linha} />
    </g>
  ),
  fuuma: (
    <g>
      {[0, 90, 180, 270].map((a) => (
        <path key={a} d="M32 32 L35 22 Q38 10 33 3 Q46 9 44 24 Z" fill={M} {...linha} transform={`rotate(${a} 32 32)`} />
      ))}
      <circle cx="32" cy="32" r="7" fill={M} {...linha} />
      <circle cx="32" cy="32" r="3" fill="var(--color-zinc-900)" {...linha} />
    </g>
  ),
  tonfa: (
    <g>
      {[-7, 7].map((dy) => (
        <g key={dy} transform={`translate(0 ${dy})`}>
          <rect x="8" y="29.5" width="50" height="5" rx="2" fill={W} {...linha} />
          <rect x="18" y="34" width="4" height="9" rx="1.5" fill={W} {...linha} />
        </g>
      ))}
    </g>
  ),
  nunchaku: (
    <g>
      <rect x="6" y="14" width="6" height="24" rx="2.5" fill={W} {...linha} transform="rotate(-20 9 26)" />
      <rect x="40" y="30" width="6" height="24" rx="2.5" fill={W} {...linha} transform="rotate(35 43 42)" />
      <path d="M13 14 Q28 8 36 30" fill="none" stroke={M} strokeWidth="1.6" strokeDasharray="2 1.5" />
    </g>
  ),
  soqueira: (
    <g>
      <rect x="10" y="22" width="44" height="22" rx="6" fill={M} {...linha} />
      {[17, 27, 37, 47].map((x) => <circle key={x} cx={x} cy="30" r="4.2" fill="var(--color-zinc-900)" {...linha} />)}
      <path d="M14 39 L50 39" stroke={B} strokeWidth="0.9" />
    </g>
  ),
  fio: (
    <g>
      <path d="M6 44 Q14 18 26 34 Q36 48 44 26 Q50 12 58 20" fill="none" stroke={M} strokeWidth="1.4" />
      <path d="M50 18 L60 16 L56 24 Z" fill={M} {...linha} />
      <circle cx="6" cy="44" r="2.6" fill="none" {...linha} />
    </g>
  ),
  arco: (
    <g>
      <path d="M18 6 Q40 32 18 58" fill="none" stroke={W} strokeWidth="3.4" strokeLinecap="round" />
      <path d="M18 6 Q40 32 18 58" fill="none" stroke={T} strokeWidth="0.8" />
      <path d="M18 6 L18 58" stroke={T} strokeWidth="0.8" />
      <path d="M12 32 L56 32" stroke={W} strokeWidth="1.8" />
      <path d="M56 32 L50 29 L50 35 Z" fill={M} {...linha} />
      <path d="M12 32 l-3 -3 M12 32 l-3 3 M15 32 l-3 -3 M15 32 l-3 3" stroke={R} strokeWidth="1.2" />
    </g>
  ),
  besta: (
    <g>
      <path d="M6 36 L44 31 L44 35 L10 41 Z" fill={W} {...linha} />
      <path d="M40 12 Q50 32 40 52" fill="none" stroke={W} strokeWidth="3.2" strokeLinecap="round" />
      <path d="M40 12 Q50 32 40 52" fill="none" stroke={T} strokeWidth="0.8" />
      <path d="M40 12 L34 33 L40 52" fill="none" stroke={T} strokeWidth="0.8" />
      <path d="M34 32 L60 32" stroke={M} strokeWidth="1.6" />
      <path d="M60 32 L55 29.5 L55 34.5 Z" fill={M} {...linha} />
    </g>
  ),
  tarja: (
    <g>
      <rect x="20" y="6" width="24" height="52" rx="1" fill={P} {...linha} />
      <path d="M26 14 L38 14 M32 14 L32 22 M25 24 Q32 30 39 24 M26 33 L38 33 L26 43 L38 43 M28 50 Q32 46 36 50" fill="none" stroke={R} strokeWidth="1.8" strokeLinecap="round" />
    </g>
  ),
  bombaFumaca: (
    <g>
      <circle cx="26" cy="40" r="13" fill={M} {...linha} />
      <path d="M32 29 Q36 22 41 23" fill="none" stroke={W} strokeWidth="1.6" />
      {[[46, 18, 6], [54, 12, 4.5], [40, 12, 4]].map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} fill="var(--color-zinc-600)" {...linha} strokeWidth="1" />)}
      <path d="M20 36 Q24 32 28 34" fill="none" stroke={B} strokeWidth="1" />
    </g>
  ),
  bombaLuz: (
    <g>
      <circle cx="26" cy="40" r="13" fill={M} {...linha} />
      <path d="M32 29 Q36 22 41 23" fill="none" stroke={W} strokeWidth="1.6" />
      <path d="M46 10 L48 18 L56 16 L50 22 L58 26 L49 26 L50 34 L45 27 L40 32 L42 24 L35 22 L43 20 Z" fill="#f2d14b" {...linha} strokeWidth="1" />
    </g>
  ),
  leque: (
    <g>
      <path d="M32 54 L6 22 Q32 0 58 22 Z" fill={P} {...linha} />
      {[-36, -18, 0, 18, 36].map((a) => <path key={a} d="M32 54 L32 12" stroke={W} strokeWidth="1.2" transform={`rotate(${a} 32 54)`} />)}
      <path d="M14 30 Q32 14 50 30" fill="none" stroke={R} strokeWidth="2" />
      <circle cx="32" cy="54" r="3" fill={W} {...linha} />
    </g>
  ),
  gunbai: (
    <g>
      <path d="M32 4 Q52 6 52 26 Q52 42 32 44 Q12 42 12 26 Q12 6 32 4 Z" fill={M} {...linha} />
      <path d="M32 12 Q44 14 44 26 Q44 36 32 37 Q20 36 20 26 Q20 14 32 12 Z" fill="none" stroke={R} strokeWidth="1.8" />
      <rect x="29.5" y="43" width="5" height="18" rx="1.5" fill={W} {...linha} />
    </g>
  ),
  punho: (
    <g>
      <path d="M16 22 Q16 14 23 14 L44 14 Q52 14 52 22 L52 38 Q52 50 40 50 L26 50 Q16 50 16 40 Z" fill="var(--color-zinc-500)" {...linha} />
      <path d="M23 14 L23 26 M30 14 L30 26 M37 14 L37 26 M44 14 L44 26" stroke={T} strokeWidth="1.2" />
      <path d="M16 30 Q26 28 34 32 Q30 38 22 38" fill="none" stroke={T} strokeWidth="1.4" />
      <rect x="18" y="44" width="30" height="4" rx="1" fill={R} {...linha} strokeWidth="1" />
    </g>
  ),
};

// Formas que já ficam boas sem girar (o resto vai na diagonal, como nas cartas do Canva).
const SEM_GIRAR = new Set(['shuriken', 'fuuma', 'tarja', 'bombaFumaca', 'bombaLuz', 'leque', 'gunbai', 'punho', 'soqueira', 'arco', 'besta', 'tonfa', 'nunchaku', 'fio']);

// Nome da arma → desenho. A primeira regra que bater vale.
const REGRAS = [
  [/desarmad|punho|soco/, 'punho'],
  [/aian|nakkuru|manopla|soqueira/, 'soqueira'],
  [/kousen|fio|arame/, 'fio'],
  [/fuuma/, 'fuuma'],
  [/shuriken/, 'shuriken'],
  [/kunai/, 'kunai'],
  [/senbon|agulha|nuibari/, 'senbon'],
  [/tarja|selo explosivo|kibaku/, 'tarja'],
  [/fumaca/, 'bombaFumaca'],
  [/luminosa|bomba/, 'bombaLuz'],
  [/besta/, 'besta'],
  [/arco/, 'arco'],
  [/gunbai/, 'gunbai'],
  [/leque/, 'leque'],
  [/nunchaku/, 'nunchaku'],
  [/tonfa/, 'tonfa'],
  [/\bsai\b/, 'sai'],
  [/chicote/, 'chicote'],
  [/corrente/, 'corrente'],
  [/foice|kama/, 'foice'],
  [/machado grande/, 'machadoGrande'],
  [/machado|kabutowari/, 'machado'],
  [/martelo/, 'martelo'],
  [/maca\b|maça/, 'maca'],
  [/tacape/, 'tacape'],
  [/clava/, 'clava'],
  [/bastao|bo\b/, 'bastao'],
  [/lanca|pique|yari/, 'lanca'],
  [/duas laminas/, 'duasLaminas'],
  [/florete/, 'florete'],
  [/cimitarra/, 'cimitarra'],
  [/espada grande|kubikiri|samehada|hiramekarei|shibuki|zanbato/, 'grande'],
  [/espada longa/, 'longa'],
  [/katana/, 'katana'],
  [/tanto|espada curta|wakizashi/, 'curta'],
  [/ninja-to|chokuto|kusanagi|kiba|ninjato/, 'reta'],
];
const POR_GRUPO = { desarmado: 'punho', leve: 'curta', mediana: 'reta', longa: 'lanca', pesada: 'grande', arremesso: 'kunai', disparo: 'arco', explosivo: 'tarja' };

const normal = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Qual desenho usar para esta arma (pelo nome; se não achar, pelo grupo). */
export function formaDaArma(arma) {
  const nome = normal(arma?.nome);
  const achou = REGRAS.find(([re]) => re.test(nome));
  return achou ? achou[1] : (POR_GRUPO[arma?.grupo] || 'reta');
}

/** Desenho da arma. `tamanho` em px. */
export default function ArteArma({ arma, tamanho = 40, className = '', title }) {
  const forma = formaDaArma(arma);
  const girar = !SEM_GIRAR.has(forma);
  return (
    <svg viewBox="0 0 64 64" width={tamanho} height={tamanho} className={`shrink-0 ${className}`} role="img" aria-label={title || arma?.nome || 'arma'}>
      {title && <title>{title}</title>}
      <g transform={girar ? 'rotate(-40 32 32)' : undefined}>{FORMAS[forma]}</g>
    </svg>
  );
}
