import { lazy, Suspense, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { definirTema, useTemaClaro } from '../services/Tema';
import { getSfxVolume, isMuted, onMuteChange, setMuted, setSfxVolume } from '../services/Sfx';
import { onMusica, setMudoMusica, setVolumeMusica } from '../services/Musica';
import { podeGravar } from '../services/Gravacao';
import { animar } from '../services/Animacoes';
import { definirMapa3D, mapa3DLigado } from '../services/Mapa3D';
import AparelhosPanel from './AparelhosPanel';
import ConfigGravacao from './ConfigGravacao';
import MedirConexao from './MedirConexao';
import { Escolha, LIGA_DESLIGA, Linha, Volume } from './ConfigPecas';

// As abas da mesa puxam código do mapa: só baixam quando alguém abre.
const ConfigCombate = lazy(() => import('./ConfigMesa').then((m) => ({ default: m.ConfigCombate })));
const ConfigJogadores = lazy(() => import('./ConfigMesa').then((m) => ({ default: m.ConfigJogadores })));

/**
 * ⚙️ Configurações: o ÚNICO lugar de configurar o site. Cada aba é um assunto só.
 *   "Só para você" vale neste aparelho; "Desta mesa" vale para todos e só o Mestre muda.
 *   mesa = null fora da mesa, ou { id, isGM, hud, strict } (ver ConfigMesa.jsx).
 * Mudanças avisam a mesa aberta pelo evento 'vtt:config'. Para abrir numa aba: services/AbrirConfig.js.
 */
const ler = (chave, padrao) => { try { const v = localStorage.getItem(chave); return v === null ? padrao : v; } catch { return padrao; } };
const gravar = (chave, valor) => { try { localStorage.setItem(chave, valor); } catch { /* só não lembra */ } };
const avisar = (detalhe) => window.dispatchEvent(new CustomEvent('vtt:config', { detail: detalhe }));

const gruposDe = (mesa) => [
  ['Só para você', [
    ['som', '🔊', 'Som'],
    ['voz', '🎙️', 'Voz'],
    ['video', '📷', 'Vídeo'],
    ['tela', '🖥️', 'Tela'],
    ...(podeGravar() && (!mesa || mesa.isGM || mesa.hud.jogadores_gravam) ? [['gravacao', '🎬', 'Gravação']] : []),
    ...(mesa ? [['conexao', '📶', 'Conexão']] : []),
  ]],
  ...(mesa ? [['Desta mesa', [
    ['combate', '⚔️', 'Combate'],
    ...(mesa.isGM ? [['jogadores', '👥', 'Jogadores']] : []),
  ]]] : []),
];

export default function ConfiguracoesJanela({ onClose, abaInicial = 'som', mesa = null }) {
  const [pedida, setAba] = useState(abaInicial);
  const grupos = gruposDe(mesa);
  const abas = grupos.flatMap(([, lista]) => lista);
  const atual = abas.find(([id]) => id === pedida) || abas[0];
  const aba = atual[0];

  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-[9000] flex items-center justify-center bg-black/60 p-3" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={(el) => { if (el && !el.dataset.abriu) { el.dataset.abriu = '1'; animar((gsap) => gsap.fromTo(el, { opacity: 0, y: 20, scale: 0.97 }, { opacity: 1, y: 0, scale: 1, duration: 0.25, ease: 'power2.out', clearProps: 'transform,opacity' })); } }}
        role="dialog" aria-modal="true" aria-label="Configurações"
        className="flex h-[38rem] max-h-[calc(100dvh-1.5rem)] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-zinc-700 bg-zinc-950 text-zinc-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
          <p className="titulo-shinobi text-xl">⚙️ Configurações</p>
          <button type="button" onClick={onClose} className="px-2 py-1 text-zinc-400 hover:text-zinc-50" aria-label="Fechar" title="Fechar (Esc)">✕</button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          {/* PC: lista na lateral, em dois grupos. Celular: botões com ícone e nome, todos à vista. */}
          <nav aria-label="Assuntos" className="grid shrink-0 grid-cols-4 gap-1 border-b border-zinc-800 p-2 sm:flex sm:w-44 sm:flex-col sm:overflow-y-auto sm:border-b-0 sm:border-r">
            {grupos.map(([titulo, lista]) => (
              <div key={titulo} className="contents sm:mb-2 sm:block sm:space-y-0.5">
                <p className="hidden px-3 pb-1 pt-1 text-[11px] font-bold text-zinc-500 sm:block">{titulo}</p>
                {lista.map(([id, icone, nome]) => (
                  <button key={id} type="button" aria-current={aba === id ? 'page' : undefined} onClick={() => setAba(id)}
                    className={`flex flex-col items-center gap-0.5 rounded px-1 py-1.5 text-[11px] font-bold sm:w-full sm:flex-row sm:gap-2 sm:px-3 sm:py-2 sm:text-left sm:text-sm ${aba === id ? 'bg-red-600 text-zinc-50' : 'text-zinc-300 hover:bg-zinc-900'}`}>
                    <span aria-hidden="true">{icone}</span>{nome}
                  </button>
                ))}
              </div>
            ))}
          </nav>
          <div key={aba} className="min-h-0 flex-1 overflow-y-auto px-4 py-2">
            <h2 className="titulo-shinobi pt-1 text-lg">{atual[2]}</h2>
            {aba === 'som' && <AbaSom />}
            {aba === 'voz' && <AparelhosPanel tipo="voz" />}
            {aba === 'video' && <AparelhosPanel tipo="video" />}
            {aba === 'tela' && <AbaTela />}
            {aba === 'gravacao' && <ConfigGravacao mesa={mesa} />}
            {aba === 'conexao' && <MedirConexao roomId={mesa.id} />}
            <Suspense fallback={null}>
              {aba === 'combate' && <ConfigCombate mesa={mesa} />}
              {aba === 'jogadores' && <ConfigJogadores mesa={mesa} />}
            </Suspense>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function AbaSom() {
  const [mudo, setMudo] = useState(isMuted());
  const [volSfx, setVolSfx] = useState(getSfxVolume());
  const [musica, setMusica] = useState(null);
  useEffect(() => onMuteChange((m) => { setMudo(m); setVolSfx(getSfxVolume()); }), []);
  useEffect(() => onMusica(setMusica), []);
  return (
    <>
      <Linha titulo="Música" explica="O Mestre escolhe a faixa; aqui é o seu volume.">
        <Volume rotulo="Volume da música" valor={musica?.volume ?? 0.4} mudo={musica?.mudo} onMudo={() => setMudoMusica(!musica?.mudo)} onChange={setVolumeMusica} />
      </Linha>
      <Linha titulo="Golpes e jutsus">
        <Volume rotulo="Volume dos efeitos" valor={volSfx} mudo={mudo} onMudo={() => setMuted(!mudo)} onChange={setSfxVolume} />
      </Linha>
    </>
  );
}

function AbaTela() {
  const claro = useTemaClaro();
  const [animacoes, setAnimacoes] = useState(() => ler('animacoes', '1') !== '0');
  const [em3d, setEm3d] = useState(mapa3DLigado);
  const [leve, setLeve] = useState(() => ler('vtt_modo_leve', '0') === '1');
  const [hud, setHud] = useState(() => { try { return JSON.parse(ler('vtt_hud_local', '{}')); } catch { return {}; } });
  const mudarHud = (chave) => {
    const next = { ...hud, [chave]: hud[chave] === false };
    if (next[chave]) delete next[chave];
    setHud(next);
    gravar('vtt_hud_local', JSON.stringify(next));
    avisar({ hudLocal: next });
  };
  return (
    <>
      <Linha titulo="Tema">
        <Escolha rotulo="Tema" opcoes={[[true, '📜 Claro'], [false, '🌙 Escuro']]} valor={claro} onChange={(v) => definirTema(v)} />
      </Linha>
      <Linha titulo="Mapa" explica="Só na sua tela. O 3D está em teste e pesa mais; se travar, volte ao 2D.">
        <Escolha rotulo="Mapa" opcoes={[[false, '🗺️ 2D'], [true, '🧊 3D']]} valor={em3d} onChange={(v) => { setEm3d(v); definirMapa3D(v); }} />
      </Linha>
      <Linha titulo="Animações" explica="Janelas e cartões abrindo.">
        <Escolha rotulo="Animações" opcoes={[[true, 'Ligadas'], [false, 'Desligadas']]} valor={animacoes} onChange={(v) => { setAnimacoes(v); gravar('animacoes', v ? '1' : '0'); }} />
      </Linha>
      <Linha titulo="Modo leve" explica="Menos efeitos, para PC ou celular fraco.">
        <Escolha rotulo="Modo leve" opcoes={LIGA_DESLIGA} valor={leve} onChange={(v) => { setLeve(v); gravar('vtt_modo_leve', v ? '1' : '0'); avisar({ modoLeve: v }); }} />
      </Linha>
      <Linha titulo="Mostrar nos bonecos" explica="Só na sua tela.">
        <div className="flex gap-1">
          {[['show_names', 'Nomes'], ['show_hp', 'Vida'], ['show_chakra', 'Chakra']].map(([k, rotulo]) => (
            <button key={k} type="button" aria-pressed={hud[k] !== false} onClick={() => mudarHud(k)}
              className={`rounded border px-2 py-1 text-xs font-bold ${hud[k] === false ? 'border-zinc-700 text-zinc-500 line-through' : 'border-red-700 bg-red-600 text-zinc-50'}`}>{rotulo}</button>
          ))}
        </div>
      </Linha>
    </>
  );
}
