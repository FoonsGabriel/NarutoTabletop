// Fundo das telas da marca Sessão Zero (login e escolha do sistema): pergaminho ninja
// (guia de identidade no Canva, 25/11). Só CSS e SVG leves: sem imagem para baixar e sem animação.
export default function FundoSessaoZero({ children }) {
  return (
    <div className="sz-mapa relative min-h-screen overflow-hidden">
      {/* Bastão de madeira do rolo, à esquerda (só em telas largas) */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-y-0 left-0 hidden w-5 bg-gradient-to-r from-[#4a3220] via-[#7a5636] to-[#4a3220] shadow-[4px_0_10px_rgba(60,35,10,0.35)] lg:block" />
      {/* Montanhas em tinta, bem claras, no canto de baixo */}
      <svg aria-hidden="true" className="pointer-events-none fixed bottom-0 right-0 hidden h-56 w-[34rem] opacity-[0.13] md:block" viewBox="0 0 540 220">
        <path d="M0 220 L120 120 L170 150 L260 60 L330 120 L390 90 L540 200 L540 220 Z" fill="#1e1a17" />
        <path d="M180 220 L300 130 L360 160 L450 110 L540 170 L540 220 Z" fill="#1e1a17" opacity="0.6" />
      </svg>
      <div className="relative">{children}</div>
    </div>
  );
}
