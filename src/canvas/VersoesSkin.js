// =====================================================================
// Versões da mesma skin (aparência de corpo inteiro) — pedido do Gabriel, 05/12.
// Ex.: Kujaku Myoho — normal → desgastado → definhando, e "foice com o braço corroendo"
// quando o modo Criar Arma está ligado.
//
// Na ficha: attributes.figure_versoes = [{ id, nome, url, saudeAte, modo }]
//   saudeAte: usa esta versão quando a Saúde (Kujaku) estiver neste valor ou abaixo
//   modo:     usa esta versão quando houver um modo ativo com este texto no nome
//   (as duas juntas = só quando as duas valem). Sem nenhuma = só manual.
// attributes.figure_versao_fixa = id → o dono/Mestre fixou essa versão na mão.
// O token escolhe sozinho a cada mudança da ficha (todos veem igual).
// =====================================================================

const sem = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** A versão vale agora? Devolve a "força" (quantas condições bateram) ou 0. */
function bate(versao, { saude, modos }) {
  const temSaude = versao.saudeAte !== null && versao.saudeAte !== undefined && versao.saudeAte !== '';
  const temModo = Boolean(String(versao.modo || '').trim());
  if (!temSaude && !temModo) return 0;
  if (temSaude && !(saude !== null && saude <= Number(versao.saudeAte))) return 0;
  if (temModo && !modos.some((m) => sem(m?.name).includes(sem(versao.modo)))) return 0;
  return (temSaude ? 1 : 0) + (temModo ? 1 : 0);
}

/** Versão que deve aparecer agora (ou null = a aparência normal). */
export function versaoAtual(character) {
  const at = character?.attributes || {};
  const versoes = (Array.isArray(at.figure_versoes) ? at.figure_versoes : []).filter((v) => v?.url);
  if (!versoes.length) return null;
  if (at.figure_versao_fixa) return versoes.find((v) => v.id === at.figure_versao_fixa) || null;
  const temKujaku = (at.powers_list || []).some((p) => p?.id === 'kujaku_myoho');
  const ctx = {
    saude: temKujaku ? Number(at.saude_kujaku ?? 10) : null,
    modos: Array.isArray(character?.active_modes) ? character.active_modes : [],
  };
  let melhor = null;
  let forca = 0;
  versoes.forEach((v) => {
    const f = bate(v, ctx);
    // Mais condições ganha; empate → a de Saúde mais baixa (o estágio mais grave).
    if (f > forca || (f === forca && f > 0 && Number(v.saudeAte ?? 99) < Number(melhor?.saudeAte ?? 99))) { melhor = v; forca = f; }
  });
  return melhor;
}

/** Sprite do token com a versão aplicada (mesma altura e lado da aparência normal). */
export function spriteComVersao(sprite, character) {
  if (!sprite || sprite.mode !== 'figure' || !sprite.url) return sprite;
  const v = versaoAtual(character);
  return v ? { ...sprite, url: v.url } : sprite;
}

/** Imagem de corpo inteiro que vale agora (versão da skin ou a aparência normal) — para os retratos. */
export function figuraAtualUrl(character) {
  return versaoAtual(character)?.url || character?.attributes?.figure?.url || '';
}
