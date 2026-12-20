import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  onGravacao, podeGravar, podeGravarQualquerTela, gravarTelaLive,
  qualquerTelaPasso1, qualquerTelaPasso2, cancelarEscolha, pararGravacao,
  onAjustesGravacao, mudarAjustesGravacao, QUALIDADES, DESTINOS, estadoGravacao,
} from '../services/Gravacao';
import { conectarYoutube, desconectarYoutube, desvincularYoutubeDaMesa, onYoutube, renovarYoutube, vincularYoutubeNaMesa } from '../services/YouTube';

/** ⚙️ Ajustes da gravação: valem já (até no meio da gravação) e ficam guardados. */
function AjustesGravacao({ jogadores = null, ehJogador = false }) {
  const [a, setA] = useState({});
  const [yt, setYt] = useState({});
  const [ytErro, setYtErro] = useState('');
  useEffect(() => onAjustesGravacao(setA), []);
  useEffect(() => onYoutube(setYt), []);
  const conectar = async () => { setYtErro(''); try { await conectarYoutube(); } catch (e) { setYtErro(e.message); } };
  const [vinculando, setVinculando] = useState(false);
  const vincular = async () => { setYtErro(''); setVinculando(true); try { await vincularYoutubeNaMesa(); } catch (e) { setYtErro(e.message); } setVinculando(false); };
  const desvincular = async () => {
    if (!window.confirm('Desvincular o YouTube desta mesa? Ninguém mais grava direto nesse canal até vincular de novo.')) return;
    setYtErro(''); try { await desvincularYoutubeDaMesa(); } catch (e) { setYtErro(e.message); }
  };
  const opcao = (chave, titulo, explica) => (
    <label className="flex cursor-pointer items-start gap-2 rounded p-1.5 hover:bg-zinc-800">
      <input type="checkbox" className="mt-0.5" checked={Boolean(a[chave])} onChange={(e) => mudarAjustesGravacao({ [chave]: e.target.checked })} />
      <span><b className="block text-xs text-zinc-100">{titulo}</b><span className="text-[11px] text-zinc-400">{explica}</span></span>
    </label>
  );
  return (
    <div className="mt-2 border-t border-zinc-800 pt-2">
      <p className="px-1.5 text-[10px] font-bold uppercase tracking-wider text-zinc-500">⚙️ Ajustes da gravação</p>
      {jogadores && (
        <label className="flex cursor-pointer items-start gap-2 rounded p-1.5 hover:bg-zinc-800">
          <input type="checkbox" className="mt-0.5" checked={jogadores.valor} onChange={(e) => jogadores.mudar(e.target.checked)} />
          <span><b className="block text-xs text-zinc-100">👥 Jogadores também podem gravar</b><span className="text-[11px] text-zinc-400">Aparece o botão ⏺ Gravar para os jogadores. O vídeo sai do PC deles (o seu PC não pesa) e vai para o canal de quem conectar o YouTube.</span></span>
        </label>
      )}
      {ehJogador && opcao('seguirMestre', '🎥 Câmera do Mestre', 'O vídeo mostra o que o Mestre está olhando (posição e zoom), como numa transmissão. Enquanto grava, a sua tela acompanha a dele.')}
      {opcao('nevoaJogador', 'Névoa como os jogadores veem', 'No vídeo, o que está na névoa fica escondido. Desmarque para mostrar o que você (Mestre) vê.')}
      {opcao('abertura', 'Abertura', 'Começa com 5 s de cartaz: Sessão Zero, nome da mesa e data.')}
      {opcao('vinheta', 'Vinheta no fim', 'Ao parar, 4 s de encerramento antes de salvar.')}
      {opcao('cinema', '🎬 Modo cinema', 'Enquanto grava, somem do mapa os nomes, as barras e os quadrados de caminho e de alcance. Tudo continua funcionando.')}
      <label className="mt-1 block rounded p-1.5">
        <b className="block text-xs text-zinc-100">📺 Onde salvar o vídeo</b>
        <select value={a.destino || 'pc'} onChange={(e) => mudarAjustesGravacao({ destino: e.target.value })}
          className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs text-zinc-100">
          {Object.entries(DESTINOS).map(([k, r]) => <option key={k} value={k}>{r}</option>)}
        </select>
      </label>
      {(a.destino === 'youtube' || a.destino === 'ambos') && (
        <div className="rounded bg-zinc-900 p-1.5 text-[11px] text-zinc-300">
          {!yt.configurado && <p className="text-amber-300">O YouTube ainda não foi configurado no site (falta o ID do Google no .env.local).</p>}
          {yt.configurado && yt.mesa && (
            <p>🔗 <b>Mesa vinculada ao YouTube{yt.mesa.conta ? ` de ${yt.mesa.conta}` : ''}</b>: quem gravar aqui manda direto para esse canal, sem login. · <button type="button" onClick={desvincular} className="underline">desvincular</button></p>
          )}
          {yt.configurado && !yt.mesa && (
            <div className="space-y-1">
              <button type="button" disabled={vinculando} onClick={vincular} className="w-full rounded bg-red-700 px-2 py-1.5 font-bold text-white hover:bg-red-600 disabled:opacity-50">
                {vinculando ? 'Vinculando…' : '🔗 Vincular meu YouTube a esta mesa'}
              </button>
              <p className="text-zinc-500">Para o dono do canal, uma vez só. Depois, o Mestre (ou quem gravar) manda direto para o seu canal, sem precisar do seu login no PC dele.</p>
              {yt.conectado
                ? <p>✅ YouTube conectado só neste PC · <button type="button" onClick={desconectarYoutube} className="underline">desconectar</button></p>
                : <button type="button" onClick={conectar} className="rounded border border-zinc-600 px-2 py-1 text-zinc-200 hover:border-red-600">Conectar só neste PC</button>}
            </div>
          )}
          {ytErro && <p className="mt-1 text-red-300">{ytErro}</p>}
          <label className="mt-1 block">Quem vê o vídeo
            <select value={a.privacidade || 'unlisted'} onChange={(e) => mudarAjustesGravacao({ privacidade: e.target.value })}
              className="mt-0.5 w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-100">
              <option value="unlisted">Não listado (só quem tem o link)</option>
              <option value="private">Privado (só você)</option>
              <option value="public">Público</option>
            </select>
          </label>
          <p className="mt-1 text-zinc-500">O vídeo vai subindo enquanto grava, na mesma qualidade. Ao parar, espere terminar o envio antes de fechar a aba.</p>
        </div>
      )}
      <label className="mt-1 block rounded p-1.5">
        <b className="block text-xs text-zinc-100">Qualidade do vídeo</b>
        <span className="text-[11px] text-zinc-400">Menor = arquivo menor e mais leve para o PC.{estadoGravacao().estado === 'gravando' ? ' Vale na próxima gravação.' : ''}</span>
        <select value={a.qualidade || 'normal'} onChange={(e) => mudarAjustesGravacao({ qualidade: e.target.value })}
          className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs text-zinc-100">
          {Object.entries(QUALIDADES).map(([k, q]) => <option key={k} value={k}>{q.rotulo} ({q.explica})</option>)}
        </select>
      </label>
    </div>
  );
}

/**
 * Botão de gravação do Mestre (Modo live parte 4). Aparece na barra de cima da mesa e nos
 * controles da tela de gravação; os dois mostram a mesma gravação.
 */
export default function BotaoGravar({ engineRef, gmId, gmNome, obterLayout, jogadores = null, ehJogador = false }) {
  const [g, setG] = useState({ estado: 'parado' });
  const [menu, setMenu] = useState(false);
  const [ajustesAbertos, setAjustesAbertos] = useState(false);
  const [ytGrav, setYtGrav] = useState({});
  useEffect(() => onYoutube(setYtGrav), []);
  const [agora, setAgora] = useState(Date.now());
  const caixaRef = useRef(null);
  const menuRef = useRef(null);

  useEffect(() => onGravacao(setG), []);
  useEffect(() => {
    if (g.estado !== 'gravando') return undefined;
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, [g.estado]);
  // Fecha o menu clicando fora.
  useEffect(() => {
    if (!menu) return undefined;
    const fora = (ev) => { if (!caixaRef.current?.contains(ev.target) && !menuRef.current?.contains(ev.target)) setMenu(false); };
    window.addEventListener('pointerdown', fora);
    return () => window.removeEventListener('pointerdown', fora);
  }, [menu]);

  if (!podeGravar()) return null;

  // Os menus abrem "por cima de tudo" (fora da tela de gravação), senão o mapa da live os cobre.
  const flutuar = (conteudo) => {
    const r = caixaRef.current?.getBoundingClientRect();
    if (!r) return null;
    return createPortal(
      <div ref={menuRef} style={{ position: 'fixed', top: r.bottom + 4, right: Math.max(8, window.innerWidth - r.right), zIndex: 9999, maxHeight: `calc(100vh - ${r.bottom + 12}px)`, overflowY: 'auto', overscrollBehavior: 'contain' }}
        className="w-80 max-w-[calc(100vw-1rem)] rounded-lg border border-zinc-700 bg-zinc-950 p-2 text-left text-sm shadow-2xl">
        {conteudo}
      </div>,
      document.body,
    );
  };

  const s = Math.max(0, Math.floor((agora - (g.inicio || agora)) / 1000));
  const dois = (n) => String(n).padStart(2, '0');
  const relogio = `${dois(Math.floor(s / 3600))}:${dois(Math.floor(s / 60) % 60)}:${dois(s % 60)}`;

  return (
    <div ref={caixaRef} className="relative shrink-0 text-sm">
      {g.estado === 'parado' && (
        <button type="button" onClick={() => setMenu((m) => !m)} title="Gravar a sessão em vídeo"
          className="rounded border border-red-700 bg-red-950/60 px-3 py-1.5 font-bold text-red-200 hover:bg-red-900/60">
          ⏺ Gravar
        </button>
      )}
      {g.estado === 'escolhendo' && (
        <span className="flex gap-1">
          <button type="button" onClick={qualquerTelaPasso2} title="O navegador vai perguntar o que gravar: deixe marcado o áudio"
            className="rounded border border-red-600 bg-red-700 px-3 py-1.5 font-bold text-white">🎥 Escolher o que gravar</button>
          <button type="button" onClick={cancelarEscolha} className="rounded border border-zinc-700 px-2 py-1.5 text-zinc-300">✕</button>
        </span>
      )}
      {g.estado === 'gravando' && (
        <button type="button" onClick={pararGravacao}
          title={g.modo === 'live' ? 'Gravando só a tela de gravação (pode usar a mesa normal)' : 'Gravando a tela escolhida'}
          className="flex items-center gap-1.5 rounded border border-red-600 bg-red-700 px-3 py-1.5 font-bold text-white">
          <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-white" />
          ⏹ Parar e salvar · <span className="tabular-nums">{relogio}</span>
        </button>
      )}
      {g.estado === 'gravando' && ytGrav.precisaRenovar && (
        <button type="button" onClick={() => renovarYoutube().catch(() => {})}
          title="O login do Google vale ~1 hora. O vídeo continua gravando; o envio volta assim que renovar."
          className="absolute right-0 top-full z-50 mt-9 animate-pulse whitespace-nowrap rounded border border-amber-500 bg-amber-600 px-3 py-1.5 text-xs font-black text-black">
          🔑 Renovar login do YouTube
        </button>
      )}
      {g.estado === 'gravando' && g.modo === 'live' && (
        <button type="button" onClick={() => setAjustesAbertos((v) => !v)} title="Ajustes da gravação (valem na hora)"
          className="absolute -left-9 top-0 rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-300 hover:text-white">⚙️</button>
      )}
      {ajustesAbertos && g.estado === 'gravando' && flutuar(<AjustesGravacao jogadores={jogadores} ehJogador={ehJogador} />)}
      {g.estado === 'salvando' && <span className="rounded border border-zinc-700 px-3 py-1.5 text-zinc-300">Salvando…</span>}

      {menu && g.estado === 'parado' && flutuar(
        <>
          <button type="button" onClick={() => { setMenu(false); gravarTelaLive({ engineRef, gmId, gmNome, obterLayout }); }}
            className="w-full rounded p-2 text-left hover:bg-zinc-800">
            <b className="block text-zinc-100">🎬 Só a tela de gravação</b>
            <span className="text-xs text-zinc-400">Grava câmeras, mesa e personagens. Você pode voltar à tela normal e usar a mesa: suas trocas de tela não aparecem no vídeo.</span>
          </button>
          {podeGravarQualquerTela() && (
            <button type="button" onClick={() => { setMenu(false); qualquerTelaPasso1(); }}
              className="mt-1 w-full rounded p-2 text-left hover:bg-zinc-800">
              <b className="block text-zinc-100">🖥️ Qualquer tela</b>
              <span className="text-xs text-zinc-400">Grava o que você escolher (esta aba, uma janela ou a tela inteira), do jeito que estiver aparecendo.</span>
            </button>
          )}
          <p className="mt-1 px-2 text-[11px] text-zinc-500">Primeiro você escolhe onde salvar o vídeo; ele vai sendo salvo enquanto grava.</p>
          <AjustesGravacao jogadores={jogadores} ehJogador={ehJogador} />
        </>,
      )}
      {g.aviso && g.estado !== 'gravando' && !menu && (
        <p className="absolute right-0 top-full z-50 mt-1 w-72 rounded bg-zinc-950/95 p-1.5 text-right text-[11px] text-zinc-300">{g.aviso}</p>
      )}
      {g.aviso && g.estado === 'gravando' && (
        <p className="absolute right-0 top-full z-50 mt-1 w-72 rounded bg-zinc-950/95 p-1.5 text-right text-[11px] text-amber-300">{g.aviso}</p>
      )}
    </div>
  );
}
