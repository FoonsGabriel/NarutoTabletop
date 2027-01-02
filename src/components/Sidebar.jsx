import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FichaPersonagem as CharacterSheet,
  PainelCombate as CombatTracker,
  PainelNpcs as NpcPanel,
  Guia as TutorialPanel,
  PainelDescanso as DescansoPanel,
  PainelPremios as RewardsPanel,
  itensLiberaveis,
} from '../sistemas/shinobi/Index.js'; // porta de entrada do sistema
import { supabase } from '../services/supabase/client';
import { abrirConfiguracoes } from '../services/AbrirConfig';
import ProtecaoErro from './ProtecaoErro.jsx';
import { buildRollRow, formatFormula, rollDice } from '../services/Rolls';
import DiceHistory from './DiceHistory.jsx';
import { animar } from '../services/Animacoes';
import MapLibrary from './MapLibrary.jsx';
import ScenePanel from './ScenePanel.jsx';
import FogPanel from './FogPanel.jsx';
import ScenesPanel from './ScenesPanel.jsx';
import MusicPanel from './MusicPanel.jsx';
import Chatbot from './Chatbot.jsx';
import { IA_LIGADA } from '../services/IA';
import PedidosFicha, { usePedidosFicha } from './PedidosFicha.jsx';
import RegrasMesaPanel from './RegrasMesaPanel.jsx';

const CHAT_LIMIT = 100;
const ROLL_HISTORY_LIMIT = 300;
const DICE_OPTIONS = [4, 6, 8, 10, 12, 20, 100];

/**
 * Painéis da sala:
 *  - Menu ☰ (gaveta à esquerda): lista de painéis, um por linha (GRUPOS_MENU). Configurar fica no ⚙️.
 *  - Botões flutuantes no canto do mapa: 📋 Ficha, ⚔️ Combate e 🎲 Dados, cada um abre uma janela.
 * Tudo continua montado quando fechado, para o chat e a ficha não perderem o que estava aberto.
 */
export default function Sidebar({
  roomId, playerId, playerName, isGM = false, onTriggerRoll,
  menuOpen = false, onCloseMenu, onUnreadChange,
}) {
  const [section, setSection] = useState(null); // null = a lista do menu; senão, o painel aberto
  const [abaFicha, setAbaFicha] = useState(null); // { aba, n }: abrir a ficha numa aba (Jutsus = Poderes)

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

  const grupos = GRUPOS_MENU.filter((g) => isGM || !g.mestre);
  const aberto = grupos.flatMap((g) => g.itens).find((i) => i.id === section) || null;
  const avisos = { chat: unread, pedidos: pendentesFicha };

  return (
    <>
      {/* ================= MENU ☰ (gaveta) ================= */}
      {menuOpen && <div className="absolute inset-0 z-20 bg-black/40 md:hidden" onClick={onCloseMenu} />}
      <aside className={`absolute inset-y-0 left-0 z-30 flex w-full max-w-[22rem] flex-col border-r border-zinc-800 bg-zinc-900 text-zinc-100 shadow-2xl ${menuOpen ? '' : 'hidden'}`}>
        {/* Na lista, cada linha é uma coisa só; aberta, ela ocupa o menu inteiro. Fechar e abrir o ☰ volta onde estava. */}
        <div className="flex h-12 shrink-0 items-center gap-2 border-b border-zinc-800 px-2">
          {aberto
            ? <button type="button" onClick={() => setSection(null)} className="rounded px-2 py-1.5 text-sm font-bold text-zinc-300 hover:bg-zinc-800 hover:text-white">◀ Menu</button>
            : null}
          <p className="titulo-shinobi min-w-0 flex-1 truncate px-1 text-lg">{aberto ? `${aberto.icone} ${aberto.nome}` : 'Menu'}</p>
          <button type="button" onClick={onCloseMenu} className="px-3 py-1.5 text-zinc-500 hover:text-white" aria-label="Fechar o menu" title="Fechar o menu">✕</button>
        </div>

        {!aberto && (
          <nav aria-label="Menu" className="flex-1 overflow-y-auto p-2">
            {grupos.map((g) => (
              <div key={g.titulo} className="mb-2">
                <p className="px-2 pb-1 pt-1 text-[11px] font-bold text-zinc-500">{g.titulo}</p>
                {g.itens.map((i) => (
                  <button key={i.id} type="button" onClick={() => setSection(i.id)} title={i.dica}
                    className="flex w-full items-center gap-3 rounded px-2 py-1.5 text-left text-sm font-bold text-zinc-200 hover:bg-zinc-800 hover:text-white">
                    <span className="w-6 text-center text-lg leading-none" aria-hidden="true">{i.icone}</span>
                    <span className="flex-1">{i.nome}</span>
                    {avisos[i.id] > 0 && <span className="min-w-[1.25rem] rounded-full bg-red-600 px-1 text-center text-[11px] leading-5 text-white">{avisos[i.id]}</span>}
                    <span className="text-zinc-500" aria-hidden="true">›</span>
                  </button>
                ))}
              </div>
            ))}
            <button type="button" onClick={() => { onCloseMenu?.(); abrirConfiguracoes('som'); }}
              className="flex w-full items-center gap-3 border-t border-zinc-800 px-2 py-3 text-left text-sm font-bold text-zinc-200 hover:bg-zinc-800">
              <span className="w-6 text-center text-lg leading-none" aria-hidden="true">⚙️</span>Configurações
            </button>
          </nav>
        )}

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

        {/* ---------- Painéis do Mestre: um por vez ---------- */}
        {isGM && aberto?.painel && (
          <div key={section} className={`min-h-0 flex-1 p-3 ${section === 'npcs' ? 'flex flex-col overflow-hidden' : 'overflow-y-auto'}`}>
            {section === 'mapas' && <div className="space-y-3"><MapLibrary roomId={roomId} /><ScenePanel roomId={roomId} parts={['map']} /></div>}
            {section === 'clima' && <ScenePanel roomId={roomId} parts={['env']} />}
            {section === 'luzes' && <ScenePanel roomId={roomId} parts={['lights', 'terrain']} />}
            {section === 'nevoa' && <FogPanel roomId={roomId} />}
            {section === 'musica' && <MusicPanel roomId={roomId} />}
            {section === 'npcs' && <NpcPanel roomId={roomId} playerId={playerId} playerName={playerName} onRoll={performRoll} onFecharMenu={onCloseMenu} />}
            {section === 'itens' && <ScenePanel roomId={roomId} parts={['props']} />}
            {(section === 'descanso' || section === 'fimdecena') && <DescansoPanel roomId={roomId} parte={section} />}
            {section === 'cenas' && <ScenesPanel roomId={roomId} />}
          </div>
        )}

        {section === 'recompensas' && isGM && <RewardsPanel roomId={roomId} />}

        {/* ---------- Guia rápido das regras (todos) ---------- */}
        {section === 'guia' && <TutorialPanel isGM={isGM} />}

        {/* ---------- Regras ---------- */}
        {section === 'regras' && (
          <div className="flex-1 space-y-3 overflow-y-auto p-3">
            <RegrasMesaPanel roomId={roomId} isGM={isGM} playerId={playerId} liberaveis={liberaveis} />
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
        <ProtecaoErro nome="a ficha"><CharacterSheet roomId={roomId} playerId={playerId} playerName={playerName} onRoll={performRoll} abaPedida={abaFicha} /></ProtecaoErro>
      </FloatWindow>

      <FloatWindow abas={<AbasJanela ativa={abaAtiva} onAbrir={abrirAba} />} open={openWindow === 'pericias'} onClose={() => setOpenWindow(null)}>
        {/* Só monta quando aberta (a ficha completa já fica montada na aba Ficha). */}
        {openWindow === 'pericias' && <ProtecaoErro nome="as perícias"><CharacterSheet roomId={roomId} playerId={playerId} playerName={playerName} onRoll={performRoll} modo="pericias" /></ProtecaoErro>}
      </FloatWindow>

      <FloatWindow abas={<AbasJanela ativa={abaAtiva} onAbrir={abrirAba} />} open={openWindow === 'combate'} onClose={() => setOpenWindow(null)}>
        <ProtecaoErro nome="o combate"><CombatTracker roomId={roomId} playerId={playerId} isGM={isGM} onRoll={performRoll} /></ProtecaoErro>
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

/** Abas do painel da direita (Canva: Ficha · Jutsus · Combate…). Jutsus abre a ficha em Poderes. */
const ABAS_DIREITA = [
  { id: 'ficha', icon: '📋', label: 'Ficha', dica: 'Ficha do personagem' },
  { id: 'jutsus', icon: '🌀', label: 'Jutsus', dica: 'Jutsus e poderes (a ficha aberta em Poderes)' },
  { id: 'combate', icon: '⚔️', label: 'Combate', dica: 'Combate: iniciativa, ordem e turnos' },
  { id: 'pericias', icon: '🎯', label: 'Perícias', dica: 'Rolar testes de perícia e atributo com um clique' },
  { id: 'dados', icon: '🎲', label: 'Dados', dica: 'Rolar dados e ver o histórico' },
  { id: 'ia', icon: '🤖', label: 'IA', dica: 'Perguntar regras para a IA' },
].filter((a) => a.id !== 'ia' || IA_LIGADA);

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

/** Menu ☰: um item = uma coisa. Os do Mestre seguem a ordem da sessão. `painel` = abre um painel do Mestre. */
const GRUPOS_MENU = [
  { titulo: 'Mesa', itens: [
    { id: 'chat', icone: '💬', nome: 'Chat' },
    { id: 'regras', icone: '📜', nome: 'Regras da casa', dica: 'O que o Mestre mudou em relação ao livro' },
    { id: 'guia', icone: '📚', nome: 'Guia', dica: 'Resumo das regras do livro' },
  ] },
  { titulo: 'Preparar', mestre: true, itens: [
    { id: 'mapas', icone: '🗺️', nome: 'Mapas', dica: 'Trocar, subir e montar mapas', painel: true },
    { id: 'npcs', icone: '👤', nome: 'NPCs', dica: 'Inimigos e personagens do Mestre', painel: true },
    { id: 'itens', icone: '🌳', nome: 'Itens de cenário', dica: 'Árvores, fogueiras e conjuntos prontos', painel: true },
    { id: 'luzes', icone: '💡', nome: 'Luzes e terreno', painel: true },
    { id: 'cenas', icone: '📦', nome: 'Mapas montados', dica: 'Guardar e carregar o mapa com tudo que está nele', painel: true },
  ] },
  { titulo: 'Durante o jogo', mestre: true, itens: [
    { id: 'clima', icone: '🌦️', nome: 'Clima e horário', painel: true },
    { id: 'nevoa', icone: '🌫️', nome: 'Névoa', dica: 'Revelar e cobrir partes do mapa', painel: true },
    { id: 'musica', icone: '🎵', nome: 'Música', dica: 'Toca para todos', painel: true },
    { id: 'pedidos', icone: '📨', nome: 'Pedidos de ficha' },
  ] },
  { titulo: 'Depois', mestre: true, itens: [
    { id: 'fimdecena', icone: '🎬', nome: 'Fim de cena', painel: true },
    { id: 'descanso', icone: '🌙', nome: 'Descanso', painel: true },
    { id: 'recompensas', icone: '🎁', nome: 'Prêmios' },
  ] },
];
