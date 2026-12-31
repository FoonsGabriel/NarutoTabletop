/**
 * Junta a ficha que já temos com o aviso de mudança do Supabase.
 *
 * Em fichas grandes, quando só a vida ou o chakra muda, o aviso chega SEM a coluna
 * `attributes` (o banco não reenvia colunas grandes que não mudaram). Trocar a ficha
 * inteira pelo aviso fazia os atributos sumirem da tela, e salvar a aparência depois
 * apagava a ficha no banco (20/12). Aqui só vale o que de fato veio.
 */
export function mesclarFicha(antes, aviso) {
  const veio = Object.fromEntries(Object.entries(aviso || {})
    .filter(([campo, valor]) => valor !== undefined && !(campo === 'attributes' && valor === null)));
  return { ...(antes || {}), ...veio };
}

const igual = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Traz para o rascunho o que mudou no banco, sem perder o que a pessoa está editando.
 *   rascunho = o que está na tela · base = a ficha de onde o rascunho partiu · nova = a ficha do banco agora
 * Campo que a pessoa não mexeu (rascunho = base) recebe o valor novo; campo mexido fica como ela deixou.
 */
export function mesclarRascunho(rascunho, base, nova) {
  if (!rascunho || !base) return rascunho || nova;
  const juntar = (r = {}, b = {}, n = {}) => {
    const saida = { ...r };
    new Set([...Object.keys(b || {}), ...Object.keys(n || {})]).forEach((k) => {
      if (!igual(r?.[k], b?.[k]) || igual(b?.[k], n?.[k])) return;
      if (n?.[k] === undefined) delete saida[k];
      else saida[k] = n[k];
    });
    return saida;
  };
  const { attributes: ra, ...r } = rascunho;
  const { attributes: ba, ...b } = base;
  const { attributes: na, ...n } = nova;
  return { ...juntar(r, b, n), attributes: juntar(ra || {}, ba || {}, na || {}) };
}
