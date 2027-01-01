import { useEffect, useState } from 'react';
import { DESTINOS, QUALIDADES, estadoGravacao, mudarAjustesGravacao, onAjustesGravacao } from '../services/Gravacao';
import { conectarYoutube, desconectarYoutube, desvincularYoutubeDaMesa, onYoutube, vincularYoutubeNaMesa } from '../services/YouTube';
import { Escolha, Linha, Lista, SIM_NAO } from './ConfigPecas';

/** Aba 🎬 Gravação: tudo vale na hora (menos a qualidade, que vale na próxima). `mesa` = null fora da mesa. */
export default function ConfigGravacao({ mesa }) {
  const [a, setA] = useState({});
  useEffect(() => onAjustesGravacao(setA), []);
  const simNao = (chave, titulo, explica) => (
    <Linha titulo={titulo} explica={explica}>
      <Escolha rotulo={titulo} opcoes={SIM_NAO} valor={Boolean(a[chave])} onChange={(v) => mudarAjustesGravacao({ [chave]: v })} />
    </Linha>
  );
  const noYoutube = a.destino === 'youtube' || a.destino === 'ambos';
  return (
    <>
      <Linha titulo="Onde salvar o vídeo">
        <Lista rotulo="Onde salvar o vídeo" opcoes={Object.entries(DESTINOS)} valor={a.destino || 'pc'} onChange={(v) => mudarAjustesGravacao({ destino: v })} />
      </Linha>
      {noYoutube && <ContaYoutube mesa={mesa} />}
      {noYoutube && (
        <Linha titulo="Quem vê no YouTube">
          <Lista rotulo="Quem vê no YouTube" valor={a.privacidade || 'unlisted'} onChange={(v) => mudarAjustesGravacao({ privacidade: v })}
            opcoes={[['unlisted', 'Não listado (só com o link)'], ['private', 'Privado (só você)'], ['public', 'Público']]} />
        </Linha>
      )}
      <Linha titulo="Qualidade" explica={estadoGravacao().estado === 'gravando' ? 'Vale na próxima gravação.' : 'Menor = arquivo menor e mais leve para o PC.'}>
        <Lista rotulo="Qualidade" opcoes={Object.entries(QUALIDADES).map(([k, q]) => [k, `${q.rotulo} (${q.explica})`])} valor={a.qualidade || 'normal'} onChange={(v) => mudarAjustesGravacao({ qualidade: v })} />
      </Linha>
      {mesa && !mesa.isGM && simNao('seguirMestre', 'Câmera do Mestre', 'O vídeo acompanha o que o Mestre está olhando.')}
      {simNao('cinema', 'Modo cinema', 'Enquanto grava, o mapa fica sem nomes, barras e quadrados.')}
      {simNao('nevoaJogador', 'Névoa como os jogadores veem', 'O que está na névoa fica escondido no vídeo.')}
      {simNao('abertura', 'Abertura', '5 s com o nome da mesa e a data.')}
      {simNao('vinheta', 'Vinheta no fim', '4 s de encerramento.')}
    </>
  );
}

function ContaYoutube({ mesa }) {
  const [yt, setYt] = useState({});
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => onYoutube(setYt), []);
  const fazer = (acao) => async () => {
    setErro(''); setOcupado(true);
    try { await acao(); } catch (e) { setErro(e.message); }
    setOcupado(false);
  };
  const desvincular = () => {
    if (window.confirm('Desvincular o YouTube desta mesa? Ninguém mais grava direto nesse canal até vincular de novo.')) fazer(desvincularYoutubeDaMesa)();
  };
  const botao = 'rounded border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-bold text-zinc-100 hover:border-red-600 disabled:opacity-50';

  let explica = 'Conecte a conta do canal para enviar os vídeos.';
  if (!yt.configurado) explica = 'O YouTube ainda não foi configurado no site.';
  else if (yt.mesa) explica = `Mesa vinculada${yt.mesa.conta ? ` a ${yt.mesa.conta}` : ''}. Quem gravar aqui envia para esse canal.`;
  else if (yt.conectado) explica = 'Conectado só neste PC.';
  return (
    <Linha titulo="Conta do YouTube" explica={explica}>
      {yt.configurado && (
        <div className="flex flex-col gap-1.5">
          {mesa && (yt.mesa
            ? <button type="button" disabled={ocupado} onClick={desvincular} className={botao}>Desvincular</button>
            : <button type="button" disabled={ocupado} onClick={fazer(vincularYoutubeNaMesa)} className={botao} title="O dono do canal faz uma vez; depois ninguém precisa do login dele">🔗 Vincular a esta mesa</button>)}
          {!yt.mesa && (yt.conectado
            ? <button type="button" onClick={desconectarYoutube} className={botao}>Desconectar</button>
            : <button type="button" disabled={ocupado} onClick={fazer(conectarYoutube)} className={botao}>Conectar só neste PC</button>)}
        </div>
      )}
      {erro && <p role="alert" className="mt-1 max-w-[15rem] text-xs text-red-300">{erro}</p>}
    </Linha>
  );
}
