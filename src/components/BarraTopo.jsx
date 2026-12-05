import { useEffect, useState } from 'react';
import { figuraAtualUrl } from '../canvas/VersoesSkin.js';
import Configuracoes from './Configuracoes';
import UndoButton from './UndoButton.jsx';
import BotaoGravar from './BotaoGravar.jsx';
import { supabase } from '../services/supabase/client';
import { personagensDaLive } from '../services/Live';

/**
 * Barra do topo da mesa (design do Canva, etapa M1):
 * ☰ Menu · selo + nome da mesa · Rodada | botões COM NOME | retratos dos jogadores · Sair.
 * Nada some: Cena, Mapas e Música só abrem o ☰ já no lugar certo (Ambientação).
 * No celular ficam só os ícones (a tela do celular é a etapa M6).
 */
export default function BarraTopo({
  roomData, isGM, engineRef, combatState, unread, panelOpen, onToggleMenu, onAbrirNoMenu,
  obterLayoutLive, liveTodos, saiuDaLive, onAbrirLive, onVerLive, onSair,
}) {
  const rodada = combatState?.active ? (combatState.round || 1) : null;
  // O Mestre pode deixar os jogadores gravarem (o vídeo sai do PC deles, não do PC do Mestre).
  const jogadoresGravam = Boolean(roomData?.hud_settings?.jogadores_gravam);
  const liberarGravacao = {
    valor: jogadoresGravam,
    mudar: async (valor) => {
      const { data } = await supabase.from('rooms').select('hud_settings').eq('id', roomData.id).single();
      const { error } = await supabase.from('rooms').update({ hud_settings: { ...(data?.hud_settings || {}), jogadores_gravam: valor } }).eq('id', roomData.id);
      if (error) alert('Não deu para mudar: ' + error.message);
    },
  };

  return (
    <div className="faixa-bandana z-40 flex h-12 shrink-0 items-center gap-2 px-2 md:h-14 md:px-3">

      {/* Esquerda: menu, nome da mesa, rodada */}
      <div className="flex min-w-0 flex-1 items-center gap-2 md:flex-none">
        <BotaoBarra
          icone={panelOpen ? '✕' : '☰'} nome="Menu" ativo={panelOpen} onClick={onToggleMenu}
          title={panelOpen ? 'Fechar o menu' : 'Menu: chat, painel do Mestre, prêmios, regras da mesa e guia'}
          selo={!panelOpen && unread > 0 ? (unread > 9 ? '9+' : unread) : null}
        />

        <h1 className="titulo-shinobi flex min-w-0 items-center gap-2 text-lg text-zinc-50 md:text-xl">
          <span className="hanko h-6 w-6 shrink-0 text-sm md:h-7 md:w-7 md:text-base" aria-hidden="true">忍</span>
          <span className="truncate md:max-w-[14rem] lg:max-w-[20rem]">{roomData ? roomData.name : 'Carregando Mesa...'}</span>
          {isGM && (
            <span className="hidden shrink-0 rounded border border-red-700 bg-red-950/70 px-2 py-0.5 font-sans text-xs font-extrabold text-red-200 sm:inline">
              Mestre
            </span>
          )}
        </h1>

        {rodada && (
          <span className="shrink-0 rounded-full border border-red-700 bg-red-950/60 px-2.5 py-0.5 text-xs font-extrabold text-red-200" title="Rodada do combate">
            <span className="hidden sm:inline">Rodada </span>{rodada}
          </span>
        )}
      </div>

      {/* Meio: botões com nome */}
      <div className="flex shrink-0 items-center gap-1 md:mx-auto">
        {isGM && (
          <>
            <span className="hidden items-center gap-1 md:flex">
              <BotaoBarra icone="🏯" nome="Cena" onClick={() => onAbrirNoMenu('mestre', 'cena')} title="Clima, horário, luzes e terreno do mapa" />
              <BotaoBarra icone="🗺️" nome="Mapas" onClick={() => onAbrirNoMenu('mestre', 'mapas')} title="Biblioteca de mapas: trocar, subir e montar mapas" />
              <BotaoBarra icone="🎵" nome="Música" onClick={() => onAbrirNoMenu('mestre', 'musica')} title="Música da mesa (toca para todos)" />
            </span>
            <span className="hidden md:block">
              <BotaoGravar engineRef={engineRef} gmId={roomData?.gm_id} obterLayout={obterLayoutLive} jogadores={liberarGravacao} />
            </span>
            <span className="hidden md:block">
              <BotaoBarra icone="🎬" nome={liveTodos ? 'Live (todos)' : 'Live'} onClick={onAbrirLive}
                title="Tela de gravação: mesa de um lado, câmeras e personagens do outro, sem botões" />
            </span>
            <UndoButton />
          </>
        )}
        {!isGM && jogadoresGravam && (
          <span className="hidden md:block">
            <BotaoGravar engineRef={engineRef} gmId={roomData?.gm_id} obterLayout={obterLayoutLive} ehJogador />
          </span>
        )}
        {!isGM && liveTodos && saiuDaLive && (
          <BotaoBarra icone="🎬" nome="Ver a live" onClick={onVerLive} title="Voltar para a tela de gravação do Mestre" />
        )}
        <Configuracoes rotulo="Opções" className="py-1.5 text-sm" />
      </div>

      {/* Direita: retratos dos jogadores e Sair */}
      <div className="flex shrink-0 items-center gap-2">
        <RetratosJogadores engineRef={engineRef} gmId={roomData?.gm_id} />
        <button
          type="button"
          onClick={onSair}
          title="Sair da mesa e voltar ao lobby"
          className="shrink-0 rounded border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-sm font-bold transition-colors hover:bg-zinc-700"
        >
          Sair
        </button>
      </div>
    </div>
  );
}

/** Botão da barra: ícone com o nome ao lado (no celular só o ícone). */
function BotaoBarra({ icone, nome, onClick, title, ativo = false, selo = null }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`relative flex shrink-0 items-center gap-1.5 rounded border px-2.5 py-1.5 text-sm font-bold transition-colors ${ativo ? 'border-red-700 bg-red-950/60 text-red-200' : 'border-zinc-700 bg-zinc-800/80 text-zinc-200 hover:border-red-600 hover:text-zinc-50'}`}
    >
      <span className="leading-none">{icone}</span>
      <span className="hidden text-xs md:inline">{nome}</span>
      {selo != null && (
        <span className="absolute -right-1.5 -top-1.5 min-w-[1.1rem] rounded-full bg-red-600 px-1 text-[10px] leading-[1.1rem] text-white">{selo}</span>
      )}
    </button>
  );
}

/**
 * Retratos dos personagens dos jogadores (só no PC). Tocar leva a câmera até o boneco.
 * Leve: lê o que o mapa já tem em memória quando uma ficha muda (e a cada 5 s, por garantia).
 */
function RetratosJogadores({ engineRef, gmId }) {
  const [lista, setLista] = useState([]);

  useEffect(() => {
    const ler = () => {
      const engine = engineRef.current;
      const nova = personagensDaLive(engine, gmId).map((p) => {
        const ficha = engine?.characters?.[p.id];
        return { ...p, figura: figuraAtualUrl(ficha) || ficha?.avatar_url || '' };
      });
      setLista((atual) => (JSON.stringify(atual) === JSON.stringify(nova) ? atual : nova));
    };
    ler();
    window.addEventListener('vtt:character', ler);
    const relogio = setInterval(ler, 5000);
    return () => { window.removeEventListener('vtt:character', ler); clearInterval(relogio); };
  }, [engineRef, gmId]);

  if (!lista.length) return null;

  const focar = (p) => {
    const engine = engineRef.current;
    const token = Object.values(engine?.tokens || {}).find((t) => t?.data?.character_id === p.id);
    if (token) engine.centerOn(token.container.x, token.container.y);
  };

  const MAX = 6;
  const visiveis = lista.slice(0, MAX);
  const resto = lista.length - visiveis.length;

  return (
    <div className="hidden items-center -space-x-1.5 lg:flex">
      {visiveis.map((p) => {
        const pct = Math.max(0, Math.min(1, p.vida / p.vidaMax));
        const caido = p.vida <= 0;
        return (
          <button
            key={p.id}
            type="button"
            onClick={() => focar(p)}
            title={`${p.nome} · Vida ${p.vida}/${p.vidaMax} · Chakra ${p.chakra}/${p.chakraMax}`}
            className={`relative h-9 w-9 shrink-0 rounded-full transition-transform hover:z-10 hover:scale-110 ${caido ? 'grayscale' : ''}`}
          >
            <span
              className="block h-full w-full overflow-hidden rounded-full border-2 border-red-700 bg-zinc-800 bg-cover"
              style={p.figura ? { backgroundImage: `url("${p.figura}")`, backgroundSize: '220%', backgroundPosition: '50% 8%' } : undefined}
            >
              {!p.figura && <span className="flex h-full items-center justify-center text-[11px] font-black text-zinc-200">{p.nome.slice(0, 2).toUpperCase()}</span>}
            </span>
            <span className="absolute inset-x-1 -bottom-0.5 h-1 overflow-hidden rounded-full bg-black/80">
              <span className={`block h-full ${pct > 0.5 ? 'bg-emerald-500' : pct > 0.25 ? 'bg-amber-500' : 'bg-red-600'}`} style={{ width: `${pct * 100}%` }} />
            </span>
          </button>
        );
      })}
      {resto > 0 && (
        <span className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-zinc-700 bg-zinc-800 text-[11px] font-black text-zinc-300" title={lista.slice(MAX).map((p) => p.nome).join(', ')}>
          +{resto}
        </span>
      )}
    </div>
  );
}
