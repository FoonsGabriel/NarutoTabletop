import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FichaPersonagem as CharacterSheet,
  PainelCombate as CombatTracker,
  PainelNpcs as NpcPanel,
  Guia as TutorialPanel,
  PainelPremios as RewardsPanel,
  itensLiberaveis,
} from '../sistemas/shinobi/Index.js'; // porta de entrada do sistema
import { supabase } from '../services/supabase/client';
import { buildRollRow, formatFormula, rollDice } from '../services/Rolls';
import DiceHistory from './DiceHistory.jsx';
import { animar } from '../services/Animacoes';
import MapLibrary from './MapLibrary.jsx';
import ScenePanel from './ScenePanel.jsx';
import FogPanel from './FogPanel.jsx';
import ScenesPanel from './ScenesPanel.jsx';
import MusicPanel from './MusicPanel.jsx';
import Chatbot from './Chatbot.jsx';
import PedidosFicha, { usePedidosFicha } from './PedidosFicha.jsx';
import RegrasMesaPanel from './RegrasMesaPanel.jsx';

const CHAT_LIMIT = 100;
const ROLL_HISTORY_LIMIT = 300;
const DICE_OPTIONS = [4, 6, 8, 10, 12, 20, 100];

/**
 * Painéis da sala:
 *  - Menu ☰ (gaveta à esquerda): Chat, Guia e Regras; o Mestre também tem Ambientação, Tokens, Prêmios e
 *    Pedidos de ficha. Embaixo: Fichas, Câmera/fone/microfone e Chatbot (PLANEJAMENTO-IA seção 10).
 *  - Botões flutuantes no canto do mapa: 📋 Ficha, ⚔️ Combate e 🎲 Dados, cada um abre uma janela.
 * Tudo continua montado quando fechado, para o chat e a ficha não perderem o que estava aberto.
 */
export default function Sidebar({
  roomId, playerId, playerName, isGM = false, onTriggerRoll,
  menuOpen = false, onCloseMenu, onUnreadChange, pedido = null,
}) {
  const [section, setSection] = useState('chat');
  const [abertas, setAbertas] = useState({}); // painel do Mestre: quais quadros estão abertos
  const [abaFicha, setAbaFicha] = useState(null); // { aba, n }: abrir a ficha numa aba (Jutsus = Poderes)

  // Botões da barra do topo (Cena, Mapas, Música): abrem o menu já na aba e no quadro certos.
  useEffect(() => {
    if (!pedido) return undefined;
    const secao = ['ambiente', 'tokens'].includes(pedido.secao) ? 'mestre' : pedido.secao;
    setSection(secao);
    if (!pedido.alvo) return undefined;
    if (secao === 'mestre') setAbertas((atual) => ({ ...atual, [pedido.alvo]: true }));
    const t = setTimeout(() => {
      const el = document.getElementById(`vtt-${pedido.alvo}`);
      if (!el) return;
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      el.classList.add('ring-2', 'ring-red-600');
      setTimeout(() => el.classList.remove('ring-2', 'ring-red-600'), 1200);
    }, 60);
    return () => clearTimeout(t);
  }, [pedido]);
  const [openWindow, setOpenWindow] = useState(null); // 'ficha' | 'combate' | 'dados' | null
  const activeTab = menuOpen && section === 'chat' ? 'chat' : null; // para rolar o chat ao abrir

  // Espaço ocupado nas laterais (no PC): o menu de turno se encaixa no meio, sem ficar coberto.
  useEffect(() => {
    const root = document.documentElement.style;
    root.setProperty('--vtt-left', menuOpen ? '22rem' : '0px');
    root.setProperty('--vtt-right', openWindow ? '29rem' : '4.75rem');
    return () => { root.setProperty('--vtt-left', '0px'); root.setProperty('--vtt-right', '0px'); };
  }, [menuOpen, openWindow]);
  const [unread, setUnread] = useState(0);
  const [chat, setChat] = useState(false);
  const pedidosFicha = usePedidosFicha(roomId, isGM);

  // ---------------- Chat ----------------
  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState('');
  const chatEndRef = useRef(null);

  // ---------------- Dados ----------------
  const [rolls, setRolls] = useState([]);
  const [diceCount, setDiceCount] = useState(2);
  const [diceSides, setDiceSides] = useState(8);
  const [modifier, setModifier] = useState(0);
  const [gmSecret, setGmSecret] = useState(true); // rolagens do Mestre começam secretas

  const upsertRoll = useCallback((roll) => {
    setRolls((current) => [...current.filter((item) => item.id !== roll.id), roll]);
  }, []);

  // Carrega chat + histórico e escuta tudo em tempo real.
  useEffect(() => {
    let active = true;

    // Chat: as 100 MAIS RECENTES (antes vinham as 50 mais antigas).
    supabase
      .from('room_messages')
      .select('*')
      .eq('room_id', roomId)
      .order('created_at', { ascending: false })
      .limit(CHAT_LIMIT)
      .then(({ data, error }) => {
        if (!active) return;
        if (error) console.error('Erro ao carregar chat:', error);
        else setMessages((data || []).reverse());
      });

    supabase
      .from('room_rolls')
      .select('*')
      .eq('room_id', roomId)
      .order('created_at', { ascending: false })
      .limit(ROLL_HISTORY_LIMIT)
      .then(({ data, error }) => {
        if (!active) return;
        if (error) console.error('Erro ao carregar histórico de dados:', error);
        else setRolls(data || []);
      });

    const channel = supabase
      .channel(`sidebar_${roomId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'room_messages', filter: `room_id=eq.${roomId}` },
        (payload) => {
          setMessages((prev) => (prev.some((msg) => msg.id === payload.new.id) ? prev : [...prev, payload.new]));
          setUnread((n) => n + 1);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'room_rolls', filter: `room_id=eq.${roomId}` },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            setRolls((current) => current.filter((roll) => roll.id !== payload.old.id));
          } else {
            upsertRoll(payload.new);
          }
        }
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [roomId, upsertRoll]);

  // Rola o chat para a última mensagem; com o chat aberto, nada fica "não lido".
  useEffect(() => {
    if (activeTab === 'chat') {
      chatEndRef.current?.scrollIntoView({ block: 'end' });
      const nova = chatEndRef.current?.previousElementSibling;
      if (nova) animar((gsap) => gsap.fromTo(nova, { opacity: 0, x: -14 }, { opacity: 1, x: 0, duration: 0.3, ease: 'power2.out', clearProps: 'transform,opacity' }));
      setUnread(0);
    }
  }, [messages, activeTab]);

  // O número no ☰ soma o chat não lido e (para o Mestre) os pedidos de ficha esperando.
  const pendentesFicha = isGM ? pedidosFicha.pedidos.length : 0;
  useEffect(() => { onUnreadChange?.(unread + pendentesFicha); }, [unread, pendentesFicha, onUnreadChange]);

  // Aba ativa do painel da direita: Jutsus é a ficha aberta em Poderes.
  const [abaAtiva, setAbaAtiva] = useState(null);
  useEffect(() => {
    if (!openWindow) setAbaAtiva(chat ? 'ia' : null);
    else if (!chat) setAbaAtiva((atual) => (atual === 'ia' ? openWindow : atual));
  }, [openWindow, chat]);
  const abrirAba = (id) => {
    if (id === 'ia') { setChat(true); setAbaAtiva('ia'); return; }
    if (abaAtiva === id && openWindow) { setOpenWindow(null); setAbaAtiva(null); return; }
    setAbaAtiva(id);
    if (id === 'jutsus' || id === 'ficha') {
      setAbaFicha({ aba: id === 'jutsus' ? 'poderes' : 'identidade', n: Date.now() });
      setOpenWindow('ficha');
    } else setOpenWindow(id);
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    const messageContent = inputText.trim();
    if (!messageContent) return;

    setInputText('');

    const { data, error } = await supabase
      .from('room_messages')
      .insert({
        room_id: roomId,
        player_name: playerName || 'Jogador',
        message: messageContent,
        is_roll: false,
      })
      .select('*')
      .single();

    if (error) {
      alert('Erro ao enviar mensagem: ' + error.message);
      setInputText(messageContent);
      return;
    }

    // Mostra na hora para quem enviou, sem depender do Realtime.
    setMessages((prev) => (prev.some((msg) => msg.id === data.id) ? prev : [...prev, data]));
  };

  /**
   * Rolagem central: usada pelo painel de dados e pela ficha.
   * Anima na tela, salva no histórico (room_rolls) e respeita o modo secreto do Mestre.
   */
  const performRoll = useCallback(async ({ label, count, sides, modifier: mod = 0, secreto = false }) => {
    const dice = rollDice(count, sides);
    const isSecret = isGM && (gmSecret || secreto); // secreto: ex. iniciativa de NPC oculto
    const row = buildRollRow({ roomId, playerId, playerName, label, sides, dice, modifier: mod, isSecret });

    onTriggerRoll?.({
      label: isSecret ? `🔒 ${row.label || 'Rolagem secreta'}` : row.label,
      formula: row.formula,
      sides: row.sides,
      rolls: dice,
      finalResult: row.total,
      playerName: row.player_name,
    });

    const { data, error } = await supabase.from('room_rolls').insert(row).select('*').single();

    if (error) {
      console.error('Erro ao salvar rolagem:', error);
      alert('A rolagem não foi salva no histórico: ' + error.message);
      return null;
    }

    upsertRoll(data);
    return data;
  }, [roomId, playerId, playerName, isGM, gmSecret, onTriggerRoll, upsertRoll]);

  const handleRevealRoll = async (rollId) => {
    const { data, error } = await supabase
      .from('room_rolls')
      .update({ is_secret: false })
      .eq('id', rollId)
      .select('*')
      .single();

    if (error) {
      alert('Erro ao revelar rolagem: ' + error.message);
      return;
    }

    upsertRoll(data);
  };

  const liberaveis = useMemo(() => (isGM ? itensLiberaveis() : []), [isGM]);

  const sections = [
    { id: 'chat', icon: '💬', label: 'Chat' },
    ...(isGM ? [{ id: 'mestre', icon: '🎴', label: 'Mestre' }, { id: 'recompensas', icon: '🎁', label: 'Prêmios' }] : []),
    { id: 'regras', icon: '📜', label: 'Regras' },
    { id: 'guia', icon: '📚', label: 'Guia' },
    ...(isGM ? [{ id: 'pedidos', icon: '📨', label: 'Pedidos', badge: pedidosFicha.pedidos.length }] : []),
  ];

  return (
    <>
      {/* ================= MENU ☰ (gaveta) ================= */}
      {menuOpen && <div className="absolute inset-0 z-20 bg-black/40 md:hidden" onClick={onCloseMenu} />}
      <aside className={`absolute inset-y-0 left-0 z-30 flex w-full max-w-[22rem] flex-col border-r border-zinc-800 bg-zinc-900 text-zinc-100 shadow-2xl ${menuOpen ? '' : 'hidden'}`}>
        <div className="flex items-stretch overflow-x-auto border-b border-zinc-800">
          {sections.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`relative flex min-w-[2.9rem] flex-1 flex-col items-center gap-0.5 py-2 text-[10px] font-bold transition-colors ${section === item.id ? 'border-b-2 border-red-500 bg-zinc-800 text-red-400' : 'text-zinc-400 hover:text-white'}`}
            >
              <span className="text-base leading-none">{item.icon}</span>
              {item.badge > 0 && <span className="absolute right-1 top-1 min-w-[1rem] rounded-full bg-red-600 px-1 text-[9px] leading-4 text-white">{item.badge}</span>}
              {item.label}
            </button>
          ))}
          <button type="button" onClick={onCloseMenu} className="px-3 text-zinc-500 hover:text-white" title="Fechar o menu">✕</button>
        </div>

        {/* ---------- Chat ---------- */}
        {section === 'chat' && (
          <div className="flex flex-1 flex-col overflow-hidden">
            <div className="flex flex-1 flex-col space-y-3 overflow-y-auto p-4">
              {messages.length === 0 && <p className="text-center text-xs text-zinc-500">Nenhuma mensagem ainda.</p>}
              {messages.map((msg) => (
                // Cartão de mensagem (design da mesa no Canva): papel, faixa colorida à esquerda, nome e hora.
                <div
                  key={msg.id}
                  className={`rounded-[3px] border border-[#d8c39a] border-l-4 bg-[#fbf4e4] px-3 py-2 text-sm text-[#1e1a17] shadow-[0_2px_6px_rgba(0,0,0,0.25)] ${msg.is_roll ? 'border-l-[#b3261e]' : 'border-l-[#4f7a3a]'}`}
                >
                  <div className="mb-0.5 flex items-baseline justify-between gap-2">
                    <span className={`truncate text-[11px] font-extrabold uppercase tracking-wider ${msg.is_roll ? 'text-[#b3261e]' : 'text-[#4f7a3a]'}`}>
                      {msg.is_roll ? '🎲 ' : ''}{msg.player_name}
                    </span>
                    {msg.created_at && (
                      <span className="shrink-0 text-[10px] text-[#6b4a2e]">
                        {new Date(msg.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    )}
                  </div>
                  <p className="break-words leading-snug">{msg.message}</p>
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>

            <form onSubmit={handleSendMessage} className="flex gap-2 border-t border-zinc-800 p-3">
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="Digite sua mensagem..."
                className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-red-500 focus:outline-none"
              />
              <button type="submit" className="rounded bg-red-600 px-4 py-2 text-sm font-bold transition-colors hover:bg-red-700">
                Enviar
              </button>
            </form>
          </div>
        )}

        {/* ---------- Painel do Mestre (M5): tudo num lugar só, com títulos ---------- */}
        {section === 'mestre' && isGM && (
          <div className="flex-1 space-y-2 overflow-y-auto p-3">
            {SECOES_MESTRE.map((secao) => (
              <div key={secao.id} id={`vtt-${secao.id}`} className="scroll-mt-2 overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950">
                <button
                  type="button"
                  onClick={() => setAbertas((atual) => ({ ...atual, [secao.id]: !atual[secao.id] }))}
                  className={`flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors ${abertas[secao.id] ? 'bg-zinc-800' : 'hover:bg-zinc-900'}`}
                >
                  <span className="text-xl leading-none">{secao.icone}</span>
                  <span className="min-w-0 flex-1">
                    <span className="titulo-shinobi block text-base leading-tight text-zinc-50">{secao.titulo}</span>
                    <span className="block truncate text-[11px] text-zinc-500">{secao.dica}</span>
                  </span>
                  <span className="text-xs text-zinc-500">{abertas[secao.id] ? '▲' : '▼'}</span>
                </button>
                {abertas[secao.id] && (
                  <div className="border-t border-zinc-800 p-2">
                    {secao.id === 'mapas' && <MapLibrary roomId={roomId} />}
                    {secao.id === 'cena' && <ScenePanel roomId={roomId} parts={['env', 'lights', 'terrain', 'map']} />}
                    {secao.id === 'nevoa' && <FogPanel roomId={roomId} />}
                    {secao.id === 'musica' && <MusicPanel roomId={roomId} />}
                    {secao.id === 'npcs' && <div className="flex h-[32rem] flex-col overflow-hidden rounded-md"><NpcPanel roomId={roomId} playerId={playerId} playerName={playerName} onRoll={performRoll} /></div>}
                    {secao.id === 'itens' && <ScenePanel roomId={roomId} parts={['props']} />}
                    {secao.id === 'cenas' && <ScenesPanel roomId={roomId} />}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {section === 'recompensas' && isGM && <RewardsPanel roomId={roomId} />}

        {/* ---------- Guia rápido das regras (todos) ---------- */}
        {section === 'guia' && <TutorialPanel isGM={isGM} />}

        {/* ---------- Regras ---------- */}
        {section === 'regras' && (
          <div className="flex-1 space-y-3 overflow-y-auto p-3">
            <RegrasMesaPanel roomId={roomId} isGM={isGM} playerId={playerId} liberaveis={liberaveis} />
            <p className="pt-1 text-[10px] font-bold uppercase tracking-wider text-zinc-500">Como a mesa funciona</p>
            <RulesPanel roomId={roomId} isGM={isGM} />
            {isGM && <ScenePanel roomId={roomId} parts={['hud']} />}
          </div>
        )}

        {section === 'pedidos' && isGM && (
          <PedidosFicha pedidos={pedidosFicha.pedidos} erro={pedidosFicha.erro} recarregar={pedidosFicha.carregar} />
        )}

      </aside>
      {chat && <Chatbot onClose={() => setChat(false)} papel={isGM ? 'mestre' : 'mesa'} roomId={roomId} jogadorId={playerId} />}

      {/* ================= Abas da direita (M3) ================= */}
      {/* Cada aba tem nome; com uma janela aberta, as abas também aparecem no alto dela. */}
      <div className="absolute right-2 top-2 z-20 flex flex-col gap-1 rounded-lg border border-zinc-700 bg-zinc-950/90 p-1 shadow-xl">
        {ABAS_DIREITA.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => abrirAba(item.id)}
            title={item.dica}
            className={`flex h-11 w-11 flex-col items-center justify-center gap-0.5 rounded-md border text-lg leading-none transition-colors md:h-12 md:w-14 ${abaAtiva === item.id ? 'border-red-600 bg-red-950/70' : 'border-transparent hover:border-zinc-600 hover:bg-zinc-800'}`}
          >
            <span>{item.icon}</span>
            <span className="text-[8px] font-bold uppercase tracking-wide text-zinc-300 md:text-[9px]">{item.label}</span>
          </button>
        ))}
      </div>

      {/* ================= Janelas ================= */}
      <FloatWindow abas={<AbasJanela ativa={abaAtiva} onAbrir={abrirAba} />} open={openWindow === 'ficha'} onClose={() => setOpenWindow(null)}>
        <CharacterSheet roomId={roomId} playerId={playerId} playerName={playerName} onRoll={performRoll} abaPedida={abaFicha} />
      </FloatWindow>

      <FloatWindow abas={<AbasJanela ativa={abaAtiva} onAbrir={abrirAba} />} open={openWindow === 'pericias'} onClose={() => setOpenWindow(null)}>
        {/* Só monta quando aberta (a ficha completa já fica montada na aba Ficha). */}
        {openWindow === 'pericias' && <CharacterSheet roomId={roomId} playerId={playerId} playerName={playerName} onRoll={performRoll} modo="pericias" />}
      </FloatWindow>

      <FloatWindow abas={<AbasJanela ativa={abaAtiva} onAbrir={abrirAba} />} open={openWindow === 'combate'} onClose={() => setOpenWindow(null)}>
        <CombatTracker roomId={roomId} playerId={playerId} isGM={isGM} onRoll={performRoll} />
      </FloatWindow>

      <FloatWindow abas={<AbasJanela ativa={abaAtiva} onAbrir={abrirAba} />} open={openWindow === 'dados'} onClose={() => setOpenWindow(null)}>
        <div className="flex flex-1 flex-col overflow-hidden">
          <div className="space-y-3 border-b border-zinc-800 p-3">
            <div className="grid grid-cols-7 gap-1">
              {DICE_OPTIONS.map((sides) => (
                <button
                  key={sides}
                  onClick={() => setDiceSides(sides)}
                  className={`rounded-[3px] border py-1.5 text-xs font-extrabold shadow-[0_2px_0_rgba(0,0,0,0.25)] transition-colors ${diceSides === sides ? 'border-[#7d1a14] bg-[#b3261e] text-[#fbf4e4]' : 'border-[#d8c39a] bg-[#fbf4e4] text-[#1e1a17] hover:bg-[#f1e3c4]'}`}
                >
                  d{sides}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="flex items-center justify-between gap-2 text-zinc-400">
                Qtd.
                <input type="number" min="1" max="50" value={diceCount} onChange={(e) => setDiceCount(Number(e.target.value))} className="w-14 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-center text-white" />
              </label>
              <label className="flex items-center justify-between gap-2 text-zinc-400">
                Mod.
                <input type="number" value={modifier} onChange={(e) => setModifier(Number(e.target.value))} className="w-14 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-center text-white" />
              </label>
            </div>

            {isGM && (
              <label className={`flex cursor-pointer items-center gap-2 rounded border px-2 py-1.5 text-xs font-bold ${gmSecret ? 'border-amber-800 bg-amber-950/30 text-amber-300' : 'border-zinc-700 text-zinc-400'}`}>
                <input type="checkbox" checked={gmSecret} onChange={(e) => setGmSecret(e.target.checked)} />
                {gmSecret ? '🔒 Rolagens secretas (só você vê)' : '👁 Rolagens públicas'}
              </label>
            )}

            <div className="grid grid-cols-[1fr_auto] gap-2">
              <button
                onClick={() => performRoll({ label: `Rolagem ${formatFormula(diceCount, diceSides, modifier)}`, count: diceCount, sides: diceSides, modifier })}
                className="rounded-[3px] bg-[#b3261e] py-2.5 font-bold uppercase tracking-wide text-[#fbf4e4] shadow-[0_3px_0_#7d1a14] transition-colors hover:bg-[#931f18]"
              >
                🎲 Rolar {formatFormula(diceCount, diceSides, modifier)}
              </button>
              <button
                onClick={() => performRoll({ label: 'Teste 2d8', count: 2, sides: 8, modifier: 0 })}
                className="rounded-lg border border-zinc-700 px-3 text-xs font-bold text-zinc-300 hover:border-red-600"
                title="O teste padrão do Shinobi no Sho"
              >
                2d8
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3">
            <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-zinc-500">Histórico por jogador</p>
            <DiceHistory rolls={rolls} isGM={isGM} onReveal={handleRevealRoll} />
          </div>
        </div>
      </FloatWindow>
    </>
  );
}

/** Janela por cima do mapa: no celular ocupa a tela; no PC fica à direita, ao lado dos botões. */
function FloatWindow({ abas, open, onClose, children }) {
  // Ao abrir, a janela "desenrola" de leve (GSAP, só transform/opacity).
  const caixa = useRef(null);
  useEffect(() => {
    if (!open) return;
    animar((gsap) => {
      if (caixa.current) gsap.fromTo(caixa.current, { opacity: 0, y: 18, scale: 0.97 }, { opacity: 1, y: 0, scale: 1, duration: 0.28, ease: 'power2.out', clearProps: 'transform,opacity' });
    });
  }, [open]);
  return (
    <div ref={caixa} className={`absolute inset-0 z-30 flex flex-col overflow-hidden border-zinc-700 bg-zinc-900 text-zinc-100 shadow-2xl md:inset-auto md:bottom-2 md:right-[4.75rem] md:top-2 md:w-[24rem] md:rounded-lg md:border ${open ? '' : 'hidden'}`}>
      <div className="flex items-center justify-between gap-2 border-b border-zinc-800 px-2 py-1.5">
        {abas}
        <button type="button" onClick={onClose} className="shrink-0 px-1 text-zinc-400 hover:text-white" title="Fechar">✕</button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">{children}</div>
    </div>
  );
}

/** Regras da mesa: o Mestre liga/desliga; os jogadores veem o que está valendo. */
function RulesPanel({ roomId, isGM }) {
  const [rules, setRules] = useState(null);

  useEffect(() => {
    let active = true;
    const read = (room) => ({ strict: room?.combat_strict ?? true, autoDamage: Boolean(room?.hud_settings?.auto_damage), defenderChoice: room?.hud_settings?.defender_choice !== false, hud: room?.hud_settings || {} });
    supabase.from('rooms').select('combat_strict, hud_settings').eq('id', roomId).single()
      .then(({ data }) => { if (active) setRules(read(data)); });
    const channel = supabase.channel(`rules_${roomId}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'rooms', filter: `id=eq.${roomId}` }, (payload) => setRules((atual) => (payload.new?.hud_settings == null ? { ...read(payload.new), autoDamage: atual?.autoDamage ?? false, hud: atual?.hud || {} } : read(payload.new))))
      .subscribe();
    return () => { active = false; supabase.removeChannel(channel); };
  }, [roomId]);

  if (!rules) return <p className="text-xs text-zinc-500">Carregando regras…</p>;

  const toggleStrict = async () => {
    setRules({ ...rules, strict: !rules.strict });
    const { error } = await supabase.from('rooms').update({ combat_strict: !rules.strict }).eq('id', roomId);
    if (error) alert('Erro ao salvar: ' + error.message);
  };

  const toggleAutoDamage = async () => {
    const { data } = await supabase.from('rooms').select('hud_settings').eq('id', roomId).single();
    const next = { ...(data?.hud_settings || {}), auto_damage: !rules.autoDamage };
    setRules({ ...rules, autoDamage: !rules.autoDamage });
    const { error } = await supabase.from('rooms').update({ hud_settings: next }).eq('id', roomId);
    if (error) alert('Erro ao salvar: ' + error.message);
  };

  const toggleDefenderChoice = async () => {
    const { data } = await supabase.from('rooms').select('hud_settings').eq('id', roomId).single();
    const next = { ...(data?.hud_settings || {}), defender_choice: !rules.defenderChoice };
    setRules({ ...rules, defenderChoice: !rules.defenderChoice });
    const { error } = await supabase.from('rooms').update({ hud_settings: next }).eq('id', roomId);
    if (error) alert('Erro ao salvar: ' + error.message);
  };

  const Row = ({ title, value, on, onToggle, hint }) => (
    <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-bold">{title}</p>
        {isGM ? (
          <button type="button" onClick={onToggle} className={`rounded border px-2 py-1 text-[11px] font-bold ${on ? 'border-emerald-700 bg-emerald-950/50 text-emerald-200' : 'border-violet-800 bg-violet-950/40 text-violet-200'}`}>{value}</button>
        ) : (
          <span className={`rounded px-2 py-1 text-[11px] font-bold ${on ? 'bg-emerald-950/50 text-emerald-200' : 'bg-violet-950/40 text-violet-200'}`}>{value}</span>
        )}
      </div>
      <p className="mt-1 text-[11px] text-zinc-500">{hint}</p>
    </div>
  );

  return (
    <div className="space-y-2">
      <Row
        title="Ações e movimento"
        value={rules.strict ? '📖 Regras do livro' : '🎭 Narrativo'}
        on={rules.strict}
        onToggle={toggleStrict}
        hint={rules.strict ? 'Cada um age só no próprio turno e dentro das ações e do deslocamento (págs. 255 e 262).' : 'Tudo liberado: o sistema mostra e registra, mas não trava nada.'}
      />
      <Row
        title="Dano dos ataques"
        value={rules.autoDamage ? 'Automático' : 'Mestre confirma'}
        on={rules.autoDamage}
        onToggle={toggleAutoDamage}
        hint={rules.autoDamage ? 'O dano entra sozinho na Vitalidade do alvo.' : 'O Mestre vê o resultado e pode mudar o valor antes de aplicar.'}
      />
      <Row
        title="Defesa contra ataques"
        value={rules.defenderChoice ? '🛡️ Defensor escolhe' : '⚔️ Atacante escolhe'}
        on={rules.defenderChoice}
        onToggle={toggleDefenderChoice}
        hint={rules.defenderChoice ? 'Quem controla o alvo escolhe Esquiva, Bloquear ou Antecipar (jogador pelo personagem dele, Mestre pelos NPCs). Sem resposta em 30 s, entra a melhor defesa.' : 'Quem ataca escolhe a defesa do alvo na previsão (mais rápido).'}
      />
      <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-3 text-[11px] text-zinc-400">
        <p className="mb-1 text-sm font-bold text-zinc-200">Escala do mapa</p>
        1 bloco = 2 m · a diagonal também conta 1 bloco.
      </div>
      {!isGM && (
        <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-3 text-[11px] text-zinc-400">
          <p className="mb-1 text-sm font-bold text-zinc-200">Acima dos tokens você vê</p>
          {['show_names', 'show_hp', 'show_chakra'].filter((k) => rules.hud[k] ?? (k !== 'show_chakra')).map((k) => ({ show_names: 'Nomes', show_hp: 'Vitalidade', show_chakra: 'Chakra' }[k])).join(' · ') || 'Nada'}
        </div>
      )}
    </div>
  );
}

/** Abas do painel da direita (Canva: Ficha · Jutsus · Combate…). Jutsus abre a ficha em Poderes. */
const ABAS_DIREITA = [
  { id: 'ficha', icon: '📋', label: 'Ficha', dica: 'Ficha do personagem' },
  { id: 'jutsus', icon: '🌀', label: 'Jutsus', dica: 'Jutsus e poderes (a ficha aberta em Poderes)' },
  { id: 'combate', icon: '⚔️', label: 'Combate', dica: 'Combate: iniciativa, ordem e turnos' },
  { id: 'pericias', icon: '🎯', label: 'Perícias', dica: 'Rolar testes de perícia e atributo com um clique' },
  { id: 'dados', icon: '🎲', label: 'Dados', dica: 'Rolar dados e ver o histórico' },
  { id: 'ia', icon: '🤖', label: 'IA', dica: 'Perguntar regras para a IA' },
];

/** As mesmas abas no alto da janela aberta (troca sem fechar). */
function AbasJanela({ ativa, onAbrir }) {
  return (
    <div className="flex min-w-0 flex-1 gap-0.5 overflow-x-auto">
      {ABAS_DIREITA.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => onAbrir(item.id)}
          className={`shrink-0 rounded px-2 py-1 text-[11px] font-extrabold uppercase tracking-wide transition-colors ${ativa === item.id ? 'bg-red-700 text-white' : 'text-zinc-400 hover:bg-zinc-800 hover:text-white'}`}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

/** Painel do Mestre: os quadros, na ordem de uso, com título e uma linha de ajuda. */
const SECOES_MESTRE = [
  { id: 'mapas', icone: '🗺️', titulo: 'Mapas', dica: 'Trocar, subir e montar mapas' },
  { id: 'cena', icone: '🏯', titulo: 'Cenário', dica: 'Clima, horário, luzes e terreno' },
  { id: 'nevoa', icone: '🌫️', titulo: 'Névoa', dica: 'Revelar e cobrir partes do mapa' },
  { id: 'npcs', icone: '👤', titulo: 'NPCs', dica: 'Bestiário: inimigos e personagens do Mestre' },
  { id: 'itens', icone: '🌳', titulo: 'Itens de cenário', dica: 'Árvores, fogueiras e conjuntos prontos' },
  { id: 'musica', icone: '🎵', titulo: 'Música', dica: 'Trilha da mesa (toca para todos)' },
  { id: 'cenas', icone: '🎬', titulo: 'Cenas salvas', dica: 'Guardar e carregar o mapa montado' },
];
