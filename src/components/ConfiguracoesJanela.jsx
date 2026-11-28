import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { definirTema, useTemaClaro } from '../services/Tema';
import { getSfxVolume, isMuted, onMuteChange, setMuted, setSfxVolume } from '../services/Sfx';
import { onMusica, setMudoMusica, setVolumeMusica } from '../services/Musica';
import { onAjustesGravacao, mudarAjustesGravacao } from '../services/Gravacao';
import AparelhosPanel from './AparelhosPanel';
import { animar } from '../services/Animacoes';

/**
 * ⚙️ Configurações gerais (como num jogo): valem para você, neste aparelho, em todas as telas.
 * O que é de UMA mesa (zona de perigo, Ir para, mover direto…) fica em "Opções da mesa", dentro dela.
 * Mudanças avisam a mesa aberta pelo evento 'vtt:config' (modo leve e o que aparece em cima dos bonecos).
 */
const ler = (chave, padrao) => { try { const v = localStorage.getItem(chave); return v === null ? padrao : v; } catch { return padrao; } };
const gravar = (chave, valor) => { try { localStorage.setItem(chave, valor); } catch { /* só não lembra */ } };
const avisar = (detalhe) => window.dispatchEvent(new CustomEvent('vtt:config', { detail: detalhe }));

const ABAS = [
  ['aparencia', '🎨', 'Aparência'],
  ['som', '🔊', 'Som'],
  ['voz', '🎧', 'Voz e câmera'],
  ['tela', '🖥️', 'Desempenho e tela'],
  ['gravacao', '🎬', 'Gravação'],
];

function Linha({ titulo, explica, children }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 py-3 last:border-0">
      <div className="min-w-0 flex-1">
        <p className="font-bold text-zinc-100">{titulo}</p>
        {explica && <p className="text-xs text-zinc-400">{explica}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function Escolha({ opcoes, valor, onChange }) {
  return (
    <div className="flex overflow-hidden rounded border border-zinc-700">
      {opcoes.map(([v, rotulo]) => (
        <button key={String(v)} type="button" onClick={() => onChange(v)}
          className={`px-3 py-1.5 text-xs font-bold ${valor === v ? 'bg-red-600 text-zinc-50' : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800'}`}>
          {rotulo}
        </button>
      ))}
    </div>
  );
}

export default function ConfiguracoesJanela({ onClose }) {
  const [aba, setAba] = useState('aparencia');
  const claro = useTemaClaro();
  const [animacoes, setAnimacoes] = useState(() => ler('animacoes', '1') !== '0');
  const [mudo, setMudo] = useState(isMuted());
  const [volSfx, setVolSfx] = useState(getSfxVolume());
  const [musica, setMusica] = useState(null);
  const [leve, setLeve] = useState(() => ler('vtt_modo_leve', '0') === '1');
  const [hud, setHud] = useState(() => { try { return JSON.parse(ler('vtt_hud_local', '{}')); } catch { return {}; } });
  const [grav, setGrav] = useState({});
  const [aparelhos, setAparelhos] = useState(false);

  useEffect(() => onMuteChange((m) => { setMudo(m); setVolSfx(getSfxVolume()); }), []);
  useEffect(() => onMusica(setMusica), []);
  useEffect(() => onAjustesGravacao(setGrav), []);
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  const mudarHud = (chave) => {
    const next = { ...hud, [chave]: hud[chave] === false };
    if (next[chave]) delete next[chave];
    setHud(next);
    gravar('vtt_hud_local', JSON.stringify(next));
    avisar({ hudLocal: next });
  };

  const conteudo = {
    aparencia: (
      <>
        <Linha titulo="Tema" explica="Vale para todas as telas do site.">
          <Escolha opcoes={[[true, '📜 Claro'], [false, '🌙 Escuro']]} valor={claro} onChange={(v) => definirTema(v)} />
        </Linha>
        <Linha titulo="Animações" explica="Pergaminho abrindo, cartões chegando, janelas abrindo. Desligue se achar que pesa.">
          <Escolha opcoes={[[true, 'Ligadas'], [false, 'Desligadas']]} valor={animacoes} onChange={(v) => { setAnimacoes(v); gravar('animacoes', v ? '1' : '0'); }} />
        </Linha>
      </>
    ),
    som: (
      <>
        <Linha titulo="Efeitos (golpes e jutsus)" explica="Só neste aparelho.">
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setMuted(!mudo)} className="text-lg" title={mudo ? 'Ligar' : 'Silenciar'}>{mudo ? '🔇' : '🔊'}</button>
            <input type="range" min="0" max="1" step="0.05" value={volSfx} onChange={(e) => setSfxVolume(e.target.value)} className="w-32 accent-red-600" aria-label="Volume dos efeitos" />
            <span className="w-9 text-right text-xs text-zinc-400">{mudo ? '0%' : `${Math.round(volSfx * 100)}%`}</span>
          </div>
        </Linha>
        <Linha titulo="Música da mesa" explica="Quem escolhe a música é o Mestre; aqui é só o seu volume.">
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setMudoMusica(!musica?.mudo)} className="text-lg">{musica?.mudo ? '🔇' : '🔊'}</button>
            <input type="range" min="0" max="1" step="0.05" value={musica?.volume ?? 0.4} onChange={(e) => setVolumeMusica(e.target.value)} className="w-32 accent-red-600" aria-label="Volume da música" />
            <span className="w-9 text-right text-xs text-zinc-400">{musica?.mudo ? '0%' : `${Math.round((musica?.volume ?? 0.4) * 100)}%`}</span>
          </div>
        </Linha>
      </>
    ),
    voz: (
      <>
        <div className="rounded border border-zinc-700 bg-zinc-900 p-3 text-sm text-zinc-300">
          <p className="font-bold text-zinc-100">Como falar e aparecer na câmera</p>
          <ol className="ml-4 mt-1 list-decimal space-y-0.5 text-xs">
            <li>Dentro da mesa, clique em <b>Entrar na Voz</b> (canto de cima à esquerda).</li>
            <li>Nos botões da chamada, ligue o <b>🎤 microfone</b> e a <b>📷 câmera</b>.</li>
            <li>Pronto: todos te ouvem e a sua câmera aparece na mesa e na gravação.</li>
          </ol>
          <p className="mt-2 text-[11px] text-zinc-400">Testar os aparelhos aqui embaixo não liga a câmera na mesa; é só para ver se estão funcionando.</p>
        </div>
        <Linha titulo="Microfone, fone e câmera" explica="Escolher os aparelhos e testar (barra do microfone, bipe no fone, imagem da câmera).">
          <button type="button" onClick={() => setAparelhos(true)} className="rounded border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-bold text-zinc-100 hover:border-red-600">🎧 Escolher e testar</button>
        </Linha>
      </>
    ),
    tela: (
      <>
        <Linha titulo="Modo leve" explica="Menos efeitos e 30 quadros por segundo, para PC ou celular fraco. Deixa a mesa menos fluida de propósito.">
          <Escolha opcoes={[[false, 'Desligado'], [true, 'Ligado']]} valor={leve} onChange={(v) => { setLeve(v); gravar('vtt_modo_leve', v ? '1' : '0'); avisar({ modoLeve: v }); }} />
        </Linha>
        <Linha titulo="Em cima dos bonecos (só na sua tela)" explica="Esconde nomes e barras para você. Não mostra nada que o Mestre escondeu.">
          <div className="flex gap-1">
            {[['show_names', 'Nomes'], ['show_hp', 'Vida'], ['show_chakra', 'Chakra']].map(([k, rotulo]) => (
              <button key={k} type="button" onClick={() => mudarHud(k)}
                className={`rounded border px-2 py-1 text-xs font-bold ${hud[k] === false ? 'border-zinc-700 text-zinc-500 line-through' : 'border-red-700 bg-red-600 text-zinc-50'}`}>{rotulo}</button>
            ))}
          </div>
        </Linha>
      </>
    ),
    gravacao: (
      <>
        <p className="mb-1 text-xs text-zinc-400">Só para o Mestre, no PC. Para gravar: botão <b>⏺ Gravar</b> na barra de cima da mesa (ou na tela de gravação).</p>
        {[['nevoaJogador', 'Névoa como os jogadores veem', 'No vídeo, o que está na névoa fica escondido.'],
          ['abertura', 'Abertura', '5 s de cartaz no começo: Sessão Zero, nome da mesa e data.'],
          ['vinheta', 'Vinheta no fim', '4 s de "Fim da sessão" antes de salvar.']].map(([k, t, e]) => (
          <Linha key={k} titulo={t} explica={e}>
            <Escolha opcoes={[[true, 'Sim'], [false, 'Não']]} valor={Boolean(grav[k])} onChange={(v) => mudarAjustesGravacao({ [k]: v })} />
          </Linha>
        ))}
      </>
    ),
  };

  return createPortal(
    <div className="fixed inset-0 z-[9000] flex items-center justify-center bg-black/60 p-3" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={(el) => { if (el && !el.dataset.abriu) { el.dataset.abriu = '1'; animar((gsap) => gsap.fromTo(el, { opacity: 0, y: 20, scale: 0.97 }, { opacity: 1, y: 0, scale: 1, duration: 0.25, ease: 'power2.out', clearProps: 'transform,opacity' })); } }}
        role="dialog" aria-modal="true" aria-label="Configurações"
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-zinc-700 bg-zinc-950 text-zinc-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
          <p className="titulo-shinobi text-xl">⚙️ Configurações</p>
          <button type="button" onClick={onClose} className="px-2 text-zinc-400 hover:text-zinc-50" title="Fechar (Esc)">✕</button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          <nav className="flex shrink-0 gap-1 overflow-x-auto border-b border-zinc-800 p-2 sm:w-48 sm:flex-col sm:border-b-0 sm:border-r">
            {ABAS.map(([id, icone, nome]) => (
              <button key={id} type="button" onClick={() => setAba(id)}
                className={`whitespace-nowrap rounded px-3 py-2 text-left text-sm font-bold ${aba === id ? 'bg-red-600 text-zinc-50' : 'text-zinc-300 hover:bg-zinc-900'}`}>
                {icone} {nome}
              </button>
            ))}
          </nav>
          <div className="min-h-[16rem] flex-1 overflow-y-auto px-4 py-2">{conteudo[aba]}</div>
        </div>
        <p className="border-t border-zinc-800 px-4 py-2 text-[11px] text-zinc-500">Tudo aqui vale só para você, neste aparelho. O que é de uma mesa fica em <b>🧭 Opções da mesa</b>, dentro dela.</p>
      </div>
      {aparelhos && <AparelhosPanel onClose={() => setAparelhos(false)} />}
    </div>,
    document.body,
  );
}
