import { useEffect, useState } from 'react';
import { definirMapa3D } from '../services/Mapa3D';

/**
 * Barra de ferramentas da esquerda (design do Canva, etapa M2).
 * Só ferramentas do mapa. Painéis ficam no ☰ e configurações no ⚙️.
 * PC: no meio da altura, com nome. Celular: só ícones, embaixo da voz.
 * `lugares` = lista "Ir para" dos mapas grandes; `extra` = música tocando.
 */
export default function BarraFerramentas({ engineRef, isGM, perigo = false, onPerigo, lugares = [], onIrPara, em3d = false, extra = null }) {
  const [ferramenta, setFerramenta] = useState('mover'); // 'mover' | 'marcar' | 'regua' | 'limpar'
  const [lugaresAbertos, setLugaresAbertos] = useState(false);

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
      { id: 'limpar', icone: '🧹', nome: ferramenta === 'limpar' ? 'Limpando' : 'Limpar', dica: 'Limpar: arraste um retângulo no mapa e os itens de cenário dentro dele somem (árvores, pedras, barris, clones). Personagens e NPCs ficam. Esc volta para Mover.', ativo: ferramenta === 'limpar', onClick: () => escolher(ferramenta === 'limpar' ? 'mover' : 'limpar') },
    ] : []),
    { id: 'perigo', icone: '☠️', nome: 'Perigo', dica: 'Mostra onde os inimigos conseguem atacar no próximo turno. Vermelho: corpo a corpo. Laranja: à distância.', ativo: perigo, onClick: onPerigo },
    { id: 'mapa3d', icone: em3d ? '🗺️' : '🧊', nome: em3d ? 'Ver 2D' : 'Ver 3D', dica: em3d ? 'Volta ao mapa visto de cima (mais leve)' : 'Mostra o mapa em 3D, só na sua tela (em teste)', ativo: false, onClick: () => definirMapa3D(!em3d) },
    ...(lugares.length ? [{ id: 'ir', icone: '🧭', nome: 'Ir para', dica: 'Leva a câmera até um lugar do mapa (só na sua tela)', ativo: lugaresAbertos, onClick: () => setLugaresAbertos((v) => !v) }] : []),
  ];

  return (
    <div className="pointer-events-none absolute left-2 top-28 z-10 flex items-start gap-2 md:left-[calc(var(--vtt-left,0px)+0.5rem)] md:top-1/2 md:-translate-y-1/2">
      <div className="pointer-events-auto flex flex-col items-start gap-1">
        <div className="flex flex-col gap-1 rounded-lg border border-zinc-700 bg-zinc-950/90 p-1 shadow-xl">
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
            </button>
          ))}
        </div>
        {em3d && isGM && (
          <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('vtt:montar3d'))}
            title="Montar o mapa com peças 3D: árvores, muros, casas, móveis"
            className="rounded-lg border border-zinc-700 bg-zinc-950/90 px-2 py-1.5 text-xs font-bold text-zinc-200 shadow-xl hover:bg-zinc-800 md:w-full">🧱<span className="hidden md:inline"> Montar</span></button>
        )}
        {em3d && (
          <div className="flex gap-1 rounded-lg border border-zinc-700 bg-zinc-950/90 p-1 shadow-xl md:w-full" title="Girar a câmera. No PC: arraste com o botão direito. No celular: torça com dois dedos.">
            {[['↺', 'Girar para a esquerda', -1], ['↻', 'Girar para a direita', 1]].map(([icone, nome, lado]) => (
              <button key={nome} type="button" aria-label={nome} onClick={() => engineRef.current?.vista3d?.girar(lado * (Math.PI / 4))}
                className="h-8 flex-1 rounded-md px-1 text-lg leading-none text-zinc-200 hover:bg-zinc-800">{icone}</button>
            ))}
          </div>
        )}
        {extra}
      </div>
      {lugaresAbertos && lugares.length > 0 && (
        <div className="pointer-events-auto flex max-h-[60vh] flex-col gap-0.5 overflow-y-auto rounded-lg border border-zinc-700 bg-zinc-950/95 p-1.5 shadow-xl">
          {lugares.map((l) => (
            <button key={l.nome} type="button" onClick={() => { onIrPara(l); setLugaresAbertos(false); }}
              className="rounded px-3 py-1.5 text-left text-xs font-bold text-zinc-200 hover:bg-zinc-800">{l.nome}</button>
          ))}
        </div>
      )}
    </div>
  );
}
