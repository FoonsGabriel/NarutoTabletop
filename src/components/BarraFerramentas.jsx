import { useEffect, useState } from 'react';

/**
 * Barra de ferramentas da esquerda (design do Canva, etapa M2).
 * Só ferramentas que já existem, cada uma com nome:
 *   ✋ Mover (padrão) · 📏 Régua · 📍 Marcar · 🧭 Mesa (opções desta mesa)
 *   Mestre: 🌫️ Névoa · 🌳 Itens · 👤 NPCs (abrem o painel do Mestre no lugar certo).
 * PC: no meio da altura, com nome. Celular: só ícones, embaixo da voz.
 * `painelMesa` = conteúdo da janelinha "Opções da mesa" (vem do Room); `extra` = música tocando.
 */
export default function BarraFerramentas({ engineRef, isGM, onAbrirNoMenu, painelMesa, avisosMesa = '', extra = null }) {
  const [ferramenta, setFerramenta] = useState('mover'); // 'mover' | 'marcar' | 'regua' | 'limpar'
  const [mesaAberta, setMesaAberta] = useState(false);

  const escolher = (qual) => {
    setFerramenta(qual);
    engineRef.current?.marks?.setMode(qual !== 'mover', qual === 'grupo' ? 'selecionar' : qual);
  };

  // 🔲 Grupo: depois de selecionar, volta para Mover (aí é só arrastar um deles).
  const [selecionados, setSelecionados] = useState(0);
  useEffect(() => {
    const ouvir = (e) => {
      setSelecionados(e.detail?.quantos || 0);
      setFerramenta((atual) => {
        if (atual === 'grupo') engineRef.current?.marks?.setMode(false, 'marcar');
        return atual === 'grupo' ? 'mover' : atual;
      });
    };
    window.addEventListener('vtt:selecao', ouvir);
    return () => window.removeEventListener('vtt:selecao', ouvir);
  }, [engineRef]);

  // Esc volta para Mover.
  useEffect(() => {
    if (ferramenta === 'mover') return undefined;
    const esc = (e) => { if (e.key === 'Escape') escolher('mover'); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [ferramenta]); // eslint-disable-line react-hooks/exhaustive-deps

  const itens = [
    { id: 'mover', icone: '✋', nome: 'Mover', dica: 'Mover: arraste os bonecos e o mapa (ferramenta normal)', ativo: ferramenta === 'mover', onClick: () => escolher('mover') },
    { id: 'regua', icone: '📏', nome: ferramenta === 'regua' ? 'Medindo' : 'Régua', dica: 'Régua: arraste de um quadrado a outro para medir (diagonal conta 1 bloco; 1 bloco = 2 m). Todos veem por alguns segundos. Esc volta para Mover.', ativo: ferramenta === 'regua', onClick: () => escolher(ferramenta === 'regua' ? 'mover' : 'regua') },
    { id: 'grupo', icone: '🔲', nome: ferramenta === 'grupo' ? 'Arraste' : selecionados > 1 ? `Grupo ${selecionados}` : 'Grupo', dica: 'Grupo: arraste um retângulo em volta dos personagens; depois arraste UM deles e todos andam juntos (fora do combate). Atalho: Shift + arrastar no mapa. Esc ou clicar no mapa vazio desfaz.', ativo: ferramenta === 'grupo' || selecionados > 1, onClick: () => escolher(ferramenta === 'grupo' ? 'mover' : 'grupo') },
    { id: 'marcar', icone: '📍', nome: ferramenta === 'marcar' ? 'Marcando' : 'Marcar', dica: 'Marcar no mapa: toque = ping, arraste = seta (todos veem). Esc volta para Mover. Dica: toque duplo no mapa faz um ping rápido.', ativo: ferramenta === 'marcar', onClick: () => escolher(ferramenta === 'marcar' ? 'mover' : 'marcar') },
    ...(isGM ? [
      { id: 'nevoa', icone: '🌫️', nome: 'Névoa', dica: 'Névoa de guerra: revelar e cobrir partes do mapa', onClick: () => onAbrirNoMenu('mestre', 'nevoa') },
      { id: 'itens', icone: '🌳', nome: 'Itens', dica: 'Itens de cenário: árvores, fogueiras, conjuntos prontos', onClick: () => onAbrirNoMenu('mestre', 'itens') },
      { id: 'npcs', icone: '👤', nome: 'NPCs', dica: 'Bestiário: colocar inimigos e NPCs no mapa', onClick: () => onAbrirNoMenu('mestre', 'npcs') },
      { id: 'limpar', icone: '🧹', nome: ferramenta === 'limpar' ? 'Limpando' : 'Limpar', dica: 'Limpar: arraste um retângulo no mapa e os itens de cenário dentro dele somem (árvores, pedras, barris, clones). Personagens e NPCs ficam. Esc volta para Mover.', ativo: ferramenta === 'limpar', onClick: () => escolher(ferramenta === 'limpar' ? 'mover' : 'limpar') },
    ] : []),
    { id: 'mesa', icone: '🧭', nome: 'Mesa', dica: 'Opções desta mesa: zona de perigo, ir para um lugar do mapa, mover direto (Mestre), medir conexão', ativo: mesaAberta, onClick: () => setMesaAberta((v) => !v), avisos: avisosMesa },
  ];

  return (
    <div className="pointer-events-none absolute left-2 top-28 z-10 flex items-start gap-2 md:left-[calc(var(--vtt-left,0px)+0.5rem)] md:top-1/2 md:-translate-y-1/2">
      <div className="pointer-events-auto flex flex-col items-start gap-1">
        <div className="flex flex-col gap-1 rounded-lg border border-zinc-700 bg-zinc-950/90 p-1 shadow-xl backdrop-blur">
          {itens.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              title={item.dica}
              className={`relative flex h-10 w-10 flex-col items-center justify-center gap-0.5 rounded-md border text-base leading-none transition-colors md:h-12 md:w-14 ${item.ativo ? 'border-red-600 bg-red-950/70 text-red-100' : 'border-transparent text-zinc-200 hover:border-zinc-600 hover:bg-zinc-800'}`}
            >
              <span>{item.icone}</span>
              <span className="hidden text-[9px] font-bold uppercase tracking-wide md:block">{item.nome}</span>
              {item.avisos ? <span className="absolute -right-1 -top-1 text-[10px]">{item.avisos}</span> : null}
            </button>
          ))}
        </div>
        {extra}
      </div>
      {mesaAberta && (
        <div className="pointer-events-auto rounded-lg border border-zinc-700 bg-zinc-950/95 p-1.5 shadow-xl">
          <div className="mb-1 flex items-center justify-between gap-2 px-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">🧭 Opções da mesa</p>
            <button type="button" onClick={() => setMesaAberta(false)} className="px-1 text-xs text-zinc-400 hover:text-white" title="Fechar">✕</button>
          </div>
          {painelMesa}
        </div>
      )}
    </div>
  );
}
