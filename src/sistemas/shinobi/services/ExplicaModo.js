import { combatProfile } from './Attack';
import { findCondicao } from '../data/Condicoes';

/**
 * Explica o que um poder que fica ativo (Sharingan, Areia Especial, Manto…)
 * mudou no personagem: compara o perfil de combate antes e depois e devolve
 *   tecnico: ["Esquiva: Dif 12 → 16", …]           (os números da regra)
 *   facil:   ["Quem atacar Fulano precisa tirar…", …] (em palavras simples)
 * Os números saem do mesmo cálculo que o combate usa (services/Attack.js).
 */

const melhorCC = (perfil) => (perfil.attacks || [])
  .filter((a) => a.modo?.tipo === 'cc')
  .reduce((m, a) => ({ dano: Math.max(m.dano, Number(a.modo.danoBase || 0)), prec: Math.max(m.prec, Number(a.modo.precisao || 0)) }), { dano: -99, prec: -99 });

const melhorAtaque = (perfil) => Math.max(-99, ...(perfil.attacks || []).map((a) => Number(a.modo?.precisao || 0)));

export function explicarMudanca(antes, depois, { nome = 'o personagem', modoNome = '' } = {}) {
  const tecnico = [];
  const facil = [];
  let a;
  let d;
  try {
    a = combatProfile(antes);
    d = combatProfile(depois);
  } catch {
    return { tecnico, facil };
  }

  const ea = a.defenses?.esquiva?.dificuldade;
  const ed = d.defenses?.esquiva?.dificuldade;
  if (ea != null && ed != null && ed !== ea) {
    tecnico.push(`Esquiva: Dif ${ea} → ${ed}${d.defenses.esquiva.sharingan ? ' (Esquiva Perceptiva: 9 + LM)' : ''}`);
    facil.push(ed > ea
      ? `Quando atacarem ${nome} e a defesa for Esquivar, o atacante precisa tirar ${ed} ou mais nos dados (antes era ${ea}). Fica bem mais difícil acertar.`
      : `Esquivar ficou pior: o atacante precisa tirar só ${ed} (antes ${ea}).`);
  }

  const ba = a.defenses?.bloqueio;
  const bd = d.defenses?.bloqueio;
  if (ba && bd && (ba.precisao !== bd.precisao || ba.possivel !== bd.possivel)) {
    tecnico.push(`Bloqueio: 2d8 + ${ba.precisao}${ba.possivel ? '' : ' (sem arma: não podia)'} → 2d8 + ${bd.precisao}${bd.areia ? ' (Defesa Rápida: LM)' : ''}`);
    if (bd.areia) {
      facil.push(`Quando atacarem ${nome} com golpe ou arma de arremesso, escolha Bloquear: a areia entra na frente e o teste vira 2d8 + ${bd.precisao} (antes ${ba.possivel ? `2d8 + ${ba.precisao}` : 'nem dava para bloquear sem arma na mão'}). Muito mais chance de defender, sem gastar chakra.`);
      facil.push('Cada bloqueio gasta 1 compartimento de areia (dá para juntar de novo com uma ação livre). Não funciona se estiver fintado.');
    } else if (!ba.possivel && bd.possivel) {
      facil.push(`Agora ${nome} pode Bloquear (rola 2d8 + ${bd.precisao} contra o ataque).`);
    } else {
      facil.push(`Bloquear agora rola 2d8 + ${bd.precisao} (antes + ${ba.precisao}).`);
    }
  }

  const aa = a.defenses?.antecipar?.precisao;
  const ad = d.defenses?.antecipar?.precisao;
  if (aa != null && ad != null && aa !== ad) {
    tecnico.push(`Antecipar: 2d8 + ${aa} → 2d8 + ${ad}`);
    facil.push(`Antecipar (ler o golpe antes) agora rola 2d8 + ${ad} (antes + ${aa}).`);
  }

  if (Number(d.durezaCorpo || 0) !== Number(a.durezaCorpo || 0)) {
    tecnico.push(`Dureza de corpo: ${a.durezaCorpo || 0} → ${d.durezaCorpo || 0}`);
    facil.push(`O corpo fica mais resistente: os ataques que acertarem ${nome} perdem força (dureza ${d.durezaCorpo}).`);
  }

  const ca = melhorCC(a);
  const cd = melhorCC(d);
  if (cd.dano > -99 && cd.dano !== ca.dano) {
    const dif = cd.dano - ca.dano;
    tecnico.push(`Dano corpo a corpo: ${dif > 0 ? '+' : ''}${dif}`);
    facil.push(`Os golpes corpo a corpo de ${nome} batem ${dif > 0 ? `${dif} mais forte` : `${-dif} mais fraco`}.`);
  }
  const pa = melhorAtaque(a);
  const pd = melhorAtaque(d);
  if (pd > -99 && pd !== pa) {
    const dif = pd - pa;
    tecnico.push(`Precisão dos ataques: ${dif > 0 ? '+' : ''}${dif}`);
    facil.push(`Fica ${dif > 0 ? 'mais fácil' : 'mais difícil'} acertar os ataques (${dif > 0 ? '+' : ''}${dif} nos dados).`);
  }

  if (d.naoFlanqueia && !a.naoFlanqueia) {
    tecnico.push('Não pode ser flanqueado');
    facil.push(`Cercar ${nome} pelos dois lados não dá vantagem a ninguém: ${nome} enxerga todo mundo.`);
  }
  if (Number(d.camuflagem || 0) > Number(a.camuflagem || 0)) {
    tecnico.push(`Camuflagem ${d.camuflagem >= 4 ? 'total' : 'parcial'}`);
    facil.push(`Quem atacar ${nome} erra sozinho se tirar ${d.camuflagem} ou menos em 1d8.`);
  }

  // Condições boas que o modo liga (acelerado…).
  const conds = (lista) => new Set((Array.isArray(lista) ? lista : []).map((m) => m?.condicao).filter(Boolean));
  const novas = [...conds(depois.active_modes)].filter((c) => !conds(antes.active_modes).has(c));
  novas.forEach((id) => {
    const c = findCondicao(id);
    if (!c) return;
    tecnico.push(`${c.nome}: ${c.resumo}`);
    if (id === 'acelerado' || id === 'super_acelerado') facil.push(`${nome} fica mais rápido: age antes na iniciativa e anda o dobro.`);
  });

  // Poderes que mudam o que dá para fazer, não um número.
  const n = String(modoNome).toLowerCase();
  if (/byakugan/.test(n)) facil.push(`${nome} enxerga 360° e através das coisas (até o chakra dos outros): não dá para pegar de surpresa.`);
  if (/sharingan/.test(n) && !facil.length) facil.push(`${nome} lê os movimentos dos inimigos: fica mais difícil acertar quando a defesa for Esquivar.`);
  if (/manto bijuu|modo bijuu|modo kurama/.test(n)) facil.push('O manto também machuca quem usa: a cada turno perde Vitalidade (veja abaixo).');

  return { tecnico, facil };
}
