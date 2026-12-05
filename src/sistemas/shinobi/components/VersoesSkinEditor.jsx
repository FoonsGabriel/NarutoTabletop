import { useState } from 'react';
import { uploadImage } from '../../../services/Storage';
import { versaoAtual } from '../../../canvas/VersoesSkin';

// =====================================================================
// 🎭 Versões da skin: outras imagens do MESMO personagem que o token usa sozinho
// conforme a ficha (Saúde do Kujaku, modo ativo) — ou fixadas na mão.
// Usa a altura e o lado da "Aparência no mapa" (precisa dela aplicada).
// =====================================================================

const novoId = () => Math.random().toString(36).slice(2, 10);
const inputClass = 'w-full rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-xs text-white focus:border-red-500 focus:outline-none';

/** Estágios prontos do Kujaku Myoho (Hijutsus Vol. 2: Saúde 10 → 0). */
const MODELO_KUJAKU = [
  { nome: 'Desgastado', saudeAte: 7, modo: '' },
  { nome: 'Definhando', saudeAte: 3, modo: '' },
  { nome: 'Foice (braço corroendo)', saudeAte: '', modo: 'Criar Arma' },
  { nome: 'Foice definhando', saudeAte: 3, modo: 'Criar Arma' },
];

export default function VersoesSkinEditor({ character, temKujaku, temAparencia, onSalvar }) {
  const at = character?.attributes || {};
  const [versoes, setVersoes] = useState(Array.isArray(at.figure_versoes) ? at.figure_versoes : []);
  const [fixa, setFixa] = useState(at.figure_versao_fixa || '');
  const [enviando, setEnviando] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [aberto, setAberto] = useState(false);

  const mudou = JSON.stringify(versoes) !== JSON.stringify(at.figure_versoes || []) || fixa !== (at.figure_versao_fixa || '');
  const agora = versaoAtual(character);
  const muda = (id, patch) => setVersoes((lista) => lista.map((v) => (v.id === id ? { ...v, ...patch } : v)));

  const enviar = async (id, event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setEnviando(id);
    try {
      const url = await uploadImage(file, 'sprites');
      muda(id, { url });
    } catch (error) {
      alert('Erro ao enviar a imagem: ' + error.message);
    }
    setEnviando('');
  };

  const salvar = async () => {
    setSalvando(true);
    await onSalvar(versoes.filter((v) => v.url || v.nome), fixa || null);
    setSalvando(false);
  };

  return (
    <div className="space-y-2 rounded border border-zinc-800 bg-zinc-950 p-2">
      <button type="button" onClick={() => setAberto((a) => !a)} className="flex w-full items-center justify-between text-[10px] font-bold uppercase tracking-wider text-zinc-500">
        <span>🎭 Versões da skin {versoes.length ? `(${versoes.length})` : ''}</span>
        <span>{aberto ? '▴' : '▾'}</span>
      </button>
      {!aberto && agora && <p className="text-[10px] text-purple-300">No mapa agora: {agora.nome || 'versão'}</p>}

      {aberto && (
        <>
          <p className="text-[10px] text-zinc-500">
            Outras imagens do mesmo personagem. O token troca sozinho quando a condição vale
            {temKujaku ? ' (Saúde do Kujaku chega no valor, ou um modo liga)' : ' (um modo liga)'}. Usa a altura e o lado da Aparência no mapa.
          </p>
          {!temAparencia && <p className="rounded border border-amber-800 bg-amber-950/40 p-1.5 text-[10px] text-amber-200">Aplique primeiro uma Aparência no mapa (imagem de corpo inteiro): as versões trocam a imagem dela.</p>}

          {versoes.map((v) => (
            <div key={v.id} className={`space-y-1 rounded border p-1.5 ${agora?.id === v.id ? 'border-purple-600 bg-purple-950/20' : 'border-zinc-800'}`}>
              <div className="flex items-center gap-2">
                <div className="flex h-14 w-10 shrink-0 items-end justify-center overflow-hidden rounded bg-zinc-800">
                  {v.url ? <img src={v.url} alt="" className="max-h-full max-w-full object-contain" /> : <span className="pb-4 text-[9px] text-zinc-500">sem</span>}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <input value={v.nome || ''} onChange={(e) => muda(v.id, { nome: e.target.value })} placeholder="Nome (ex.: Definhando)" aria-label="Nome da versão" className={inputClass} />
                  <label className="block cursor-pointer rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-center text-[10px] font-bold hover:border-red-600">
                    {enviando === v.id ? 'Enviando…' : v.url ? 'Trocar imagem' : 'Enviar PNG'}
                    <input type="file" accept="image/png,image/webp" onChange={(e) => enviar(v.id, e)} className="hidden" disabled={Boolean(enviando)} />
                  </label>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1 text-[10px] text-zinc-400">
                {temKujaku && (
                  <label className="flex items-center gap-1">Saúde ≤
                    <input type="number" min="0" max="10" value={v.saudeAte ?? ''} onChange={(e) => muda(v.id, { saudeAte: e.target.value === '' ? '' : Number(e.target.value) })}
                      aria-label="Saúde máxima" className="w-12 rounded border border-zinc-700 bg-zinc-800 px-1 py-0.5 text-white" />
                  </label>
                )}
                <label className="flex flex-1 items-center gap-1">Modo ligado
                  <input value={v.modo || ''} onChange={(e) => muda(v.id, { modo: e.target.value })} placeholder="ex.: Criar Arma" aria-label="Modo que ativa a versão"
                    className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-800 px-1 py-0.5 text-white" />
                </label>
              </div>
              <div className="flex gap-1 text-[10px]">
                <button type="button" onClick={() => setFixa(fixa === v.id ? '' : v.id)}
                  className={`flex-1 rounded border px-1 py-0.5 font-bold ${fixa === v.id ? 'border-purple-500 bg-purple-950/50 text-purple-200' : 'border-zinc-700 text-zinc-400'}`}>
                  {fixa === v.id ? '📌 Fixada (clique p/ automático)' : '📌 Fixar esta'}
                </button>
                <button type="button" onClick={() => { setVersoes((l) => l.filter((x) => x.id !== v.id)); if (fixa === v.id) setFixa(''); }}
                  className="rounded border border-zinc-700 px-2 py-0.5 text-red-300">Tirar</button>
              </div>
            </div>
          ))}

          <div className="flex gap-1">
            <button type="button" onClick={() => setVersoes((l) => [...l, { id: novoId(), nome: '', url: '', saudeAte: '', modo: '' }])}
              className="flex-1 rounded border border-zinc-700 py-1 text-[11px] font-bold text-zinc-300 hover:border-red-600">＋ Versão</button>
            {temKujaku && !versoes.length && (
              <button type="button" onClick={() => setVersoes(MODELO_KUJAKU.map((m) => ({ ...m, id: novoId(), url: '' })))}
                className="flex-1 rounded border border-purple-800 py-1 text-[11px] font-bold text-purple-200 hover:bg-purple-950/40">🦚 Estágios do Kujaku</button>
            )}
          </div>
          {mudou && (
            <button type="button" onClick={salvar} disabled={salvando}
              className="w-full rounded bg-red-700 py-1.5 text-xs font-bold text-white hover:bg-red-600 disabled:opacity-50">
              {salvando ? 'Salvando…' : '✓ Salvar versões'}
            </button>
          )}
        </>
      )}
    </div>
  );
}
