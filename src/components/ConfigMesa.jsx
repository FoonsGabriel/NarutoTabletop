import { useEffect, useState } from 'react';
import { supabase } from '../services/supabase/client';
import { patchHud, patchSceneEnv } from '../services/SceneEnv';
import { EFEITOS_MAPA } from '../services/VozEfeitos';
import { activeMapId } from '../canvas/Spawn';
import { Escolha, LIGA_DESLIGA, Linha, Lista, SIM_NAO } from './ConfigPecas';

/**
 * Abas "Desta mesa" das ⚙️ Configurações. Só o Mestre muda e vale para todos.
 *   mesa = { id, isGM, hud (rooms.hud_settings), strict (rooms.combat_strict) }
 */
const avisarMesa = (detalhe) => window.dispatchEvent(new CustomEvent('vtt:config', { detail: detalhe }));
const falhou = (error) => alert('Não deu para mudar: ' + error.message);

/** Grava uma opção da mesa e avisa a tela aberta (sem esperar o aviso do servidor). */
async function salvarHud(mesa, mudanca) {
  const { hud, error } = await patchHud(mesa.id, () => mudanca);
  if (error) falhou(error); else avisarMesa({ hudMesa: hud });
}

export function ConfigCombate({ mesa }) {
  const { hud, isGM } = mesa;
  const [secreto, setSecreto] = useState(() => { try { return localStorage.getItem('vtt_gm_secreto') !== '0'; } catch { return true; } });
  const mudarStrict = async (v) => {
    const { error } = await supabase.from('rooms').update({ combat_strict: v }).eq('id', mesa.id);
    if (error) falhou(error); else avisarMesa({ strict: v });
  };
  return (
    <>
      <Linha titulo="Ações e movimento" explica={mesa.strict ? 'Cada um age só no próprio turno e dentro das ações dele.' : 'Tudo liberado: o site registra, mas não trava nada.'}>
        <Escolha rotulo="Ações e movimento" opcoes={[[true, 'Regras do livro'], [false, 'Narrativo']]} valor={mesa.strict} onChange={isGM ? mudarStrict : null} />
      </Linha>
      <Linha titulo="Quem escolhe a defesa" explica={hud.defender_choice !== false ? 'Se a pessoa demorar 20 s, dá para seguir com a melhor defesa dela.' : 'Mais rápido: o site usa a melhor defesa de cada um.'}>
        <Escolha rotulo="Quem escolhe a defesa" opcoes={[[true, 'Quem defende'], [false, 'O site']]} valor={hud.defender_choice !== false} onChange={isGM ? (v) => salvarHud(mesa, { defender_choice: v }) : null} />
      </Linha>
      {isGM && hud.defender_choice !== false && (
        <Linha titulo="Defesa dos NPCs" explica={hud.npc_defesa_auto ? 'O site usa a melhor defesa deles na hora.' : 'Você escolhe a cada ataque.'}>
          <Escolha rotulo="Defesa dos NPCs" opcoes={[[false, 'Eu escolho'], [true, 'Automática']]} valor={Boolean(hud.npc_defesa_auto)} onChange={(v) => salvarHud(mesa, { npc_defesa_auto: v })} />
        </Linha>
      )}
      {isGM && (
        <Linha titulo="Rolagens dos inimigos" explica="Secretas: os jogadores só veem se acertou e o dano.">
          <Escolha rotulo="Rolagens dos inimigos" opcoes={[[true, 'Secretas'], [false, 'Públicas']]} valor={secreto}
            onChange={(v) => { setSecreto(v); try { localStorage.setItem('vtt_gm_secreto', v ? '1' : '0'); } catch { /* só não lembra */ } avisarMesa({ gmSecreto: v }); }} />
        </Linha>
      )}
      {isGM && (
        <Linha titulo="Mover direto" explica="O boneco aparece no destino, sem andar bloco a bloco.">
          <Escolha rotulo="Mover direto" opcoes={LIGA_DESLIGA} valor={Boolean(hud.mover_direto)} onChange={(v) => salvarHud(mesa, { mover_direto: v })} />
        </Linha>
      )}
      <Linha titulo="Escala do mapa"><b className="text-sm text-zinc-100">1 bloco = 2 m</b></Linha>
    </>
  );
}

const MODOS_VOZ = [['todos', 'Todos'], ['mestre', 'Só o Mestre'], ['livre', 'Cada um escolhe']];

export function ConfigJogadores({ mesa }) {
  const { hud } = mesa;
  const [env, setEnv] = useState(null);
  useEffect(() => {
    let ativo = true;
    supabase.from('rooms').select('scene_env').eq('id', mesa.id).single().then(({ data }) => { if (ativo && data) setEnv(data.scene_env || {}); });
    return () => { ativo = false; };
  }, [mesa.id]);
  const salvarVoz = async (mudar) => {
    const { env: novo, error } = await patchSceneEnv(mesa.id, mudar);
    if (error) { falhou(error); return; }
    setEnv(novo);
    window.dispatchEvent(new CustomEvent('vtt:scene-env', { detail: novo }));
  };
  const mapa = activeMapId() || env?.active_map_id || '';
  const vozMapa = { efeito: '', modo: 'todos', ...(env?.voz_mapas?.[mapa] || {}) };
  const mudarVozMapa = (campo, valor) => salvarVoz((atual) => ({
    voz_mapas: { ...(atual.voz_mapas || {}), [mapa]: { efeito: '', modo: 'todos', ...(atual.voz_mapas?.[mapa] || {}), [campo]: valor } },
  }));
  return (
    <>
      <Linha titulo="Jogadores veem nos bonecos" explica="Você sempre vê tudo.">
        <div className="flex gap-1">
          {[['show_names', 'Nomes', true], ['show_hp', 'Vida', true], ['show_chakra', 'Chakra', false]].map(([k, nome, padrao]) => {
            const ligado = hud[k] ?? padrao;
            return (
              <button key={k} type="button" aria-pressed={ligado} onClick={() => salvarHud(mesa, { [k]: !ligado })}
                className={`rounded border px-2 py-1 text-xs font-bold ${ligado ? 'border-red-700 bg-red-600 text-zinc-50' : 'border-zinc-700 text-zinc-500 line-through'}`}>{nome}</button>
            );
          })}
        </div>
      </Linha>
      <Linha titulo="Jogadores podem gravar" explica="O vídeo sai do PC deles, sem pesar no seu.">
        <Escolha rotulo="Jogadores podem gravar" opcoes={SIM_NAO} valor={Boolean(hud.jogadores_gravam)} onChange={(v) => salvarHud(mesa, { jogadores_gravam: v })} />
      </Linha>
      {env && (
        <Linha titulo="Jogadores podem mudar a voz" explica="Libera os efeitos de voz na chamada.">
          <Escolha rotulo="Jogadores podem mudar a voz" opcoes={SIM_NAO} valor={Boolean(env.voz_livre)} onChange={(v) => salvarVoz(() => ({ voz_livre: v }))} />
        </Linha>
      )}
      {env && (
        <Linha titulo="Efeito de voz deste mapa" explica={mapa ? 'Ex.: eco de caverna. Vale enquanto o mapa estiver aberto.' : 'Salve o mapa na biblioteca para escolher o efeito dele.'}>
          {mapa && (
            <div className="flex flex-col gap-1.5">
              <Lista rotulo="Efeito de voz deste mapa" opcoes={EFEITOS_MAPA.map((e) => [e.id, e.label])} valor={vozMapa.efeito} onChange={(v) => mudarVozMapa('efeito', v)} />
              <Lista rotulo="Quem recebe o efeito" opcoes={MODOS_VOZ} valor={vozMapa.modo} onChange={(v) => mudarVozMapa('modo', v)} />
            </div>
          )}
        </Linha>
      )}
    </>
  );
}
