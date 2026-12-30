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
